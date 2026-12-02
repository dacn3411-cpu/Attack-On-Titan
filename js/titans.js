import * as THREE from 'three';

/**
 * 15m-Class Voxel Titan System with 3 Distinct Difficulty Tiers
 * - easy   (초급 · 훈련병): 5 Titans, slow patrol, wide nape hitbox (6.2m), NO devour
 * - normal (중급 · 조사병단): 8 Titans, standard speed, 4.8m nape hitbox, 2.2s grab escape window
 * - hard   (고급 · 리바이반): 12 Titans (with fast Abnormals!), tight 3.6m nape hitbox, 1.2s grab escape -> DEVOURED!
 */

export const DIFFICULTY_PRESETS = {
  easy: {
    label: '1단계 · 훈련병',
    titanCount: 5,
    speedMult: 0.55,
    turnRate: 0.35,
    napeRadius: 6.2,
    eyeRadius: 5.2,
    reqSpeed: 8,
    grabEnabled: false,
    grabDuration: 99,
    aimAssistRadius: 0.066,
    abnormalRatio: 0,
    fogNear: 180,
    fogFar: 680,
    hasBoss: false,
  },
  normal: {
    label: '2단계 · 조사병단',
    titanCount: 8,
    speedMult: 1.05,
    turnRate: 0.55,
    napeRadius: 5.0,
    eyeRadius: 4.4,
    reqSpeed: 11,
    grabEnabled: true,
    grabDuration: 2.2,
    aimAssistRadius: 0.050,
    abnormalRatio: 0.15,
    fogNear: 160,
    fogFar: 620,
    hasBoss: false,
  },
  hard: {
    label: '3단계 · 분대장 (안개)',
    titanCount: 10,
    speedMult: 1.4,
    turnRate: 0.68,
    napeRadius: 4.3,
    eyeRadius: 4.0,
    reqSpeed: 13,
    grabEnabled: true,
    grabDuration: 1.5,
    aimAssistRadius: 0.039,
    abnormalRatio: 0.35,
    fogNear: 35,
    fogFar: 215,
    hasBoss: false,
  },
  master: {
    label: '4단계 · 리바이반 (보스)',
    titanCount: 12,
    speedMult: 1.7,
    turnRate: 0.78,
    napeRadius: 3.9,
    eyeRadius: 3.7,
    reqSpeed: 14,
    grabEnabled: true,
    grabDuration: 1.2,
    aimAssistRadius: 0.037,
    abnormalRatio: 0.5,
    fogNear: 28,
    fogFar: 185,
    hasBoss: true,
  },
};

export class TitanManager {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.titans = [];
    this.tier = 'easy';
    this.preset = DIFFICULTY_PRESETS.easy;
    this.hitMeshes = [];

    // Grab / Devour danger tracking
    this.grabDanger = 0; // 0..1 (1 = DEVOURED!)
    this.grabbingTitan = null;
    this.devoured = false;

    // Pre-allocated scratch vectors for zero-GC 120Hz updates
    this._scratchNape = new THREE.Vector3();
    this._scratchEye = new THREE.Vector3();
    this._scratchSegDir = new THREE.Vector3();
    this._scratchToPlayer = new THREE.Vector3();
    this._scratchEvents = [];
  }

  setDifficultyTier(tier) {
    this.tier = DIFFICULTY_PRESETS[tier] ? tier : 'easy';
    this.preset = DIFFICULTY_PRESETS[this.tier];
  }

  getPreset() {
    return this.preset;
  }

  clear() {
    for (const t of this.titans) {
      this.scene.remove(t.root);
    }
    this.titans = [];
    this.hitMeshes = [];
    this.grabDanger = 0;
    this.grabbingTitan = null;
    this.devoured = false;
  }

  spawnForDifficulty() {
    this.clear();

    const allPlacements = [
      { x: -7,  z: -70,  yaw: Math.PI * 0.85, scale: 1.0 },
      { x: 9,   z: -140, yaw: -Math.PI * 0.75, scale: 1.05 },
      { x: -11, z: -215, yaw: Math.PI, scale: 0.98 },
      { x: 6,   z: -290, yaw: 0.25, scale: 1.1 },
      { x: -9,  z: -365, yaw: Math.PI * 0.9, scale: 1.02 },
      { x: 11,  z: -430, yaw: -Math.PI * 0.85, scale: 1.08 },
      { x: -6,  z: -490, yaw: 0.15, scale: 1.15 },
      { x: 5,   z: -545, yaw: Math.PI, scale: 1.18 },
      // Extra placements for Hard (12 Titans)
      { x: 13,  z: -105, yaw: -Math.PI * 0.5, scale: 1.0 },
      { x: -13, z: -255, yaw: Math.PI * 0.6, scale: 1.06 },
      { x: 12,  z: -395, yaw: -0.35, scale: 1.12 },
      { x: -12, z: -520, yaw: Math.PI * 0.8, scale: 1.22 },
    ];

    const count = this.preset.titanCount;
    for (let i = 0; i < count; i++) {
      const p = allPlacements[i];
      const isBoss = this.preset.hasBoss && i === count - 1;
      const isAbnormal = !isBoss && i > 0 && (i / count) < this.preset.abnormalRatio;
      const titanScale = isBoss ? 1.65 : p.scale;
      const titan = this._createTitanMesh(titanScale, i, isAbnormal, isBoss);
      titan.root.position.set(isBoss ? 0 : p.x, 0, isBoss ? -320 : p.z);
      titan.root.rotation.y = p.yaw;
      titan.homePos = new THREE.Vector3(isBoss ? 0 : p.x, 0, isBoss ? -320 : p.z);
      this.scene.add(titan.root);
      this.titans.push(titan);
    }
  }

  _createTitanMesh(scale, index, isAbnormal = false, isBoss = false) {
    const root = new THREE.Group();
    const skinMat = new THREE.MeshLambertMaterial({
      map: this.world.textures.titanSkin,
      color: isBoss ? 0xd97706 : isAbnormal ? 0xf2b8a2 : (index % 2 === 0 ? 0xffffff : 0xf0d6c8),
    });
    const faceMat = new THREE.MeshLambertMaterial({
      map: this.world.textures.titanFace,
    });
    const hairMat = new THREE.MeshLambertMaterial({
      color: isBoss ? 0x1c1917 : isAbnormal ? 0x7c2d12 : (index % 3 === 0 ? 0x3b2c23 : 0x5c4632),
    });
    const muscleMat = new THREE.MeshLambertMaterial({ color: isBoss ? 0x991b1b : isAbnormal ? 0xc2410c : 0xb87e68 });

    const legGeo = new THREE.BoxGeometry(1.75, 7.2, 1.75);
    const leftLeg = new THREE.Mesh(legGeo, skinMat);
    leftLeg.position.set(-1.25, 3.6, 0);
    const rightLeg = new THREE.Mesh(legGeo, skinMat);
    rightLeg.position.set(1.25, 3.6, 0);
    root.add(leftLeg, rightLeg);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(4.5, 5.4, 2.4), skinMat);
    torso.position.set(0, 9.9, 0);
    root.add(torso);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(4.1, 2.1, 2.55), muscleMat);
    chest.position.set(0, 11.0, 0.05);
    root.add(chest);

    const armGeo = new THREE.BoxGeometry(1.4, 6.2, 1.4);
    armGeo.translate(0, -2.7, 0);
    const leftArm = new THREE.Mesh(armGeo, skinMat);
    leftArm.position.set(-3.0, 12.2, 0);
    const rightArm = new THREE.Mesh(armGeo, skinMat);
    rightArm.position.set(3.0, 12.2, 0);
    root.add(leftArm, rightArm);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 13.8, 0.15);
    const headMats = [skinMat, skinMat, hairMat, skinMat, faceMat, hairMat];
    const head = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.5, 2.5), headMats);
    const hair = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.75, 2.65), hairMat);
    hair.position.set(0, 1.05, -0.05);
    headGroup.add(head, hair);
    root.add(headGroup);

    // A) HEAD/NECK WEAKPOINT (Glowing Redstone voxel collar + 360-degree beacon ring)
    const napeMat = new THREE.MeshBasicMaterial({
      map: this.world.textures.oreBlock,
      color: 0xff2233,
      transparent: true,
      opacity: 0.72,
    });
    const napeMesh = new THREE.Mesh(new THREE.BoxGeometry(2.75, 1.4, 2.75), napeMat);
    napeMesh.position.set(0, 13.1, 0.1);
    root.add(napeMesh);

    const napeRing = new THREE.Mesh(
      new THREE.RingGeometry(1.75, 2.15, 4),
      new THREE.MeshBasicMaterial({ color: 0xff3b3b, side: THREE.DoubleSide })
    );
    napeRing.rotation.z = Math.PI / 4;
    napeRing.position.set(0, 13.8, 1.55);
    root.add(napeRing);

    // B) EYE SECONDARY WEAKPOINT
    const eyeMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.75,
    });
    const eyeMesh = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.72, 0.55), eyeMat);
    eyeMesh.position.set(0, 14.05, 1.45);
    root.add(eyeMesh);

    root.scale.setScalar(scale);

    torso.userData = { isTitanBody: true, titanIndex: index };
    head.userData = { isTitanBody: true, titanIndex: index };
    napeMesh.userData = { isTitanNape: true, titanIndex: index };
    eyeMesh.userData = { isTitanEye: true, titanIndex: index };
    this.hitMeshes.push(torso, head, napeMesh, eyeMesh);

    return {
      index,
      isAbnormal,
      isBoss,
      hp: isBoss ? 2 : 1,
      hitCooldown: 0,
      root,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      headGroup,
      napeMesh,
      napeRing,
      eyeMesh,
      scale,
      state: 'patrol',
      stunTimer: 0,
      attackCooldown: 0,
      animPhase: Math.random() * Math.PI * 2,
      fallProgress: 0,
      patrolDir: index % 2 === 0 ? 1 : -1,
      homePos: new THREE.Vector3(),
      alive: true,
    };
  }

  getAliveCount() {
    let alive = 0;
    for (let i = 0; i < this.titans.length; i++) {
      if (this.titans[i].alive) alive++;
    }
    return alive;
  }

  getTotalCount() {
    return this.titans.length;
  }

  /**
   * Called when player fires wire or boosts to break out of a Titan's grab reach
   */
  escapeGrab() {
    if (this.grabDanger > 0.15) {
      this.grabDanger = 0;
      this.grabbingTitan = null;
      return true;
    }
    return false;
  }

  /**
   * Update Titan AI, Grab/Devour danger countdown, and weakpoint auto-slash intersections
   */
  update(dt, playerPos, prevPlayerPos, playerSpeed) {
    const events = this._scratchEvents;
    events.length = 0;
    const p = this.preset;
    const napeWorld = this._scratchNape;
    const eyeWorld = this._scratchEye;
    const segDir = this._scratchSegDir.subVectors(playerPos, prevPlayerPos);
    const toPlayer = this._scratchToPlayer;
    const nowMs = performance.now();

    let activeGrabber = null;

    for (let i = 0; i < this.titans.length; i++) {
      const t = this.titans[i];
      if (!t.alive) {
        if (t.fallProgress < 1) {
          t.fallProgress = Math.min(1, t.fallProgress + dt * 1.15);
          t.root.rotation.x = t.fallProgress * (Math.PI * 0.48);
          t.root.position.y = -t.fallProgress * 1.2;
        }
        continue;
      }

      toPlayer.subVectors(playerPos, t.root.position);
      const horizDist = Math.hypot(toPlayer.x, toPlayer.z);
      const speedMult = p.speedMult * (t.isAbnormal ? 1.45 : 1.0);

      if (t.state === 'stunned') {
        t.stunTimer -= dt;
        t.leftArm.rotation.x = THREE.MathUtils.lerp(t.leftArm.rotation.x, -2.2, dt * 6);
        t.rightArm.rotation.x = THREE.MathUtils.lerp(t.rightArm.rotation.x, -2.2, dt * 6);
        t.headGroup.rotation.z = Math.sin(nowMs * 0.018) * 0.22;
        if (t.stunTimer <= 0) {
          t.state = 'detect';
          t.headGroup.rotation.z = 0;
        }
      } else {
        const grabReach = 12.0 * t.scale;
        if (horizDist < grabReach && playerPos.y < 16.5 * t.scale) {
          t.state = 'attack';
          if (p.grabEnabled) {
            activeGrabber = t;
          }
        } else if (horizDist < 95) {
          t.state = 'detect';
        } else {
          t.state = 'patrol';
        }

        if (t.state === 'patrol') {
          t.animPhase += dt * 2.1 * speedMult;
          t.root.position.x += t.patrolDir * 2.4 * speedMult * dt;
          if (Math.abs(t.root.position.x - t.homePos.x) > 10) {
            t.patrolDir *= -1;
          }
          t.leftLeg.rotation.x = Math.sin(t.animPhase) * 0.35;
          t.rightLeg.rotation.x = -Math.sin(t.animPhase) * 0.35;
          t.leftArm.rotation.x = -Math.sin(t.animPhase) * 0.25;
          t.rightArm.rotation.x = Math.sin(t.animPhase) * 0.25;
        } else if (t.state === 'detect') {
          const targetYaw = Math.atan2(toPlayer.x, toPlayer.z);
          let diff = targetYaw - t.root.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          // Abnormals charge forward with heavy momentum (harder to turn sharply -> flanks expose their nape!)
          const effTurn = t.isAbnormal ? p.turnRate * 0.65 : p.turnRate;
          t.root.rotation.y += Math.sign(diff) * Math.min(Math.abs(diff), dt * effTurn);

          t.animPhase += dt * (t.isAbnormal ? 5.2 : 3.1) * speedMult;
          const step = (t.isAbnormal ? 6.2 : 3.4) * speedMult * dt;
          t.root.position.x = THREE.MathUtils.clamp(
            t.root.position.x + Math.sin(t.root.rotation.y) * step,
            -18,
            18
          );
          t.root.position.z = THREE.MathUtils.clamp(
            t.root.position.z + Math.cos(t.root.rotation.y) * step,
            -560,
            15
          );
          t.leftLeg.rotation.x = Math.sin(t.animPhase) * (t.isAbnormal ? 0.7 : 0.45);
          t.rightLeg.rotation.x = -Math.sin(t.animPhase) * (t.isAbnormal ? 0.7 : 0.45);
          t.leftArm.rotation.x = (t.isAbnormal ? -1.4 : -0.6) + Math.sin(t.animPhase) * 0.4;
          t.rightArm.rotation.x = (t.isAbnormal ? -1.4 : -0.6) - Math.sin(t.animPhase) * 0.4;
        } else if (t.state === 'attack') {
          // Turn slowly during grab lunge instead of instant 180-degree snap
          const targetYaw = Math.atan2(toPlayer.x, toPlayer.z);
          let diff = targetYaw - t.root.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          t.root.rotation.y += Math.sign(diff) * Math.min(Math.abs(diff), dt * p.turnRate * 0.8);

          t.animPhase += dt * 6.5;
          t.leftArm.rotation.x = -1.85 + Math.sin(t.animPhase) * 0.35;
          t.rightArm.rotation.x = -1.85 - Math.sin(t.animPhase) * 0.35;
          t.attackCooldown -= dt;
          if (t.attackCooldown <= 0) {
            t.attackCooldown = 1.6;
            events.push({ type: 'titan_warning', position: t.root.position.clone() });
          }
        }
      }

      const pulse = 1 + Math.sin(nowMs * 0.008) * 0.14;
      t.napeRing.scale.setScalar(pulse);

      // ---- 360-Degree Head/Neck Weakpoint Hitbox (Eye-Hand Aiming Focus) ----
      // Targetable from front/side/back when aiming & flying at speed; blocks passive slow head-stomp
      t.napeMesh.getWorldPosition(napeWorld);
      t.eyeMesh.getWorldPosition(eyeWorld);

      if (t.hitCooldown > 0) t.hitCooldown -= dt;

      const isNotStomp = playerPos.y <= 15.8 * t.scale && playerPos.y >= 9.0 * t.scale;
      const requiredSpeed = t.state === 'stunned' ? Math.max(6, p.reqSpeed - 4) : p.reqSpeed;
      const headDist = this._pointToSegmentDist(napeWorld, prevPlayerPos, playerPos, segDir);

      if (t.hitCooldown <= 0 && isNotStomp && headDist <= p.napeRadius * t.scale && playerSpeed >= requiredSpeed) {
        t.hp -= 1;
        if (t.hp > 0) {
          // Boss Titan 1st Hit -> Armor Shattered + brief stun!
          t.hitCooldown = 1.2;
          t.state = 'stunned';
          t.stunTimer = 3.5;
          this.world.emitParticles(napeWorld, 24, 0xfacc15, 16, 0.75, 1.4);
          events.push({ type: 'boss_armor_break', position: napeWorld.clone(), titan: t });
          continue;
        }
        t.alive = false;
        t.state = 'defeated';
        t.napeMesh.visible = false;
        t.napeRing.visible = false;
        t.eyeMesh.visible = false;
        if (this.grabbingTitan === t) {
          this.grabDanger = 0;
          this.grabbingTitan = null;
        }
        this.world.emitParticles(napeWorld, 22, 0xdc2626, 16, 0.75, 1.3);
        this.world.emitParticles(napeWorld, 14, 0xf8fafc, 10, 0.9, 1.4);
        events.push({ type: 'nape_kill', position: napeWorld.clone(), titan: t });
        continue;
      }

      if (t.state !== 'stunned') {
        const eyeDist = this._pointToSegmentDist(eyeWorld, prevPlayerPos, playerPos, segDir);
        if (eyeDist <= p.eyeRadius * t.scale && playerSpeed >= 5 && playerSpeed < requiredSpeed) {
          t.state = 'stunned';
          t.stunTimer = 5.0;
          if (this.grabbingTitan === t) {
            this.grabDanger = 0;
            this.grabbingTitan = null;
          }
          this.world.emitParticles(eyeWorld, 14, 0xfacc15, 12, 0.6, 1.1);
          events.push({ type: 'eye_stun', position: eyeWorld.clone(), titan: t });
        }
      }
    }

    // ---- Grab / Devour Countdown Logic (Normal & Hard) ----
    if (p.grabEnabled && activeGrabber && !this.devoured) {
      this.grabbingTitan = activeGrabber;
      this.grabDanger = Math.min(1, this.grabDanger + dt / p.grabDuration);
      if (this.grabDanger >= 1) {
        this.devoured = true;
        events.push({ type: 'devoured', titan: activeGrabber });
      }
    } else {
      this.grabDanger = Math.max(0, this.grabDanger - dt * 1.4);
      if (this.grabDanger === 0) this.grabbingTitan = null;
    }

    return events;
  }

  _pointToSegmentDist(pt, a, b, ab) {
    const lenSq = ab.lengthSq();
    if (lenSq < 1e-6) return pt.distanceTo(a);
    const t = THREE.MathUtils.clamp(
      ((pt.x - a.x) * ab.x + (pt.y - a.y) * ab.y + (pt.z - a.z) * ab.z) / lenSq,
      0,
      1
    );
    const cx = a.x + ab.x * t;
    const cy = a.y + ab.y * t;
    const cz = a.z + ab.z * t;
    return Math.hypot(pt.x - cx, pt.y - cy, pt.z - cz);
  }
}
