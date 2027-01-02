// Arenas for Strike Zone — five selectable battlegrounds, all fully procedural.
import * as THREE from 'three';
import {
  groundTexture, snowTexture, grassTexture, asphaltTexture, concreteFloorTexture,
  plasterTexture, logTexture, panelTexture, brickTexture, facadeTexture, neonTexture,
  crateTexture, concreteTexture, metalTexture, skyTexture, bannerTexture,
} from './textures';

export const ARENA_HALF = 22;

// Metadata shown in the map picker (also used as the source of truth for ids).
export const MAPS = [
  {
    id: 'dust', name: 'Dust Compound', tag: 'Desert · Open lanes',
    desc: 'Sun-baked courtyard with a bunker and stacked cover.',
    swatch: ['#d9b27d', '#b98a55', '#7a3b26'],
  },
  {
    id: 'warehouse', name: 'Iron Warehouse', tag: 'Industrial · Tight angles',
    desc: 'A freight bay packed with shipping containers.',
    swatch: ['#6d7681', '#2f5d8a', '#e0a13c'],
  },
  {
    id: 'frost', name: 'Frost Outpost', tag: 'Snow · Long sightlines',
    desc: 'A frozen timber outpost among the pines.',
    swatch: ['#dfe8f0', '#9cc4dd', '#3f5c6e'],
  },
  {
    id: 'midnight', name: 'Midnight District', tag: 'Urban night · Close quarters',
    desc: 'Neon-lit alleys and backstreet cover after dark.',
    swatch: ['#121828', '#ff4fa3', '#27d3f5'],
  },
  {
    id: 'jungle', name: 'Jungle Ruins', tag: 'Rainforest · Stone temple',
    desc: 'Overgrown ruins swallowed by the rainforest canopy.',
    swatch: ['#3f5a34', '#7a8468', '#c9b36b'],
  },
];

const BUILDERS = {
  dust: buildDust,
  warehouse: buildWarehouse,
  frost: buildFrost,
  midnight: buildMidnight,
  jungle: buildJungle,
};

const BASE_SPAWNS = [
  [-17, 19], [17, 19], [-17, -18], [17, -18], [0, -18], [-11, -18], [11, -18],
  [-19, 2], [19, 2], [0, -10], [-15, 9], [15, 9], [3, -8], [-3, 6], [16, 0], [-16, 0],
  [-12, 12], [12, 12], [-13, -12], [13, -12], [-9, 19], [9, 19], [0, 8], [8, -13],
  [-8, -13], [18, -9], [-18, -9], [6, 19], [-6, 19],
];

export function buildWorld(scene, { mapId = 'dust', shadows = 2048 } = {}) {
  const def = MAPS.find((m) => m.id === mapId) || MAPS[0];
  const build = BUILDERS[def.id] || BUILDERS.dust;

  const root = new THREE.Group();
  root.name = `strike-world-${def.id}`;
  scene.add(root);

  const colliders = [];
  const textures = [];
  const disposables = [];
  const track = (t) => { textures.push(t); return t; };
  const keep = (d) => { disposables.push(d); return d; };
  const std = (o) => keep(new THREE.MeshStandardMaterial(o));
  const basic = (o) => keep(new THREE.MeshBasicMaterial(o));
  const addMesh = (m) => { root.add(m); return m; };
  const boxGeo = keep(new THREE.BoxGeometry(1, 1, 1));
  const H = ARENA_HALF;

  function addBox(x, z, w, d, h, material, opts = {}) {
    const {
      collide = true, y = 0, type = 'wall', castShadow = true, receiveShadow = true, ry = 0,
    } = opts;
    const mesh = new THREE.Mesh(boxGeo, material);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y + h / 2, z);
    if (ry) mesh.rotation.y = ry;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    addMesh(mesh);
    if (collide) {
      // Rotated boxes are only used as decoration; colliders are axis-aligned.
      colliders.push({
        minX: x - w / 2, maxX: x + w / 2,
        minZ: z - d / 2, maxZ: z + d / 2,
        minY: y, maxY: y + h, type,
      });
    }
    return mesh;
  }

  function addCyl(x, z, rTop, rBot, h, material, opts = {}) {
    const { y = 0, collide = true, type = 'prop', seg = 12, castShadow = true, ry = 0, tilt = 0 } = opts;
    const geo = keep(new THREE.CylinderGeometry(rTop, rBot, h, seg));
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y + h / 2, z);
    if (ry) mesh.rotation.y = ry;
    if (tilt) mesh.rotation.z = tilt;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    addMesh(mesh);
    if (collide) {
      const r = Math.max(rTop, rBot);
      colliders.push({
        minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r,
        minY: y, maxY: y + h, type,
      });
    }
    return mesh;
  }

  function addSphere(x, y, z, r, material, opts = {}) {
    const { sx = 1, sy = 1, sz = 1, castShadow = true } = opts;
    const geo = keep(new THREE.SphereGeometry(r, 10, 8));
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = false;
    addMesh(mesh);
    return mesh;
  }

  function addBanner(text, sub, y, opts = {}) {
    const tex = track(bannerTexture(text, sub, opts));
    const mat = std({ map: tex, roughness: 0.9 });
    const mesh = addMesh(new THREE.Mesh(keep(new THREE.PlaneGeometry(8.4, 2.6)), mat));
    mesh.position.set(0, y, -H + 0.06);
    return mesh;
  }

  function addFloor(tex, opts = {}) {
    const { roughness = 1, metalness = 0, color = 0xffffff, y = 0 } = opts;
    const mat = std({ map: tex, roughness, metalness, color });
    const mesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(96, 96)), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = y;
    mesh.receiveShadow = true;
    addMesh(mesh);
    return mesh;
  }

  function addBarrel(x, z, barrelMat, bandMat, r = 0.42, h = 1.15) {
    addCyl(x, z, r, r, h, barrelMat, { type: 'barrel', seg: 14, collide: false });
    for (const t of [0.25, 0.92]) {
      const band = addCyl(x, z, r + 0.02, r + 0.02, 0.08, bandMat, { y: t - 0.04, collide: false, seg: 14, castShadow: false });
      band.receiveShadow = false;
    }
    colliders.push({
      minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r,
      minY: 0, maxY: h, type: 'barrel',
    });
  }

  function addPine(x, z, scale, mats) {
    const s = scale;
    addCyl(x, z, 0.2 * s, 0.28 * s, 2.2 * s, mats.bark, { type: 'tree', seg: 8 });
    const tiers = [
      [2.3, 1.55, 1.35], [1.85, 1.15, 2.05], [1.35, 0.75, 2.75], [0.85, 0.4, 3.35],
    ];
    for (let i = 0; i < tiers.length; i++) {
      const [rad, h, base] = tiers[i];
      const cone = addCyl(x, z, 0.02, rad * s, h * s, mats.leaf, { y: base * s, collide: false, seg: 9 });
      cone.castShadow = true;
      if (mats.snow && i >= 1) {
        const cap = addCyl(x, z, 0.02, rad * s * 0.72, h * s * 0.45, mats.snow, { y: (base + h * 0.55) * s, collide: false, seg: 9, castShadow: false });
        cap.receiveShadow = false;
      }
    }
  }

  function addJungleTree(x, z, scale, mats) {
    const s = scale;
    addCyl(x, z, 0.26 * s, 0.4 * s, 3.2 * s, mats.bark, { type: 'tree', seg: 9 });
    const blobs = [
      [0, 3.7, 0, 1.6], [1.1, 3.3, 0.5, 1.15], [-1.0, 3.4, -0.4, 1.2],
      [0.3, 4.4, -0.7, 1.05], [-0.5, 4.2, 0.9, 1.0], [0.9, 2.9, -0.9, 0.95],
    ];
    for (let i = 0; i < blobs.length; i++) {
      const [bx, by, bz, br] = blobs[i];
      const m = i % 3 === 0 ? mats.leaf2 : i % 3 === 1 ? mats.leaf : mats.leaf3;
      addSphere(x + bx * s, by * s, z + bz * s, br * s, m, { sy: 0.78, castShadow: true });
    }
  }

  function makeParticles(cfg) {
    const {
      count, color, size, opacity, mode = 'dust',
      areaX = 21, areaZ = 21, yMin = 0.2, yMax = 5.8, additive = false,
    } = cfg;
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 2 * areaX;
      pos[i * 3 + 1] = yMin + Math.random() * (yMax - yMin);
      pos[i * 3 + 2] = (Math.random() - 0.5) * 2 * areaZ;
      seed[i * 3] = Math.random() * Math.PI * 2;
      seed[i * 3 + 1] = Math.random();
      seed[i * 3 + 2] = Math.random() * Math.PI * 2;
    }
    const geo = keep(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = keep(new THREE.PointsMaterial({
      color, size, transparent: true, opacity, depthWrite: false, sizeAttenuation: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    }));
    const points = addMesh(new THREE.Points(geo, mat));
    points.frustumCulled = false;

    return function updateParticles(dt, t) {
      for (let i = 0; i < count; i++) {
        const ix = i * 3;
        const s0 = seed[ix], sr = seed[ix + 1], s2 = seed[ix + 2];
        if (mode === 'snow') {
          const fall = 0.55 + sr * 0.85;
          pos[ix] += Math.sin(t * 0.6 + s0) * 0.35 * dt + 0.12 * dt;
          pos[ix + 1] -= fall * dt;
          pos[ix + 2] += Math.cos(t * 0.45 + s2) * 0.3 * dt;
          if (pos[ix + 1] < 0.05) { pos[ix + 1] = yMax; pos[ix] = (Math.random() - 0.5) * 2 * areaX; pos[ix + 2] = (Math.random() - 0.5) * 2 * areaZ; }
          if (pos[ix] > areaX) pos[ix] = -areaX;
          if (pos[ix] < -areaX) pos[ix] = areaX;
          if (pos[ix + 2] > areaZ) pos[ix + 2] = -areaZ;
          if (pos[ix + 2] < -areaZ) pos[ix + 2] = areaZ;
        } else if (mode === 'fireflies') {
          pos[ix] += Math.sin(t * 0.5 + s0) * 0.35 * dt;
          pos[ix + 1] += Math.cos(t * 0.7 + s2) * 0.22 * dt;
          pos[ix + 2] += Math.cos(t * 0.4 + s0 * 1.7) * 0.35 * dt;
          if (pos[ix + 1] < yMin) pos[ix + 1] = yMin + 0.1;
          if (pos[ix + 1] > yMax) pos[ix + 1] = yMax - 0.1;
          if (pos[ix] > areaX) pos[ix] = -areaX + 0.5;
          if (pos[ix] < -areaX) pos[ix] = areaX - 0.5;
          if (pos[ix + 2] > areaZ) pos[ix + 2] = -areaZ + 0.5;
          if (pos[ix + 2] < -areaZ) pos[ix + 2] = areaZ - 0.5;
        } else {
          // drifting motes / mist
          pos[ix] += Math.sin(t * 0.25 + s0) * 0.12 * dt + 0.06 * dt;
          pos[ix + 1] += Math.cos(t * 0.35 + s0) * 0.06 * dt;
          pos[ix + 2] += Math.cos(t * 0.2 + s0 * 1.7) * 0.1 * dt;
          if (pos[ix + 1] > yMax) pos[ix + 1] = yMin;
          if (pos[ix + 1] < yMin) pos[ix + 1] = yMin + 0.05;
          if (pos[ix] > areaX) pos[ix] = -areaX;
          if (pos[ix] < -areaX) pos[ix] = areaX;
          if (pos[ix + 2] > areaZ) pos[ix + 2] = -areaZ;
          if (pos[ix + 2] < -areaZ) pos[ix + 2] = areaZ;
        }
      }
      geo.attributes.position.needsUpdate = true;
      if (mode === 'fireflies') {
        mat.opacity = opacity * (0.78 + 0.22 * Math.sin(t * 2.1));
      }
    };
  }

  // ---------- Sky & lighting ----------
  const skyDef = def.sky;
  const skyTex = track(skyTexture(skyDef.stops, skyDef.stars || 0));
  const skyMat = basic({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false });
  const sky = addMesh(new THREE.Mesh(keep(new THREE.SphereGeometry(170, 24, 12)), skyMat));
  sky.renderOrder = -10;
  sky.frustumCulled = false;

  scene.fog = new THREE.Fog(def.fog.color, def.fog.near, def.fog.far);

  const hemi = new THREE.HemisphereLight(def.hemi.sky, def.hemi.ground, def.hemi.intensity);
  addMesh(hemi);

  const sun = new THREE.DirectionalLight(def.sun.color, def.sun.intensity);
  sun.position.set(def.sun.pos[0], def.sun.pos[1], def.sun.pos[2]);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadows, shadows);
  sun.shadow.camera.left = -34;
  sun.shadow.camera.right = 34;
  sun.shadow.camera.top = 34;
  sun.shadow.camera.bottom = -34;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 110;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  addMesh(sun);
  addMesh(sun.target);

  if (def.ambient) addMesh(new THREE.AmbientLight(def.ambient.color, def.ambient.intensity));

  // ---------- Context handed to the map builder ----------
  const ctx = {
    scene: root, half: H, def,
    addBox, addCyl, addSphere, addBanner, addFloor, addBarrel, addPine, addJungleTree,
    makeParticles, std, basic, track, keep, addMesh, colliders,
  };

  const built = build(ctx) || {};

  // ---------- Spawns & player start ----------
  function isFree(x, z, radius = 0.8) {
    for (const c of colliders) {
      if (x + radius > c.minX && x - radius < c.maxX && z + radius > c.minZ && z - radius < c.maxZ) return false;
    }
    return Math.abs(x) < H - 1 && Math.abs(z) < H - 1;
  }

  let playerStart = { x: 0, z: 18.5, yaw: 0, ...(built.playerStart || {}) };
  if (!isFree(playerStart.x, playerStart.z, 0.55)) {
    outer: for (let r = 1; r <= 8; r++) {
      for (let a = 0; a < 12; a++) {
        const nx = playerStart.x + Math.cos((a / 12) * Math.PI * 2) * r;
        const nz = playerStart.z + Math.sin((a / 12) * Math.PI * 2) * r;
        if (isFree(nx, nz, 0.6)) { playerStart = { ...playerStart, x: nx, z: nz }; break outer; }
      }
    }
  }

  const rawSpawns = [...BASE_SPAWNS, ...(built.extraSpawns || [])];
  let botSpawns = rawSpawns.filter(([x, z]) => isFree(x, z, 0.75) && Math.hypot(x - playerStart.x, z - playerStart.z) > 7);
  // Deduplicate spots that ended up too close together
  botSpawns = botSpawns.filter(([x, z], i) => botSpawns.findIndex(([px, pz]) => Math.hypot(px - x, pz - z) < 2.4) === i);
  if (botSpawns.length < 12) {
    for (let gx = -18; gx <= 18; gx += 3) {
      for (let gz = -18; gz <= 18; gz += 3) {
        if (isFree(gx, gz, 0.95) && Math.hypot(gx - playerStart.x, gz - playerStart.z) > 8
          && !botSpawns.some(([px, pz]) => Math.hypot(px - gx, pz - gz) < 2.6)) {
          botSpawns.push([gx, gz]);
        }
      }
    }
  }

  // ---------- Per-frame update ----------
  let time = 0;
  const updateParticles = built.particles || null;
  function update(dt) {
    time += dt;
    if (updateParticles) updateParticles(dt, time);
  }

  function dispose() {
    scene.remove(root);
    root.traverse((o) => {
      if (o.geometry) o.geometry.dispose?.();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) m.dispose?.();
    });
    for (const d of disposables) {
      if (d && d !== boxGeo && typeof d.dispose === 'function' && d.isMaterial !== true && !d.isTexture) d.dispose();
    }
    for (const t of textures) t.dispose?.();
  }

  return {
    colliders, playerStart, botSpawns, isFree, update, dispose,
    half: H, id: def.id, name: def.name, camLight: def.camLight || null,
  };
}

// =====================================================================
//  MAP 1 — DUST COMPOUND
// =====================================================================
function buildDust(c) {
  const { addBox, addBanner, addFloor, addBarrel, addPine: _p, std, track, half: H } = c;

  addFloor(track(groundTexture()), { roughness: 1 });
  const plasterMat = std({ map: track(plasterTexture('#cbb28b', '#8f7a58', 2, 1.5)), roughness: 0.95 });
  const plasterDarkMat = std({ map: track(plasterTexture('#b59a72', '#7d6a4b', 2, 1.5)), roughness: 0.95 });
  const crateMat = std({ map: track(crateTexture()), roughness: 0.85, metalness: 0.05 });
  const concreteMat = std({ map: track(concreteTexture()), roughness: 0.95 });
  const barrelMat = std({ map: track(metalTexture('#7a3326')), roughness: 0.65, metalness: 0.35 });
  const bandMat = std({ color: 0x2a2624, roughness: 0.5, metalness: 0.6 });

  // Perimeter walls
  const T = 1, WH = 5.5, P = H + T / 2;
  addBox(0, -P, H * 2 + T * 2, T, WH, plasterDarkMat);
  addBox(0, P, H * 2 + T * 2, T, WH, plasterDarkMat);
  addBox(-P, 0, T, H * 2 + T * 2, WH, plasterMat);
  addBox(P, 0, T, H * 2 + T * 2, WH, plasterMat);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addBox(sx * P, sz * P, 1.4, 1.4, WH + 0.8, plasterMat, { collide: false });
  }
  addBox(0, -P + 0.1, H * 2, 0.35, 0.3, plasterMat, { collide: false, y: WH - 0.3 });
  addBox(0, P - 0.1, H * 2, 0.35, 0.3, plasterMat, { collide: false, y: WH - 0.3 });
  addBanner('STRIKE ZONE', 'DUST COMPOUND · LIVE FIRE', 3.7);

  // Mid-lane cover walls
  addBox(-12, 5, 0.7, 8, 3.0, plasterMat);
  addBox(12, 5, 0.7, 8, 3.0, plasterMat);

  // Back bunker
  addBox(-8, -10.4, 0.8, 5.8, 3.2, plasterDarkMat);
  addBox(8, -10.4, 0.8, 5.8, 3.2, plasterDarkMat);
  addBox(-5.25, -13, 5.5, 0.8, 3.2, plasterDarkMat);
  addBox(5.25, -13, 5.5, 0.8, 3.2, plasterDarkMat);
  addBox(0, -13, 5.0, 0.8, 0.6, plasterDarkMat, { collide: false, y: 2.6 });

  // Low cover
  addBox(-7, 15, 4.2, 0.7, 1.05, concreteMat, { type: 'low' });
  addBox(7, 15, 4.2, 0.7, 1.05, concreteMat, { type: 'low' });
  addBox(0, 0, 2.4, 1.2, 1.1, concreteMat, { type: 'low' });

  // Crates
  const crates = [
    [-6, 10, 1.7, 1.7, 1.7], [7, 10.5, 1.7, 1.7, 1.7], [-9.5, 1.5, 1.8, 1.8, 1.8],
    [9.8, 2.2, 1.6, 1.6, 1.6], [-4.5, -4.5, 1.5, 1.5, 1.5], [5.5, -5.5, 1.6, 1.6, 1.6],
    [-16, -6, 1.8, 1.8, 1.8], [16, -6, 1.8, 1.8, 1.8], [-14, 13, 1.5, 1.5, 1.5],
    [14, 14, 1.5, 1.5, 1.5], [-5, -10, 1.5, 1.5, 1.5], [5, -10, 1.5, 1.5, 1.5],
  ];
  for (const [x, z, w, d, h] of crates) addBox(x, z, w, d, h, crateMat, { type: 'crate' });
  addBox(-6, 10, 1.35, 1.35, 2.75, crateMat, { type: 'crate', y: 1.7 });

  // Barrels
  const barrels = [[-19, 16], [19, 16], [-19, -18], [19, -18], [16, -13], [-16, 2]];
  for (const [x, z] of barrels) addBarrel(x, z, barrelMat, bandMat);

  const particles = c.makeParticles({
    count: 260, color: 0xf6e3bd, size: 0.07, opacity: 0.55, mode: 'dust', yMin: 0.2, yMax: 5.8,
  });

  return { particles };
}

// =====================================================================
//  MAP 2 — IRON WAREHOUSE
// =====================================================================
function buildWarehouse(c) {
  const { addBox, addBanner, addFloor, addBarrel, std, basic, track, addMesh, half: H } = c;

  addFloor(track(concreteFloorTexture()), { roughness: 0.88, metalness: 0.05 });

  const panelMat = std({ map: track(panelTexture('#6d7681', '#3f4750', 3, 1)), roughness: 0.62, metalness: 0.45 });
  const panelDarkMat = std({ map: track(panelTexture('#525a64', '#343b43', 3, 1)), roughness: 0.62, metalness: 0.45 });
  const beamMat = std({ map: track(metalTexture('#2c3036')), roughness: 0.5, metalness: 0.6 });
  const ceilMat = std({ color: 0x23272d, roughness: 0.92, metalness: 0.15 });
  const lightMat = basic({ color: 0xfff3d6 });
  const concreteMat = std({ map: track(concreteTexture('#7a7e84')), roughness: 0.92 });
  const crateMat = std({
    map: track(crateTexture({ base: '#7a6a4c', plankA: '#8a7957', plankB: '#6c5d42', grain: '#3c3426', frame: '#4a4030', brace: '#5a4e3a' })),
    roughness: 0.8, metalness: 0.1,
  });
  const bandMat = std({ color: 0x1f2226, roughness: 0.5, metalness: 0.6 });
  const barrelBlue = std({ map: track(metalTexture('#2f5d8a')), roughness: 0.55, metalness: 0.4 });
  const barrelGrey = std({ map: track(metalTexture('#566069')), roughness: 0.55, metalness: 0.45 });

  // Walls
  const T = 1, WH = 8.6, P = H + T / 2;
  addBox(0, -P, H * 2 + T * 2, T, WH, panelDarkMat);
  addBox(0, P, H * 2 + T * 2, T, WH, panelDarkMat);
  addBox(-P, 0, T, H * 2 + T * 2, WH, panelMat);
  addBox(P, 0, T, H * 2 + T * 2, WH, panelMat);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addBox(sx * P, sz * P, 1.4, 1.4, WH + 0.4, beamMat, { collide: false });
  }
  // Steel bands along the walls
  for (const yy of [3.0, 6.2]) {
    addBox(0, -P + 0.55, H * 2, 0.2, 0.28, beamMat, { collide: false, y: yy, castShadow: false });
    addBox(0, P - 0.55, H * 2, 0.2, 0.28, beamMat, { collide: false, y: yy, castShadow: false });
    addBox(-P + 0.55, 0, 0.2, H * 2, 0.28, beamMat, { collide: false, y: yy, castShadow: false });
    addBox(P - 0.55, 0, 0.2, H * 2, 0.28, beamMat, { collide: false, y: yy, castShadow: false });
  }
  // Ceiling + roof trusses + light strips (no collision, no shadows so the sun still casts)
  addBox(0, 0, H * 2 + 2, H * 2 + 2, 0.35, ceilMat, { collide: false, y: WH, castShadow: false, receiveShadow: false });
  for (const z of [-16, -8, 0, 8, 16]) {
    addBox(0, z, H * 2 + 1, 0.32, 0.5, beamMat, { collide: false, y: WH - 0.5, castShadow: false, receiveShadow: false });
  }
  for (const x of [-11, 0, 11]) {
    addBox(x, 0, 0.32, H * 2 + 1, 0.5, beamMat, { collide: false, y: WH - 0.5, castShadow: false, receiveShadow: false });
  }
  for (const [lx, lz, lw, ld] of [[-9, 8, 0.35, 10], [9, 8, 0.35, 10], [-9, -8, 0.35, 10], [9, -8, 0.35, 10], [0, 0, 10, 0.35], [0, 15, 10, 0.35]]) {
    addBox(lx, lz, lw, ld, 0.1, lightMat, { collide: false, y: WH - 0.95, castShadow: false, receiveShadow: false });
  }
  addBanner('IRON WAREHOUSE', 'STRIKE ZONE · FREIGHT BAY 3', 4.9, { bg: '#1b2128', accent: '#e0a13c', ink: '#eef1f4' });

  // Hanging work lights
  for (const [lx, ly, lz, col, inten] of [[-9, 7.6, 7, 0xffe2b0, 42], [9, 7.6, -7, 0xffe2b0, 42], [0, 7.6, 15, 0xd8e6ff, 26]]) {
    const pl = new THREE.PointLight(col, inten, 24, 2);
    pl.position.set(lx, ly, lz);
    addMesh(pl);
  }

  // Shipping containers
  function container(x, z, w, d, h, color, y = 0) {
    const body = std({ color, roughness: 0.68, metalness: 0.3 });
    addBox(x, z, w, d, h, body, { type: 'container', y });
    const trim = std({ color: 0x1c2026, roughness: 0.55, metalness: 0.55 });
    const alongX = w >= d;
    const long = alongX ? w : d;
    const short = alongX ? d : w;
    // corner posts
    for (const sa of [-1, 1]) for (const sb of [-1, 1]) {
      const px = alongX ? x + sa * (w / 2 - 0.06) : x + sa * (w / 2 - 0.06);
      const pz = alongX ? z + sb * (d / 2 - 0.06) : z + sb * (d / 2 - 0.06);
      addBox(px, pz, 0.14, 0.14, h + 0.06, trim, { collide: false, y: y - 0.03, castShadow: false });
    }
    // top & bottom rails
    for (const sy of [0.03, h - 0.09]) {
      if (alongX) {
        for (const sb of [-1, 1]) addBox(x, z + sb * (short / 2 - 0.04), long + 0.04, 0.12, 0.12, trim, { collide: false, y: y + sy, castShadow: false });
      } else {
        for (const sa of [-1, 1]) addBox(x + sa * (short / 2 - 0.04), z, 0.12, long + 0.04, 0.12, trim, { collide: false, y: y + sy, castShadow: false });
      }
    }
    // corrugated side ribs (subtle)
    const rib = std({ color: 0x000000, roughness: 0.9, metalness: 0.2, transparent: true, opacity: 0.18 });
    const n = Math.floor(long / 0.9);
    for (let i = 1; i < n; i++) {
      const off = -long / 2 + (long / n) * i;
      if (alongX) {
        for (const sb of [-1, 1]) addBox(x + off, z + sb * (d / 2 + 0.005), 0.07, 0.02, h - 0.24, rib, { collide: false, y: y + 0.12, castShadow: false });
      } else {
        for (const sa of [-1, 1]) addBox(x + sa * (w / 2 + 0.005), z + off, 0.02, 0.07, h - 0.24, rib, { collide: false, y: y + 0.12, castShadow: false });
      }
    }
  }
  container(-9, 5, 6.4, 2.6, 2.6, 0x2f5d8a);
  container(9.5, 4.5, 2.6, 6.4, 2.6, 0x9a4a2c);
  container(-11, -7, 6.4, 2.6, 2.6, 0x3d6a4a);
  container(12.5, -8, 2.6, 6.4, 2.6, 0xb8862c);
  container(12.5, -8, 6.4, 2.6, 2.6, 0x31577d, 2.6);
  container(0, -15.5, 7.2, 2.6, 2.6, 0x5d6670);
  container(-15, 14, 2.6, 5.2, 2.6, 0x7a3b30);

  // Concrete low barriers
  addBox(-4, 12, 3.6, 0.7, 1.05, concreteMat, { type: 'low' });
  addBox(4.5, 12, 3.6, 0.7, 1.05, concreteMat, { type: 'low' });
  addBox(0, 1, 2.6, 1.2, 1.1, concreteMat, { type: 'low' });
  addBox(-5, -1.5, 0.7, 3.2, 1.05, concreteMat, { type: 'low' });
  addBox(5.5, -9, 3.4, 0.7, 1.05, concreteMat, { type: 'low' });

  // Crates
  const crates = [
    [4, 8, 1.6, 1.6, 1.6], [-4, 8.5, 1.5, 1.5, 1.5], [-3.5, -5, 1.7, 1.7, 1.7], [4, -3, 1.6, 1.6, 1.6],
    [-17, 8, 1.7, 1.7, 1.7], [17.5, 13, 1.7, 1.7, 1.7], [-17.5, -14, 1.6, 1.6, 1.6], [5.5, -14, 1.5, 1.5, 1.5],
    [-4, 16, 1.4, 1.4, 1.4], [4.5, 16.5, 1.4, 1.4, 1.4],
  ];
  for (const [x, z, w, d, h] of crates) addBox(x, z, w, d, h, crateMat, { type: 'crate', y: 0 });
  addBox(-4, 8.5, 1.2, 1.2, 2.55, crateMat, { type: 'crate', y: 1.5 });

  // Barrels
  for (const [x, z] of [[-20, 19], [20, 19], [-20, -19], [20, -19], [-7, 2.2], [7.5, 10.5], [-13.5, -11.5], [6, -17.5]]) {
    addBarrel(x, z, (x + z) % 2 === 0 ? barrelBlue : barrelGrey, bandMat);
  }

  // Floor markings (decorative dashed lane)
  const paint = basic({ color: 0xe0a13c });
  for (let z = -19; z <= 17; z += 3) {
    addBox(-0.02, z, 0.22, 1.4, 0.02, paint, { collide: false, y: 0.012, castShadow: false, receiveShadow: false });
  }

  const particles = c.makeParticles({
    count: 150, color: 0xe6edf5, size: 0.05, opacity: 0.34, mode: 'dust', yMin: 0.4, yMax: 7.6,
  });

  return { particles, playerStart: { x: 0, z: 19.2, yaw: 0 } };
}

// =====================================================================
//  MAP 3 — FROST OUTPOST
// =====================================================================
function buildFrost(c) {
  const { addBox, addBanner, addFloor, addBarrel, addPine, addSphere, std, track, half: H } = c;

  addFloor(track(snowTexture()), { roughness: 0.92, metalness: 0.02 });

  const logMat = std({ map: track(logTexture('#6e5138', '#3e2d1e', 2, 1)), roughness: 0.88 });
  const logDarkMat = std({ map: track(logTexture('#5a4230', '#33251a', 2, 1)), roughness: 0.9 });
  const snowMat = std({ color: 0xe9f1f7, roughness: 0.95 });
  const snowLowMat = std({ color: 0xdbe6ef, roughness: 0.96 });
  const iceMat = std({ map: track(plasterTexture('#9cc4dd', '#6f97b5', 2, 1.5)), roughness: 0.32, metalness: 0.12 });
  const crateMat = std({
    map: track(crateTexture({ base: '#7b5c3c', plankA: '#8a6845', plankB: '#6a4d31', grain: '#3c2a19', frame: '#4d3722', brace: '#5a422a' })),
    roughness: 0.85,
  });
  const barrelMat = std({ map: track(metalTexture('#2f5d78')), roughness: 0.55, metalness: 0.4 });
  const bandMat = std({ color: 0x1f2a30, roughness: 0.5, metalness: 0.6 });
  const barkMat = std({ map: track(plasterTexture('#5a4534', '#3a2c20', 1, 2)), roughness: 0.95 });
  const pineMat = std({ color: 0x2c4a3c, roughness: 0.95 });
  const pineMat2 = std({ color: 0x36584a, roughness: 0.95 });
  const capMat = std({ color: 0xeef4f8, roughness: 0.95 });

  // Timber palisade walls
  const T = 1, WH = 4.4, P = H + T / 2;
  addBox(0, -P, H * 2 + T * 2, T, WH, logDarkMat);
  addBox(0, P, H * 2 + T * 2, T, WH, logDarkMat);
  addBox(-P, 0, T, H * 2 + T * 2, WH, logMat);
  addBox(P, 0, T, H * 2 + T * 2, WH, logMat);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addBox(sx * P, sz * P, 1.6, 1.6, WH + 0.9, logDarkMat, { collide: false });
    addBox(sx * P, sz * P, 1.7, 1.7, 0.3, snowMat, { collide: false, y: WH + 0.9, castShadow: false });
  }
  // Snow caps along the wall tops
  addBox(0, -P, H * 2, 1.05, 0.22, snowMat, { collide: false, y: WH, castShadow: false });
  addBox(0, P, H * 2, 1.05, 0.22, snowMat, { collide: false, y: WH, castShadow: false });
  addBox(-P, 0, 1.05, H * 2, 0.22, snowMat, { collide: false, y: WH, castShadow: false });
  addBox(P, 0, 1.05, H * 2, 0.22, snowMat, { collide: false, y: WH, castShadow: false });
  addBanner('FROST OUTPOST', 'STRIKE ZONE · SECTOR NORTH', 2.95, { bg: '#1e2a33', accent: '#9cc4dd', ink: '#f2f7fb' });

  // Log cabin (open toward the player)
  addBox(-11, -11, 0.75, 6, 3.0, logMat);
  addBox(-5, -11, 0.75, 6, 3.0, logMat);
  addBox(-8, -13.65, 6.75, 0.75, 3.0, logDarkMat);
  addBox(-8, -11.1, 7.6, 7.2, 0.32, snowMat, { collide: false, y: 3.0, castShadow: false });
  addBox(-8, -13.65, 7.0, 1.0, 0.26, snowMat, { collide: false, y: 3.32, castShadow: false });
  // Right side: ice block depot
  addBox(8.5, -8.5, 4.6, 0.9, 1.7, iceMat, { type: 'low' });
  addBox(11.5, -11.8, 2.0, 2.0, 1.9, iceMat, { type: 'crate' });
  addBox(11.5, -11.8, 1.5, 1.5, 1.3, iceMat, { type: 'crate', y: 1.9 });
  addBox(5.2, -12.6, 1.8, 1.8, 1.6, iceMat, { type: 'crate' });

  // Snow berms / low cover near spawn and mid
  addBox(-7, 13.5, 4.4, 1.1, 1.05, snowLowMat, { type: 'low' });
  addBox(7, 13.5, 4.4, 1.1, 1.05, snowLowMat, { type: 'low' });
  addBox(0, 1.5, 2.8, 1.3, 1.05, iceMat, { type: 'low' });
  addBox(-9, 3, 0.9, 3.6, 1.4, iceMat, { type: 'low' });
  addBox(9.5, 4, 0.9, 3.8, 1.4, iceMat, { type: 'low' });

  // Ice pillars
  for (const [x, z, h, w] of [[14.5, -3.5, 2.8, 1.0], [-14.5, -1.5, 2.6, 0.95], [3.5, -5.5, 2.2, 0.9], [-3.5, -8, 2.4, 0.9], [15, 6, 2.0, 1.0], [-16, 7, 2.2, 1.0]]) {
    addBox(x, z, w, w, h, iceMat, { type: 'ice' });
    addBox(x, z, w * 0.82, w * 0.82, 0.35, iceMat, { collide: false, y: h, castShadow: false });
  }

  // Crates
  const crates = [
    [-12, 9, 1.6, 1.6, 1.6], [11, 10.5, 1.7, 1.7, 1.7], [4, 6.5, 1.5, 1.5, 1.5], [-4, 5, 1.5, 1.5, 1.5],
    [-9, -4, 1.6, 1.6, 1.6], [3.5, -15.5, 1.6, 1.6, 1.6], [-3, -16, 1.5, 1.5, 1.5], [16.5, -14.5, 1.7, 1.7, 1.7],
    [-16.5, 12.5, 1.6, 1.6, 1.6], [8.5, 17, 1.5, 1.5, 1.5],
  ];
  for (const [x, z, w, d, h] of crates) addBox(x, z, w, d, h, crateMat, { type: 'crate' });
  addBox(-12, 9, 1.25, 1.25, 2.85, crateMat, { type: 'crate', y: 1.6 });
  // snow dusting on a few crates
  for (const [x, z, s, y] of [[-12, 9, 1.3, 2.85], [11, 10.5, 1.5, 1.72], [-16.5, 12.5, 1.4, 1.62]]) {
    addBox(x, z, s, s, 0.14, snowMat, { collide: false, y, castShadow: false });
  }

  // Barrels
  for (const [x, z] of [[-20, 18], [20, 18], [-20, -19], [20, -19], [17, 0], [-18, -11], [6, 15]]) {
    addBarrel(x, z, barrelMat, bandMat);
  }

  // Pines
  const pineMats = { bark: barkMat, leaf: pineMat, leaf2: pineMat2, snow: capMat };
  for (const [x, z, s] of [[-18, 15.5, 1.15], [18, 15.5, 1.05], [-19, -4, 1.2], [19, -4.5, 1.1], [-16, -17.5, 1.25], [16, -17.5, 1.1], [-2.5, 19, 0.95], [2.5, 19.5, 1.0], [-20, -14, 1.0], [20, 9, 1.0]]) {
    addPine(x, z, s, pineMats);
  }
  // Snow mounds (decorative rounded drifts)
  for (const [x, z, r] of [[-15, 12, 1.5], [15, 12.5, 1.3], [12, -16, 1.5], [-18, 3, 1.2], [18, -9.5, 1.4], [-15, -13, 1.2]]) {
    addSphere(x, 0.05, z, r, snowLowMat, { sy: 0.28, castShadow: false });
  }

  const particles = c.makeParticles({
    count: 560, color: 0xffffff, size: 0.085, opacity: 0.9, mode: 'snow', areaX: 22, areaZ: 22, yMin: 0.05, yMax: 8.5,
  });

  return { particles, playerStart: { x: 0, z: 18.6, yaw: 0 } };
}

// =====================================================================
//  MAP 4 — MIDNIGHT DISTRICT
// =====================================================================
function buildMidnight(c) {
  const { addBox, addBanner, addFloor, addBarrel, addCyl, std, basic, track, keep, addMesh, half: H } = c;

  addFloor(track(asphaltTexture()), { roughness: 0.72, metalness: 0.18 });

  const brickMat = std({ map: track(brickTexture('#3b3038', '#17161b', 3, 2)), roughness: 0.92 });
  const brickDark = std({ map: track(brickTexture('#2c2830', '#131318', 3, 2)), roughness: 0.92 });
  const concreteMat = std({ map: track(concreteTexture('#6a6e75')), roughness: 0.9 });
  const dumpsterMat = std({ map: track(metalTexture('#2f5a45')), roughness: 0.6, metalness: 0.35 });
  const darkMetal = std({ map: track(metalTexture('#23262b')), roughness: 0.5, metalness: 0.6 });
  const crateMat = std({
    map: track(crateTexture({ base: '#6d5a40', plankA: '#7d6a4c', plankB: '#5f4e37', grain: '#33291d', frame: '#3f3426', brace: '#4d3f2d' })),
    roughness: 0.85,
  });
  const barrelMat = std({ map: track(metalTexture('#7a3326')), roughness: 0.6, metalness: 0.4 });
  const bandMat = std({ color: 0x15171a, roughness: 0.5, metalness: 0.6 });
  const lampMat = basic({ color: 0xffe2a8 });

  // Perimeter
  const T = 1, WH = 8.0, P = H + T / 2;
  addBox(0, -P, H * 2 + T * 2, T, WH, brickDark);
  addBox(0, P, H * 2 + T * 2, T, WH, brickDark);
  addBox(-P, 0, T, H * 2 + T * 2, WH, brickMat);
  addBox(P, 0, T, H * 2 + T * 2, WH, brickMat);
  addBox(0, -P + 0.1, H * 2, 0.4, 0.35, concreteMat, { collide: false, y: WH - 0.35, castShadow: false });
  addBox(0, P - 0.1, H * 2, 0.4, 0.35, concreteMat, { collide: false, y: WH - 0.35, castShadow: false });
  addBox(-P + 0.1, 0, 0.4, H * 2, 0.35, concreteMat, { collide: false, y: WH - 0.35, castShadow: false });
  addBox(P - 0.1, 0, 0.4, H * 2, 0.35, concreteMat, { collide: false, y: WH - 0.35, castShadow: false });
  addBanner('MIDNIGHT DISTRICT', 'STRIKE ZONE · AFTER HOURS', 6.55, { bg: '#0d1018', accent: '#ff4fa3', ink: '#f4f6ff' });

  // Facade materials (lit windows via emissive map)
  const facadeOpts = { base: '#20232c', frame: '#0f1116', cols: 4, rows: 5, litProb: 0.4 };
  function makeFacade(opts) {
    const tex = track(facadeTexture({ ...facadeOpts, ...opts }));
    return std({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.95, roughness: 0.85, metalness: 0.05 });
  }
  const facadeA = makeFacade({ base: '#232734', cols: 4, rows: 4, litProb: 0.45, litColors: ['#ffd27a', '#ffe7b0', '#9fd8ff', '#ffb45e'] });
  const facadeB = makeFacade({ base: '#2b2430', cols: 4, rows: 5, litProb: 0.38, litColors: ['#ffb0d0', '#ffd27a', '#a8e6ff', '#ff9e6b', '#d6b3ff'] });
  const facadeC = makeFacade({ base: '#1f2630', cols: 3, rows: 4, litProb: 0.45, litColors: ['#9fd8ff', '#ffd27a', '#ffffff', '#ffc27a'] });
  const roofMat = std({ color: 0x14161c, roughness: 0.9 });

  function building(x, z, w, d, h, facade) {
    addBox(x, z, w, d, h, facade, { type: 'wall' });
    addBox(x, z, w + 0.5, d + 0.5, 0.35, roofMat, { collide: false, y: h, castShadow: false });
    // ground-floor band
    addBox(x, z, w + 0.12, d + 0.12, 0.9, concreteMat, { collide: false, y: 0, castShadow: false });
  }
  building(-12, -16, 10, 6, 6.4, facadeA);     // front face z = -13
  building(10.5, -16.5, 8.5, 5.5, 7.4, facadeB); // front face z = -13.75
  building(-17.5, 2.5, 5.5, 9, 5.6, facadeC);   // right face x = -14.75
  building(17.5, 3.5, 5.0, 9.5, 6.8, facadeA);  // left face x = 15.0
  building(0.5, -19.6, 7.5, 3.2, 4.6, facadeB); // front face z = -18
  // A low back-alley kiosk / garage
  building(-17, -14, 5.5, 5, 4.2, facadeC);     // right face x = -14.25

  // Neon signs
  function neon(text, color, x, y, z, w, h, ry, sub = '') {
    const tex = track(neonTexture(text, color, sub));
    const mat = basic({ map: tex, transparent: true, side: THREE.DoubleSide, toneMapped: false, depthWrite: false });
    const mesh = addMesh(new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), mat));
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    mesh.renderOrder = 4;
    const nx = Math.sin(ry), nz = Math.cos(ry);
    const backMat = std({ color: 0x0b0d12, roughness: 0.8 });
    addBox(x - nx * 0.04, z - nz * 0.04, Math.abs(nz) * w * 0.94 + 0.24, Math.abs(nx) * w * 0.94 + 0.24, h * 0.86, backMat, {
      collide: false, y: y - h * 0.43, castShadow: false, receiveShadow: false,
    });
    return mesh;
  }
  neon('NOODLES', '#ff4fa3', -12, 3.6, -12.94, 5.4, 2.0, 0, 'OPEN LATE');
  neon('HOTEL', '#27d3f5', 10.5, 4.5, -13.69, 5.0, 1.9, 0);
  neon('24/7', '#ffd84a', -14.69, 3.3, 2, 3.2, 1.25, Math.PI / 2);
  neon('ARCADE', '#7dff5a', 14.94, 3.5, 3.5, 3.8, 1.5, -Math.PI / 2);
  neon('OPEN', '#ff7a3c', 0.5, 3.1, -17.94, 3.6, 1.4, 0);

  // Neon + street light sources
  const lights = [
    [-11.5, 3.6, -11.6, 0xff4fa3, 28, 13],
    [10, 4.4, -12.2, 0x27d3f5, 28, 13],
    [-13.2, 3.3, 2, 0xffd84a, 18, 10],
    [13.4, 3.5, 3.5, 0x7dff5a, 16, 10],
    [0.5, 3.2, -16.6, 0xff7a3c, 18, 11],
  ];
  for (const [lx, ly, lz, col, inten, dist] of lights) {
    const pl = new THREE.PointLight(col, inten, dist, 2);
    pl.position.set(lx, ly, lz);
    addMesh(pl);
  }
  // Street lamp near spawn
  for (const [px, pz, ry] of [[-5.6, 9.5, 0], [6, -3.2, Math.PI]]) {
    addCyl(px, pz, 0.07, 0.09, 5.2, darkMetal, { type: 'prop', seg: 8 });
    addBox(px, pz + (ry === 0 ? 0.7 : -0.7), 0.1, 1.5, 0.1, darkMetal, { collide: false, y: 5.1, castShadow: false });
    addBox(px, pz + (ry === 0 ? 1.35 : -1.35), 0.35, 0.5, 0.14, lampMat, { collide: false, y: 5.02, castShadow: false, receiveShadow: false });
    const pl = new THREE.PointLight(0xffcf8a, 34, 17, 2);
    pl.position.set(px, 4.8, pz + (ry === 0 ? 1.35 : -1.35));
    addMesh(pl);
  }

  // Street cover
  addBox(-3.2, 11.5, 3.4, 0.65, 1.05, concreteMat, { type: 'low' });
  addBox(4, 12, 3.4, 0.65, 1.05, concreteMat, { type: 'low' });
  addBox(3.6, 1.5, 3.6, 0.65, 1.05, concreteMat, { type: 'low' });
  addBox(-6.5, -1.5, 0.65, 3.4, 1.05, concreteMat, { type: 'low' });
  addBox(0, -5.5, 3.2, 0.7, 1.05, concreteMat, { type: 'low' });
  addBox(-10.5, 10.5, 0.7, 3.6, 1.1, concreteMat, { type: 'low' });
  addBox(11.5, 10.5, 0.7, 3.6, 1.1, concreteMat, { type: 'low' });

  // Dumpsters
  for (const [x, z, w, d, ry] of [[-8.5, 8.5, 2.1, 1.05, 0], [9.2, -6.5, 1.05, 2.1, 0], [-12.6, 6.8, 1.05, 2.1, 0], [7.2, 16.2, 2.1, 1.05, 0]]) {
    addBox(x, z, w, d, 1.15, dumpsterMat, { type: 'low' });
    addBox(x, z, w + 0.1, d + 0.1, 0.12, darkMetal, { collide: false, y: 1.15, castShadow: false });
    // lid ridge
    if (w > d) addBox(x, z, w * 0.5, d + 0.14, 0.08, darkMetal, { collide: false, y: 1.27, castShadow: false });
    else addBox(x, z, w + 0.14, d * 0.5, 0.08, darkMetal, { collide: false, y: 1.27, castShadow: false });
    void ry;
  }

  // Crates + barrels
  for (const [x, z, s] of [[-4.5, 7, 1.5], [5, 6.5, 1.5], [-2.5, -9.5, 1.6], [6, -10.5, 1.6], [-9.5, -7.5, 1.5], [12.5, 14.5, 1.7], [-13.5, 16.5, 1.6], [16, -3.5, 1.5]]) {
    addBox(x, z, s, s, s, crateMat, { type: 'crate' });
  }
  addBox(5, 6.5, 1.2, 1.2, 2.7, crateMat, { type: 'crate', y: 1.5 });
  for (const [x, z] of [[-20, 19], [20, 19], [-20, -19], [20, -19], [18.5, 12], [-9, -10.5], [12, 8]]) {
    addBarrel(x, z, barrelMat, bandMat);
  }

  const particles = c.makeParticles({
    count: 150, color: 0xaebcff, size: 0.045, opacity: 0.3, mode: 'dust', yMin: 0.3, yMax: 7.5,
  });

  return { particles, playerStart: { x: 0, z: 19, yaw: 0 } };
}

// =====================================================================
//  MAP 5 — JUNGLE RUINS
// =====================================================================
function buildJungle(c) {
  const { addBox, addBanner, addFloor, addJungleTree, addSphere, std, track, half: H } = c;

  addFloor(track(grassTexture()), { roughness: 1 });

  const stoneMat = std({ map: track(plasterTexture('#7a8468', '#4b573f', 2, 1.5)), roughness: 0.95 });
  const stoneDark = std({ map: track(plasterTexture('#5d6852', '#37422f', 2, 1.5)), roughness: 0.95 });
  const mossMat = std({ color: 0x51663a, roughness: 1 });
  const crateMat = std({
    map: track(crateTexture({ base: '#665a3e', plankA: '#77694a', plankB: '#594e36', grain: '#2f281a', frame: '#3c3423', brace: '#4b412c' })),
    roughness: 0.88,
  });
  const barrelMat = std({ map: track(metalTexture('#45543a')), roughness: 0.6, metalness: 0.35 });
  const bandMat = std({ color: 0x1c211a, roughness: 0.5, metalness: 0.6 });
  const barkMat = std({ map: track(plasterTexture('#5a4632', '#33271b', 1, 2)), roughness: 0.95 });
  const leafA = std({ color: 0x2f6b34, roughness: 0.95 });
  const leafB = std({ color: 0x3f7d3a, roughness: 0.95 });
  const leafC = std({ color: 0x265a30, roughness: 0.95 });

  // Perimeter: mossy stone wall
  const T = 1, WH = 5.2, P = H + T / 2;
  addBox(0, -P, H * 2 + T * 2, T, WH, stoneDark);
  addBox(0, P, H * 2 + T * 2, T, WH, stoneDark);
  addBox(-P, 0, T, H * 2 + T * 2, WH, stoneMat);
  addBox(P, 0, T, H * 2 + T * 2, WH, stoneMat);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addBox(sx * P, sz * P, 1.6, 1.6, WH + 0.8, stoneDark, { collide: false });
    addBox(sx * P, sz * P, 1.75, 1.75, 0.3, mossMat, { collide: false, y: WH + 0.8, castShadow: false });
  }
  addBox(0, -P + 0.12, H * 2, 0.4, 0.32, mossMat, { collide: false, y: WH - 0.32, castShadow: false });
  addBox(0, P - 0.12, H * 2, 0.4, 0.32, mossMat, { collide: false, y: WH - 0.32, castShadow: false });
  addBox(-P + 0.12, 0, 0.4, H * 2, 0.32, mossMat, { collide: false, y: WH - 0.32, castShadow: false });
  addBox(P - 0.12, 0, 0.4, H * 2, 0.32, mossMat, { collide: false, y: WH - 0.32, castShadow: false });
  addBanner('JUNGLE RUINS', 'STRIKE ZONE · LOST TEMPLE', 4.15, { bg: '#1c2618', accent: '#c9b36b', ink: '#f2ecd2' });

  // Stepped temple (far centre)
  addBox(0, -13.5, 12.5, 7.5, 0.5, stoneMat, { type: 'temple' });
  addBox(0, -13.5, 9.6, 5.6, 0.5, stoneMat, { type: 'temple', y: 0.5 });
  addBox(0, -13.5, 6.8, 3.8, 0.5, stoneDark, { type: 'temple', y: 1.0 });
  // altar / shrine
  addBox(0, -14, 2.6, 1.8, 1.9, stoneDark, { type: 'temple', y: 1.5 });
  addBox(0, -14, 3.0, 2.2, 0.25, mossMat, { collide: false, y: 3.4, castShadow: false });
  // temple columns
  for (const [x, z] of [[-4.4, -11.6], [4.4, -11.6], [-6.9, -11.4], [6.9, -11.4]]) {
    addBox(x, z, 0.85, 0.85, 3.6, stoneMat, { type: 'pillar' });
    addBox(x, z, 1.05, 1.05, 0.28, stoneDark, { collide: false, y: 3.6 });
    addBox(x, z, 1.1, 1.1, 0.18, mossMat, { collide: false, y: 3.88, castShadow: false });
  }
  // fallen lintel across two columns
  addBox(0, -11.6, 9.7, 0.75, 0.5, stoneDark, { collide: false, y: 3.9, castShadow: true });

  // Ruined pillars around the courtyard
  for (const [x, z, h] of [[-13.5, 6.5, 3.4], [13.5, 6.5, 3.4], [-13.5, -5.5, 2.0], [13.5, -5.5, 3.2], [-18, 12, 2.6], [18, 12, 1.8]]) {
    addBox(x, z, 0.9, 0.9, h, stoneMat, { type: 'pillar' });
    addBox(x, z, 1.1, 1.1, 0.22, mossMat, { collide: false, y: h, castShadow: false });
  }

  // Fallen blocks / low cover
  addBox(-7, 12.5, 3.6, 0.9, 1.1, stoneMat, { type: 'low' });
  addBox(7, 12.5, 3.6, 0.9, 1.1, stoneMat, { type: 'low' });
  addBox(0, 2.5, 2.8, 1.25, 1.1, stoneDark, { type: 'low' });
  addBox(-7.5, 0.5, 0.9, 3.4, 1.25, stoneMat, { type: 'low' });
  addBox(7.5, -0.5, 0.9, 3.4, 1.25, stoneMat, { type: 'low' });
  addBox(0, -6.5, 3.0, 0.9, 1.05, stoneDark, { type: 'low' });
  addBox(-17, 3.5, 2.2, 2.2, 1.2, stoneMat, { type: 'low' });
  addBox(17, -12, 2.4, 1.6, 1.3, stoneDark, { type: 'low' });

  // Crates
  for (const [x, z, s] of [[-10.5, 15.5, 1.5], [10.5, 15.5, 1.5], [-3.5, -10, 1.5], [3.8, -9.8, 1.4], [-17, 17.5, 1.6], [17, 17.5, 1.6], [-19.5, -15, 1.6], [19.5, -15.5, 1.6], [16, 2.5, 1.5], [-16, -9.5, 1.5]]) {
    addBox(x, z, s, s, s, crateMat, { type: 'crate' });
  }
  addBox(-10.5, 15.5, 1.2, 1.2, 2.65, crateMat, { type: 'crate', y: 1.5 });

  // Barrels
  for (const [x, z] of [[-20.5, 19.5], [20.5, 19.5], [-20.5, -19.5], [20.5, -19.5], [-10, 5], [10, 9]]) {
    addBox(x, z, 0.84, 0.84, 1.15, barrelMat, { type: 'barrel' });
    addBox(x, z, 0.88, 0.88, 0.08, bandMat, { collide: false, y: 0.25, castShadow: false });
    addBox(x, z, 0.88, 0.88, 0.08, bandMat, { collide: false, y: 0.9, castShadow: false });
  }

  // Trees
  const treeMats = { bark: barkMat, leaf: leafA, leaf2: leafB, leaf3: leafC };
  for (const [x, z, s] of [[-18, 9.5, 1.05], [18, 9, 1.0], [-18, -7, 1.1], [18, -4, 1.05], [-10, -19, 1.0], [10, -19, 0.95], [-16, -16, 1.1], [16, 14.5, 1.0], [-19.5, 19, 0.95], [19.5, 19.5, 0.9]]) {
    addJungleTree(x, z, s, treeMats);
  }

  // Bushes / ferns (no collision)
  for (const [x, z, r] of [[-9, 9, 0.8], [9, 8, 0.7], [-15, 1, 0.75], [15, -1, 0.7], [4, 14, 0.6], [-4, -3.5, 0.65], [11, -10, 0.7], [-12, -13, 0.75]]) {
    addSphere(x, r * 0.45, z, r, mossMat, { sy: 0.7, sz: 0.9 });
  }

  const particles = c.makeParticles({
    count: 110, color: 0xd9ff7a, size: 0.07, opacity: 0.9, mode: 'fireflies', additive: true,
    areaX: 20, areaZ: 20, yMin: 0.5, yMax: 3.6,
  });

  return { particles, playerStart: { x: 0, z: 18.6, yaw: 0 } };
}

// ---- Map visual definitions (kept after builders so they read as data) ----
const VISUALS = {
  dust: {
    sky: { stops: [[0, '#3f6ea8'], [0.42, '#8fb3d4'], [0.62, '#e6cda4'], [0.78, '#d9a76e'], [1, '#b98757']] },
    fog: { color: 0xdcb98a, near: 34, far: 120 },
    hemi: { sky: 0xfff1d6, ground: 0x6b5540, intensity: 0.85 },
    sun: { color: 0xfff0d2, intensity: 2.7, pos: [24, 38, 16] },
    camLight: null,
  },
  warehouse: {
    sky: { stops: [[0, '#1a232e'], [0.5, '#3a4857'], [0.8, '#76828e'], [1, '#a3acb5']] },
    fog: { color: 0x434e59, near: 22, far: 82 },
    hemi: { sky: 0xbcd0e2, ground: 0x4b4740, intensity: 0.72 },
    sun: { color: 0xffe7c2, intensity: 2.3, pos: [12, 32, 8] },
    camLight: { color: 0xffe2b8, intensity: 5, distance: 14 },
  },
  frost: {
    sky: { stops: [[0, '#4f7bae'], [0.45, '#a3c2dc'], [0.72, '#e4edf3'], [1, '#f5f8fb']] },
    fog: { color: 0xdde7ef, near: 22, far: 88 },
    hemi: { sky: 0xe8f2ff, ground: 0x9fb2c4, intensity: 0.95 },
    sun: { color: 0xf3f7ff, intensity: 2.5, pos: [-16, 28, 12] },
    camLight: { color: 0xcfe4ff, intensity: 2.5, distance: 12 },
  },
  midnight: {
    sky: { stops: [[0, '#04060e'], [0.45, '#0c1326'], [0.75, '#1b2747'], [1, '#38334d']], stars: 80 },
    fog: { color: 0x0c1120, near: 20, far: 80 },
    hemi: { sky: 0x6f8cff, ground: 0x1a1622, intensity: 0.62 },
    sun: { color: 0x9fb8ff, intensity: 1.5, pos: [-18, 30, -8] },
    camLight: { color: 0xbfd0ff, intensity: 14, distance: 20 },
  },
  jungle: {
    sky: { stops: [[0, '#3b6d76'], [0.45, '#7ea78c'], [0.7, '#c6d7a5'], [0.88, '#e7e1b3'], [1, '#c8c08f']] },
    fog: { color: 0x9db394, near: 20, far: 78 },
    hemi: { sky: 0xdfeccb, ground: 0x39452c, intensity: 0.85 },
    sun: { color: 0xfff0c4, intensity: 2.6, pos: [18, 32, 8] },
    camLight: { color: 0xd8ffb0, intensity: 3, distance: 12 },
  },
};
for (const m of MAPS) Object.assign(m, VISUALS[m.id]);

// ---------- Shared math helpers ----------

// Ray vs axis-aligned box. Returns { t, nx, ny, nz } or null.
export function rayAABB(ox, oy, oz, dx, dy, dz, b, maxT = Infinity) {
  let tmin = 0;
  let tmax = maxT;
  let nx = 0, ny = 0, nz = 0;

  if (Math.abs(dx) < 1e-8) {
    if (ox < b.minX || ox > b.maxX) return null;
  } else {
    let t1 = (b.minX - ox) / dx;
    let t2 = (b.maxX - ox) / dx;
    let sign = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sign = 1; }
    if (t1 > tmin) { tmin = t1; nx = sign; ny = 0; nz = 0; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (Math.abs(dy) < 1e-8) {
    if (oy < b.minY || oy > b.maxY) return null;
  } else {
    let t1 = (b.minY - oy) / dy;
    let t2 = (b.maxY - oy) / dy;
    let sign = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sign = 1; }
    if (t1 > tmin) { tmin = t1; nx = 0; ny = sign; nz = 0; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (Math.abs(dz) < 1e-8) {
    if (oz < b.minZ || oz > b.maxZ) return null;
  } else {
    let t1 = (b.minZ - oz) / dz;
    let t2 = (b.maxZ - oz) / dz;
    let sign = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sign = 1; }
    if (t1 > tmin) { tmin = t1; nx = 0; ny = 0; nz = sign; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  return { t: tmin, nx, ny, nz };
}

// Ray vs sphere. Returns nearest positive t or -1.
export function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const mx = ox - cx, my = oy - cy, mz = oz - cz;
  const b = mx * dx + my * dy + mz * dz;
  const c = mx * mx + my * my + mz * mz - r * r;
  if (c > 0 && b > 0) return -1;
  const disc = b * b - c;
  if (disc < 0) return -1;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : -1;
}

// True if segment origin -> target is unobstructed by world colliders.
export function hasLineOfSight(ox, oy, oz, tx, ty, tz, colliders) {
  const dx = tx - ox, dy = ty - oy, dz = tz - oz;
  const len = Math.hypot(dx, dy, dz);
  if (len < 0.0001) return true;
  const ndx = dx / len, ndy = dy / len, ndz = dz / len;
  for (const c of colliders) {
    const hit = rayAABB(ox, oy, oz, ndx, ndy, ndz, c, len);
    if (hit) return false;
  }
  return true;
}

// Resolve a circle (x,z,r) out of all colliders that overlap its vertical range.
export function resolveCircle(x, z, r, feetY, height, colliders, stepAllow = 0.35) {
  let px = x;
  let pz = z;
  for (let pass = 0; pass < 2; pass++) {
    for (const c of colliders) {
      if (c.maxY <= feetY + stepAllow) continue;
      if (c.minY >= feetY + height) continue;
      const cx = Math.max(c.minX, Math.min(px, c.maxX));
      const cz = Math.max(c.minZ, Math.min(pz, c.maxZ));
      const dx = px - cx;
      const dz = pz - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        const push = r - d;
        px += (dx / d) * push;
        pz += (dz / d) * push;
      } else {
        const left = px - c.minX;
        const right = c.maxX - px;
        const front = pz - c.minZ;
        const back = c.maxZ - pz;
        const m = Math.min(left, right, front, back);
        if (m === left) px = c.minX - r;
        else if (m === right) px = c.maxX + r;
        else if (m === front) pz = c.minZ - r;
        else pz = c.maxZ + r;
      }
    }
  }
  return [px, pz];
}

// Highest walkable surface under the player's footprint at (x,z).
export function groundHeightAt(x, z, r, feetY, colliders) {
  let g = 0;
  for (const c of colliders) {
    if (x + r < c.minX || x - r > c.maxX || z + r < c.minZ || z - r > c.maxZ) continue;
    if (c.maxY <= feetY + 0.4 && c.maxY > g) g = c.maxY;
  }
  return g;
}
