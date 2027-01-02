// Humanoid enemy bots for Strike Zone — articulated capsule limbs, tactical
// vest with pouches, textured face, helmet / cap / bare-head variants.
import * as THREE from 'three';
import { resolveCircle } from './world';

const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();

function limb(geo, mat, ax, ay, az, bx, by, bz, baseLen) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const len = Math.hypot(dx, dy, dz) || 0.001;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  _v.set(dx / len, dy / len, dz / len);
  _q.setFromUnitVectors(UP, _v);
  mesh.quaternion.copy(_q);
  mesh.scale.set(1, len / baseLen, 1);
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  return mesh;
}

export class Bot {
  constructor(scene, world, x, z, cfg, shared, sceneCamera) {
    this.scene = scene;
    this.world = world;
    this.cfg = cfg;
    this.shared = shared;
    this.camera = sceneCamera;

    this.name = cfg.name;
    this.x = x;
    this.z = z;
    this.yaw = Math.random() * Math.PI * 2;

    this.hp = cfg.hp;
    this.maxHp = cfg.hp;
    this.speed = cfg.speed;
    this.damage = cfg.damage;
    this.accuracy = cfg.accuracy;
    this.reaction = cfg.reaction;

    this.alive = true;
    this.removeMe = false;

    // AI state
    this.alerted = false;
    this.lastSeen = 99;
    this.reactionTimer = 0;
    this.burstLeft = 0;
    this.burstCooldown = 0.4 + Math.random() * 0.6;
    this.fireTimer = 0;
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.strafeTimer = 0.8 + Math.random() * 1.4;
    this.roamX = (Math.random() - 0.5) * 5;
    this.roamZ = (Math.random() - 0.5) * 5;
    this.detour = 0;
    this.detourDir = 1;
    this.stuckTimer = 0;
    this.lastX = x;
    this.lastZ = z;

    // Animation state
    this.walkPhase = Math.random() * 10;
    this.moveAmt = 0;
    this.kick = 0;
    this.flashTimer = 0;
    this.flash = 0;
    this.deathT = 0;
    this.deadTimer = 0;
    this._flashOn = false;

    this._build();
  }

  _build() {
    const s = this.shared;
    const cfg = this.cfg;
    const outfit = cfg.outfit || {};
    const face = cfg.face || {};

    // ---- Per-bot materials (separate so each bot can flash independently) ----
    const M = (o) => new THREE.MeshStandardMaterial(o);
    this.mats = {
      jacket: M({ map: outfit.jacketTex || null, color: outfit.jacketTex ? 0xffffff : (outfit.jacket || '#4c5238'), roughness: 0.93 }),
      pants: M({ map: outfit.pantsTex || null, color: outfit.pantsTex ? 0xffffff : (outfit.pants || '#3a3d2c'), roughness: 0.94 }),
      vest: M({ color: outfit.vest || 0x252a22, roughness: 0.86, metalness: 0.04 }),
      dark: M({ color: 0x17181b, roughness: 0.72, metalness: 0.08 }),
      skin: M({ color: face.skin || '#b98a63', roughness: 0.82 }),
      hair: M({ color: face.hair || '#2a1c12', roughness: 0.92 }),
      cap: M({ color: outfit.capColor || 0x2c2f28, roughness: 0.9 }),
      helmet: M({ color: outfit.helmet || 0x3a4034, roughness: 0.78, metalness: 0.06 }),
      head: M({ map: face.tex || null, color: face.tex ? 0xffffff : (face.skin || '#b98a63'), roughness: 0.78 }),
      gunMetal: M({ color: 0x1c1e21, roughness: 0.48, metalness: 0.55 }),
    };
    const mats = this.mats;
    this.flashMats = [mats.jacket, mats.pants, mats.vest, mats.dark, mats.skin, mats.hair, mats.cap, mats.helmet, mats.head];
    for (const m of this.flashMats) {
      m.emissive = new THREE.Color(0xff2a00);
      m.emissiveIntensity = 0;
    }

    const mk = (geo, mat, castShadow = true) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = false;
      return mesh;
    };

    // ---- Root ----
    const g = new THREE.Group();
    g.rotation.order = 'YXZ';
    g.position.set(this.x, 0, this.z);
    this.group = g;

    // ---- Legs (hip pivot → knee pivot → boot) ----
    const buildLeg = (side) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.105, 0.89, 0);
      const thigh = mk(s.thighGeo, mats.pants);
      thigh.position.y = -0.21;
      hip.add(thigh);
      // cargo pocket
      const pocket = mk(s.pocketGeo, mats.pants);
      pocket.position.set(side * 0.072, -0.2, 0.015);
      pocket.scale.set(1, 1, 1);
      hip.add(pocket);

      const knee = new THREE.Group();
      knee.position.set(0, -0.42, 0);
      hip.add(knee);
      const shin = mk(s.shinGeo, mats.pants);
      shin.position.y = -0.195;
      knee.add(shin);
      const pad = mk(s.kneePadGeo, mats.vest);
      pad.position.set(0, -0.005, 0.065);
      knee.add(pad);
      const boot = mk(s.bootGeo, mats.dark);
      boot.position.set(0, -0.415, 0.055);
      knee.add(boot);
      const bootCuff = mk(s.bootCuffGeo, mats.dark);
      bootCuff.position.set(0, -0.335, 0.008);
      knee.add(bootCuff);
      return { hip, knee };
    };
    const legL = buildLeg(-1);
    const legR = buildLeg(1);
    this.legL = legL.hip;
    this.legR = legR.hip;
    this.kneeL = legL.knee;
    this.kneeR = legR.knee;
    g.add(this.legL, this.legR);

    // ---- Upper body ----
    const upper = new THREE.Group();
    this.upper = upper;
    g.add(upper);

    // Hips + belt
    const hips = mk(s.hipGeo, mats.pants);
    hips.position.y = 0.985;
    upper.add(hips);
    const belt = mk(s.beltGeo, mats.dark);
    belt.position.y = 1.075;
    upper.add(belt);
    const buckle = mk(s.buckleGeo, mats.gunMetal);
    buckle.position.set(0, 1.075, 0.126);
    upper.add(buckle);

    // Torso (jacket)
    const torso = mk(s.torsoGeo, mats.jacket);
    torso.position.y = 1.27;
    torso.scale.set(1.26, 1, 0.76);
    upper.add(torso);

    // Plate carrier / tactical vest
    const vest = mk(s.vestGeo, mats.vest);
    vest.position.y = 1.3;
    upper.add(vest);
    const collar = mk(s.collarGeo, mats.vest);
    collar.position.y = 1.5;
    upper.add(collar);
    // Back panel + radio
    const backPlate = mk(s.backPlateGeo, mats.vest);
    backPlate.position.set(0, 1.31, -0.15);
    upper.add(backPlate);
    const radio = mk(s.radioGeo, mats.dark);
    radio.position.set(-0.11, 1.43, -0.17);
    upper.add(radio);
    const antenna = mk(s.antennaGeo, mats.dark);
    antenna.position.set(-0.13, 1.53, -0.17);
    upper.add(antenna);
    // Shoulder straps
    for (const sx of [-1, 1]) {
      const strap = mk(s.strapGeo, mats.vest);
      strap.position.set(sx * 0.125, 1.48, 0.0);
      upper.add(strap);
    }
    // Mag pouches (front) + side pouch
    for (const px of [-0.1, 0, 0.1]) {
      const pouch = mk(s.pouchGeo, mats.dark);
      pouch.position.set(px, 1.16, 0.16);
      upper.add(pouch);
      const flap = mk(s.flapGeo, mats.vest);
      flap.position.set(px, 1.2, 0.165);
      upper.add(flap);
    }
    const sidePouch = mk(s.pouchGeo, mats.dark);
    sidePouch.position.set(0.195, 1.14, 0.01);
    sidePouch.rotation.y = Math.PI / 2;
    upper.add(sidePouch);

    // Neck + head
    const neck = mk(s.neckGeo, mats.skin);
    neck.position.y = 1.565;
    upper.add(neck);
    const head = mk(s.headGeo, mats.head);
    head.position.set(0, 1.645, 0.005);
    head.scale.set(0.95, 1.1, 1.0);
    upper.add(head);
    for (const sx of [-1, 1]) {
      const ear = mk(s.earGeo, mats.skin);
      ear.position.set(sx * 0.137, 1.64, 0.005);
      upper.add(ear);
    }

    // Headgear variants
    const gear = cfg.headgear || 'helmet';
    if (gear === 'helmet') {
      const dome = mk(s.helmetGeo, mats.helmet);
      dome.position.set(0, 1.675, -0.005);
      upper.add(dome);
      const rim = mk(s.helmetRimGeo, mats.helmet);
      rim.position.set(0, 1.7, 0.0);
      upper.add(rim);
      const band = mk(s.goggleStrapGeo, mats.dark);
      band.position.set(0, 1.71, 0.01);
      upper.add(band);
      const goggle = mk(s.goggleGeo, mats.dark);
      goggle.position.set(0, 1.7, 0.142);
      upper.add(goggle);
      for (const sx of [-1, 1]) {
        const chin = mk(s.chinStrapGeo, mats.dark);
        chin.position.set(sx * 0.112, 1.578, 0.03);
        chin.rotation.z = sx * 0.18;
        upper.add(chin);
      }
    } else if (gear === 'cap') {
      const dome = mk(s.hairGeo, mats.cap);
      dome.position.set(0, 1.668, -0.004);
      dome.scale.set(1.05, 1.0, 1.04);
      upper.add(dome);
      const brim = mk(s.brimGeo, mats.cap);
      brim.position.set(0, 1.708, 0.168);
      brim.rotation.x = 0.14;
      upper.add(brim);
      // hair showing below the cap at the back/sides
      const backHair = mk(s.hairGeo, mats.hair);
      backHair.position.set(0, 1.64, -0.006);
      backHair.scale.set(0.98, 0.92, 0.98);
      upper.add(backHair);
    } else {
      const hair = mk(s.hairGeo, mats.hair);
      hair.position.set(0, 1.662, -0.004);
      hair.scale.set(1.0, 1.0, 1.02);
      upper.add(hair);
    }

    // ---- Arms (two-segment capsule bones in an aiming pose) ----
    const armPts = {
      rShoulder: [0.238, 1.44, 0.0], rElbow: [0.305, 1.09, 0.03], rHand: [0.142, 1.255, 0.2],
      lShoulder: [-0.238, 1.44, 0.0], lElbow: [-0.16, 1.14, 0.22], lHand: [0.1, 1.29, 0.49],
    };
    // Shoulder caps
    for (const sx of [-1, 1]) {
      const cap = mk(s.shoulderGeo, mats.jacket);
      cap.position.set(sx * 0.235, 1.435, 0.0);
      upper.add(cap);
    }
    const arm = (a, b, c) => {
      upper.add(limb(s.upperArmGeo, mats.jacket, a[0], a[1], a[2], b[0], b[1], b[2], s.armLen));
      upper.add(limb(s.foreArmGeo, mats.jacket, b[0], b[1], b[2], c[0], c[1], c[2], s.armLen));
      const glove = mk(s.handGeo, mats.dark);
      glove.position.set(c[0], c[1], c[2]);
      upper.add(glove);
    };
    arm(armPts.rShoulder, armPts.rElbow, armPts.rHand);
    arm(armPts.lShoulder, armPts.lElbow, armPts.lHand);

    // ---- Rifle held at the low ready / shouldered ----
    const gun = new THREE.Group();
    gun.position.set(0.135, 1.325, 0.34);
    this.gunBaseZ = 0.34;
    this.gun = gun;
    const gBody = mk(s.gunBodyGeo, mats.gunMetal);
    gun.add(gBody);
    const gBarrel = mk(s.gunBarrelGeo, mats.gunMetal);
    gBarrel.position.set(0, 0.012, 0.36);
    gun.add(gBarrel);
    const gStock = mk(s.gunStockGeo, mats.gunMetal);
    gStock.position.set(0, -0.012, -0.3);
    gun.add(gStock);
    const gHandguard = mk(s.gunHandguardGeo, mats.dark);
    gHandguard.position.set(0, -0.015, 0.22);
    gun.add(gHandguard);
    const gMag = mk(s.gunMagGeo, mats.gunMetal);
    gMag.position.set(0, -0.105, 0.02);
    gMag.rotation.x = 0.24;
    gun.add(gMag);
    const gSight = mk(s.gunSightGeo, mats.gunMetal);
    gSight.position.set(0, 0.07, 0.14);
    gun.add(gSight);
    const gMuzzle = mk(s.gunSightGeo, mats.gunMetal);
    gMuzzle.position.set(0, 0.012, 0.55);
    gun.add(gMuzzle);
    upper.add(gun);

    // Muzzle anchor + flash (in upper-body space)
    this.muzzle = new THREE.Object3D();
    this.muzzle.position.set(0.135, 1.337, 0.9);
    upper.add(this.muzzle);

    this.flashMesh = new THREE.Mesh(s.flashGeo, s.flashMat);
    this.flashMesh.position.copy(this.muzzle.position);
    this.flashMesh.visible = false;
    this.flashMesh.renderOrder = 8;
    upper.add(this.flashMesh);

    this.scene.add(g);

    // Floating health bar (billboarded)
    this.bar = new THREE.Group();
    this.bar.visible = false;
    this.bar.renderOrder = 6;
    const bg = new THREE.Mesh(s.barBgGeo, s.barBgMat);
    bg.renderOrder = 6;
    this.bar.add(bg);
    this.hpFill = new THREE.Mesh(s.barFgGeo, s.barFgMat);
    this.hpFill.position.set(-0.31, 0, 0.001);
    this.hpFill.renderOrder = 7;
    this.bar.add(this.hpFill);
    this.bar.position.set(this.x, 2.08, this.z);
    this.scene.add(this.bar);
  }

  takeDamage(dmg) {
    if (!this.alive) return false;
    this.hp -= dmg;
    this.flash = 0.16;
    if (!this._flashOn) {
      this._flashOn = true;
      for (const m of this.flashMats) m.emissiveIntensity = 0.9;
    }
    this.alerted = true;
    this.bar.visible = true;
    this.hpFill.scale.x = Math.max(0.001, this.hp / this.maxHp);
    if (this.hp <= 0) {
      this.die();
      return true;
    }
    return false;
  }

  die() {
    this.alive = false;
    this.deathT = 0;
    this.deadTimer = 0;
    this.bar.visible = false;
    this.flashMesh.visible = false;
    for (const m of this.flashMats) m.emissiveIntensity = 0;
    this._flashOn = false;
  }

  getMuzzleWorld(v) {
    this.group.updateMatrixWorld(true);
    return this.muzzle.getWorldPosition(v);
  }

  update(dt, ctx) {
    if (!this.alive) {
      this._updateDeath(dt);
      return;
    }

    const { player, canSee, dist, onBotShot } = ctx;

    // Hit flash decay
    if (this.flash > 0) {
      this.flash -= dt;
      if (this.flash <= 0 && this._flashOn) {
        this._flashOn = false;
        for (const m of this.flashMats) m.emissiveIntensity = 0;
      }
    }
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) this.flashMesh.visible = false;
    }
    this.kick *= Math.exp(-12 * dt);

    const dx = player.x - this.x;
    const dz = player.z - this.z;

    let mvx = 0;
    let mvz = 0;
    let faceYaw = this.yaw;
    let speedMul = 1;

    if (canSee && dist < 42) {
      this.lastSeen = 0;
      if (!this.alerted) {
        this.alerted = true;
        this.reactionTimer = this.reaction * (0.5 + Math.random() * 0.5);
      }
      // Combat: face the player, strafe/circle, keep pressure
      faceYaw = Math.atan2(dx, dz);
      this.reactionTimer -= dt;
      this.burstCooldown -= dt;

      this.strafeTimer -= dt;
      if (this.strafeTimer <= 0) {
        this.strafeTimer = 0.55 + Math.random() * 1.1;
        this.strafeDir = Math.random() < 0.5 ? -1 : 1;
      }
      const nx = dx / Math.max(0.001, dist);
      const nz = dz / Math.max(0.001, dist);
      let radial = 0;
      if (dist > 13) radial = 1;         // push in
      else if (dist < 6.5) radial = -0.85; // back off a bit
      else radial = 0.15;                  // keep pressure
      const strafeAmt = dist < 10 ? 1.0 : 0.75;
      mvx = nx * radial + -nz * this.strafeDir * strafeAmt;
      mvz = nz * radial + nx * this.strafeDir * strafeAmt;
      speedMul = dist > 18 ? 1.0 : 0.82;

      if (this.reactionTimer <= 0 && dist < 36) {
        if (this.burstLeft <= 0 && this.burstCooldown <= 0) {
          this.burstLeft = 2 + Math.floor(Math.random() * 4); // 2-5 round burst
          this.burstCooldown = 0.55 + Math.random() * 0.7;
          this.fireTimer = 0.05 + Math.random() * 0.08;
        }
        this.fireTimer -= dt;
        if (this.burstLeft > 0 && this.fireTimer <= 0) {
          this.fireTimer = 0.11 + Math.random() * 0.04;
          this.burstLeft -= 1;
          this.kick = 1;
          this.flashTimer = 0.055;
          this.flashMesh.visible = true;
          this.flashMesh.rotation.z = Math.random() * Math.PI * 2;
          this.flashMesh.scale.setScalar(0.75 + Math.random() * 0.4);

          // Hit chance: fair but threatening, scales with distance/movement
          let chance = this.accuracy - dist * 0.008;
          if (player.moveSpeed > 1.5) chance -= 0.08;
          if (player.sprinting) chance -= 0.06;
          if (player.crouching) chance -= 0.04;
          chance = Math.max(0.06, Math.min(0.72, chance));
          onBotShot(this, Math.random() < chance);
        }
      }
    } else {
      // Hunt/search: move toward last known player area, keep scanning
      this.burstLeft = 0;
      this.burstCooldown -= dt;
      this.lastSeen += dt;
      if (this.lastSeen > 8) this.alerted = false;
      const tx = player.x + this.roamX;
      const tz = player.z + this.roamZ;
      let ddx = tx - this.x;
      let ddz = tz - this.z;
      const dlen = Math.hypot(ddx, ddz);
      if (dlen > 1.0) {
        ddx /= dlen;
        ddz /= dlen;
        mvx = ddx;
        mvz = ddz;
        faceYaw = Math.atan2(ddx, ddz);
      } else {
        // reached roam point: pick a new one around player
        this.roamX = (Math.random() - 0.5) * 10;
        this.roamZ = (Math.random() - 0.5) * 10;
      }
      if (this.detour > 0) {
        this.detour -= dt;
        mvx = -ddz * this.detourDir;
        mvz = ddx * this.detourDir;
        faceYaw = Math.atan2(mvx, mvz);
      }
      this.strafeTimer -= dt;
      if (this.strafeTimer <= 0) {
        this.strafeTimer = 1.2 + Math.random() * 1.8;
        this.roamX = (Math.random() - 0.5) * 10;
        this.roamZ = (Math.random() - 0.5) * 10;
      }
      // run toward player when far/not alerted
      speedMul = this.alerted ? 1.0 : 0.92;
    }

    // Normalize movement
    const ml = Math.hypot(mvx, mvz);
    if (ml > 1) { mvx /= ml; mvz /= ml; }
    this.moveAmt += ((Math.min(1, ml) * speedMul) - this.moveAmt) * Math.min(1, dt * 10);

    // Integrate with collision
    const spd = this.speed * speedMul;
    if (ml > 0.01) {
      const nx2 = this.x + mvx * spd * dt;
      const nz2 = this.z + mvz * spd * dt;
      const [rx, rz] = resolveCircle(nx2, nz2, 0.34, 0, 1.8, this.world.colliders);
      const lim = this.world.half - 0.7;
      this.x = Math.max(-lim, Math.min(lim, rx));
      this.z = Math.max(-lim, Math.min(lim, rz));
    }

    // Stuck detection → sidestep detour
    this.stuckTimer += dt;
    if (this.stuckTimer > 0.65) {
      const moved = Math.hypot(this.x - this.lastX, this.z - this.lastZ);
      if (moved < 0.22 && ml > 0.15 && this.detour <= 0) {
        this.detour = 0.85;
        this.detourDir = Math.random() < 0.5 ? -1 : 1;
        this.roamX = (Math.random() - 0.5) * 8;
        this.roamZ = (Math.random() - 0.5) * 8;
      }
      this.lastX = this.x;
      this.lastZ = this.z;
      this.stuckTimer = 0;
    }

    // Smooth yaw
    let ym = faceYaw - this.yaw;
    ym = Math.atan2(Math.sin(ym), Math.cos(ym));
    this.yaw += ym * Math.min(1, dt * 7);

    // Apply transform
    this.group.position.set(this.x, 0, this.z);
    this.group.rotation.y = this.yaw;

    // Walk cycle: thigh swing + knee bend + body bob
    const amt = Math.min(1, this.moveAmt * 1.45);
    this.walkPhase += dt * spd * 3.3 * this.moveAmt;
    const swing = Math.sin(this.walkPhase) * 0.55 * amt;
    this.legL.rotation.x = swing;
    this.legR.rotation.x = -swing;
    this.kneeL.rotation.x = Math.max(0, -Math.sin(this.walkPhase - 0.55)) * 0.85 * amt;
    this.kneeR.rotation.x = Math.max(0, Math.sin(this.walkPhase - 0.55)) * 0.85 * amt;
    this.upper.position.y = Math.abs(Math.sin(this.walkPhase)) * 0.026 * amt - this.kick * 0.008;
    this.upper.rotation.z = Math.sin(this.walkPhase) * 0.018 * amt;
    this.upper.rotation.x = -this.kick * 0.014;
    this.gun.position.z = this.gunBaseZ - this.kick * 0.055;

    // Health bar billboard
    if (this.bar.visible) {
      this.bar.position.set(this.x, 2.08, this.z);
      this.bar.quaternion.copy(this.camera.quaternion);
      this.hpFill.scale.x = Math.max(0.001, this.hp / this.maxHp);
    }
  }

  _updateDeath(dt) {
    this.deadTimer += dt;
    this.deathT = Math.min(1, this.deathT + dt / 0.55);
    const e = 1 - Math.pow(1 - this.deathT, 3);
    this.group.position.set(this.x, e * 0.1, this.z);
    this.group.rotation.x = -e * Math.PI * 0.47;
    if (this.deadTimer > 3.4) {
      this.group.position.y = e * 0.1 - (this.deadTimer - 3.4) * 0.55;
    }
    if (this.deadTimer > 5.0) this.removeMe = true;
  }

  dispose() {
    this.scene.remove(this.group);
    this.scene.remove(this.bar);
    for (const m of Object.values(this.mats)) m.dispose();
  }
}
