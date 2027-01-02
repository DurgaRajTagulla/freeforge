// Strike Zone — single-player 3D FPS engine (Three.js).
// Offline arena shooter: 5 maps, 4 weapons, rebindable keys, humanoid bots.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  buildWorld, MAPS, rayAABB, raySphere, hasLineOfSight, resolveCircle, groundHeightAt,
} from './world';
import { Bot } from './bot';
import { SoundEngine } from './sfx';
import {
  muzzleTexture, decalTexture, metalTexture, faceTexture, clothTexture, smokeTexture,
} from './textures';
import { DEFAULT_KEYS } from './keys';
import {
  START_MONEY, KILL_MONEY, HEADSHOT_BONUS, MAX_NADES, SHOP_PRICES, recordRun, readCareer, rankInfo,
} from './profile';

const BASE_FOV = 78;
const SENS = 0.0022;
const EYE_STAND = 1.62;
const EYE_CROUCH = 1.08;
const PLAYER_R = 0.34;
const PLAYER_H = 1.78;
const CROUCH_H = 1.25;
const GRAVITY = 16;
const JUMP_V = 6.1;
const SWITCH_TIME = 0.5;
const BEST_KEY = 'freeforge_strike_ops_best';
const WAVE_BONUS_BASE = 50;
const WAVE_BONUS_STEP = 25;

export const WEAPON_ORDER = ['rifle', 'smg', 'shotgun', 'pistol', 'lmg', 'sniper'];
export const DEFAULT_OWNED = ['rifle', 'smg', 'pistol'];

export const WEAPONS = {
  rifle: {
    id: 'rifle', name: 'AK-47', cls: 'Assault Rifle', slot: 1, price: 0,
    mag: 30, reserve: 90, rpm: 600, auto: true,
    dmgHead: 130, dmgBody: 32, dmgLimb: 20,
    reloadTime: 2.0,
    spreadHip: 0.011, spreadAds: 0.0032,
    bloomPerShot: 0.0032, maxBloom: 0.026,
    recoilPitch: 0.013, recoilYaw: 0.006,
    adsFov: 50, range: 110, pellets: 1, sfx: 'rifle', kick: 1.0, muzzleSize: 0.34,
    vmHip: [0.24, -0.21, -0.5], vmAds: [0.0, -0.15, -0.36], vmYaw: 0.08,
    blurb: 'Hard-hitting full-auto. 30 rounds.',
  },
  smg: {
    id: 'smg', name: 'MP-5', cls: 'SMG', slot: 2, price: 0,
    mag: 30, reserve: 120, rpm: 860, auto: true,
    dmgHead: 78, dmgBody: 23, dmgLimb: 15,
    reloadTime: 1.7,
    spreadHip: 0.014, spreadAds: 0.005,
    bloomPerShot: 0.0024, maxBloom: 0.03,
    recoilPitch: 0.0075, recoilYaw: 0.0065,
    adsFov: 58, range: 80, pellets: 1, sfx: 'smg', kick: 0.6, muzzleSize: 0.26,
    vmHip: [0.23, -0.2, -0.44], vmAds: [0.0, -0.15, -0.34], vmYaw: 0.05,
    blurb: 'Fast-firing, low recoil. 30 rounds.',
  },
  shotgun: {
    id: 'shotgun', name: 'M-870', cls: 'Shotgun', slot: 3, price: 150,
    mag: 6, reserve: 24, rpm: 78, auto: false,
    dmgHead: 22, dmgBody: 16, dmgLimb: 9, pellets: 8, pelletSpread: 0.05,
    reloadTime: 2.6,
    spreadHip: 0.02, spreadAds: 0.012,
    bloomPerShot: 0, maxBloom: 0,
    recoilPitch: 0.045, recoilYaw: 0.012,
    adsFov: 64, range: 34, sfx: 'shotgun', kick: 2.1, muzzleSize: 0.48,
    vmHip: [0.25, -0.22, -0.46], vmAds: [0.0, -0.14, -0.3], vmYaw: 0.07,
    blurb: '8-pellet blast. Devastating up close.',
  },
  pistol: {
    id: 'pistol', name: 'P-9', cls: 'Pistol', slot: 4, price: 0,
    mag: 12, reserve: 48, rpm: 380, auto: false,
    dmgHead: 100, dmgBody: 28, dmgLimb: 16,
    reloadTime: 1.45,
    spreadHip: 0.007, spreadAds: 0.0024,
    bloomPerShot: 0.005, maxBloom: 0.03,
    recoilPitch: 0.019, recoilYaw: 0.004,
    adsFov: 60, range: 80, pellets: 1, sfx: 'pistol', kick: 1.25, muzzleSize: 0.24,
    vmHip: [0.24, -0.2, -0.46], vmAds: [0.0, -0.15, -0.37], vmYaw: 0.02,
    blurb: 'Accurate sidearm. 12 rounds.',
  },
  lmg: {
    id: 'lmg', name: 'M-249 SAW', cls: 'Light Machine Gun', slot: 5, price: 400,
    mag: 100, reserve: 200, rpm: 700, auto: true,
    dmgHead: 64, dmgBody: 27, dmgLimb: 18,
    reloadTime: 4.1,
    spreadHip: 0.027, spreadAds: 0.0065,
    bloomPerShot: 0.0016, maxBloom: 0.036,
    recoilPitch: 0.009, recoilYaw: 0.0075,
    adsFov: 56, range: 120, pellets: 1, sfx: 'lmg', kick: 0.85, muzzleSize: 0.42,
    vmHip: [0.25, -0.23, -0.48], vmAds: [0.0, -0.15, -0.34], vmYaw: 0.06,
    blurb: 'Belt-fed suppression. 100 rounds.',
  },
  sniper: {
    id: 'sniper', name: 'AWM', cls: 'Sniper Rifle', slot: 6, price: 450,
    mag: 5, reserve: 20, rpm: 48, auto: false, scope: true,
    dmgHead: 320, dmgBody: 110, dmgLimb: 70,
    reloadTime: 3.0,
    spreadHip: 0.04, spreadAds: 0.0006,
    bloomPerShot: 0.02, maxBloom: 0.04,
    recoilPitch: 0.055, recoilYaw: 0.008,
    adsFov: 24, range: 170, pellets: 1, sfx: 'sniper', kick: 2.4, muzzleSize: 0.46,
    vmHip: [0.25, -0.22, -0.46], vmAds: [0.0, -0.15, -0.3], vmYaw: 0.04,
    blurb: 'One-shot bolt-action with scope zoom.',
  },
};

// ---------------- Grenades ----------------
export const GRENADE_DEFS = {
  frag: {
    id: 'frag', name: 'Frag Grenade', fuse: 1.9, radius: 6.5, maxDmg: 150, minDmg: 18,
    selfRadius: 5.0, selfDmg: 70, color: 0x4d5b34, band: 0xc9b36b,
  },
  smoke: {
    id: 'smoke', name: 'Smoke Grenade', fuse: 1.25, radius: 4.6, duration: 14,
    color: 0x7d8894, band: 0x2b6f8a,
  },
};
const NADE_GRAVITY = 16;
const NADE_SPEED = 12.5;
const NADE_UP = 3.4;

// Enemy outfit palettes (shirt, pants, vest, cap/helmet accents)
export const OUTFITS = [
  { jacket: '#4c5238', pants: '#3a3d2c', vest: 0x262b22, capColor: 0x2d3226, helmet: 0x3b4132 },
  { jacket: '#6b5c46', pants: '#4a4334', vest: 0x2e2a24, capColor: 0x4c4232, helmet: 0x5b5240 },
  { jacket: '#3c4654', pants: '#2a2f38', vest: 0x1d2229, capColor: 0x252c36, helmet: 0x303b48 },
  { jacket: '#5a4038', pants: '#3d322c', vest: 0x241e1a, capColor: 0x3b2a24, helmet: 0x47332c },
  { jacket: '#4f5458', pants: '#30353a', vest: 0x22262a, capColor: 0x2b3035, helmet: 0x3a4046 },
  { jacket: '#2f3a3c', pants: '#232c2e', vest: 0x161d1f, capColor: 0x1c2426, helmet: 0x273235 },
];

// Face looks (skin / hair / beard / camo paint / eye colour)
export const FACE_LOOKS = [
  { skin: '#c59a72', hair: '#2a1c12', beard: false, eye: '#3b2a1a' },
  { skin: '#8d5f3e', hair: '#120d0a', beard: true, eye: '#2a1a10' },
  { skin: '#d7b08a', hair: '#6b4a24', beard: true, eye: '#3f6a8a' },
  { skin: '#a9754c', hair: '#1c1410', beard: false, paint: '#2f3a24', eye: '#2c2016' },
  { skin: '#e0b48f', hair: '#3a2a1c', beard: false, paint: '#3a2c22', eye: '#3a5a3a' },
  { skin: '#6f4a30', hair: '#0c0907', beard: true, eye: '#1e120c' },
  { skin: '#c0885e', hair: '#2a1c12', beard: true, paint: '#1f262c', eye: '#33241a' },
  { skin: '#f0cfae', hair: '#b8863a', beard: false, eye: '#4a7a9a' },
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class StrikeGame {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.mobile = !!opts.mobile;
    this.isTouch = !!opts.isTouch;
    this.onHud = opts.onHud || (() => {});
    this.onEvent = opts.onEvent || (() => {});
    this.onGameOver = opts.onGameOver || (() => {});
    this.sfx = new SoundEngine();

    this.phase = 'menu'; // menu | playing | paused | over
    this.time = 0;
    this.menuTime = 0;
    this.lastHudKey = '';

    this.keys = { ...DEFAULT_KEYS, ...(opts.keys || {}) };
    this.startWeapon = WEAPONS[opts.startWeapon] ? opts.startWeapon : 'rifle';

    // ---------- Renderer / scene ----------
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.mobile ? 1.25 : 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(BASE_FOV, 16 / 9, 0.05, 240);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // Small fill light that follows the camera (map-tinted) so dark maps stay readable
    this.camLight = new THREE.PointLight(0xffffff, 0, 14, 2);
    this.camLight.position.set(0, 0.15, 0.1);
    this.camera.add(this.camLight);

    this.world = buildWorld(this.scene, { mapId: opts.mapId || 'dust', shadows: this.mobile ? 1024 : 2048 });
    this._applyCamLight();

    this.muzzleTex = muzzleTexture();
    this.decalTex = decalTexture();
    this.smokeTex = smokeTexture();

    this._buildViewModels();
    this._loadWeaponModels();
    this._initSharedBotResources();
    this._initEffects();
    this._initGrenadeResources();

    this.bots = [];
    this.botSeq = 0;
    this.tracers = [];
    this.decals = [];
    this.grenades = [];
    this.smokes = [];
    this.explosions = [];

    // Economy / armory state (reset every run)
    this.money = START_MONEY;
    this.owned = this._defaultOwned();
    this.shopOpen = false;

    this.touch = { moveX: 0, moveY: 0, firing: false, ads: false, crouch: false };
    this._keys = new Set();
    this.wantJump = false;
    this.vmRecoil = 0;
    this.muzzleTimer = 0;

    this.player = this._makePlayer();
    this.stats = this._makeStats();
    this.waveState = this._idleWaveState();
    this._resetPlayer();

    this._initInput();
    this._initResize();

    this._last = performance.now();
    this._tick = this._tick.bind(this);
    this.raf = requestAnimationFrame(this._tick);
  }

  // ============================================================
  //  Setup helpers
  // ============================================================
  _makeStats() {
    return {
      score: 0, kills: 0, headshots: 0, shotsFired: 0, shotsHit: 0,
      grenadeKills: 0, earned: 0, wavesCleared: 0,
    };
  }

  _idleWaveState() {
    return {
      wave: 0, phase: 'idle', spawnQueue: 0, spawnTimer: 0, maxAlive: 5,
      targetKills: 0, killsDone: 0, timeLimit: 0, timeLeft: 0,
    };
  }

  _defaultOwned() {
    const owned = {};
    for (const id of DEFAULT_OWNED) owned[id] = true;
    return owned;
  }

  _makePlayer() {
    const ammo = {};
    for (const id of Object.keys(WEAPONS)) {
      const w = WEAPONS[id];
      ammo[id] = { mag: w.mag, reserve: w.reserve };
    }
    let weaponId = WEAPONS[this.startWeapon] ? this.startWeapon : 'rifle';
    if (this.owned && !this.owned[weaponId]) weaponId = 'rifle';
    const start = this.world.playerStart;
    return {
      x: start.x, y: 0, z: start.z, vx: 0, vy: 0, vz: 0,
      yaw: start.yaw || 0, pitch: 0,
      health: 100, maxHealth: 100,
      grounded: true, crouchT: 0, crouching: false,
      recoilPitch: 0, recoilYaw: 0, bloom: 0,
      adsInput: false, ads: 0,
      weaponId, pendingWeapon: null, switchTimer: 0,
      reloading: 0, reloadDuration: 0, fireCooldown: 0, fireHeld: false,
      ammo,
      nades: { frag: 1, smoke: 1 },
      nadeCooldown: 0,
      bobT: 0, moveSpeed: 0, sprinting: false,
      strafeTilt: 0, shake: 0, deathT: 0, eye: EYE_STAND,
    };
  }

  _resetPlayer() {
    this.player = this._makePlayer();
    this.wantJump = false;
    this.vmRecoil = 0;
    this.muzzleTimer = 0;
    this.touch.firing = false;
    this.touch.moveX = 0;
    this.touch.moveY = 0;
    this.touch.ads = false;
    this.touch.crouch = false;
    this._keys.clear();
    this._setViewModelVisible();
    for (const k in this.muzzleFlashes) this.muzzleFlashes[k].visible = false;
    this.lastHudKey = '';
  }

  _applyCamLight() {
    const cl = this.world?.camLight;
    if (cl) {
      this.camLight.color.set(cl.color ?? 0xffffff);
      this.camLight.intensity = cl.intensity ?? 0;
      this.camLight.distance = cl.distance ?? 14;
    } else {
      this.camLight.intensity = 0;
    }
  }

  _buildViewModels() {
    this.vm = {};
    this.muzzleAnchors = {};
    this.muzzleFlashes = {};

    const M = (o) => new THREE.MeshStandardMaterial(o);
    const steel = M({ map: metalTexture('#24272b'), roughness: 0.42, metalness: 0.68 });
    const gunmetal = M({ map: metalTexture('#3a3f46'), roughness: 0.38, metalness: 0.72 });
    const polymer = M({ map: metalTexture('#1b1d21'), roughness: 0.62, metalness: 0.22 });
    const wood = M({ color: 0x6b4423, roughness: 0.72, metalness: 0.04 });
    const woodDark = M({ color: 0x4e3019, roughness: 0.74, metalness: 0.04 });
    const glove = M({ color: 0x23241f, roughness: 0.9 });
    const flashMat = new THREE.MeshBasicMaterial({
      map: this.muzzleTex, transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false, depthTest: false, side: THREE.DoubleSide,
    });
    flashMat.toneMapped = false;
    this._flashMat = flashMat;
    this._vmMats = [steel, gunmetal, polymer, wood, woodDark, glove, flashMat];
    this._vmBox = new THREE.BoxGeometry(1, 1, 1);
    this._vmCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
    this._vmCyl.rotateX(Math.PI / 2); // align along Z
    this._vmFlashGeo = new THREE.PlaneGeometry(1, 1);

    const part = (group, mat, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(this._vmBox, mat);
      m.scale.set(w, h, d);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      group.add(m);
      return m;
    };
    const tube = (group, mat, r, len, x, y, z) => {
      const m = new THREE.Mesh(this._vmCyl, mat);
      m.scale.set(r * 2, r * 2, len);
      m.position.set(x, y, z);
      group.add(m);
      return m;
    };
    const finish = (id, group, mx, my, mz, flashScale) => {
      const muzzle = new THREE.Object3D();
      muzzle.position.set(mx, my, mz);
      group.add(muzzle);
      this.muzzleAnchors[id] = muzzle;
      const flash = new THREE.Mesh(this._vmFlashGeo, flashMat);
      flash.position.copy(muzzle.position);
      flash.visible = false;
      flash.renderOrder = 99;
      group.add(flash);
      this.muzzleFlashes[id] = flash;
      group.visible = false;
      this.camera.add(group);
      this.vm[id] = group;
      void flashScale;
    };

    // ---- AK-47 (rifle) ----
    {
      const g = new THREE.Group();
      part(g, steel, 0.078, 0.09, 0.46, 0, 0, -0.08);            // receiver
      part(g, steel, 0.082, 0.03, 0.46, 0, 0.055, -0.08);        // top cover
      tube(g, gunmetal, 0.017, 0.42, 0, 0.02, -0.48);            // barrel
      part(g, gunmetal, 0.055, 0.055, 0.11, 0, 0.02, -0.66);     // muzzle brake
      part(g, gunmetal, 0.07, 0.02, 0.02, 0, 0.02, -0.72);       // muzzle tip
      part(g, steel, 0.055, 0.06, 0.08, 0, 0.02, -0.52);         // gas block
      tube(g, steel, 0.012, 0.24, 0, 0.05, -0.42);               // gas tube
      part(g, wood, 0.074, 0.07, 0.22, 0, -0.005, -0.32);        // lower handguard
      part(g, wood, 0.064, 0.04, 0.2, 0, 0.04, -0.33);           // upper handguard
      part(g, wood, 0.072, 0.095, 0.28, 0, -0.04, 0.28);         // stock
      part(g, woodDark, 0.076, 0.13, 0.05, 0, -0.055, 0.43);     // butt plate
      part(g, steel, 0.055, 0.18, 0.095, 0, -0.135, -0.02, 0.28); // magazine (curved)
      part(g, steel, 0.05, 0.14, 0.085, 0, -0.19, -0.01, 0.34);  // mag lower curve
      part(g, woodDark, 0.052, 0.13, 0.065, 0, -0.105, 0.14, -0.22); // pistol grip
      part(g, steel, 0.036, 0.04, 0.07, 0, -0.04, 0.09, -0.1);   // trigger guard
      part(g, steel, 0.018, 0.07, 0.02, 0, 0.095, -0.5);         // front sight post
      part(g, steel, 0.06, 0.018, 0.02, 0, 0.095, -0.5);         // front sight wings
      part(g, steel, 0.055, 0.04, 0.085, 0, 0.075, 0.03);        // rear sight block
      part(g, steel, 0.02, 0.05, 0.08, 0.02, 0.06, 0.18);        // charging handle
      part(g, glove, 0.085, 0.075, 0.11, 0.0, -0.065, -0.28);    // support hand
      part(g, glove, 0.075, 0.09, 0.08, 0.01, -0.115, 0.14, -0.2);
      finish('rifle', g, 0, 0.02, -0.74);
    }

    // ---- MP-5 (smg) ----
    {
      const g = new THREE.Group();
      part(g, polymer, 0.074, 0.09, 0.38, 0, 0, -0.06);           // receiver
      part(g, steel, 0.078, 0.03, 0.36, 0, 0.055, -0.06);         // top rail
      part(g, steel, 0.052, 0.058, 0.16, 0, 0.005, -0.31);        // cocking tube
      tube(g, gunmetal, 0.019, 0.26, 0, 0.015, -0.5);            // barrel
      tube(g, polymer, 0.032, 0.1, 0, 0.015, -0.64);              // muzzle shroud
      part(g, polymer, 0.066, 0.074, 0.22, 0, -0.005, -0.26);     // handguard
      part(g, polymer, 0.04, 0.11, 0.055, 0, -0.09, -0.29);       // vertical foregrip
      part(g, polymer, 0.046, 0.22, 0.078, 0, -0.145, -0.02, 0.12);// magazine
      part(g, steel, 0.05, 0.015, 0.08, 0, -0.035, -0.02);        // mag well
      part(g, polymer, 0.052, 0.12, 0.065, 0, -0.1, 0.12, -0.2);  // grip
      part(g, steel, 0.036, 0.035, 0.08, 0, 0.078, 0.06);         // rear sight
      part(g, steel, 0.018, 0.06, 0.018, 0, 0.082, -0.38);        // front sight post
      part(g, steel, 0.05, 0.018, 0.018, 0, 0.082, -0.38);        // front sight hood
      part(g, steel, 0.03, 0.018, 0.28, -0.03, -0.01, 0.25);      // stock rod
      part(g, steel, 0.03, 0.018, 0.28, 0.03, -0.01, 0.25);       // stock rod
      part(g, polymer, 0.07, 0.12, 0.04, 0, -0.04, 0.4);          // butt pad
      part(g, steel, 0.012, 0.04, 0.06, -0.04, 0.02, 0.0);        // charging handle
      part(g, glove, 0.085, 0.075, 0.1, 0.0, -0.075, -0.29);      // support hand
      part(g, glove, 0.075, 0.09, 0.08, 0.01, -0.11, 0.12, -0.2);
      finish('smg', g, 0, 0.015, -0.71);
    }

    // ---- M-870 (shotgun) ----
    {
      const g = new THREE.Group();
      part(g, steel, 0.074, 0.095, 0.36, 0, 0, -0.04);            // receiver
      part(g, steel, 0.078, 0.02, 0.34, 0, 0.055, -0.04);         // top
      tube(g, gunmetal, 0.022, 0.7, 0, 0.028, -0.52);             // barrel
      tube(g, gunmetal, 0.02, 0.54, 0, -0.024, -0.45);            // mag tube
      part(g, steel, 0.04, 0.02, 0.02, 0, -0.024, -0.73);         // mag cap
      part(g, steel, 0.012, 0.03, 0.012, 0, 0.055, -0.84);        // bead sight
      part(g, wood, 0.088, 0.078, 0.24, 0, -0.03, -0.36);         // pump
      for (let i = 0; i < 5; i++) part(g, woodDark, 0.092, 0.01, 0.012, 0, -0.03, -0.43 + i * 0.035); // pump ribs
      part(g, wood, 0.072, 0.095, 0.38, 0, -0.04, 0.32);          // stock
      part(g, woodDark, 0.078, 0.14, 0.055, 0, -0.095, 0.5);      // butt pad
      part(g, woodDark, 0.054, 0.12, 0.065, 0, -0.1, 0.13, -0.22);// grip
      part(g, steel, 0.05, 0.035, 0.1, 0.02, 0.05, 0.0);          // ejection port
      part(g, steel, 0.03, 0.05, 0.04, 0, -0.07, 0.08);           // trigger guard
      part(g, glove, 0.09, 0.078, 0.13, 0.0, -0.085, -0.36);      // support hand on pump
      part(g, glove, 0.075, 0.09, 0.08, 0.01, -0.11, 0.13, -0.2);
      finish('shotgun', g, 0, 0.028, -0.88);
    }

    // ---- P-9 (pistol) ----
    {
      const g = new THREE.Group();
      part(g, gunmetal, 0.054, 0.062, 0.3, 0, 0.012, -0.13);     // slide
      part(g, gunmetal, 0.048, 0.02, 0.28, 0, -0.025, -0.12);    // frame rail
      tube(g, steel, 0.014, 0.09, 0, 0.012, -0.3);               // barrel
      part(g, polymer, 0.056, 0.16, 0.085, 0, -0.095, 0.02, 0.25);// grip
      part(g, polymer, 0.052, 0.03, 0.07, 0, -0.03, 0.08, 0.02);  // beavertail
      part(g, polymer, 0.018, 0.055, 0.055, 0, -0.075, -0.06);   // trigger guard
      part(g, steel, 0.01, 0.03, 0.01, 0, -0.065, -0.04);        // trigger
      part(g, steel, 0.018, 0.035, 0.02, 0, 0.055, -0.26);       // front sight
      part(g, steel, 0.04, 0.028, 0.03, 0, 0.052, 0.01);         // rear sight
      part(g, steel, 0.06, 0.012, 0.03, 0, 0.038, -0.04);        // ejection port edge
      part(g, gunmetal, 0.04, 0.03, 0.05, 0, -0.015, -0.25);     // slide front
      part(g, glove, 0.072, 0.08, 0.11, 0, -0.08, 0.03);         // hand
      part(g, glove, 0.068, 0.07, 0.085, -0.03, -0.09, 0.0);     // support hand
      finish('pistol', g, 0, 0.012, -0.35);
    }

    // ---- M-249 SAW (lmg) ----
    {
      const g = new THREE.Group();
      const oliv = M({ color: 0x3c452f, roughness: 0.68, metalness: 0.15 });
      this._vmMats.push(oliv);
      part(g, steel, 0.09, 0.11, 0.5, 0, 0, -0.08);                // receiver
      part(g, gunmetal, 0.05, 0.05, 0.56, 0, 0.02, -0.58);         // heavy barrel
      tube(g, gunmetal, 0.034, 0.1, 0, 0.02, -0.88);               // muzzle brake
      part(g, oliv, 0.1, 0.085, 0.24, 0, -0.01, -0.4);             // handguard
      part(g, steel, 0.03, 0.05, 0.08, 0, 0.085, -0.56);           // front sight
      tube(g, steel, 0.02, 0.3, 0, 0.06, -0.6);                    // gas tube
      part(g, oliv, 0.075, 0.09, 0.28, 0, -0.025, 0.28);           // stock
      part(g, polymer, 0.085, 0.17, 0.16, 0, -0.12, -0.04);        // ammo box
      part(g, steel, 0.09, 0.09, 0.028, 0, -0.12, 0.045);          // box lid lip
      part(g, polymer, 0.052, 0.12, 0.065, 0, -0.1, 0.14, -0.22);  // grip
      part(g, steel, 0.035, 0.03, 0.3, 0, 0.085, -0.14);           // top cover / rail
      part(g, steel, 0.16, 0.018, 0.05, 0.0, -0.055, -0.72, 0, 0, 0.5);  // bipod leg
      part(g, steel, 0.16, 0.018, 0.05, 0.0, -0.055, -0.72, 0, 0, -0.5); // bipod leg
      part(g, glove, 0.088, 0.078, 0.12, 0, -0.07, -0.4);          // support hand
      part(g, glove, 0.075, 0.09, 0.08, 0.01, -0.105, 0.14, -0.2);
      finish('lmg', g, 0, 0.02, -0.95);
    }

    // ---- AWM (sniper) ----
    {
      const g = new THREE.Group();
      const oliv = M({ color: 0x2f3a2c, roughness: 0.7, metalness: 0.12 });
      const scopeGlass = M({ color: 0x223344, roughness: 0.12, metalness: 0.85 });
      this._vmMats.push(oliv, scopeGlass);
      part(g, oliv, 0.08, 0.1, 0.46, 0, -0.015, -0.06);            // stock body
      part(g, oliv, 0.07, 0.12, 0.3, 0, -0.045, 0.28);             // butt stock
      part(g, polymer, 0.075, 0.035, 0.3, 0, 0.04, 0.29);          // cheek rest
      part(g, woodDark, 0.052, 0.11, 0.06, 0, -0.095, 0.12, -0.22);// grip
      part(g, steel, 0.055, 0.06, 0.3, 0, 0.045, -0.18);           // action
      tube(g, gunmetal, 0.024, 0.68, 0, 0.05, -0.6);               // long barrel
      tube(g, gunmetal, 0.036, 0.1, 0, 0.05, -0.96);               // muzzle brake
      tube(g, gunmetal, 0.012, 0.55, 0, 0.012, -0.55);             // barrel shroud
      part(g, oliv, 0.082, 0.075, 0.34, 0, 0.015, -0.4);           // fore-end
      part(g, oliv, 0.03, 0.03, 0.08, 0, 0.045, -0.4);             // fore-end bulge
      // scope
      tube(g, steel, 0.042, 0.42, 0, 0.14, -0.08);                 // scope tube
      tube(g, steel, 0.056, 0.1, 0, 0.14, -0.3);                   // objective bell
      tube(g, steel, 0.05, 0.08, 0, 0.14, 0.14);                   // eyepiece
      tube(g, scopeGlass, 0.047, 0.012, 0, 0.14, 0.181);           // eyepiece glass
      part(g, steel, 0.03, 0.06, 0.06, 0, 0.095, -0.2);            // front ring
      part(g, steel, 0.03, 0.06, 0.06, 0, 0.095, 0.05);            // rear ring
      part(g, steel, 0.028, 0.028, 0.03, 0, 0.185, -0.06);         // turret
      part(g, steel, 0.028, 0.028, 0.03, 0.05, 0.14, -0.06);       // side turret
      // bolt handle
      tube(g, steel, 0.012, 0.1, 0.07, 0.06, 0.03);
      part(g, steel, 0.028, 0.028, 0.05, 0.11, 0.045, 0.03);       // bolt knob
      part(g, steel, 0.018, 0.06, 0.02, 0, 0.105, -0.58);          // front sight
      part(g, glove, 0.088, 0.078, 0.12, 0, -0.02, -0.38);         // support hand
      part(g, glove, 0.075, 0.09, 0.08, 0.01, -0.105, 0.14, -0.2);
      finish('sniper', g, 0, 0.05, -1.02);
    }
  }

  _loadWeaponModels() {
    // Real CC0 gun models (Quaternius Ultimate Guns / Animated Guns packs).
    // Loaded async; procedural viewmodels remain as fallback until ready.
    const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
    const files = {
      // NOTE: GLB orientations differ by source pack; tweak rot/pos/targetLen/muzzleZ here if a model looks off.
      rifle:   { url: base + 'assets/guns/rifle.glb',   targetLen: 0.82, rot: [0, 0, 0], pos: [0.22, -0.18, -0.42], muzzleZ: -0.72 },
      smg:     { url: base + 'assets/guns/smg.glb',     targetLen: 0.58, rot: [0, Math.PI, 0], pos: [0.22, -0.18, -0.36], muzzleZ: -0.58 },
      shotgun: { url: base + 'assets/guns/shotgun.glb', targetLen: 0.92, rot: [0, 0, 0], pos: [0.24, -0.20, -0.44], muzzleZ: -0.86 },
      pistol:  { url: base + 'assets/guns/pistol.glb',  targetLen: 0.32, rot: [0, 0, 0], pos: [0.22, -0.18, -0.36], muzzleZ: -0.36 },
      lmg:     { url: base + 'assets/guns/lmg.glb',     targetLen: 0.95, rot: [0, 0, 0], pos: [0.24, -0.22, -0.44], muzzleZ: -0.92 },
      sniper:  { url: base + 'assets/guns/sniper.glb',  targetLen: 1.05, rot: [0, Math.PI, 0], pos: [0.24, -0.20, -0.42], muzzleZ: -1.00 },
    };
    const loader = new GLTFLoader();
    for (const [id, cfg] of Object.entries(files)) {
      loader.load(cfg.url, (gltf) => {
        try {
          if (this.disposed) return;
          const root = gltf.scene || gltf.scenes?.[0];
          if (!root) return;
          // normalize size/orientation
          const box = new THREE.Box3().setFromObject(root);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);
          const maxDim = Math.max(size.x, size.y, size.z, 0.001);
          const s = cfg.targetLen / maxDim;
          root.position.sub(center); // center
          root.scale.setScalar(s);

          // Auto-align longest axis to Z so barrel points forward (-Z) by default.
          const box1 = new THREE.Box3().setFromObject(root);
          const s1 = new THREE.Vector3(); box1.getSize(s1);
          if (s1.x >= s1.y && s1.x >= s1.z) root.rotation.y = -Math.PI / 2;
          else if (s1.y >= s1.x && s1.y >= s1.z) root.rotation.x = Math.PI / 2;

          // Apply manual per-model tweak (on top of auto-align)
          root.rotation.x += cfg.rot[0];
          root.rotation.y += cfg.rot[1];
          root.rotation.z += cfg.rot[2];

          const g = new THREE.Group();
          g.add(root);

          // re-center after rotation
          const box2 = new THREE.Box3().setFromObject(root);
          const c2 = new THREE.Vector3();
          box2.getCenter(c2);
          root.position.sub(c2);

          // muzzle anchor (use model bounds so tracer/flash comes from barrel end)
          const box3 = new THREE.Box3().setFromObject(root);
          const muzzleZ = Math.min(box3.min.z - 0.02, cfg.muzzleZ);
          const muzzleY = (box3.min.y + box3.max.y) * 0.5 + (box3.max.y - box3.min.y) * 0.15;
          const muzzle = new THREE.Object3D();
          muzzle.position.set(0, muzzleY, muzzleZ);
          g.add(muzzle);

          // flash
          if (this.disposed) return;
          const flash = new THREE.Mesh(this._vmFlashGeo, this._flashMat || this._vmMats[this._vmMats.length - 1]);
          flash.position.copy(muzzle.position);
          flash.visible = false;
          flash.renderOrder = 99;
          g.add(flash);

          // shadow/material tweaks
          root.traverse((obj) => {
            if (obj.isMesh) {
              obj.castShadow = false;
              obj.receiveShadow = false;
              obj.frustumCulled = false;
              if (obj.material) {
                obj.material = obj.material.clone();
                obj.material.metalness = Math.min(0.8, (obj.material.metalness ?? 0.2));
                obj.material.roughness = Math.max(0.25, (obj.material.roughness ?? 0.6));
                obj.material.needsUpdate = true;
                this._vmMats.push(obj.material);
              }
            }
          });

          g.visible = false;
          this.camera.add(g);

          // swap out procedural model
          const old = this.vm[id];
          if (old) {
            this.camera.remove(old);
          }
          this.vm[id] = g;
          this.muzzleAnchors[id] = muzzle;
          this.muzzleFlashes[id] = flash;
          // store base pos for viewmodel animation
          g.userData.basePos = cfg.pos;
          g.userData.baseRot = [0, 0, 0];
          this._setViewModelVisible();
        } catch (e) {
          console.warn('Weapon model load failed', id, e);
        }
      }, undefined, (err) => {
        console.warn('Weapon model load error', id, err);
      });
    }
  }

  _setViewModelVisible() {
    if (!this.vm) return;
    const id = this.player?.weaponId;
    const playing = this.phase === 'playing' || this.phase === 'paused';
    for (const k in this.vm) this.vm[k].visible = playing && k === id;
  }

  _initSharedBotResources() {
    const s = {};
    const geos = [];
    const G = (geo) => { geos.push(geo); return geo; };
    s.thighGeo = G(new THREE.CapsuleGeometry(0.085, 0.25, 4, 8));
    s.shinGeo = G(new THREE.CapsuleGeometry(0.068, 0.25, 4, 8));
    s.bootGeo = G(new THREE.BoxGeometry(0.125, 0.105, 0.27));
    s.bootCuffGeo = G(new THREE.CylinderGeometry(0.076, 0.082, 0.14, 9));
    s.pocketGeo = G(new THREE.BoxGeometry(0.04, 0.16, 0.14));
    s.kneePadGeo = G(new THREE.SphereGeometry(0.07, 8, 6));
    s.hipGeo = G(new THREE.BoxGeometry(0.33, 0.2, 0.215));
    s.beltGeo = G(new THREE.BoxGeometry(0.355, 0.06, 0.245));
    s.buckleGeo = G(new THREE.BoxGeometry(0.07, 0.05, 0.022));
    s.torsoGeo = G(new THREE.CapsuleGeometry(0.16, 0.28, 4, 10));
    s.vestGeo = G(new THREE.BoxGeometry(0.37, 0.33, 0.27));
    s.collarGeo = G(new THREE.CylinderGeometry(0.115, 0.135, 0.06, 10));
    s.backPlateGeo = G(new THREE.BoxGeometry(0.3, 0.3, 0.07));
    s.radioGeo = G(new THREE.BoxGeometry(0.055, 0.11, 0.04));
    s.antennaGeo = G(new THREE.CylinderGeometry(0.006, 0.006, 0.17, 5));
    s.strapGeo = G(new THREE.BoxGeometry(0.075, 0.085, 0.3));
    s.pouchGeo = G(new THREE.BoxGeometry(0.08, 0.11, 0.06));
    s.flapGeo = G(new THREE.BoxGeometry(0.086, 0.035, 0.066));
    s.neckGeo = G(new THREE.CylinderGeometry(0.06, 0.07, 0.12, 9));
    s.headGeo = G(new THREE.SphereGeometry(0.145, 20, 16));
    s.earGeo = G(new THREE.SphereGeometry(0.03, 6, 5));
    s.hairGeo = G(new THREE.SphereGeometry(0.15, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5));
    s.helmetGeo = G(new THREE.SphereGeometry(0.168, 16, 9, 0, Math.PI * 2, 0, Math.PI * 0.58));
    s.helmetRimGeo = G(new THREE.TorusGeometry(0.158, 0.017, 6, 18).rotateX(Math.PI / 2));
    s.goggleStrapGeo = G(new THREE.TorusGeometry(0.161, 0.012, 5, 18).rotateX(Math.PI / 2));
    s.goggleGeo = G(new THREE.BoxGeometry(0.2, 0.05, 0.05));
    s.chinStrapGeo = G(new THREE.BoxGeometry(0.02, 0.16, 0.02));
    s.brimGeo = G(new THREE.BoxGeometry(0.2, 0.02, 0.13));
    s.shoulderGeo = G(new THREE.SphereGeometry(0.095, 8, 7));
    s.upperArmGeo = G(new THREE.CapsuleGeometry(0.062, 0.184, 4, 8));
    s.foreArmGeo = G(new THREE.CapsuleGeometry(0.053, 0.19, 4, 8));
    s.armLen = 0.308;
    s.foreLen = 0.296;
    s.handGeo = G(new THREE.SphereGeometry(0.057, 8, 6));
    s.gunBodyGeo = G(new THREE.BoxGeometry(0.06, 0.085, 0.36));
    s.gunBarrelGeo = G(new THREE.CylinderGeometry(0.018, 0.018, 0.36, 8).rotateX(Math.PI / 2));
    s.gunStockGeo = G(new THREE.BoxGeometry(0.05, 0.1, 0.28));
    s.gunHandguardGeo = G(new THREE.BoxGeometry(0.07, 0.06, 0.2));
    s.gunMagGeo = G(new THREE.BoxGeometry(0.045, 0.17, 0.085));
    s.gunSightGeo = G(new THREE.BoxGeometry(0.022, 0.045, 0.03));
    s.flashGeo = G(new THREE.PlaneGeometry(0.55, 0.55));
    s.barBgGeo = G(new THREE.PlaneGeometry(0.66, 0.1));
    s.barFgGeo = G(new THREE.PlaneGeometry(0.62, 0.055));
    s.barFgGeo.translate(0.31, 0, 0);
    s.geos = geos;

    s.flashMat = new THREE.MeshBasicMaterial({
      map: this.muzzleTex, transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide,
    });
    s.barBgMat = new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
    s.barFgMat = new THREE.MeshBasicMaterial({ color: 0xe23c2e, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide });
    s.sharedMats = [s.flashMat, s.barBgMat, s.barFgMat];

    // Outfit textures + faces shared across bots
    const textures = [];
    s.outfits = OUTFITS.map((o) => {
      const jacketTex = clothTexture(o.jacket);
      const pantsTex = clothTexture(o.pants);
      textures.push(jacketTex, pantsTex);
      return { ...o, jacketTex, pantsTex };
    });
    s.faces = FACE_LOOKS.map((f) => {
      const tex = faceTexture(f);
      textures.push(tex);
      return { ...f, tex };
    });
    s.textures = textures;
    this.botShared = s;
  }

  _initEffects() {
    this.decalsGroup = new THREE.Group();
    this.scene.add(this.decalsGroup);
    this.decalGeo = new THREE.PlaneGeometry(0.18, 0.18);
    this.decalMat = new THREE.MeshBasicMaterial({
      map: this.decalTex, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
  }

  _initGrenadeResources() {
    this._nadeGeo = {
      core: new THREE.SphereGeometry(0.085, 10, 8),
      cap: new THREE.CylinderGeometry(0.032, 0.036, 0.07, 8),
      band: new THREE.CylinderGeometry(0.089, 0.089, 0.032, 12),
      blast: new THREE.SphereGeometry(1, 14, 10),
    };
    this._nadeMat = {
      frag: new THREE.MeshStandardMaterial({ color: GRENADE_DEFS.frag.color, roughness: 0.6, metalness: 0.3 }),
      smoke: new THREE.MeshStandardMaterial({ color: GRENADE_DEFS.smoke.color, roughness: 0.55, metalness: 0.35 }),
      bandFrag: new THREE.MeshStandardMaterial({ color: GRENADE_DEFS.frag.band, roughness: 0.5, metalness: 0.5 }),
      bandSmoke: new THREE.MeshStandardMaterial({ color: GRENADE_DEFS.smoke.band, roughness: 0.5, metalness: 0.4 }),
      cap: new THREE.MeshStandardMaterial({ color: 0x2b2e31, roughness: 0.4, metalness: 0.7 }),
    };
    // Lazy sprite material factory (one clone per puff so opacity can animate)
    this._makePuff = (color, baseOpacity) => {
      const mat = new THREE.SpriteMaterial({
        map: this.smokeTex, color, transparent: true, opacity: baseOpacity,
        depthWrite: false, fog: true,
      });
      return new THREE.Sprite(mat);
    };
  }

  _initResize() {
    this._onResize = () => {
      const w = Math.max(1, this.canvas.clientWidth || 800);
      const h = Math.max(1, this.canvas.clientHeight || 500);
      this.width = w;
      this.height = h;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    };
    this._ro = new ResizeObserver(this._onResize);
    this._ro.observe(this.canvas);
    this._onResize();
  }

  _down(action) {
    const code = this.keys[action];
    return !!code && this._keys.has(code);
  }

  _initInput() {
    this._onKeyDown = (e) => {
      const code = e.code;
      if (this.phase !== 'playing') return;
      if (this.shopOpen) return;
      const K = this.keys;
      const bound = Object.values(K).includes(code);
      if (bound || code === 'Space' || code === 'Tab') e.preventDefault();
      this._keys.add(code);
      if (e.repeat) return;
      if (K.reload && code === K.reload) this.startReload();
      if (K.weapon1 && code === K.weapon1) this.switchWeapon('rifle');
      if (K.weapon2 && code === K.weapon2) this.switchWeapon('smg');
      if (K.weapon3 && code === K.weapon3) this.switchWeapon('shotgun');
      if (K.weapon4 && code === K.weapon4) this.switchWeapon('pistol');
      if (K.weapon5 && code === K.weapon5) this.switchWeapon('lmg');
      if (K.weapon6 && code === K.weapon6) this.switchWeapon('sniper');
      if (K.swap && code === K.swap) this.cycleWeapon(1);
      if (K.jump && code === K.jump) this.wantJump = true;
      if (K.frag && code === K.frag) this.throwGrenade('frag');
      if (K.smoke && code === K.smoke) this.throwGrenade('smoke');
      if (K.fire && code === K.fire) this.tryFire();
    };
    this._onKeyUp = (e) => { this._keys.delete(e.code); };
    this._onBlurKeys = () => { this._keys.clear(); };

    this._onMouseMove = (e) => {
      if (this.phase !== 'playing' || this.shopOpen || this.isTouch) return;
      if (document.pointerLockElement !== this.canvas) return;
      const p = this.player;
      const sens = SENS * (1 - p.ads * 0.35);
      p.yaw -= e.movementX * sens;
      p.pitch -= e.movementY * sens;
      p.pitch = clamp(p.pitch, -1.45, 1.45);
    };
    this._onMouseDown = (e) => {
      if (this.phase !== 'playing' || this.shopOpen || this.isTouch) return;
      if (document.pointerLockElement !== this.canvas) return;
      if (e.button === 0) {
        this.player.fireHeld = true;
        this.tryFire();
      } else if (e.button === 2) {
        this.player.adsInput = true;
      }
    };
    this._onMouseUp = (e) => {
      if (e.button === 0) this.player.fireHeld = false;
      else if (e.button === 2) this.player.adsInput = false;
    };
    this._onWheel = (e) => {
      if (this.phase !== 'playing' || this.shopOpen || this.isTouch) return;
      if (document.pointerLockElement !== this.canvas) return;
      e.preventDefault();
      this.cycleWeapon(e.deltaY > 0 ? 1 : -1);
    };
    this._onContextMenu = (e) => e.preventDefault();

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlurKeys);
    document.addEventListener('mousemove', this._onMouseMove);
    document.addEventListener('mousedown', this._onMouseDown);
    document.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('wheel', this._onWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', this._onContextMenu);
  }

  // ============================================================
  //  Public control API (called from React)
  // ============================================================
  setKeys(binds) {
    this.keys = { ...DEFAULT_KEYS, ...(binds || {}) };
  }

  setStartWeapon(id) {
    if (!WEAPONS[id] || !DEFAULT_OWNED.includes(id)) return;
    this.startWeapon = id;
    if (this.phase === 'menu') this._resetPlayer();
  }

  setMap(mapId) {
    if (this.phase === 'playing' || this.phase === 'paused') return false;
    if (!MAPS.some((m) => m.id === mapId)) return false;
    if (this.world && this.world.id === mapId) return false;
    this.shopOpen = false;
    this._clearRun();
    this.world.dispose();
    this.world = buildWorld(this.scene, { mapId, shadows: this.mobile ? 1024 : 2048 });
    this._applyCamLight();
    this._resetPlayer();
    return true;
  }

  startRun() {
    this._clearRun();
    this.money = START_MONEY;
    this.owned = this._defaultOwned();
    this.shopOpen = false;
    this._resetPlayer();
    this.stats = this._makeStats();
    this.time = 0;
    this.waveState = this._idleWaveState();
    this.phase = 'playing';
    this.camera.rotation.set(0, 0, 0);
    this.camera.fov = BASE_FOV;
    this.camera.updateProjectionMatrix();
    this._setViewModelVisible();
    this.onEvent({ type: 'shop', open: false });
    this._beginWave(1);
    this.pushHud(true);
  }

  pause() {
    if (this.phase !== 'playing' || this.shopOpen) return;
    this.phase = 'paused';
    this._keys.clear();
    const p = this.player;
    p.fireHeld = false;
    p.adsInput = false;
    this.touch.firing = false;
    this.touch.moveX = 0;
    this.touch.moveY = 0;
    this.touch.ads = false;
    this.touch.crouch = false;
    this.onHud({ ...this._hudSnapshot(), paused: true });
  }

  resume() {
    if (this.phase !== 'paused') return;
    this.phase = 'playing';
    this._last = performance.now();
  }

  toMenu() {
    this._clearRun();
    this.shopOpen = false;
    this.phase = 'menu';
    this._resetPlayer();
    this.stats = this._makeStats();
    this.waveState = this._idleWaveState();
    this.onEvent({ type: 'shop', open: false });
    this._setViewModelVisible();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlurKeys);
    document.removeEventListener('mousemove', this._onMouseMove);
    document.removeEventListener('mousedown', this._onMouseDown);
    document.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('wheel', this._onWheel);
    this.canvas.removeEventListener('contextmenu', this._onContextMenu);
    this._ro?.disconnect();
    this._clearRun();

    const bs = this.botShared;
    if (bs) {
      for (const g of bs.geos || []) g.dispose?.();
      for (const m of bs.sharedMats || []) m.dispose?.();
      for (const t of bs.textures || []) t.dispose?.();
    }
    this._vmBox?.dispose?.();
    this._vmCyl?.dispose?.();
    this._vmFlashGeo?.dispose?.();
    for (const m of this._vmMats || []) m.dispose?.();
    this.decalGeo?.dispose?.();
    this.decalMat?.dispose?.();
    if (this._nadeGeo) for (const g of Object.values(this._nadeGeo)) g.dispose?.();
    if (this._nadeMat) for (const m of Object.values(this._nadeMat)) m.dispose?.();
    this.smokeTex?.dispose?.();
    this._vmMats = [];
    this.botShared = null;

    this.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose?.();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        for (const key of Object.keys(m)) {
          const v = m[key];
          if (v && v.isTexture) v.dispose?.();
        }
        m.dispose?.();
      }
    });
    this.world.dispose();
    this.muzzleTex?.dispose?.();
    this.decalTex?.dispose?.();
    this.renderer.dispose();
    try { this.sfx.ctx?.close?.(); } catch { /* ignore */ }
  }

  // ---- Touch controls ----
  setTouchMove(x, y) {
    this.touch.moveX = clamp(x, -1, 1);
    this.touch.moveY = clamp(y, -1, 1);
  }
  touchLook(dx, dy) {
    if (this.phase !== 'playing' || this.shopOpen) return;
    const p = this.player;
    const sens = 0.0042 * (1 - p.ads * 0.35);
    p.yaw -= dx * sens;
    p.pitch = clamp(p.pitch - dy * sens, -1.45, 1.45);
  }
  setTouchFiring(on) {
    this.touch.firing = !!on;
    if (on) this.tryFire();
  }
  setTouchAds(on) {
    this.touch.ads = !!on;
  }
  toggleTouchCrouch() {
    this.touch.crouch = !this.touch.crouch;
    return this.touch.crouch;
  }
  touchJump() {
    this.wantJump = true;
  }

  // ============================================================
  //  Armory (between-wave shop)
  // ============================================================
  _openShop() {
    this.shopOpen = true;
    this._keys.clear();
    const p = this.player;
    p.fireHeld = false;
    p.adsInput = false;
    p.reloading = 0;
    p.switchTimer = 0;
    p.pendingWeapon = null;
    this.touch.firing = false;
    this.touch.ads = false;
    this._emitShop();
  }

  _emitShop() {
    if (!this.shopOpen) {
      this.onEvent({ type: 'shop', open: false });
      return;
    }
    this.onEvent({ type: 'shop', open: true, state: this.getShopState() });
  }

  getShopState() {
    const p = this.player;
    const owned = this.owned || {};
    let ammoFull = true;
    for (const id of Object.keys(owned)) {
      if (!owned[id]) continue;
      const w = WEAPONS[id];
      if (!w) continue;
      if (p.ammo[id].reserve < w.reserve || p.ammo[id].mag < w.mag) ammoFull = false;
    }
    return {
      wave: this.waveState.wave,
      money: this.money,
      health: Math.ceil(p.health),
      maxHealth: p.maxHealth,
      equipped: p.weaponId,
      nades: { ...p.nades },
      maxNades: MAX_NADES,
      ammoFull,
      healthFull: p.health >= p.maxHealth,
      prices: { ...SHOP_PRICES },
      weapons: WEAPON_ORDER.map((id) => {
        const w = WEAPONS[id];
        return {
          id, name: w.name, cls: w.cls, price: w.price, blurb: w.blurb,
          owned: !!owned[id], equipped: p.weaponId === id,
          dmg: w.dmgBody, head: w.dmgHead, mag: w.mag, rpm: w.rpm,
          auto: w.auto, pellets: w.pellets || 1,
        };
      }),
    };
  }

  buyItem(item) {
    if (!this.shopOpen) return { ok: false, reason: 'Armory is closed' };
    const p = this.player;
    const owned = this.owned;
    const deny = (reason) => { this.sfx.denied(); return { ok: false, reason }; };

    if (WEAPONS[item]) {
      const w = WEAPONS[item];
      if (owned[item]) {
        // already owned: equip it for free
        p.weaponId = item;
        p.pendingWeapon = null;
        p.switchTimer = 0;
        p.reloading = 0;
        this._setViewModelVisible();
        this.sfx.swap();
        this.pushHud(true);
        this._emitShop();
        return { ok: true, equipped: item };
      }
      if (this.money < w.price) return deny(`Not enough budget — ${w.name} costs $${w.price}`);
      this.money -= w.price;
      owned[item] = true;
      p.weaponId = item;
      p.pendingWeapon = null;
      p.switchTimer = 0;
      p.reloading = 0;
      this._setViewModelVisible();
      this.sfx.buy();
      this.pushHud(true);
      this._emitShop();
      return { ok: true, bought: item };
    }

    if (item === 'frag' || item === 'smoke') {
      const price = SHOP_PRICES[item];
      if (p.nades[item] >= MAX_NADES) return deny(`You can only carry ${MAX_NADES} ${item} grenades`);
      if (this.money < price) return deny('Not enough budget');
      this.money -= price;
      p.nades[item] += 1;
      this.sfx.buy();
      this.pushHud(true);
      this._emitShop();
      return { ok: true };
    }

    if (item === 'ammo') {
      let needed = false;
      for (const id of Object.keys(owned)) {
        if (!owned[id]) continue;
        const w = WEAPONS[id];
        const a = p.ammo[id];
        if (a.reserve < w.reserve || a.mag < w.mag) { needed = true; break; }
      }
      if (!needed) return deny('Ammo is already full');
      if (this.money < SHOP_PRICES.ammo) return deny('Not enough budget');
      this.money -= SHOP_PRICES.ammo;
      for (const id of Object.keys(owned)) {
        if (!owned[id]) continue;
        const w = WEAPONS[id];
        p.ammo[id].mag = w.mag;
        p.ammo[id].reserve = w.reserve;
      }
      this.sfx.buy();
      this.pushHud(true);
      this._emitShop();
      return { ok: true };
    }

    if (item === 'medkit') {
      if (p.health >= p.maxHealth) return deny('Health is already full');
      if (this.money < SHOP_PRICES.medkit) return deny('Not enough budget');
      this.money -= SHOP_PRICES.medkit;
      p.health = Math.min(p.maxHealth, p.health + 50);
      this.sfx.buy();
      this.pushHud(true);
      this._emitShop();
      return { ok: true };
    }

    return deny('Unknown item');
  }

  closeShop() {
    if (!this.shopOpen) return;
    this.shopOpen = false;
    this._keys.clear();
    this.touch.firing = false;
    this.touch.ads = false;
    this.touch.moveX = 0;
    this.touch.moveY = 0;
    this.player.fireHeld = false;
    this.player.adsInput = false;
    this.onEvent({ type: 'shop', open: false });
    this._last = performance.now();
    this._beginWave(this.waveState.wave + 1);
    this.pushHud(true);
  }

  // ============================================================
  //  Run / wave management
  // ============================================================
  _clearRun() {
    for (const b of this.bots) b.dispose();
    this.bots = [];
    this.botSeq = 0;
    for (const t of this.tracers) {
      this.scene.remove(t.line);
      t.line.geometry.dispose();
      t.line.material.dispose();
    }
    this.tracers = [];
    for (const d of this.decals) this.decalsGroup.remove(d);
    this.decals = [];
    for (const g of this.grenades) this._disposeNadeMesh(g);
    this.grenades = [];
    for (const s of this.smokes) this._disposeSmoke(s);
    this.smokes = [];
    for (const e of this.explosions) this._disposeExplosion(e);
    this.explosions = [];
  }

  _beginWave(n) {
    const ws = this.waveState;
    ws.wave = n;
    ws.phase = 'active';
    ws.targetKills = Math.min(4 + n * 2, 20);
    ws.killsDone = 0;
    // Timed pressure: early levels forgiving, later levels tighter
    ws.timeLimit = Math.max(40, 78 - (n - 1) * 4);
    ws.timeLeft = ws.timeLimit;
    ws.spawnQueue = ws.targetKills + Math.min(2 + Math.floor(n / 2), 8); // extras keep pressure
    ws.maxAlive = Math.min(3 + Math.floor(n / 2), 7);
    ws.spawnTimer = 0.35;
    this.sfx.waveStart();
    this.onEvent({
      type: 'banner',
      title: `LEVEL ${n}`,
      sub: `Eliminate ${ws.targetKills} hostiles in ${ws.timeLimit}s`,
      tone: 'danger',
    });
  }

  _updateWaves(dt) {
    const ws = this.waveState;
    if (ws.phase !== 'active') return;

    ws.timeLeft -= dt;
    if (ws.timeLeft <= 0) {
      ws.timeLeft = 0;
      this._levelFailed();
      return;
    }

    const alive = this.bots.reduce((n, b) => n + (b.alive ? 1 : 0), 0);
    ws.spawnTimer -= dt;
    const wantMore = ws.killsDone + alive < ws.targetKills + 2; // keep pressure until objective met
    if (ws.spawnQueue > 0 && alive < ws.maxAlive && ws.spawnTimer <= 0 && wantMore) {
      this._spawnBot();
      ws.spawnQueue -= 1;
      ws.spawnTimer = alive === 0 ? 0.25 : 0.45 + Math.random() * 0.55;
    }

    if (ws.killsDone >= ws.targetKills) {
      this._waveCleared();
    }
  }

  _waveCleared() {
    const ws = this.waveState;
    if (ws.phase !== 'active') return;
    ws.phase = 'intermission';
    // Remove remaining hostiles so the armory is calm
    for (const b of this.bots) { b.alive = false; b.removeMe = true; }
    const p = this.player;
    const timeBonus = Math.ceil(Math.max(0, ws.timeLeft) * 2);
    const bonusPts = 150 * ws.wave + timeBonus * 5;
    const bonusCash = WAVE_BONUS_BASE + WAVE_BONUS_STEP * ws.wave + timeBonus;
    this.stats.score += bonusPts;
    this.stats.wavesCleared += 1;
    this.money += bonusCash;
    this.stats.earned += bonusCash;
    p.health = Math.min(p.maxHealth, p.health + 25);
    for (const id of Object.keys(p.ammo)) {
      const w = WEAPONS[id];
      p.ammo[id].reserve = Math.min(w.reserve, p.ammo[id].reserve + Math.ceil(w.reserve * 0.35));
    }
    this.sfx.waveClear();
    this.onEvent({
      type: 'banner',
      title: `LEVEL ${ws.wave} CLEARED`,
      sub: `+${timeBonus}s time bonus • +$${bonusCash} • +${bonusPts} pts`,
      tone: 'good',
    });
    this._openShop();
    this.pushHud(true);
  }

  _levelFailed() {
    if (this.phase !== 'playing') return;
    const ws = this.waveState;
    this.onEvent({
      type: 'banner',
      title: 'TIME UP',
      sub: `You needed ${ws.targetKills - ws.killsDone} more kills`,
      tone: 'danger',
    });
    // brief delay feel by ending immediately but with clear message
    this._gameOver('Time ran out');
  }

  _spawnBot() {
    const ws = this.waveState;
    const p = this.player;
    const spawns = this.world.botSpawns;
    let candidates = spawns.filter(([x, z]) => (
      Math.hypot(x - p.x, z - p.z) > 11 &&
      this.bots.every((b) => !b.alive || Math.hypot(b.x - x, b.z - z) > 2.2)
    ));
    if (!candidates.length) candidates = spawns.filter(([x, z]) => Math.hypot(x - p.x, z - p.z) > 8);
    if (!candidates.length) candidates = spawns;
    const [x, z] = candidates[Math.floor(Math.random() * candidates.length)] || [0, -18];
    const w = ws.wave;
    this.botSeq += 1;
    const s = this.botShared;
    const outfit = s.outfits[Math.floor(Math.random() * s.outfits.length)];
    const face = s.faces[Math.floor(Math.random() * s.faces.length)];
    const roll = Math.random();
    const headgear = roll < 0.44 ? 'helmet' : roll < 0.74 ? 'cap' : 'bare';
    const cfg = {
      hp: 95 + Math.min(90, (w - 1) * 14),
      speed: Math.min(4.6, 2.5 + (w - 1) * 0.18),
      damage: 8 + Math.min(12, (w - 1) * 1.1),
      accuracy: Math.min(0.72, 0.34 + (w - 1) * 0.035),
      reaction: Math.max(0.22, 0.75 - (w - 1) * 0.06),
      name: `HOSTILE-${String(this.botSeq % 100).padStart(2, '0')}`,
      outfit, face, headgear,
    };
    const bot = new Bot(this.scene, this.world, x, z, cfg, s, this.camera);
    this.bots.push(bot);
  }

  // ============================================================
  //  Weapons & shooting
  // ============================================================
  switchWeapon(id) {
    if (this.phase !== 'playing') return;
    const p = this.player;
    if (!WEAPONS[id] || id === p.weaponId || p.switchTimer > 0) return;
    if (!this.owned[id]) {
      this.sfx.denied();
      this.onEvent({ type: 'hint', text: `${WEAPONS[id].name} locked — buy it in the Armory after clearing a wave` });
      return;
    }
    p.reloading = 0;
    p.pendingWeapon = id;
    p.switchTimer = SWITCH_TIME;
    this.sfx.swap();
    this.pushHud(true);
  }

  cycleWeapon(dir = 1) {
    if (this.phase !== 'playing') return;
    const p = this.player;
    if (p.switchTimer > 0) return;
    const list = WEAPON_ORDER.filter((id) => this.owned[id]);
    if (list.length < 2) return;
    const cur = list.indexOf(p.pendingWeapon || p.weaponId);
    const next = list[(cur + dir + list.length) % list.length];
    this.switchWeapon(next);
  }

  startReload() {
    if (this.phase !== 'playing') return;
    const p = this.player;
    if (p.reloading > 0 || p.switchTimer > 0) return;
    const w = WEAPONS[p.weaponId];
    const a = p.ammo[p.weaponId];
    if (a.mag >= w.mag || a.reserve <= 0) return;
    p.reloading = w.reloadTime;
    p.reloadDuration = w.reloadTime;
    this.sfx.reload(w.id);
    this.pushHud(true);
  }

  tryFire() {
    if (this.phase !== 'playing' || this.shopOpen) return;
    const p = this.player;
    const w = WEAPONS[p.weaponId];
    if (p.switchTimer > 0 || p.reloading > 0 || p.fireCooldown > 0) return;
    if (!this.owned[w.id]) return;

    const ammo = p.ammo[w.id];
    if (ammo.mag <= 0) {
      if (ammo.reserve > 0) this.startReload();
      else this.sfx.dryFire();
      return;
    }

    ammo.mag -= 1;
    p.fireCooldown = 60 / w.rpm;
    this.stats.shotsFired += 1;

    // ----- Spread calculation -----
    const hs = Math.hypot(p.vx, p.vz);
    let spread = (p.ads > 0.5 ? w.spreadAds : w.spreadHip) + p.bloom;
    spread += Math.min(0.015, (hs / 4.5) * 0.009) * (1 - p.ads * 0.6);
    if (!p.grounded) spread += 0.028;
    if (p.crouchT > 0.5) spread *= 0.8;

    // ----- Ray origin & direction (matches camera Euler YXZ) -----
    this.camera.updateMatrixWorld();
    const origin = new THREE.Vector3();
    this.camera.getWorldPosition(origin);

    const yawR = p.yaw + p.recoilYaw;
    const pitchR = p.pitch + p.recoilPitch;
    const cp = Math.cos(pitchR);
    const sp = Math.sin(pitchR);
    const cy = Math.cos(yawR);
    const sy = Math.sin(yawR);
    const dir = new THREE.Vector3(-sy * cp, sp, -cy * cp);

    // right vector & up = right × dir
    const rx = cy, ry = 0, rz = -sy;
    const ux = ry * dir.z - rz * dir.y;
    const uy = rz * dir.x - rx * dir.z;
    const uz = rx * dir.y - ry * dir.x;

    // ----- Pellets -----
    const pellets = w.pellets || 1;
    const cone = spread + (w.pelletSpread || 0);
    const shotDir = new THREE.Vector3();
    let anyHit = false;
    for (let i = 0; i < pellets; i++) {
      const ang = Math.random() * Math.PI * 2;
      // pellets fan out evenly-ish, single-pellet guns use a gaussian-like disc
      const rad = pellets > 1
        ? Math.sqrt((i + Math.random()) / pellets) * cone
        : Math.sqrt(Math.random()) * spread;
      const ox = Math.cos(ang) * rad;
      const oy = Math.sin(ang) * rad;
      shotDir.copy(dir);
      shotDir.x += rx * ox + ux * oy;
      shotDir.y += ry * ox + uy * oy;
      shotDir.z += rz * ox + uz * oy;
      shotDir.normalize();
      if (this._resolveShot(origin, shotDir, w)) anyHit = true;
    }
    if (anyHit) this.stats.shotsHit += 1;

    // ----- Recoil / bloom -----
    const adsMul = 1 - p.ads * 0.3;
    p.recoilPitch += w.recoilPitch * adsMul;
    p.recoilYaw += (Math.random() - 0.5) * 2 * w.recoilYaw * adsMul;
    p.bloom = Math.min(w.maxBloom, p.bloom + w.bloomPerShot * (p.ads > 0.5 ? 0.75 : 1));

    // ----- Weapon kick, muzzle flash, sound -----
    this.vmRecoil = Math.min(2.4, this.vmRecoil + (w.kick || 1));
    this.muzzleTimer = 0.045;
    const fm = this.muzzleFlashes[w.id];
    fm.visible = true;
    fm.rotation.z = Math.random() * Math.PI * 2;
    const sc = w.muzzleSize * (0.8 + Math.random() * 0.35);
    fm.scale.set(sc, sc, 1);
    this.sfx.shot(w.sfx || 'rifle');
    this.pushHud(true);
  }

  // Returns true when the pellet hit a bot.
  _resolveShot(origin, dir, w) {
    const maxRange = w.range;
    let bestT = maxRange;
    let hitType = 'none';
    let bestNormal = null;
    let botHit = null;

    // World boxes
    for (const c of this.world.colliders) {
      const hit = rayAABB(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, c, bestT);
      if (hit && hit.t < bestT) {
        bestT = hit.t;
        hitType = 'world';
        bestNormal = hit;
        botHit = null;
      }
    }
    // Ground plane
    if (dir.y < -1e-4) {
      const t = -origin.y / dir.y;
      if (t > 0 && t < bestT) {
        bestT = t;
        hitType = 'world';
        bestNormal = { nx: 0, ny: 1, nz: 0 };
        botHit = null;
      }
    }
    // Bots
    for (const b of this.bots) {
      if (!b.alive) continue;
      const bx = b.x, bz = b.z;
      const headT = raySphere(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, bx, 1.6, bz, 0.225);
      if (headT >= 0 && headT < bestT) {
        bestT = headT;
        hitType = 'bot';
        botHit = { bot: b, zone: 'head' };
      }
      const torso = { minX: bx - 0.34, maxX: bx + 0.34, minY: 0.86, maxY: 1.38, minZ: bz - 0.24, maxZ: bz + 0.24 };
      const tT = rayAABB(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, torso, bestT);
      if (tT && tT.t < bestT) {
        bestT = tT.t;
        hitType = 'bot';
        botHit = { bot: b, zone: 'body' };
      }
      const legs = { minX: bx - 0.3, maxX: bx + 0.3, minY: 0, maxY: 0.86, minZ: bz - 0.2, maxZ: bz + 0.2 };
      const tL = rayAABB(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, legs, bestT);
      if (tL && tL.t < bestT) {
        bestT = tL.t;
        hitType = 'bot';
        botHit = { bot: b, zone: 'legs' };
      }
    }

    const point = origin.clone().addScaledVector(dir, bestT);
    const muzzle = new THREE.Vector3();
    this.muzzleAnchors[this.player.weaponId].getWorldPosition(muzzle);

    if (hitType === 'bot' && botHit) {
      const zone = botHit.zone;
      const dmg = zone === 'head' ? w.dmgHead : zone === 'body' ? w.dmgBody : w.dmgLimb;
      const bot = botHit.bot;
      const killed = bot.takeDamage(dmg);
      this._spawnTracer(muzzle, point, 0xffe3a0, 0.85);
      if (killed) {
        this._registerKill(bot, { headshot: zone === 'head', cause: 'gun', weaponId: w.id });
      } else {
        this.sfx.hit(zone === 'head');
        this.onEvent({ type: 'hit', headshot: zone === 'head', kill: false });
      }
      return true;
    }
    if (hitType === 'world' && bestNormal) {
      const normal = new THREE.Vector3(bestNormal.nx, bestNormal.ny, bestNormal.nz);
      this._spawnTracer(muzzle, point, 0xffe3a0, 0.85);
      this._spawnDecal(point, normal);
      this.sfx.ricochet();
    } else {
      const end = origin.clone().addScaledVector(dir, maxRange * 0.8);
      this._spawnTracer(muzzle, end, 0xffe3a0, 0.7);
    }
    return false;
  }

  _registerKill(bot, { headshot = false, cause = 'gun', weaponId = null } = {}) {
    const pts = cause === 'frag' ? 120 : headshot ? 150 : 100;
    const cash = KILL_MONEY + (headshot ? HEADSHOT_BONUS : 0);
    this.stats.kills += 1;
    if (headshot) this.stats.headshots += 1;
    if (cause === 'frag') this.stats.grenadeKills += 1;
    this.stats.score += pts;
    this.stats.earned += cash;
    this.money += cash;
    if (this.waveState.phase === 'active') this.waveState.killsDone += 1;
    this.sfx.kill();
    this.onEvent({ type: 'hit', headshot, kill: true });
    this.onEvent({ type: 'kill', name: bot.name, headshot, points: pts, money: cash, cause, weaponId });
    this.pushHud(true);
  }

  // ============================================================
  //  Grenades (frag + smoke)
  // ============================================================
  throwGrenade(type) {
    if (this.phase !== 'playing' || this.shopOpen) return false;
    const def = GRENADE_DEFS[type];
    if (!def) return false;
    const p = this.player;
    if (p.nadeCooldown > 0) return false;
    if (p.nades[type] <= 0) {
      this.sfx.denied();
      this.onEvent({ type: 'hint', text: `Out of ${def.name}s — restock in the Armory` });
      return false;
    }
    p.nades[type] -= 1;
    p.nadeCooldown = 0.95;

    const cy = Math.cos(p.pitch), sy2 = Math.sin(p.pitch);
    const dx = -Math.sin(p.yaw) * cy;
    const dy = sy2;
    const dz = -Math.cos(p.yaw) * cy;
    const eyeY = p.y + this._eyeHeight(p);
    const ox = p.x + dx * 0.45, oy = eyeY + dy * 0.45 + 0.05, oz = p.z + dz * 0.45;

    const mesh = new THREE.Group();
    const core = new THREE.Mesh(this._nadeGeo.core, this._nadeMat[type]);
    core.scale.set(1, 1.16, 1);
    mesh.add(core);
    const band = new THREE.Mesh(this._nadeGeo.band, this._nadeMat[type === 'frag' ? 'bandFrag' : 'bandSmoke']);
    mesh.add(band);
    const cap = new THREE.Mesh(this._nadeGeo.cap, this._nadeMat.cap);
    cap.position.y = 0.11;
    mesh.add(cap);
    mesh.position.set(ox, oy, oz);
    this.scene.add(mesh);

    this.grenades.push({
      type, def, mesh, t: 0,
      x: ox, y: oy, z: oz,
      vx: dx * NADE_SPEED + p.vx * 0.5,
      vy: dy * NADE_SPEED + NADE_UP,
      vz: dz * NADE_SPEED + p.vz * 0.5,
      spin: (Math.random() < 0.5 ? -1 : 1) * (7 + Math.random() * 5),
      sndTimer: 0,
      rest: 0,
    });
    this.sfx.throwNade();
    this.pushHud(true);
    return true;
  }

  _disposeNadeMesh(g) {
    if (!g?.mesh) return;
    this.scene.remove(g.mesh);
    g.mesh = null;
  }

  _disposeSmoke(s) {
    if (!s) return;
    if (s.group) this.scene.remove(s.group);
    for (const pf of s.puffs || []) pf.sp?.material?.dispose?.();
    s.puffs = [];
    s.group = null;
  }

  _disposeExplosion(e) {
    if (!e) return;
    if (e.group) this.scene.remove(e.group);
    e.flashMat?.dispose?.();
    e.coreMat?.dispose?.();
    for (const pf of e.puffs || []) pf.sp?.material?.dispose?.();
    e.puffs = [];
    e.group = null;
  }

  _updateGrenades(dt) {
    const p = this.player;
    if (this.phase === 'playing' && p.nadeCooldown > 0) p.nadeCooldown = Math.max(0, p.nadeCooldown - dt);

    // ----- Flying grenades -----
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.t += dt;
      if (g.sndTimer > 0) g.sndTimer -= dt;

      if (g.mesh) {
        const r = 0.115;
        const hitAt = (x, y, z) => {
          for (const c of this.world.colliders) {
            if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ && y + r > c.minY && y - r < c.maxY) return true;
          }
          return false;
        };
        const bounceSnd = (speed) => {
          if (speed > 1.6 && g.sndTimer <= 0) {
            g.sndTimer = 0.14;
            this.sfx.bounce(Math.hypot(p.x - g.x, p.z - g.z));
          }
        };
        // X axis
        const nx = g.x + g.vx * dt;
        if (hitAt(nx, g.y, g.z)) {
          bounceSnd(Math.abs(g.vx));
          g.vx = -g.vx * 0.42;
          g.vz *= 0.82;
        } else g.x = nx;
        // Z axis
        const nz = g.z + g.vz * dt;
        if (hitAt(g.x, g.y, nz)) {
          bounceSnd(Math.abs(g.vz));
          g.vz = -g.vz * 0.42;
          g.vx *= 0.82;
        } else g.z = nz;
        // Y axis + ground
        g.vy -= NADE_GRAVITY * dt;
        let ny = g.y + g.vy * dt;
        let landed = false;
        if (hitAt(g.x, ny, g.z)) landed = true;
        if (ny - r <= 0) { ny = r; landed = true; }
        if (landed) {
          bounceSnd(Math.abs(g.vy));
          if (g.vy < -1.3) g.vy = -g.vy * 0.34;
          else g.vy = 0;
          g.vx *= 0.68;
          g.vz *= 0.68;
          g.y = ny;
        } else {
          g.y = ny;
        }
        // World bounds
        const lim = this.world.half - 0.45;
        if (g.x < -lim) { g.x = -lim; g.vx = Math.abs(g.vx) * 0.4; }
        if (g.x > lim) { g.x = lim; g.vx = -Math.abs(g.vx) * 0.4; }
        if (g.z < -lim) { g.z = -lim; g.vz = Math.abs(g.vz) * 0.4; }
        if (g.z > lim) { g.z = lim; g.vz = -Math.abs(g.vz) * 0.4; }
        // Settle
        if (g.vy === 0 && Math.hypot(g.vx, g.vz) < 0.14) { g.vx = 0; g.vz = 0; }
        g.mesh.position.set(g.x, g.y, g.z);
        g.mesh.rotation.x += g.spin * dt;
        g.mesh.rotation.z += g.spin * 0.6 * dt;
      }

      if (g.t >= g.def.fuse) {
        this._disposeNadeMesh(g);
        this.grenades.splice(i, 1);
        if (g.type === 'frag') this._explodeFrag(g);
        else this._deploySmoke(g);
      }
    }

    // ----- Smoke clouds -----
    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const s = this.smokes[i];
      s.t += dt;
      s.life -= dt;
      if (s.life <= 0) {
        this._disposeSmoke(s);
        this.smokes.splice(i, 1);
        continue;
      }
      const grow = clamp(s.t / 1.1, 0, 1);
      const env = Math.pow(grow, 0.6) * clamp(s.life / 2.4, 0, 1);
      s.radiusNow = s.def.radius * (0.22 + 0.78 * Math.sqrt(grow));
      for (const pf of s.puffs) {
        const rot = s.t * pf.spinSpeed + pf.phase;
        pf.sp.position.set(
          Math.cos(rot) * pf.rad,
          pf.baseY + Math.sin(s.t * 0.5 + pf.phase) * 0.25 + s.t * 0.06,
          Math.sin(rot) * pf.rad * 0.9
        );
        pf.sp.scale.setScalar(pf.scale * (0.55 + 0.45 * grow) * (1 + s.t * 0.012));
        pf.sp.material.opacity = 0.8 * env * pf.alpha;
        pf.sp.material.rotation = pf.rot0 + Math.sin(s.t * 0.35 + pf.phase) * 0.35;
      }
    }

    // ----- Explosion FX -----
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const e = this.explosions[i];
      e.t += dt;
      if (e.t >= e.dur) {
        this._disposeExplosion(e);
        this.explosions.splice(i, 1);
        continue;
      }
      const t = e.t;
      const f = clamp(t / 0.26, 0, 1);
      e.flash.scale.setScalar(0.6 + 4.6 * (1 - Math.pow(1 - f, 2)));
      e.flashMat.opacity = 0.95 * (1 - f);
      const c = clamp(t / 0.16, 0, 1);
      e.core.scale.setScalar(0.35 + 2.2 * (1 - Math.pow(1 - c, 2)));
      e.coreMat.opacity = 1 - c;
      e.light.intensity = t < 0.45 ? 220 * Math.pow(1 - t / 0.45, 2) : 0;
      for (const pf of e.puffs) {
        pf.age += dt;
        const k = clamp(1 - pf.age / pf.life, 0, 1);
        pf.sp.position.x += pf.vx * dt;
        pf.sp.position.y += pf.vy * dt;
        pf.sp.position.z += pf.vz * dt;
        pf.vy -= 0.6 * dt;
        pf.sp.scale.setScalar(pf.base * (0.7 + 0.7 * (1 - k)));
        pf.sp.material.opacity = 0.6 * k;
      }
    }
  }

  _explodeFrag(g) {
    const def = g.def;
    const ox = g.x, oz = g.z;
    const oy = Math.max(0.3, Math.min(1.25, g.y));
    const p = this.player;

    for (const b of this.bots) {
      if (!b.alive) continue;
      const d = Math.hypot(b.x - ox, 1.05 - oy, b.z - oz);
      if (d < 28) b.alerted = true;
      if (d >= def.radius) continue;
      if (!hasLineOfSight(ox, oy, oz, b.x, 1.05, b.z, this.world.colliders)) continue;
      const falloff = 1 - d / def.radius;
      const dmg = Math.round(def.minDmg + (def.maxDmg - def.minDmg) * Math.pow(falloff, 1.15));
      const killed = b.takeDamage(dmg);
      if (killed) {
        this._registerKill(b, { headshot: false, cause: 'frag' });
      } else {
        this.sfx.hit(false);
        this.onEvent({ type: 'hit', headshot: false, kill: false });
      }
    }

    if (this.phase === 'playing') {
      const pd = Math.hypot(p.x - ox, p.y + p.eye * 0.75 - oy, p.z - oz);
      if (pd < def.selfRadius
        && hasLineOfSight(ox, oy, oz, p.x, p.y + p.eye * 0.7, p.z, this.world.colliders)) {
        const dmg = Math.round(def.selfDmg * (1 - pd / def.selfRadius));
        if (dmg > 0) this._damagePlayer(dmg);
      }
    }

    const distP = Math.hypot(p.x - ox, p.z - oz);
    if (this.phase === 'playing') p.shake = Math.min(1, p.shake + Math.max(0, 0.6 - distP / 22));
    this.sfx.explosion(distP);
    this._spawnExplosionFX(ox, Math.max(0.2, g.y), oz);
  }

  _spawnExplosionFX(x, y, z) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    this.scene.add(group);
    const light = new THREE.PointLight(0xffb15a, 220, 24, 2);
    light.position.set(0, 0.8, 0);
    group.add(light);
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xffb056, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false,
    });
    const flash = new THREE.Mesh(this._nadeGeo.blast, flashMat);
    flash.scale.setScalar(0.6);
    group.add(flash);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfff3d0, transparent: true, opacity: 1, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false,
    });
    const core = new THREE.Mesh(this._nadeGeo.blast, coreMat);
    core.scale.setScalar(0.35);
    group.add(core);

    const puffs = [];
    for (let i = 0; i < 12; i++) {
      const sp = this._makePuff(i < 5 ? 0xffb266 : 0x4a453e, 0.55);
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 1.1;
      sp.position.set(Math.cos(a) * r, 0.15 + Math.random() * 0.9, Math.sin(a) * r);
      const base = 1.2 + Math.random() * 1.5;
      sp.scale.setScalar(base);
      group.add(sp);
      puffs.push({
        sp, base, age: 0, life: 0.9 + Math.random() * 0.9,
        vx: Math.cos(a) * (0.8 + Math.random() * 1.8),
        vy: 0.6 + Math.random() * 1.1,
        vz: Math.sin(a) * (0.8 + Math.random() * 1.8),
      });
    }
    this.explosions.push({ group, light, flash, flashMat, core, coreMat, puffs, t: 0, dur: 2.0 });
  }

  _deploySmoke(g) {
    const def = g.def;
    const group = new THREE.Group();
    group.position.set(g.x, 0, g.z);
    this.scene.add(group);
    const puffs = [];
    const count = 28;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const rad = Math.sqrt(Math.random()) * def.radius * 0.86;
      const baseY = 0.35 + Math.random() * 2.8;
      const sp = this._makePuff(i % 5 === 0 ? 0xc9d0d8 : 0xe8edf2, 0);
      sp.position.set(Math.cos(a) * rad, baseY, Math.sin(a) * rad);
      const scale = 2.0 + Math.random() * 2.2;
      sp.scale.setScalar(scale);
      sp.material.rotation = Math.random() * Math.PI * 2;
      group.add(sp);
      puffs.push({
        sp, scale, baseY,
        rad: Math.max(0.2, rad),
        alpha: 0.55 + Math.random() * 0.4,
        spinSpeed: (Math.random() < 0.5 ? -1 : 1) * (0.12 + Math.random() * 0.2),
        phase: a,
        rot0: sp.material.rotation,
      });
    }
    this.smokes.push({
      def, x: g.x, z: g.z, t: 0,
      life: def.duration + 0.9, maxLife: def.duration + 0.9,
      group, puffs, radiusNow: def.radius * 0.22,
    });
    const p = this.player;
    this.sfx.smokePop(Math.hypot(p.x - g.x, p.z - g.z));
  }

  // True if an active smoke cloud hides the segment between two points (XZ).
  _smokeBlocks(x1, z1, x2, z2) {
    for (const s of this.smokes) {
      if (s.t < 0.75 || s.life < 0.6) continue;
      const r = s.radiusNow * 0.88;
      if (r < 0.8) continue;
      const dx = x2 - x1, dz = z2 - z1;
      const len2 = dx * dx + dz * dz;
      let t = 0;
      if (len2 > 1e-6) t = clamp(((s.x - x1) * dx + (s.z - z1) * dz) / len2, 0, 1);
      const cx = x1 + dx * t, cz = z1 + dz * t;
      if (Math.hypot(s.x - cx, s.z - cz) < r) return true;
    }
    return false;
  }

  _onBotShot(bot, hit) {
    const p = this.player;
    const dist = Math.hypot(p.x - bot.x, p.z - bot.z);
    const muzzle = bot.getMuzzleWorld(new THREE.Vector3());
    const target = new THREE.Vector3(p.x, p.y + this._eyeHeight(p) - 0.12, p.z);
    if (!hit) {
      const ang = Math.random() * Math.PI * 2;
      const r = 0.5 + Math.random() * 1.7;
      target.x += Math.cos(ang) * r;
      target.y += (Math.random() - 0.5) * 1.3;
      target.z += Math.sin(ang) * r;
    }
    this._spawnTracer(muzzle, target, 0xff9a55, 0.8);
    this.sfx.botShot(dist);
    if (hit) {
      const dmg = Math.max(3, Math.round(bot.damage * (0.8 + Math.random() * 0.45)));
      this._damagePlayer(dmg);
    }
  }

  _damagePlayer(amount) {
    if (this.phase !== 'playing') return;
    const p = this.player;
    p.health = Math.max(0, p.health - amount);
    p.shake = Math.min(1, p.shake + 0.4);
    this.sfx.hurt();
    this.onEvent({ type: 'damage', amount });
    this.pushHud(true);
    if (p.health <= 0) this._gameOver();
  }

  _gameOver(reason = '') {
    const p = this.player;
    this.phase = 'over';
    p.fireHeld = false;
    p.adsInput = false;
    this.touch.firing = false;
    p.deathT = 0;
    this._setViewModelVisible();
    for (const k in this.muzzleFlashes) this.muzzleFlashes[k].visible = false;

    const shots = this.stats.shotsFired;
    const accuracy = shots > 0 ? Math.round((this.stats.shotsHit / shots) * 100) : 0;
    const out = {
      score: this.stats.score,
      wave: this.waveState.wave,
      kills: this.stats.kills,
      headshots: this.stats.headshots,
      shotsFired: shots,
      shotsHit: this.stats.shotsHit,
      accuracy,
      time: this.time,
      earned: this.stats.earned,
      grenadeKills: this.stats.grenadeKills,
      wavesCleared: this.stats.wavesCleared,
      mapId: this.world.id,
      mapName: this.world.name,
    };

    // Career progression (persisted across runs)
    const prevRank = rankInfo(readCareer().xp || 0);
    const careerResult = recordRun({
      kills: this.stats.kills,
      headshots: this.stats.headshots,
      wavesCleared: this.stats.wavesCleared,
      earned: this.stats.earned,
    });
    out.career = careerResult;
    if (careerResult.rank.level > prevRank.level) this.sfx.rankUp();

    let best = { score: 0, wave: 0 };
    try {
      const raw = localStorage.getItem(BEST_KEY);
      if (raw) best = JSON.parse(raw) || best;
    } catch { best = { score: 0, wave: 0 }; }
    const isNewBest = out.score > (best.score || 0);
    if (isNewBest) {
      best = { score: out.score, wave: out.wave };
    } else if (out.wave > (best.wave || 0)) {
      best = { score: best.score || 0, wave: out.wave };
    }
    try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch { /* ignore */ }
    out.bestScore = best.score || 0;
    out.bestWave = best.wave || 0;
    out.isNewBest = isNewBest;
    out.failReason = reason || '';

    this.sfx.gameOver();
    this.onGameOver(out);
  }

  // ============================================================
  //  Effects
  // ============================================================
  _spawnTracer(from, to, color = 0xffe3a0, opacity = 0.85) {
    if (this.tracers.length > 34) {
      const old = this.tracers.shift();
      this.scene.remove(old.line);
      old.line.geometry.dispose();
      old.line.material.dispose();
    }
    const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const mat = new THREE.LineBasicMaterial({
      color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    line.renderOrder = 5;
    this.scene.add(line);
    this.tracers.push({ line, life: 0.075, max: 0.075 });
  }

  _spawnDecal(point, normal) {
    if (this.decals.length >= 60) {
      const old = this.decals.shift();
      this.decalsGroup.remove(old);
    }
    const m = new THREE.Mesh(this.decalGeo, this.decalMat);
    m.position.copy(point).addScaledVector(normal, 0.012);
    m.lookAt(point.clone().add(normal));
    m.rotateZ(Math.random() * Math.PI * 2);
    const s = 0.8 + Math.random() * 0.5;
    m.scale.set(s, s, s);
    m.renderOrder = 2;
    this.decalsGroup.add(m);
    this.decals.push(m);
  }

  _updateEffects(dt) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.scene.remove(t.line);
        t.line.geometry.dispose();
        t.line.material.dispose();
        this.tracers.splice(i, 1);
      } else {
        t.line.material.opacity = 0.9 * (t.life / t.max);
      }
    }
    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) {
        for (const k in this.muzzleFlashes) this.muzzleFlashes[k].visible = false;
      }
    }
  }

  // ============================================================
  //  Main loop
  // ============================================================
  _eyeHeight(p) {
    return EYE_STAND + (EYE_CROUCH - EYE_STAND) * p.crouchT;
  }

  _tick(now) {
    this.raf = requestAnimationFrame(this._tick);
    let dt = (now - this._last) / 1000;
    this._last = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, 0.05);

    if (this.phase === 'menu') this._updateMenu(dt);
    else if (this.phase === 'playing') {
      this._updateGrenades(dt);
      if (this.phase === 'playing') this._updatePlaying(dt);
    } else if (this.phase === 'over') this._updateOver(dt);

    if (this.phase !== 'paused') {
      this.world.update(dt);
      this._updateEffects(dt);
    }
    this.renderer.render(this.scene, this.camera);
  }

  _updateMenu(dt) {
    this.menuTime += dt;
    const t = this.menuTime * 0.085;
    const r = 12.5;
    this.camera.position.set(Math.cos(t) * r, 7.4 + Math.sin(t * 1.7) * 0.5, Math.sin(t) * r);
    this.camera.lookAt(0, 1.5, 0);
    if (Math.abs(this.camera.fov - 62) > 0.05) {
      this.camera.fov = 62;
      this.camera.updateProjectionMatrix();
    }
  }

  _updateOver(dt) {
    const p = this.player;
    p.deathT += dt;
    const t = Math.min(1, p.deathT / 0.75);
    const e = 1 - Math.pow(1 - t, 3);
    const eye = p.eye;
    this.camera.position.set(p.x, p.y + eye + (0.35 - eye) * e, p.z);
    this.camera.rotation.set(p.pitch * (1 - e * 0.65), p.yaw, 0.55 * e);
  }

  _updatePlaying(dt) {
    const p = this.player;
    const touch = this.touch;

    // Armory overlay is open between waves: freeze player input, keep view steady
    if (this.shopOpen) {
      p.fireHeld = false;
      p.adsInput = false;
      p.sprinting = false;
      p.moveSpeed = 0;
      p.vx = 0; p.vz = 0;
      touch.firing = false;
      touch.moveX = 0; touch.moveY = 0;
      p.recoilPitch *= Math.exp(-7.5 * dt);
      p.recoilYaw *= Math.exp(-7.5 * dt);
      p.bloom *= Math.exp(-4.5 * dt);
      p.shake *= Math.exp(-8 * dt);
      if (p.ads > 0) p.ads = Math.max(0, p.ads - dt * 8);
      const eye = this._eyeHeight(p);
      this.camera.position.set(p.x, p.y + eye, p.z);
      this.camera.rotation.set(p.pitch, p.yaw, 0);
      const wShop = WEAPONS[p.weaponId];
      const shopFov = BASE_FOV + (wShop.adsFov - BASE_FOV) * p.ads;
      if (Math.abs(this.camera.fov - shopFov) > 0.02) {
        this.camera.fov = shopFov;
        this.camera.updateProjectionMatrix();
      }
      this.pushHud(false);
      return;
    }

    this.time += dt;

    // ---------- Movement input (rebindable) ----------
    let inX = 0, inZ = 0;
    if (this._down('right')) inX += 1;
    if (this._down('left')) inX -= 1;
    if (this._down('forward')) inZ += 1;
    if (this._down('back')) inZ -= 1;
    inX += touch.moveX;
    inZ += touch.moveY;
    const inLen = Math.hypot(inX, inZ);
    if (inLen > 1) { inX /= inLen; inZ /= inLen; }

    // Crouch
    const crouchHeld = this._down('crouch') || touch.crouch;
    p.crouching = crouchHeld;
    p.crouchT += ((crouchHeld ? 1 : 0) - p.crouchT) * Math.min(1, dt * 10);

    // ADS
    const adsWant = (this.isTouch ? touch.ads : (p.adsInput || this._down('ads'))) && p.reloading <= 0 && p.switchTimer <= 0;
    p.ads += ((adsWant ? 1 : 0) - p.ads) * Math.min(1, dt * 13);
    const adsF = p.ads;

    // Sprint
    p.sprinting = !this.isTouch && this._down('sprint') && !crouchHeld && !adsWant && p.reloading <= 0 && inZ > 0.1 && p.grounded;

    // Speed
    let speed = 4.5;
    if (p.sprinting) speed *= 1.48;
    speed *= 1 - p.crouchT * 0.45;
    speed *= 1 - adsF * 0.36;
    if (p.reloading > 0) speed *= 0.92;

    const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
    const desiredX = (-sy * inZ + cy * inX) * speed;
    const desiredZ = (-cy * inZ - sy * inX) * speed;
    const accel = p.grounded ? 1 - Math.exp(-13 * dt) : 1 - Math.exp(-2.5 * dt);
    p.vx += (desiredX - p.vx) * accel;
    p.vz += (desiredZ - p.vz) * accel;

    // Jump / gravity
    if (this.wantJump) {
      if (p.grounded) { p.vy = JUMP_V; p.grounded = false; this.sfx.step?.(); }
      this.wantJump = false;
    }
    p.vy -= GRAVITY * dt;

    // Horizontal collision
    const playerH = PLAYER_H + (CROUCH_H - PLAYER_H) * p.crouchT;
    let nx = p.x + p.vx * dt;
    let nz = p.z + p.vz * dt;
    [nx, nz] = resolveCircle(nx, nz, PLAYER_R, p.y, playerH, this.world.colliders);
    const lim = this.world.half - 0.55;
    p.x = Math.max(-lim, Math.min(lim, nx));
    p.z = Math.max(-lim, Math.min(lim, nz));

    // Vertical collision
    const wasGrounded = p.grounded;
    p.y += p.vy * dt;
    const gY = groundHeightAt(p.x, p.z, PLAYER_R * 0.9, p.y, this.world.colliders);
    if (p.y <= gY && p.vy <= 0) {
      if (!wasGrounded && p.vy < -2.2) {
        p.shake = Math.min(1, p.shake + Math.min(0.35, Math.abs(p.vy) * 0.03));
        p.landDip = Math.min(0.09, Math.abs(p.vy) * 0.007);
      }
      p.y = gY;
      p.vy = 0;
      p.grounded = true;
    } else if (p.y > gY + 0.02) {
      p.grounded = false;
    }

    // Keep the player from walking through living bots
    for (const b of this.bots) {
      if (!b.alive) continue;
      const bx = p.x - b.x, bz = p.z - b.z;
      const d = Math.hypot(bx, bz);
      const minD = 0.72;
      if (p.y < 1.6 && d > 0.0001 && d < minD) {
        const push = (minD - d) * 0.5;
        p.x += (bx / d) * push;
        p.z += (bz / d) * push;
      }
    }

    const hs = Math.hypot(p.vx, p.vz);
    p.moveSpeed = hs;
    p.bobT += dt * (hs * 1.75);
    p.strafeTilt += ((-inX) - p.strafeTilt) * Math.min(1, dt * 8);
    p.landDip = (p.landDip || 0) * Math.exp(-10 * dt);

    // ---------- Timers ----------
    if (p.fireCooldown > 0) p.fireCooldown -= dt;
    const rec = Math.exp(-7.5 * dt);
    p.recoilPitch *= rec;
    p.recoilYaw *= rec;
    p.bloom *= Math.exp(-4.5 * dt);
    p.shake *= Math.exp(-8 * dt);

    if (p.switchTimer > 0) {
      p.switchTimer -= dt;
      if (p.switchTimer <= 0) {
        p.switchTimer = 0;
        if (p.pendingWeapon) {
          p.weaponId = p.pendingWeapon;
          p.pendingWeapon = null;
          this._setViewModelVisible();
          this.pushHud(true);
        }
      }
    }
    if (p.reloading > 0) {
      p.reloading -= dt;
      if (p.reloading <= 0) {
        p.reloading = 0;
        const w = WEAPONS[p.weaponId];
        const a = p.ammo[p.weaponId];
        const load = Math.min(w.mag - a.mag, a.reserve);
        a.mag += load;
        a.reserve -= load;
        this.pushHud(true);
      }
    }

    // ---------- Camera transform ----------
    const eye = this._eyeHeight(p);
    p.eye = eye;
    const bob = p.grounded ? Math.min(1, hs / 4.5) : 0;
    const bobMul = 1 - adsF * 0.65;
    const bobY = Math.sin(p.bobT * 2) * 0.028 * bob * bobMul;
    const bobX = Math.cos(p.bobT) * 0.018 * bob * bobMul;
    const shX = (Math.random() - 0.5) * p.shake * 0.035;
    const shY = (Math.random() - 0.5) * p.shake * 0.035;
    const landDip = p.landDip || 0;
    const sprintRoll = p.sprinting ? 0.008 : 0;

    this.camera.position.set(p.x + bobX, p.y + eye + bobY - landDip, p.z);
    this.camera.rotation.set(
      p.pitch + p.recoilPitch + shX + landDip * 0.35,
      p.yaw + p.recoilYaw + shY,
      p.strafeTilt * 0.018 + sprintRoll * p.strafeTilt
    );

    const wNow = WEAPONS[p.weaponId];
    const sprintFov = (p.sprinting && adsF < 0.05) ? 4 : 0;
    const targetFov = BASE_FOV + (wNow.adsFov - BASE_FOV) * adsF + sprintFov;
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    // ---------- Firing ----------
    if (p.fireHeld || touch.firing || this._down('fire')) {
      if (wNow.auto) this.tryFire();
    }

    // ---------- Waves + bots ----------
    this._updateWaves(dt);
    const pEyeY = p.y + eye;
    const botCtxPlayer = {
      x: p.x, y: p.y, z: p.z,
      moveSpeed: p.moveSpeed, sprinting: p.sprinting, crouching: p.crouching,
    };
    for (let i = this.bots.length - 1; i >= 0; i--) {
      const b = this.bots[i];
      if (b.removeMe) {
        b.dispose();
        this.bots.splice(i, 1);
        continue;
      }
      const dist = Math.hypot(p.x - b.x, p.z - b.z);
      let canSee = false;
      if (b.alive && dist < 38) {
        canSee = hasLineOfSight(b.x, 1.45, b.z, p.x, pEyeY, p.z, this.world.colliders);
        if (canSee && this.smokes.length && this._smokeBlocks(b.x, b.z, p.x, p.z)) canSee = false;
      }
      b.update(dt, {
        player: botCtxPlayer,
        canSee,
        dist,
        onBotShot: (bot, hit) => this._onBotShot(bot, hit),
      });
    }
    // Bot-bot separation
    for (let i = 0; i < this.bots.length; i++) {
      const a = this.bots[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < this.bots.length; j++) {
        const b = this.bots[j];
        if (!b.alive) continue;
        const dx = a.x - b.x, dz = a.z - b.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.0001 && d < 0.8) {
          const push = (0.8 - d) * 0.5;
          const ux = dx / d, uz = dz / d;
          a.x += ux * push; a.z += uz * push;
          b.x -= ux * push; b.z -= uz * push;
        }
      }
    }

    // ---------- Viewmodel ----------
    this._updateViewModel(dt);

    // ---------- HUD ----------
    this.pushHud(false);
  }

  _updateViewModel(dt) {
    const p = this.player;
    const w = WEAPONS[p.weaponId];
    const ads = p.ads;
    const g = this.vm[p.weaponId];
    if (!g) return;

    const hip = (g.userData && g.userData.basePos) ? g.userData.basePos : w.vmHip;
    const adsPos = w.vmAds;
    let px = hip[0] + (adsPos[0] - hip[0]) * ads;
    let py = hip[1] + (adsPos[1] - hip[1]) * ads;
    let pz = hip[2] + (adsPos[2] - hip[2]) * ads;

    // Reload dip
    let dip = 0;
    if (p.reloading > 0 && p.reloadDuration > 0) {
      const prog = clamp(1 - p.reloading / p.reloadDuration, 0, 1);
      dip = Math.sin(Math.PI * prog);
      py -= dip * 0.26;
      pz += dip * 0.04;
    }
    // Swap lowering
    let swLower = 0;
    if (p.switchTimer > 0) {
      const s = clamp(1 - p.switchTimer / SWITCH_TIME, 0, 1);
      swLower = Math.sin(Math.PI * s);
      py -= swLower * 0.3;
    }

    // Bob
    const hs = Math.hypot(p.vx, p.vz);
    const moveFrac = p.grounded ? Math.min(1, hs / 4.5) : 0;
    const bobScale = (1 - ads * 0.82) * moveFrac;
    px += Math.cos(p.bobT * 0.5) * 0.011 * bobScale;
    py += Math.abs(Math.sin(p.bobT * 0.5)) * 0.012 * bobScale;

    // Recoil kick
    this.vmRecoil *= Math.exp(-13 * dt);
    pz += this.vmRecoil * 0.04;
    py += this.vmRecoil * 0.006;

    g.position.set(px, py, pz);
    g.rotation.set(
      this.vmRecoil * 0.08 - dip * 0.55 + swLower * 0.4,
      (1 - ads) * w.vmYaw - dip * 0.18,
      dip * 0.35
    );
  }

  // ============================================================
  //  HUD sync
  // ============================================================
  _hudSnapshot() {
    const p = this.player;
    const w = WEAPONS[p.weaponId];
    const a = p.ammo[p.weaponId];
    const ws = this.waveState;
    const alive = this.bots.reduce((n, b) => n + (b.alive ? 1 : 0), 0);
    return {
      health: Math.ceil(p.health),
      ammo: a.mag,
      reserve: a.reserve,
      weapon: w.name,
      weaponId: w.id,
      weaponCls: w.cls,
      reloading: p.reloading > 0,
      ads: p.ads > 0.5,
      score: this.stats.score,
      wave: this.waveState.wave || 1,
      enemies: alive + this.waveState.spawnQueue,
      kills: this.stats.kills,
      money: this.money,
      frag: p.nades.frag,
      smoke: p.nades.smoke,
      owned: { ...this.owned },
      scope: !!(w.scope && p.ads > 0.55),
      targetKills: ws.targetKills || 0,
      killsDone: ws.killsDone || 0,
      timeLeft: Math.max(0, Math.ceil(ws.timeLeft || 0)),
      timeLimit: ws.timeLimit || 0,
    };
  }

  pushHud(force) {
    const data = this._hudSnapshot();
    const ownedKey = Object.keys(data.owned).filter((k) => data.owned[k]).join(',');
    const key = `${data.health}|${data.ammo}|${data.reserve}|${data.weaponId}|${data.reloading}|${data.ads}|${data.score}|${data.wave}|${data.enemies}|${data.kills}|${data.money}|${data.frag}|${data.smoke}|${data.scope}|${data.timeLeft}|${data.killsDone}|${data.targetKills}|${ownedKey}`;
    if (force || key !== this.lastHudKey) {
      this.lastHudKey = key;
      this.onHud(data);
    }
  }
}
