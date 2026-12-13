/* ONLY UP! tower layout generator — HTML edition port of the original
   server-side generator (server/src/onlyUp.ts in SYNCFIELD MOCK
   ver 17.96, mechanically transpiled from TypeScript; the generated
   scene is identical to the original's — same deterministic seed,
   same objects, same annotations). In the original, the server seeds
   this built-in layout so it appears in ファイル＞開く; the HTML
   edition has no server, so local-store.js calls this builder during
   its own initialization and seeds the same layout into browser
   storage (see seedOnlyUpLayout there: the v4 course replaces the
   previous built-in course once, existing user layouts and the
   best-altitude record are never touched, and deleting or renaming
   it afterwards is respected).
 *
 * A wild, irregular climbing course built only from this app's own
 * catalog objects (workbenches, desks, shelves, wagons, pallets,
 * tanks, cassettes, aluminum frames, ...). The first 10m are an easy
 * spiral of big footholds with gentle climbs; above that the route
 * wanders — heading turns sharply every few steps (sometimes
 * reversing), footholds vary in size, shape, kind and orientation,
 * and the moves mix small step-ups, ordinary climbs, near-limit high
 * climbs, narrow perches, overhanging plates on off-center columns,
 * and running jumps across gaps. Difficulty rises with altitude:
 * footholds shrink and narrow, rises and jump gaps grow, and turns
 * get sharper and more frequent — while staying inside the climbable
 * envelope of the walkthrough physics at the ONLY UP! 70% gravity
 * (climb-up reaches a top edge 0.32-1.45m above the feet; a plain
 * jump rises ~0.84m; step-up is <= 0.23m). v4 fixes one unclimbable
 * step found by simulating the whole v3 course against the real
 * part-level colliders (step 104: a high climb onto a pallet whose
 * deck blocks the climb probe — high climbs now use a plain box
 * instead of a pallet). Tower objects are locked so a stray drag or
 * grab cannot dismantle the course (selection still works, and each
 * object can be unlocked from the edit panel). */
(function () {
  "use strict";

  const r3 = (v) => Math.round(v * 1000) / 1000;
  function makeRand(seed) {
    let s = seed >>> 0;
    return () => {
      s = s * 1664525 + 1013904223 >>> 0;
      return s / 4294967296;
    };
  }
  const STEP_SPECS = [
    { kind: "workbench", label: "金属作業台", w: 1.3, d: 0.75, h: 0.9, top: 0.9, color: "#b9beb9" },
    { kind: "desk", label: "机・作業台", w: 1.35, d: 0.8, h: 0.75, top: 0.75, color: "#a97c50" },
    { kind: "pallet", label: "パレット＋荷物", w: 1.15, d: 1.15, h: 1, top: 0.815, color: "#b08954" },
    { kind: "shelf", label: "棚・ラック", w: 1.2, d: 0.6, h: 1.5, top: 1.465, color: "#7d8590" },
    { kind: "box", label: "直方体", w: 1.15, d: 0.9, h: 0.8, top: 0.8, color: "#8a97a5", scaleTop: true },
    { kind: "steelWagon", label: "ステンレスワゴン", w: 0.95, d: 0.62, h: 0.8, top: 0.78, color: "#ccd1d6" },
    { kind: "cylinder", label: "円柱", w: 1.05, d: 1.05, h: 0.85, top: 0.85, color: "#4f9da6", scaleTop: true },
    { kind: "workbenchPro", label: "作業台（引き出し・下棚）", w: 1.3, d: 0.75, h: 0.9, top: 0.9, color: "#a8b8ad" },
    { kind: "tank", label: "タンク・ドラム缶", w: 1.15, d: 1.15, h: 1.5, top: 1.5, color: "#3e7cb1" },
    { kind: "toolWagon", label: "ツールワゴン（3段）", w: 0.95, d: 0.62, h: 0.9, top: 0.872, color: "#a93226" },
    { kind: "dolly", label: "平台車", w: 1, d: 0.65, h: 0.16, top: 0.16, color: "#3a5a8c" },
    { kind: "plate", label: "板・壁パネル", w: 1.35, d: 0.62, h: 0.07, top: 0.07, color: "#c8ccd2", scaleTop: true },
    { kind: "wireRack", label: "メタルラック（ワイヤー）", w: 1.2, d: 0.6, h: 1.5, top: 1.454, color: "#d4d8dc" },
    { kind: "kachakaShelf3", label: "カチャカ シェルフ（3段）", w: 0.68, d: 0.46, h: 0.717, top: 0.717, color: "#33383f" },
    { kind: "kachakaShelf2", label: "カチャカ シェルフ（2段）", w: 0.68, d: 0.46, h: 0.435, top: 0.435, color: "#33383f" },
    { kind: "box", label: "直方体", w: 0.95, d: 0.95, h: 0.65, top: 0.65, color: "#6a7ba2", scaleTop: true }
  ];
  const REST_SPECS = [
    { kind: "machine", label: "工作機械", w: 1.6, d: 1.05, h: 1.35, top: 1.35, color: "#4a7fb5" },
    { kind: "conveyor", label: "コンベア", w: 1.7, d: 0.85, h: 0.95, top: 0.822, color: "#607d8b" },
    { kind: "desk", label: "机・作業台", w: 1.6, d: 0.95, h: 0.75, top: 0.75, color: "#a97c50" },
    { kind: "workbench", label: "金属作業台", w: 1.7, d: 0.95, h: 0.9, top: 0.9, color: "#b9beb9" }
  ];
  const BOX_COLORS = ["#8a97a5", "#c96f4a", "#5b8c5a", "#b08954", "#6a7ba2", "#a26769", "#4f9da6", "#d9a441"];
  function extentAlong(f, a) {
    const rot = f.rotY * Math.PI / 180;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const lx = Math.abs(dx * Math.cos(rot) - dz * Math.sin(rot));
    const lz = Math.abs(dx * Math.sin(rot) + dz * Math.cos(rot));
    return (lx * f.w + lz * f.d) / 2;
  }
  function aabb(f) {
    const rot = f.rotY * Math.PI / 180;
    const ex = (Math.abs(Math.cos(rot)) * f.w + Math.abs(Math.sin(rot)) * f.d) / 2;
    const ez = (Math.abs(Math.sin(rot)) * f.w + Math.abs(Math.cos(rot)) * f.d) / 2;
    return { minX: f.x - ex, maxX: f.x + ex, minZ: f.z - ez, maxZ: f.z + ez };
  }
  function buildOnlyUpScene() {
    const rand = makeRand(20261213);
    const objects = [];
    const annotations = [];
    let seq = 0;
    const add = (o) => {
      seq += 1;
      const rotY = r3(((o.rotY + 180) % 360 + 360) % 360 - 180);
      objects.push({ id: `ou-${seq}`, opacity: 1, ...o, rotY });
    };
    const footholds = [];
    const restStops = [];
    const startX = -3.2;
    const startZ = 0;
    const startA = -Math.PI / 2;
    let a = startA;
    let prev = { x: startX, z: startZ, top: 0, bottom: 0, w: 2.8, d: 2.8, rotY: 0 };
    let entry = { x: startX, z: startZ };
    let segmentLeft = 3;
    let nextRest = 11 + Math.floor(rand() * 3);
    let nextCassette = 14 + Math.floor(rand() * 6);
    let stepIndex = 0;
    const angleWrap = (v) => {
      while (v > Math.PI)
        v -= Math.PI * 2;
      while (v < -Math.PI)
        v += Math.PI * 2;
      return v;
    };
    const clearOfRoute = (cand) => {
      if (Math.abs(cand.x) > 8.3 || Math.abs(cand.z) > 8.3)
        return false;
      const cb = aabb(cand);
      for (let i = 0;i < footholds.length; i++) {
        const f = footholds[i];
        const dist = Math.hypot(cand.x - f.x, cand.z - f.z);
        const topDiff = Math.abs(cand.top - f.top);
        const isPrev = i === footholds.length - 1;
        if (!isPrev && topDiff < 2.05 && dist < 1.45)
          return false;
        if (!isPrev && topDiff < 2.05) {
          const fb = aabb(f);
          const overlapX = Math.min(cb.maxX, fb.maxX) - Math.max(cb.minX, fb.minX);
          const overlapZ = Math.min(cb.maxZ, fb.maxZ) - Math.max(cb.minZ, fb.minZ);
          if (overlapX > -0.28 && overlapZ > -0.28)
            return false;
        }
      }
      return true;
    };
    const toCol = (f) => ({ ...aabb(f), minY: f.bottom, maxY: f.top });
    const tryTransition = (cand, extra) => {
      const cols = [];
      for (const f of footholds) {
        if (f.top < prev.top - 2.5 || f.bottom > prev.top + 2.2)
          continue;
        if (Math.hypot(f.x - prev.x, f.z - prev.z) > 4.5 && Math.hypot(f.x - cand.x, f.z - cand.z) > 4.5)
          continue;
        cols.push(toCol(f));
      }
      cols.push(toCol(cand));
      if (extra)
        cols.push(extra);
      const candBox = aabb(cand);
      const walkHits = (x, z, feet) => {
        for (const b of cols) {
          if (b.maxY <= feet + 0.22 || b.minY >= feet + 1.71)
            continue;
          const cx = Math.max(b.minX, Math.min(b.maxX, x));
          const cz = Math.max(b.minZ, Math.min(b.maxZ, z));
          const dx = x - cx;
          const dz = z - cz;
          if (dx * dx + dz * dz < 0.23 * 0.23)
            return true;
        }
        return false;
      };
      const supportAt = (x, z, refY) => {
        let best = 0;
        for (const b of cols) {
          if (b.maxY <= best || b.maxY > refY + 0.23)
            continue;
          if (x >= b.minX - 0.06 && x <= b.maxX + 0.06 && z >= b.minZ - 0.06 && z <= b.maxZ + 0.06)
            best = b.maxY;
        }
        return best;
      };
      const findClimb = (x, z, dirX, dirZ) => {
        for (let dd = 0.2;dd <= 0.85; dd += 0.05) {
          const px = x + dirX * dd;
          const pz = z + dirZ * dd;
          const cands = cols.filter((b) => b.maxY >= prev.top + 0.32 && b.maxY <= prev.top + 1.45 && b.maxX - b.minX >= 0.16 && b.maxZ - b.minZ >= 0.16 && px >= b.minX && px <= b.maxX && pz >= b.minZ && pz <= b.maxZ).sort((m, n) => n.maxY - m.maxY);
          for (const b of cands) {
            let toX = x + dirX * (dd + 0.34);
            let toZ = z + dirZ * (dd + 0.34);
            const ix = Math.min(0.24, (b.maxX - b.minX) / 2);
            const iz = Math.min(0.24, (b.maxZ - b.minZ) / 2);
            toX = Math.max(b.minX + ix, Math.min(b.maxX - ix, toX));
            toZ = Math.max(b.minZ + iz, Math.min(b.maxZ - iz, toZ));
            if (Math.abs(toX) > 10.77 || Math.abs(toZ) > 10.77)
              continue;
            if (walkHits(toX, toZ, b.maxY))
              continue;
            return { toX, toZ, toY: b.maxY };
          }
          if (cands.length > 0)
            return null;
        }
        return null;
      };
      const jumpSim = (x, z, dirX, dirZ, speed) => {
        let px = x;
        let pz = z;
        let py = prev.top;
        let vy = 3.4;
        const dt = 1 / 180;
        for (let t = 0;t < 2.5; t += dt) {
          const prevY = py;
          vy -= 9.8 * dt;
          py += vy * dt;
          px += dirX * speed * dt;
          pz += dirZ * speed * dt;
          if (vy <= 0) {
            const sup = supportAt(px, pz, Math.max(prevY, py));
            if (py <= sup) {
              const inside = px >= candBox.minX - 0.02 && px <= candBox.maxX + 0.02 && pz >= candBox.minZ - 0.02 && pz <= candBox.maxZ + 0.02;
              return Math.abs(sup - cand.top) < 0.02 && inside ? { x: px, z: pz } : null;
            }
          }
          if (py < cand.top - 0.22 && walkHits(px, pz, py))
            return null;
          if (py < 0)
            return null;
        }
        return null;
      };
      const stepSim = (x, z, dirX, dirZ) => {
        let px = x;
        let pz = z;
        let py = prev.top;
        let vy = 0;
        let grounded = true;
        const dt = 1 / 180;
        for (let t = 0;t < 3; t += dt) {
          const nx = px + dirX * 1.2 * dt;
          const nz = pz + dirZ * 1.2 * dt;
          if (!walkHits(nx, nz, py)) {
            px = nx;
            pz = nz;
          } else
            return null;
          if (grounded) {
            const sup = supportAt(px, pz, py);
            if (sup < py - 0.03) {
              grounded = false;
              vy = 0;
            } else
              py = sup;
          }
          if (!grounded) {
            const prevY = py;
            vy -= 9.8 * dt;
            py += vy * dt;
            if (vy <= 0) {
              const sup = supportAt(px, pz, Math.max(prevY, py));
              if (py <= sup) {
                py = sup;
                grounded = true;
                vy = 0;
              }
            }
            if (py < 0)
              return null;
          }
          if (Math.abs(py - cand.top) < 0.02 && px >= candBox.minX + 0.05 && px <= candBox.maxX - 0.05 && pz >= candBox.minZ + 0.05 && pz <= candBox.maxZ - 0.05)
            return { x: px, z: pz };
        }
        return null;
      };
      const prevBox = aabb(prev);
      const stances = [];
      for (let x = prevBox.minX + 0.04;x <= prevBox.maxX - 0.04; x += 0.08) {
        for (let z = prevBox.minZ + 0.04;z <= prevBox.maxZ - 0.04; z += 0.08) {
          stances.push({ x, z });
        }
      }
      stances.sort((m, n) => Math.hypot(m.x - cand.x, m.z - cand.z) - Math.hypot(n.x - cand.x, n.z - cand.z));
      const rise = cand.top - prev.top;
      for (const s of stances.slice(0, 220)) {
        if (prev.top > 0 && supportAt(s.x, s.z, prev.top) < prev.top - 0.03)
          continue;
        if (walkHits(s.x, s.z, prev.top))
          continue;
        const dist = Math.hypot(s.x - entry.x, s.z - entry.z);
        const n = Math.max(1, Math.ceil(dist / 0.05));
        let pathOk = true;
        for (let i = 0;i <= n; i++) {
          const x = entry.x + (s.x - entry.x) * i / n;
          const z = entry.z + (s.z - entry.z) * i / n;
          if (prev.top > 0 && supportAt(x, z, prev.top) < prev.top - 0.03) {
            pathOk = false;
            break;
          }
          if (walkHits(x, z, prev.top)) {
            pathOk = false;
            break;
          }
        }
        if (!pathOk)
          continue;
        const baseAng = Math.atan2(cand.z - s.z, cand.x - s.x);
        for (let da = -1.05;da <= 1.05; da += 0.13) {
          const dirX = Math.cos(baseAng + da);
          const dirZ = Math.sin(baseAng + da);
          if (rise >= 0.3) {
            const c = findClimb(s.x, s.z, dirX, dirZ);
            if (c && Math.abs(c.toY - cand.top) < 0.02 && c.toX >= candBox.minX - 0.01 && c.toX <= candBox.maxX + 0.01 && c.toZ >= candBox.minZ - 0.01 && c.toZ <= candBox.maxZ + 0.01)
              return { x: c.toX, z: c.toZ };
          }
          if (rise <= 0.3) {
            const st = stepSim(s.x, s.z, dirX, dirZ);
            if (st)
              return st;
            for (const speed of [1.2, 2.4]) {
              const j = jumpSim(s.x, s.z, dirX, dirZ, speed);
              if (j)
                return j;
            }
          }
        }
      }
      return null;
    };
    while (prev.top < 76 && stepIndex < 130) {
      stepIndex += 1;
      const isRest = stepIndex === nextRest;
      const isCassette = stepIndex === nextCassette;
      if (isRest)
        nextRest = stepIndex + 10 + Math.floor(rand() * 4);
      if (isCassette)
        nextCassette = stepIndex + 15 + Math.floor(rand() * 8);
      const spiral = prev.top < 10;
      const diff = Math.min(1, Math.max(0, (prev.top - 10) / 62));
      if (spiral && isCassette)
        nextCassette = stepIndex + 4;
      let move = "climb";
      const roll = rand();
      const jumpP = 0.07 + 0.15 * diff;
      const highP = jumpP + 0.07 + 0.15 * diff;
      const stepP = highP + 0.16 - 0.08 * diff;
      if (isRest)
        move = "rest";
      else if (spiral || stepIndex <= 2)
        move = rand() < 0.12 ? "step" : "climb";
      else if (roll < jumpP)
        move = "jump";
      else if (roll < highP)
        move = "high";
      else if (roll < stepP)
        move = "step";
      const rise = move === "rest" ? 0.5 + rand() * 0.3 : move === "jump" ? -0.2 + rand() * (0.32 + 0.16 * diff) : move === "high" ? 1.04 + 0.1 * diff + rand() * (0.16 + 0.1 * diff) : move === "step" ? 0.1 + rand() * 0.12 : spiral ? 0.55 + rand() * 0.27 : 0.42 + rand() * (0.48 + 0.27 * diff);
      const gap = move === "jump" ? 0.55 + 0.08 * diff + rand() * (0.2 + 0.17 * diff) : move === "high" ? 0.05 + rand() * (0.18 + 0.1 * diff) : move === "step" ? 0.05 + rand() * 0.25 : spiral ? 0.08 + rand() * 0.15 : 0.1 + rand() * (0.22 + 0.16 * diff);
      let spec;
      let w;
      let d;
      let h;
      let topOff;
      if (isCassette) {
        const layers = 2 + Math.floor(rand() * 3);
        spec = { kind: "diceCassette8", label: "フレームカセット", w: 0.62, d: 0.6, h: 0.26, top: 0.26, color: "#26282c" };
        w = 0.62;
        d = 0.6;
        h = 0.26;
        topOff = layers * 0.26;
        spec.layers = layers;
      } else {
        const EASY_SPECS = [0, 1, 2, 4, 6, 7, 8, 12];
        spec = isRest ? REST_SPECS[Math.floor(rand() * REST_SPECS.length)] : spiral ? STEP_SPECS[EASY_SPECS[Math.floor(rand() * EASY_SPECS.length)]] : STEP_SPECS[Math.floor(rand() * STEP_SPECS.length)];
        if (stepIndex <= 2 && spec.top > 0.95)
          spec = STEP_SPECS[1];
        if (move === "jump" && (spec.w < 0.8 || spec.d < 0.45))
          spec = STEP_SPECS[11];
        if (move === "high" && spec.kind === "pallet")
          spec = STEP_SPECS[4];
        const narrow = !isRest && !spiral && rand() < 0.06 + 0.27 * diff;
        const sizeBase = spiral ? 1.18 : 1.08 - 0.3 * diff;
        w = spec.w * sizeBase * (0.88 + rand() * 0.4);
        d = spec.d * sizeBase * (narrow ? 0.55 + rand() * 0.2 : 0.88 + rand() * 0.38);
        if (spec.kind === "cylinder")
          d = w;
        d = Math.max(d, 0.4);
        w = Math.max(w, 0.5);
        h = spec.h;
        topOff = spec.top;
        if (spec.scaleTop) {
          h = spec.h * (0.7 + rand() * 0.7);
          topOff = h;
        }
      }
      const orientRoll = rand();
      const skew = spiral ? 7 : 14 + 16 * diff;
      const orientOff = spiral ? (rand() < 0.75 ? 0 : 90) + (rand() * 2 * skew - skew) : orientRoll < 0.42 - 0.14 * diff ? rand() * 2 * skew - skew : orientRoll < 0.68 - 0.18 * diff ? 90 + (rand() * 2 * skew - skew) : orientRoll < 0.86 ? (rand() > 0.5 ? 1 : -1) * (28 + rand() * 26) : rand() * 180 - 90;
      let placed = null;
      let placedA = a;
      let placedLanding = null;
      let placedDist = 1.6;
      for (let attempt = 0;attempt < 80 && !placed; attempt++) {
        let tryA = a;
        if (attempt > 0) {
          tryA = attempt < 8 ? a + (rand() * 0.9 - 0.45) : attempt < 24 ? a + (rand() > 0.5 ? 1 : -1) * (0.7 + rand() * 1.6) : Math.atan2(-prev.z, -prev.x) + (rand() * 1.2 - 0.6);
        }
        const rad = Math.hypot(prev.x, prev.z);
        if (rad > 6.2) {
          const toCenter = Math.atan2(-prev.z, -prev.x);
          tryA += angleWrap(toCenter - tryA) * Math.min(0.75, (rad - 6.2) * 0.35);
        }
        const rotY = -tryA * 180 / Math.PI + orientOff;
        const candShape = { w, d, rotY };
        const dist = extentAlong(prev, tryA) + gap + extentAlong(candShape, tryA);
        const cand = {
          x: prev.x + Math.cos(tryA) * dist,
          z: prev.z + Math.sin(tryA) * dist,
          top: prev.top + rise,
          bottom: 0,
          w,
          d,
          rotY
        };
        const objY = Math.max(0, cand.top - topOff);
        cand.top = objY + topOff;
        cand.bottom = objY;
        if (clearOfRoute(cand)) {
          const landing = tryTransition(cand);
          if (landing) {
            placed = cand;
            placedA = tryA;
            placedLanding = landing;
            placedDist = dist;
          }
        }
      }
      if (!placed) {
        for (let k = 0;k < 36 && !placed; k++) {
          const tryA = k * Math.PI / 18;
          const rotY = -tryA * 180 / Math.PI;
          const dist = extentAlong(prev, tryA) + 0.18 + extentAlong({ w, d, rotY }, tryA);
          const cand = {
            x: prev.x + Math.cos(tryA) * dist,
            z: prev.z + Math.sin(tryA) * dist,
            top: prev.top + 0.65,
            bottom: 0,
            w,
            d,
            rotY
          };
          const objY = Math.max(0, cand.top - topOff);
          cand.top = objY + topOff;
          cand.bottom = objY;
          if (!clearOfRoute(cand))
            continue;
          const landing = tryTransition(cand);
          if (landing) {
            placed = cand;
            placedA = tryA;
            placedLanding = landing;
          }
        }
      }
      if (!placed) {
        const tryA = Math.atan2(-prev.z, -prev.x);
        const rotY = -tryA * 180 / Math.PI;
        const dist = extentAlong(prev, tryA) + 0.2 + extentAlong({ w, d, rotY }, tryA);
        placed = {
          x: prev.x + Math.cos(tryA) * dist,
          z: prev.z + Math.sin(tryA) * dist,
          top: prev.top + 0.7,
          bottom: 0,
          w,
          d,
          rotY
        };
        const objY = Math.max(0, placed.top - topOff);
        placed.top = objY + topOff;
        placed.bottom = objY;
        placedA = tryA;
        placedLanding = { x: placed.x, z: placed.z };
      }
      a = placedA;
      const objY = Math.max(0, placed.top - topOff);
      const color = spec.kind === "box" || spec.kind === "cylinder" || spec.kind === "plate" ? BOX_COLORS[Math.floor(rand() * BOX_COLORS.length)] : spec.color;
      const layers = spec.layers;
      if (isCassette && layers) {
        for (let layer = 0;layer < layers; layer++) {
          add({
            kind: "diceCassette8",
            name: `フレームカセット（${stepIndex}段目）`,
            x: r3(placed.x),
            z: r3(placed.z),
            y: r3(objY + layer * 0.26),
            w,
            d,
            h,
            rotY: r3(placed.rotY + (layer % 2 === 0 ? 0 : 6)),
            color: spec.color,
            locked: true
          });
        }
      } else {
        add({
          kind: spec.kind,
          name: `${spec.label}（${stepIndex}段目）`,
          x: r3(placed.x),
          z: r3(placed.z),
          y: r3(objY),
          w: r3(w),
          d: r3(d),
          h: r3(h),
          rotY: r3(placed.rotY + (spec.kind === "steelWagon" || spec.kind === "toolWagon" ? rand() > 0.5 ? 180 : 0 : 0)),
          color,
          locked: true
        });
      }
      if (objY > 1.2 && (spec.kind === "plate" || spec.kind === "dolly" || spec.kind === "box" || spec.kind === "kachakaShelf3" || spec.kind === "kachakaShelf2" || isCassette) && rand() < 0.55) {
        const colLen = 0.9 + rand() * 2.4;
        const back = extentAlong(placed, a) * (0.35 + rand() * 0.4);
        const colX = placed.x - Math.cos(a) * back;
        const colZ = placed.z - Math.sin(a) * back;
        const colW = 0.26 + rand() * 0.2;
        const colD = 0.26 + rand() * 0.2;
        const colBottom = Math.max(0, objY - colLen);
        const colF = {
          x: colX,
          z: colZ,
          top: objY,
          bottom: colBottom,
          w: colW,
          d: colD,
          rotY: placed.rotY
        };
        if (tryTransition(placed, toCol(colF))) {
          add({
            kind: "box",
            name: "支柱",
            x: r3(colX),
            z: r3(colZ),
            y: r3(colBottom),
            w: r3(colW),
            d: r3(colD),
            h: r3(Math.min(colLen, objY)),
            rotY: r3(placed.rotY),
            color: "#5d6a76",
            locked: true
          });
        }
      }
      footholds.push(placed);
      if (isRest)
        restStops.push({ ...placed, index: stepIndex });
      if (placedLanding)
        entry = placedLanding;
      prev = placed;
      if (placed.top <= 10.6) {
        const stepDist = placedDist;
        a = angleWrap(a + stepDist / 3.15);
        segmentLeft = 2;
      } else {
        segmentLeft -= 1;
        if (segmentLeft <= 0) {
          const turn = (rand() > 0.5 ? 1 : -1) * (rand() < 0.05 + 0.13 * diff ? 2.3 + rand() * 0.7 : 0.5 + 0.45 * diff + rand() * (1.15 + 0.85 * diff));
          a = angleWrap(a + turn);
          segmentLeft = 2 + Math.floor(rand() * (4 - 1.6 * diff));
        } else {
          a = angleWrap(a + (rand() * 0.36 - 0.18) * (1 + diff));
        }
      }
    }
    const goalTop = prev.top + 0.7;
    let goalX = prev.x + Math.cos(a) * 2;
    let goalZ = prev.z + Math.sin(a) * 2;
    let goalRotY = -a * 180 / Math.PI;
    for (let k = 0;k < 36; k++) {
      const tryA = a + (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * 0.35;
      const rotY = -tryA * 180 / Math.PI;
      const dist = extentAlong(prev, tryA) + 0.25 + extentAlong({ w: 2.2, d: 1.4, rotY }, tryA);
      const cand = {
        x: prev.x + Math.cos(tryA) * dist,
        z: prev.z + Math.sin(tryA) * dist,
        top: goalTop,
        bottom: goalTop - 1.5,
        w: 2.2,
        d: 1.4,
        rotY
      };
      if (Math.abs(cand.x) > 8.6 || Math.abs(cand.z) > 8.6)
        continue;
      if (!clearOfRoute(cand))
        continue;
      if (!tryTransition(cand))
        continue;
      goalX = cand.x;
      goalZ = cand.z;
      goalRotY = rotY;
      a = tryA;
      break;
    }
    add({
      kind: "machine",
      name: "頂上の工作機械",
      x: r3(goalX),
      z: r3(goalZ),
      y: r3(goalTop - 1.5),
      w: 2.2,
      d: 1.4,
      h: 1.5,
      rotY: r3(goalRotY),
      color: "#d9a441",
      locked: true
    });
    add({
      kind: "patlitePole",
      name: "頂上のパトライト",
      x: r3(goalX + Math.cos(a + Math.PI / 2) * 0.85),
      z: r3(goalZ + Math.sin(a + Math.PI / 2) * 0.85),
      y: r3(goalTop),
      w: 0.09,
      d: 0.09,
      h: 0.5,
      rotY: 0,
      color: "#3a3f45",
      locked: true
    });
    footholds.push({ x: goalX, z: goalZ, top: goalTop, bottom: goalTop - 1.5, w: 2.2, d: 1.4, rotY: goalRotY });
    let contTop = goalTop;
    let contX = goalX;
    let contZ = goalZ;
    let contA = a;
    for (let i = 0;i < 6; i++) {
      contTop += 1.55 + rand() * 0.3;
      contA = angleWrap(contA + (rand() > 0.5 ? 1 : -1) * (0.5 + rand() * 1.2));
      const spec = STEP_SPECS[Math.floor(rand() * STEP_SPECS.length)];
      contX += Math.cos(contA) * 1.7;
      contZ += Math.sin(contA) * 1.7;
      add({
        kind: spec.kind,
        name: `${spec.label}（まだ上）`,
        x: r3(contX),
        z: r3(contZ),
        y: r3(contTop - spec.top),
        w: spec.w,
        d: spec.d,
        h: spec.h,
        rotY: r3(rand() * 180 - 90),
        color: spec.color,
        locked: true
      });
    }
    const decoKinds = [
      { kind: "patlitePole", label: "パトライト（ポール自立型）", w: 0.09, d: 0.09, h: 0.5, color: "#3a3f45" },
      { kind: "laptop", label: "ノートパソコン", w: 0.35, d: 0.24, h: 0.24, color: "#9aa3ab" },
      { kind: "display", label: "PCディスプレイ（キーボード付）", w: 0.55, d: 0.45, h: 0.45, color: "#3c434a" },
      { kind: "diceCassetteFull8", label: "フレームカセット（フレーム入り）", w: 0.286, d: 0.276, h: 0.1888, color: "#26282c" },
      { kind: "officeChair", label: "オフィスチェア（キャスター付き）", w: 0.62, d: 0.62, h: 0.95, color: "#2e3a47" },
      { kind: "binderA4", label: "A4ファイル", w: 0.08, d: 0.32, h: 0.3, color: "#3e7cb1" }
    ];
    restStops.forEach((rest, ri) => {
      const side = rand() > 0.5 ? 1 : -1;
      const rot = rest.rotY * Math.PI / 180;
      const sx = Math.sin(rot) * side;
      const sz = Math.cos(rot) * side;
      const dx = rest.x + sx * (rest.d / 2 + 0.88);
      const dz = rest.z + sz * (rest.d / 2 + 0.88);
      const nearRoute = footholds.some((f) => !(Math.abs(f.x - rest.x) < 0.000001 && Math.abs(f.z - rest.z) < 0.000001) && Math.abs(f.top - rest.top) < 2.05 && Math.hypot(f.x - dx, f.z - dz) < 1.55);
      if (nearRoute || Math.abs(dx) > 9 || Math.abs(dz) > 9)
        return;
      add({
        kind: "plate",
        name: "飾り棚",
        x: r3(dx),
        z: r3(dz),
        y: r3(rest.top - 0.17),
        w: 0.55,
        d: 0.55,
        h: 0.07,
        rotY: r3(rest.rotY),
        color: "#c8ccd2",
        locked: true
      });
      const deco = decoKinds[ri % decoKinds.length];
      add({
        kind: deco.kind,
        name: deco.label,
        x: r3(dx),
        z: r3(dz),
        y: r3(rest.top - 0.1),
        w: deco.w,
        d: deco.d,
        h: deco.h,
        rotY: r3(rest.rotY + 180),
        color: deco.color,
        locked: true
      });
    });
    const stackSpecs = [
      { kind: "machine", label: "工作機械", w: 2.4, d: 1.7, h: 2.4, color: "#4a7fb5" },
      { kind: "tank", label: "タンク・ドラム缶", w: 2, d: 2, h: 2.6, color: "#3e7cb1" },
      { kind: "shelf", label: "棚・ラック", w: 2.1, d: 1, h: 2.5, color: "#7d8590" },
      { kind: "box", label: "直方体", w: 1.9, d: 1.9, h: 2.2, color: "#8a97a5" },
      { kind: "conveyor", label: "コンベア", w: 2.6, d: 1.1, h: 2.3, color: "#607d8b" },
      { kind: "wireRack", label: "メタルラック（ワイヤー）", w: 2.1, d: 1, h: 2.5, color: "#d4d8dc" },
      { kind: "cylinder", label: "円柱", w: 1.8, d: 1.8, h: 2.4, color: "#4f9da6" }
    ];
    for (let sIdx = 0;sIdx < 9; sIdx++) {
      let sx = 0;
      let sz = 0;
      let ok = false;
      for (let attempt = 0;attempt < 40 && !ok; attempt++) {
        const ang = rand() * Math.PI * 2;
        const rad = 3.5 + rand() * 5.5;
        sx = Math.cos(ang) * rad;
        sz = Math.sin(ang) * rad;
        ok = Math.abs(sx) < 9.2 && Math.abs(sz) < 9.2 && Math.hypot(sx - startX, sz - startZ) > 2.6 && footholds.every((f) => Math.hypot(f.x - sx, f.z - sz) > 2.55);
      }
      if (!ok)
        continue;
      const targetH = 5 + rand() * 24;
      let y = 0;
      let rotY = rand() * 180 - 90;
      while (y < targetH) {
        const spec = stackSpecs[Math.floor(rand() * stackSpecs.length)];
        const shrink = Math.max(0.55, 1 - y / (targetH * 2.2));
        add({
          kind: spec.kind,
          name: `${spec.label}（積み上げ）`,
          x: r3(sx + (rand() * 0.3 - 0.15)),
          z: r3(sz + (rand() * 0.3 - 0.15)),
          y: r3(y),
          w: r3(spec.w * shrink),
          d: r3(spec.d * shrink),
          h: spec.h,
          rotY: r3(rotY),
          color: spec.color,
          locked: true
        });
        y += spec.h;
        rotY += (rand() > 0.5 ? 1 : -1) * (12 + rand() * 40);
      }
    }
    restStops.forEach((rest, ri) => {
      if (ri % 2 !== 0)
        return;
      const ang = rand() * Math.PI * 2;
      const px = rest.x + Math.cos(ang) * 1.75;
      const pz = rest.z + Math.sin(ang) * 1.75;
      if (Math.abs(px) > 9.4 || Math.abs(pz) > 9.4)
        return;
      if (footholds.some((f) => Math.hypot(f.x - px, f.z - pz) < 1.55))
        return;
      const len = rest.top + 2 + rand() * 5;
      add({
        kind: "frame4080",
        name: "フレーム 4080（柱）",
        x: r3(px),
        z: r3(pz),
        y: r3(len / 2 - 0.02),
        w: r3(len),
        d: 0.08,
        h: 0.04,
        rotY: r3(rand() * 180 - 90),
        ry: 90,
        color: "#c7ccd1",
        locked: true
      });
    });
    for (let gx = -3;gx <= 3; gx++) {
      for (let gz = -3;gz <= 3; gz++) {
        if (rand() < 0.62)
          continue;
        const x = gx * 1.8 + (rand() * 0.5 - 0.25);
        const z = gz * 1.8 + (rand() * 0.5 - 0.25);
        if (Math.hypot(x - startX, z - startZ) < 1.6)
          continue;
        add({
          kind: "grating",
          name: "グレーチング板（丸穴・600mm角）",
          x: r3(x),
          z: r3(z),
          y: 0,
          w: 0.6,
          d: 0.6,
          h: 0.03,
          rotY: r3(rand() * 90 - 45),
          color: "#989e8e",
          locked: true
        });
      }
    }
    const groundDeco = [
      { kind: "handCart", name: "ハンドル付き台車", x: startX - 1.8, z: startZ - 1.6, y: 0, w: 0.72, d: 0.48, h: 0.85, rotY: 30, color: "#4a7fb5", locked: true },
      { kind: "officeChair", name: "オフィスチェア（キャスター付き）", x: startX - 1.4, z: startZ + 1.9, y: 0, w: 0.62, d: 0.62, h: 0.95, rotY: -120, color: "#2e3a47", locked: true },
      { kind: "kachakaShelf3", name: "カチャカ シェルフ（3段）", x: 7.6, z: -6.8, y: 0, w: 0.488, d: 0.328, h: 0.717, rotY: 160, color: "#33383f", locked: true },
      { kind: "diceCassette8", name: "フレームカセット 8インチ", x: -7.8, z: -5.4, y: 0, w: 0.286, d: 0.276, h: 0.1888, rotY: 15, color: "#26282c", locked: true },
      { kind: "diceCassetteFull8", name: "フレームカセット（フレーム入り）", x: -7.8, z: -5.4, y: 0.1888, w: 0.286, d: 0.276, h: 0.1888, rotY: -8, color: "#26282c", locked: true },
      { kind: "patlitePole", name: "パトライト（ポール自立型）", x: startX + 0.4, z: startZ + 1.5, y: 0, w: 0.09, d: 0.09, h: 0.5, rotY: 0, color: "#3a3f45", locked: true }
    ];
    for (const o of groundDeco)
      add(o);
    add({
      kind: "workerOp",
      name: "作業者（反射ベスト・171cm）",
      x: startX,
      z: startZ,
      y: 0,
      w: 0.45,
      d: 0.45,
      h: 1.71,
      rotY: r3(Math.atan2(Math.cos(startA), Math.sin(startA)) * 180 / Math.PI),
      color: "#3a883a"
    });
    annotations.push({
      id: "ou-note-start",
      text: "ONLY UP! 歩くモードでジャンプ（よじ登り）して登ろう。落ちたら最初から…",
      point: [startX, 2.3, startZ + 0.9]
    });
    for (let mark = 10;mark <= 70; mark += 10) {
      const f = footholds.find((s) => s.top >= mark) ?? footholds[footholds.length - 1];
      const out = Math.atan2(f.z, f.x);
      annotations.push({
        id: `ou-note-${mark}m`,
        text: `${mark}m`,
        point: [
          r3(f.x + Math.cos(out) * 1.7),
          r3(f.top + 1.4),
          r3(f.z + Math.sin(out) * 1.7)
        ]
      });
    }
    annotations.push({
      id: "ou-note-goal",
      text: `頂上！約${Math.round(goalTop)}m。…の先にもまだ続いている`,
      point: [r3(goalX), r3(goalTop + 2.2), r3(goalZ)]
    });
    return {
      name: "ONLY UP!",
      room: { w: 22, d: 22 },
      floorType: "factory",
      snap: 0,
      objects,
      annotations
    };
  }

  window.__SYNC_BUILD_ONLY_UP_SCENE__ = buildOnlyUpScene;
})();
