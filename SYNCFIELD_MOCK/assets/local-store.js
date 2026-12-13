/* SYNCFIELD MOCK HTML版 — browser-storage replacement for the server.
 *
 * This is the ONLY functional difference from the original ver 17.96:
 * the app itself is the original implementation, unmodified. It talks to
 * a server by POSTing {action, args} to "./actions"; this shim intercepts
 * those requests before the app bundle loads and answers them from
 * browser storage, mirroring the original server's action semantics
 * (same responses, same defaults, same error messages).
 * Layouts live under one state record; pasted images and STL/3MF models
 * are stored as blobs and handed back as object URLs.
 * On first launch the store is seeded with window.__SYNC_SEED__ (the
 * user's layouts from the original tool). The built-in ONLY UP!
 * layout, which the original seeds server-side, is seeded here from
 * window.__SYNC_BUILD_ONLY_UP_SCENE__ (assets/only-up.js): the v4
 * course (the v3 difficulty-gradient course — easy spiral for the
 * first 10m, then a wild course that gets harder with altitude —
 * with step 104 fixed: a high climb onto a pallet whose deck blocks
 * the climb probe, replaced with a plain box) replaces the previous
 * built-in course once — existing browser data, user layouts and
 * the best-altitude record are never overwritten, and deleting or
 * renaming it later is respected. The ONLY UP! best
 * altitude (getOnlyUpBest / recordOnlyUpBest / resetOnlyUpBest,
 * appMeta on the server)
 * lives in the same state record. Nothing leaves the browser.
 *
 * Storage backends, in order: IndexedDB → localStorage → in-memory.
 * Embedded iframes (e.g. the Muse library view in Edge on Windows) can
 * deny IndexedDB outright, which used to dead-end the app on its
 * "保存データの読み込みに失敗しました" screen. Now any storage failure —
 * at open time or mid-session — steps down this chain automatically so
 * the app always opens; a small notice is shown while a fallback
 * backend is active. The IndexedDB name is unchanged, so data saved by
 * earlier versions of the shared / HTML editions is kept. */
(function () {
  "use strict";
  var DB_NAME = "syncfield-mock-shared-v145";
  var STORE = "kv";
  var STATE_KEY = "state";
  var LS_PREFIX = "syncfield-mock-shared:";

  var memoryData = {};
  var backendLevel = 0; /* 0 = IndexedDB, 1 = localStorage, 2 = memory */
  var activeBackend = null;
  var backendPromise = null;
  var noticeShown = false;

  function showStorageNotice() {
    if (noticeShown) return;
    noticeShown = true;
    var build = function () {
      if (!document.body || document.getElementById("sync-storage-notice")) return;
      var bar = document.createElement("div");
      bar.id = "sync-storage-notice";
      bar.style.cssText =
        "position:fixed;left:12px;bottom:max(env(safe-area-inset-bottom, 0px), 12px);z-index:10000;" +
        "max-width:min(92vw, 430px);display:flex;align-items:flex-start;gap:10px;" +
        "background:rgba(19,26,34,0.92);color:#e8edf2;border:1px solid rgba(232,237,242,0.25);" +
        "border-radius:10px;padding:10px 12px;font:12px/1.6 sans-serif;box-shadow:0 4px 18px rgba(0,0,0,0.35);";
      var text = document.createElement("div");
      text.textContent =
        "このブラウザでは保存が制限されています。表示や編集はそのまま使えますが、保存した内容が残らない場合があります。";
      var close = document.createElement("button");
      close.textContent = "×";
      close.setAttribute("aria-label", "閉じる");
      close.style.cssText =
        "flex:none;background:none;border:0;color:#e8edf2;font-size:16px;line-height:1;cursor:pointer;padding:2px 4px;";
      close.onclick = function () {
        if (bar.parentNode) bar.parentNode.removeChild(bar);
      };
      bar.appendChild(text);
      bar.appendChild(close);
      document.body.appendChild(bar);
    };
    if (document.body) build();
    else document.addEventListener("DOMContentLoaded", build);
  }

  function makeMemoryBackend() {
    return {
      name: "memory",
      get: function (key) { return Promise.resolve(memoryData[key]); },
      set: function (key, value) { memoryData[key] = value; return Promise.resolve(); },
    };
  }

  /* Blobs (pasted images / models) cannot go into localStorage as-is;
     they are kept as data URLs there and revived on read. Plain values
     (the layout state) are already JSON-safe. */
  function reviveBlob(rec) {
    var dataUrl = String(rec.dataUrl || "");
    var comma = dataUrl.indexOf(",");
    if (comma < 0) return null;
    return base64ToBlob(dataUrl.slice(comma + 1), rec.type || "application/octet-stream");
  }
  function valueToStored(value) {
    if (typeof Blob !== "undefined" && value instanceof Blob) {
      return new Promise(function (resolve, reject) {
        var fr = new FileReader();
        fr.onload = function () {
          resolve({ __syncBlob: 1, type: value.type || "", dataUrl: String(fr.result || "") });
        };
        fr.onerror = function () { reject(fr.error || new Error("blob read failed")); };
        fr.readAsDataURL(value);
      });
    }
    return Promise.resolve(value);
  }

  function localBackendOrNull() {
    try {
      var probe = LS_PREFIX + "__probe__";
      window.localStorage.setItem(probe, "1");
      window.localStorage.removeItem(probe);
    } catch (e) {
      return null;
    }
    return {
      name: "local",
      get: function (key) {
        var raw = null;
        try { raw = window.localStorage.getItem(LS_PREFIX + key); } catch (e) { return Promise.resolve(undefined); }
        if (raw == null) return Promise.resolve(undefined);
        var parsed;
        try { parsed = JSON.parse(raw); } catch (e) { return Promise.resolve(undefined); }
        if (parsed && parsed.__syncBlob) return Promise.resolve(reviveBlob(parsed));
        return Promise.resolve(parsed);
      },
      set: function (key, value) {
        return valueToStored(value).then(function (stored) {
          try {
            window.localStorage.setItem(LS_PREFIX + key, JSON.stringify(stored));
          } catch (e) {
            /* Quota full or access revoked mid-session: keep the app
               working on the in-memory backend instead of failing. */
            return demote().set(key, value);
          }
        });
      },
    };
  }

  /* One open attempt, time-bounded. In embedded contexts indexedDB.open
     can throw, error out, or sit in onblocked (another tab holding the
     database) indefinitely — the cap lets openDb() retry a few times
     and then fall back instead of hanging the app's first load. */
  function openDbOnce(timeoutMs) {
    return new Promise(function (resolve, reject) {
      var req;
      try {
        req = indexedDB.open(DB_NAME, 1);
      } catch (e) {
        reject(e);
        return;
      }
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        reject(new Error("IndexedDB のオープンがタイムアウトしました（blocked の可能性）"));
      }, timeoutMs);
      req.onupgradeneeded = function () {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
      };
      req.onsuccess = function () {
        if (settled) {
          try { req.result.close(); } catch (e) {}
          return;
        }
        settled = true;
        clearTimeout(timer);
        resolve(req.result);
      };
      req.onerror = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(req.error || new Error("IndexedDB を開けませんでした"));
      };
      req.onblocked = function () {
        /* Another tab is holding the database. The request may still
           complete once it lets go; the timeout above bounds the wait
           and openDb() retries before the fallback takes over. */
      };
    });
  }
  function openDb(attempt) {
    return openDbOnce(2500).catch(function (err) {
      if (attempt < 2) {
        return new Promise(function (r) { setTimeout(r, 500); }).then(function () {
          return openDb(attempt + 1);
        });
      }
      throw err;
    });
  }

  function makeIdbBackend(db) {
    try {
      db.onversionchange = function () { try { db.close(); } catch (e) {} };
    } catch (e) {}
    function rawGet(key) {
      return new Promise(function (resolve, reject) {
        var r;
        try {
          r = db.transaction(STORE, "readonly").objectStore(STORE).get(key);
        } catch (e) { reject(e); return; }
        r.onsuccess = function () { resolve(r.result); };
        r.onerror = function () { reject(r.error); };
      });
    }
    function rawSet(key, value) {
      return new Promise(function (resolve, reject) {
        var r;
        try {
          r = db.transaction(STORE, "readwrite").objectStore(STORE).put(value, key);
        } catch (e) { reject(e); return; }
        r.onsuccess = function () { resolve(); };
        r.onerror = function () { reject(r.error); };
      });
    }
    return {
      name: "idb",
      get: function (key) {
        return rawGet(key).catch(function () { return demote().get(key); });
      },
      set: function (key, value) {
        return rawSet(key, value).catch(function () { return demote().set(key, value); });
      },
    };
  }

  /* Step one rung down the fallback chain and return the new active
     backend. Never throws: the memory backend always works. */
  function demote() {
    while (backendLevel < 2) {
      backendLevel++;
      if (backendLevel === 1) {
        var lb = localBackendOrNull();
        if (lb) { activeBackend = lb; break; }
      } else {
        activeBackend = makeMemoryBackend();
        break;
      }
    }
    if (!activeBackend) activeBackend = makeMemoryBackend();
    showStorageNotice();
    return activeBackend;
  }

  function ensureBackend() {
    if (activeBackend) return Promise.resolve(activeBackend);
    if (!backendPromise) {
      backendPromise = (typeof indexedDB === "undefined"
        ? Promise.reject(new Error("IndexedDB が利用できません"))
        : openDb(0)
      ).then(function (db) {
        backendLevel = 0;
        activeBackend = makeIdbBackend(db);
        return activeBackend;
      }).catch(function () {
        return demote();
      });
    }
    return backendPromise;
  }

  function idbGet(key) {
    return ensureBackend().then(function (b) { return b.get(key); });
  }
  function idbSet(key, value) {
    return ensureBackend().then(function (b) { return b.set(key, value); });
  }

  /* Serialize all state mutations (the server handled one request at a
     time per layout in practice; this keeps read-modify-write atomic). */
  var chain = Promise.resolve();
  function enqueue(fn) {
    var p = chain.then(fn, fn);
    chain = p.then(function () {}, function () {});
    return p;
  }

  function normalizeScene(scene) {
    if (!scene || !Array.isArray(scene.objects)) return scene;
    var copy = Object.assign({}, scene, {
      objects: scene.objects.map(function (o) {
        return Object.assign({}, o, {
          /* Grating panels are floor (ver 17.2): flush with the floor
             means y = 0, so a raised y from older saves is normalized
             back on every load/save, mirroring the original server. */
          y: o.kind === "grating" ? 0 : (o.y == null ? 0 : o.y),
          rx: o.rx == null ? 0 : o.rx,
          ry: o.ry == null ? 0 : o.ry,
        });
      }),
    });
    /* Ver 16.0 removed the mate (合致) feature: the original server's
       scene schema no longer carries a mates field, so it is stripped
       on save and ignored on load. Mirror that here so layouts saved
       by older versions lose their mate data instead of round-tripping
       it forever. */
    delete copy.mates;
    return copy;
  }
  function newLayoutId() {
    return "l" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function nowIso() { return new Date().toISOString(); }

  function seedState() {
    var seed = window.__SYNC_SEED__;
    if (seed && Array.isArray(seed.layouts) && seed.layouts.length) {
      return {
        activeId: seed.activeId,
        layouts: seed.layouts.map(function (l) {
          return { id: l.id, name: l.name, data: JSON.stringify(l.scene), updatedAt: l.updatedAt };
        }),
      };
    }
    return {
      activeId: "default",
      layouts: [{ id: "default", name: "レイアウト 1", data: JSON.stringify({ room: { w: 12, d: 9 }, objects: [] }), updatedAt: nowIso() }],
    };
  }
  function loadState() {
    return idbGet(STATE_KEY).then(function (s) {
      if (s && Array.isArray(s.layouts)) {
        /* Seed / replace the built-in ONLY UP! layout in existing
           browser data exactly once (and persist that), without
           touching the user's own layouts or the active layout. */
        var seededBefore = !!s.onlyUpSeededV4;
        ensureLayouts(s);
        if (!seededBefore && s.onlyUpSeededV4) {
          return saveState(s).then(function () { return s; });
        }
        return s;
      }
      var fresh = seedState();
      ensureLayouts(fresh);
      return idbSet(STATE_KEY, fresh).then(function () { return fresh; });
    });
  }
  function saveState(s) { return idbSet(STATE_KEY, s); }
  /* Mirror of the server's seedOnlyUpLayout() (v4): the built-in
     ONLY UP! course appears in the layout list （ファイル＞開く）
     next to the user's own layouts. v1 was the regular spiral
     tower; v3 was the wild course with the difficulty gradient
     (easy spiral for the first 10m, harder with altitude); v4
     fixes one unclimbable step found by simulating the whole v3
     course against the real part-level colliders at the ONLY UP!
     70% gravity (step 104: a high climb onto a pallet whose deck
     blocks the climb probe — high climbs now use a plain box), so
     the v4 seed replaces the existing built-in layout's content
     once. Other user layouts are never touched, the active layout
     and the best-altitude record are left alone, and after the
     onlyUpSeededV4 flag is set (the server's appMeta
     only_up_seeded_v4), deleting or renaming it is respected — it
     is not re-added. A browser that already had an earlier course
     seeded (onlyUpSeededV1 / onlyUpSeededV3) but no longer has the
     layout means the user deleted it, so it stays deleted; a
     layout merely named "ONLY UP!" under another id is the user's
     own and blocks the seed, exactly as on the server. If the
     generator script is missing or fails, the flag stays unset so
     a later launch can retry, and the app still opens with the
     user's layouts. */
  function seedOnlyUpLayout(st) {
    if (st.onlyUpSeededV4) return;
    if (typeof window.__SYNC_BUILD_ONLY_UP_SCENE__ !== "function") return;
    try {
      var existing = findLayout(st, "only-up");
      if (existing) {
        var scene = normalizeScene(window.__SYNC_BUILD_ONLY_UP_SCENE__());
        existing.name = "ONLY UP!";
        existing.data = JSON.stringify(scene);
        existing.updatedAt = nowIso();
      } else if (
        !st.onlyUpSeededV1 &&
        !st.onlyUpSeededV3 &&
        !st.layouts.some(function (r) { return r.name === "ONLY UP!"; })
      ) {
        var fresh = normalizeScene(window.__SYNC_BUILD_ONLY_UP_SCENE__());
        st.layouts.push({
          id: "only-up",
          name: "ONLY UP!",
          data: JSON.stringify(fresh),
          updatedAt: nowIso(),
        });
      }
    } catch (e) {
      return;
    }
    st.onlyUpSeededV4 = true;
  }
  /* Same guarantee as the server's ensureLayouts(). */
  function ensureLayouts(st) {
    if (!st.layouts.length) {
      st.layouts.push({ id: "default", name: "レイアウト 1", data: JSON.stringify({ room: { w: 12, d: 9 }, objects: [] }), updatedAt: nowIso() });
      st.activeId = "default";
    } else if (!st.layouts.some(function (r) { return r.id === st.activeId; })) {
      st.activeId = st.layouts[0].id;
    }
    seedOnlyUpLayout(st);
    return st.activeId;
  }
  function findLayout(st, id) {
    for (var i = 0; i < st.layouts.length; i++) if (st.layouts[i].id === id) return st.layouts[i];
    return null;
  }
  function base64ToBlob(b64, mime) {
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime || "application/octet-stream" });
  }

  var viewerBundlePromise = null;
  var handlers = {
    getScene: function (args) {
      return loadState().then(function (st) {
        var activeId = ensureLayouts(st);
        var targetId = args.layoutId || activeId;
        var row = findLayout(st, targetId);
        if (!row) return { layoutId: activeId, scene: null, updatedAt: null };
        var parsed = null;
        try { parsed = JSON.parse(row.data); } catch (e) { parsed = null; }
        if (!parsed || !Array.isArray(parsed.objects)) {
          return { layoutId: row.id, scene: null, updatedAt: row.updatedAt };
        }
        return { layoutId: row.id, scene: normalizeScene(parsed), updatedAt: row.updatedAt };
      });
    },
    saveScene: function (args) {
      return loadState().then(function (st) {
        ensureLayouts(st);
        var row = findLayout(st, args.layoutId);
        if (!row) throw new Error("保存先のレイアウトが見つかりません。");
        var normalized = normalizeScene(args.scene);
        row.data = JSON.stringify(normalized);
        row.updatedAt = nowIso();
        if (normalized && normalized.name) row.name = normalized.name;
        return saveState(st).then(function () { return { ok: true }; });
      });
    },
    listLayouts: function () {
      return loadState().then(function (st) {
        var activeId = ensureLayouts(st);
        var layouts = st.layouts
          .map(function (r) { return { id: r.id, name: r.name, updatedAt: r.updatedAt }; })
          /* The built-in ONLY UP! course stays at the top of the
             list so it is visible without scrolling; the user's own
             layouts keep their last-updated order below it (same as
             the server's listLayouts). */
          .sort(function (a, b) {
            if (a.id === "only-up") return -1;
            if (b.id === "only-up") return 1;
            return a.updatedAt < b.updatedAt ? -1 : a.updatedAt > b.updatedAt ? 1 : 0;
          });
        return { layouts: layouts, activeId: activeId };
      });
    },
    createLayout: function (args) {
      return loadState().then(function (st) {
        ensureLayouts(st);
        var id = newLayoutId();
        var scene = { name: args.name, room: args.room, floorType: args.floorType, snap: args.snap, objects: [] };
        st.layouts.push({ id: id, name: args.name, data: JSON.stringify(scene), updatedAt: nowIso() });
        st.activeId = id;
        return saveState(st).then(function () { return { id: id }; });
      });
    },
    renameLayout: function (args) {
      return loadState().then(function (st) {
        var row = findLayout(st, args.layoutId);
        if (!row) throw new Error("レイアウトが見つかりません。");
        var data = row.data;
        try {
          var parsed = JSON.parse(row.data);
          if (parsed && Array.isArray(parsed.objects)) data = JSON.stringify(Object.assign({}, parsed, { name: args.name }));
        } catch (e) { /* keep original data, as the server does */ }
        row.name = args.name;
        row.data = data;
        row.updatedAt = nowIso();
        return saveState(st).then(function () { return { ok: true }; });
      });
    },
    duplicateLayout: function (args) {
      return loadState().then(function (st) {
        var row = findLayout(st, args.layoutId);
        if (!row) throw new Error("レイアウトが見つかりません。");
        var id = newLayoutId();
        var name = (row.name + " のコピー").slice(0, 60);
        var data = row.data;
        try {
          var parsed = JSON.parse(row.data);
          if (parsed && Array.isArray(parsed.objects)) data = JSON.stringify(Object.assign({}, parsed, { name: name }));
        } catch (e) { /* keep original data, as the server does */ }
        st.layouts.push({ id: id, name: name, data: data, updatedAt: nowIso() });
        return saveState(st).then(function () { return { id: id }; });
      });
    },
    deleteLayout: function (args) {
      return loadState().then(function (st) {
        var activeId = ensureLayouts(st);
        st.layouts = st.layouts.filter(function (r) { return r.id !== args.layoutId; });
        var nextActive = activeId;
        if (activeId === args.layoutId) {
          if (st.layouts.length) {
            nextActive = st.layouts[0].id;
          } else {
            var id = newLayoutId();
            var scene = { name: "レイアウト 1", room: { w: 12, d: 9 }, objects: [] };
            st.layouts.push({ id: id, name: "レイアウト 1", data: JSON.stringify(scene), updatedAt: nowIso() });
            nextActive = id;
          }
          st.activeId = nextActive;
        }
        return saveState(st).then(function () { return { activeId: nextActive }; });
      });
    },
    switchLayout: function (args) {
      return loadState().then(function (st) {
        if (!findLayout(st, args.layoutId)) throw new Error("レイアウトが見つかりません。");
        st.activeId = args.layoutId;
        return saveState(st).then(function () { return { ok: true }; });
      });
    },
    /* ONLY UP! best altitude, mirroring the server's appMeta
       only_up_best_height: 0 until a record exists, recording
       only ever raises it, and resetOnlyUpBest puts it back to 0.
       Stored in the state record so it survives reopening, like
       the layouts. */
    getOnlyUpBest: function () {
      return loadState().then(function (st) {
        var best = Number(st.onlyUpBestHeight);
        return { best: Number.isFinite(best) && best > 0 ? best : 0 };
      });
    },
    recordOnlyUpBest: function (args) {
      var height = Number(args.height);
      if (!Number.isFinite(height) || height < 0 || height > 100000) {
        throw new Error("高度の値が不正です。");
      }
      return loadState().then(function (st) {
        var prev = Number(st.onlyUpBestHeight);
        var best = Math.max(Number.isFinite(prev) && prev > 0 ? prev : 0, height);
        if (best > (Number.isFinite(prev) ? prev : 0)) {
          st.onlyUpBestHeight = best;
          return saveState(st).then(function () { return { best: best }; });
        }
        return { best: best };
      });
    },
    resetOnlyUpBest: function () {
      return loadState().then(function (st) {
        st.onlyUpBestHeight = 0;
        return saveState(st).then(function () { return { best: 0 }; });
      });
    },
    uploadImage: function (args) {
      var bytesLen = Math.floor((args.dataBase64 || "").length * 3 / 4);
      if (!bytesLen || bytesLen > 10000000) throw new Error("画像サイズが不正です（10MBまで）。");
      var ext = args.mimeType === "image/png" ? "png"
        : args.mimeType === "image/webp" ? "webp"
        : args.mimeType === "image/gif" ? "gif" : "jpg";
      var key = "layout-img/" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10) + "." + ext;
      return idbSet("blob:" + key, base64ToBlob(args.dataBase64, args.mimeType)).then(function () { return { key: key }; });
    },
    getImageUrl: function (args) {
      return idbGet("blob:" + args.key).then(function (blob) {
        if (!blob) return { url: null };
        return { url: URL.createObjectURL(blob) };
      });
    },
    uploadModel: function (args) {
      var bytesLen = Math.floor((args.dataBase64 || "").length * 3 / 4);
      if (!bytesLen || bytesLen > 32000000) throw new Error("モデルファイルのサイズが不正です（32MBまで）。");
      var key = "layout-model/" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10) + "." + args.format;
      return idbSet("blob:" + key, base64ToBlob(args.dataBase64, "application/octet-stream")).then(function () { return { key: key }; });
    },
    getModelUrl: function (args) {
      return idbGet("blob:" + args.key).then(function (blob) {
        if (!blob) return { url: null };
        return { url: URL.createObjectURL(blob) };
      });
    },
    getViewerBundle: function () {
      if (!viewerBundlePromise) {
        if (window.__SYNC_VIEWER_B64__) {
          /* The HTML edition carries the viewer library embedded
             (base64) so HTML export works even with no assets folder
             next to the file, e.g. opened standalone on iPhone. */
          var blob = base64ToBlob(window.__SYNC_VIEWER_B64__, "text/javascript");
          viewerBundlePromise = new Promise(function (resolve, reject) {
            var fr = new FileReader();
            fr.onload = function () { resolve(String(fr.result || "")); };
            fr.onerror = function () { reject(fr.error || new Error("viewer bundle read failed")); };
            fr.readAsText(blob);
          });
        } else {
          viewerBundlePromise = origFetch("assets/viewer-three.min.js").then(function (r) {
            if (!r.ok) throw new Error("viewer bundle fetch failed");
            return r.text();
          });
        }
        viewerBundlePromise.catch(function () { viewerBundlePromise = null; });
      }
      return viewerBundlePromise.then(function (js) { return { js: js }; });
    },
  };

  /* Route test that never depends on URL parsing succeeding. In
     single-file / file-viewer environments (opaque or non-http base,
     e.g. an exported HTML opened on iPhone) new URL() throws on the
     relative "./actions" reference — the exact call this shim exists
     to answer. Match the raw request string first ("./actions" itself
     or any path ending in "/actions"); URL parsing is only a
     best-effort extra for absolute URLs. */
  function isActionsRequest(url, method) {
    if (String(method || "GET").toUpperCase() !== "POST") return false;
    if (typeof url !== "string" || !url) return false;
    var path = url.split(/[?#]/)[0];
    if (path === "./actions" || path === "actions" || /\/actions$/.test(path)) return true;
    try {
      return /\/actions$/.test(new URL(url, window.location.href).pathname);
    } catch (e) {
      return false;
    }
  }
  function dispatchAction(bodyText) {
    var payload = JSON.parse(bodyText || "{}");
    var handler = handlers[payload.action];
    if (!handler) throw new Error("unknown action: " + payload.action);
    return enqueue(function () { return handler(payload.args || {}); });
  }

  var origFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || "";
    var method = (init && init.method) || (input && input.method) || "GET";
    if (!isActionsRequest(url, method)) return origFetch(input, init);
    return (async function () {
      try {
        var bodyText = "";
        if (init && typeof init.body === "string") bodyText = init.body;
        else if (typeof Request !== "undefined" && input instanceof Request) bodyText = await input.clone().text();
        var data = await dispatchAction(bodyText);
        return new Response(JSON.stringify({ data: data }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      } catch (err) {
        return new Response(JSON.stringify({ error: String((err && err.message) || err) }), {
          status: 400,
          headers: { "content-type": "application/json" },
        });
      }
    })();
  };

  /* XHR gets the same treatment: an "./actions" POST is answered from
     the local store without ever handing the relative URL to the
     native implementation (whose open() would try — and in opaque-base
     environments fail — to resolve it). All other requests pass
     through untouched. */
  var XHR = window.XMLHttpRequest;
  if (XHR && XHR.prototype) {
    var xhrOpen = XHR.prototype.open;
    var xhrSend = XHR.prototype.send;
    var xhrSetHeader = XHR.prototype.setRequestHeader;
    var xhrAbort = XHR.prototype.abort;
    var xhrGetHeader = XHR.prototype.getResponseHeader;
    var xhrGetAllHeaders = XHR.prototype.getAllResponseHeaders;
    XHR.prototype.open = function (method, url) {
      var u = typeof url === "string" ? url : url && typeof url.toString === "function" ? url.toString() : "";
      this.__syncAction = isActionsRequest(u, method);
      this.__syncAborted = false;
      if (this.__syncAction) return;
      return xhrOpen.apply(this, arguments);
    };
    XHR.prototype.setRequestHeader = function () {
      if (this.__syncAction) return;
      return xhrSetHeader.apply(this, arguments);
    };
    XHR.prototype.abort = function () {
      if (this.__syncAction) { this.__syncAborted = true; return; }
      return xhrAbort.apply(this, arguments);
    };
    XHR.prototype.getResponseHeader = function (name) {
      if (this.__syncAction) {
        return String(name).toLowerCase() === "content-type" ? "application/json" : null;
      }
      return xhrGetHeader.apply(this, arguments);
    };
    XHR.prototype.getAllResponseHeaders = function () {
      if (this.__syncAction) return "content-type: application/json\r\n";
      return xhrGetAllHeaders.apply(this, arguments);
    };
    XHR.prototype.send = function (body) {
      if (!this.__syncAction) return xhrSend.apply(this, arguments);
      var xhr = this;
      var bodyText = typeof body === "string" ? body : "";
      var finish = function (status, text) {
        if (xhr.__syncAborted) return;
        var define = function (name, value) {
          try { Object.defineProperty(xhr, name, { configurable: true, writable: true, value: value }); } catch (e) { /* best effort */ }
        };
        define("readyState", 4);
        define("status", status);
        define("statusText", status === 200 ? "OK" : "Bad Request");
        define("responseText", text);
        if (xhr.responseType === "json") {
          var parsed = null;
          try { parsed = JSON.parse(text); } catch (e) { /* stays null */ }
          define("response", parsed);
        } else if (!xhr.responseType || xhr.responseType === "text") {
          define("response", text);
        }
        try { xhr.dispatchEvent(new Event("readystatechange")); } catch (e) {}
        try { xhr.dispatchEvent(new Event("load")); } catch (e) {}
        try { xhr.dispatchEvent(new Event("loadend")); } catch (e) {}
      };
      dispatchAction(bodyText).then(
        function (data) { finish(200, JSON.stringify({ data: data })); },
        function (err) { finish(400, JSON.stringify({ error: String((err && err.message) || err) })); }
      );
    };
  }
})();
