import * as THREE from 'three';

/**
 * 15m-Class Titan System
 * - 8 Titans placed along the central avenue & side alleys
 * - State Machine: idle | patrol | detect | attack | stunned | defeated
 * - Independent Hitboxes:
 *   A) Nape (Red Weakpoint): high-speed (>= 18 m/s) approach -> Auto Twin-Blade Slash Kill
 *   B) Eyes (Secondary Weakpoint): accurate pass/close hit -> 5s Stun
 */
export class TitanManager {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.titans = [];
    this.difficulty = 3;
    this.hitMeshes = []; // Grapple-able titan bodies/shoulders
  }

  setDifficulty(level) {
    this.difficulty = Math.max(1, Math.min(10, Math.round(level)));
  }

  clear() {
    for (const t of this.titans) {
      this.scene.remove(t.root);
    }
    this.titans = [];
    this.hitMeshes = [];
  }

  spawnEightTitans() {
    this.clear();

    // 8 strategic positions along the 40m x 600m central avenue & nearby alleys
    // Facing angles varied so players experience both front (eye) and rear (nape) approaches
    const placements = [
      { x: -7,  z: -65,  yaw: Math.PI * 0.85, scale: 1.0 },
      { x: 9,   z: -135, yaw: -Math.PI * 0.75, scale: 1.05 },
      { x: -12, z: -210, yaw: Math.PI, scale: 0.95 },
      { x: 5,   z: -275, yaw: 0.25, scale: 1.1 },
      { x: -10, z: -345, yaw: Math.PI * 0.9, scale: 1.0 },
      { x: 11,  z: -415, yaw: -Math.PI * 0.85, scale: 1.05 },
      { x: -6,  z: -480, yaw: 0.1, scale: 1.15 },
      { x: 4,   z: -540, yaw: Math.PI, scale: 1.2 },
    ];

    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      const titan = this._createTitanMesh(p.scale, i);
      titan.root.position.set(p.x, 0, p.z);
      titan.root.rotation.y = p.yaw;
      titan.homePos = new THREE.Vector3(p.x, 0, p.z);
      this.scene.add(titan.root);
      this.titans.push(titan);
    }
  }

  _createTitanMesh(scale, index) {
    const root = new THREE.Group();
    const skinMat = new THREE.MeshLambertMaterial({
      map: this.world.textures.titanSkin,
      color: index % 2 === 0 ? 0xffffff : 0xf0d6c8,
    });
    const faceMat = new THREE.MeshLambertMaterial({
      map: this.world.textures.titanFace,
    });
    const hairMat = new THREE.MeshLambertMaterial({ color: index % 3 === 0 ? 0x3b2c23 : 0x5c4632 });
    const muscleMat = new THREE.MeshLambertMaterial({ color: 0xb87e68 });

    // 15m tall blocky Minecraft-Giant proportions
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

    // Blocky Minecraft Head with pixelated Titan face on +Z front face
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 13.8, 0.15);
    const headMats = [skinMat, skinMat, hairMat, skinMat, faceMat, hairMat];
    const head = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.5, 2.5), headMats);
    const hair = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.75, 2.65), hairMat);
    hair.position.set(0, 1.05, -0.05);
    headGroup.add(head, hair);
    root.add(headGroup);

    // A) NAPE WEAKPOINT HITBOX (Glowing Redstone-style voxel block on back of neck)
    const napeMat = new THREE.MeshBasicMaterial({
      map: this.world.textures.oreBlock,
      color: 0xff2233,
    });
    const napeMesh = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.7, 1.1), napeMat);
    napeMesh.position.set(0, 12.55, -1.45);
    root.add(napeMesh);

    const napeRing = new THREE.Mesh(
      new THREE.RingGeometry(1.25, 1.55, 4),
      new THREE.MeshBasicMaterial({ color: 0xff3b3b, side: THREE.DoubleSide })
    );
    napeRing.rotation.z = Math.PI / 4;
    napeRing.position.set(0, 12.55, -2.05);
    root.add(napeRing);

    // B) EYE SECONDARY WEAKPOINT HITBOX (Gold-block highlight)
    const eyeMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.75,
    });
    const eyeMesh = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.72, 0.55), eyeMat);
    eyeMesh.position.set(0, 14.05, 1.45);
    root.add(eyeMesh);

    root.scale.setScalar(scale);

    // Allow grappling onto torso & head
    torso.userData = { isTitanBody: true, titanIndex: index };
    head.userData = { isTitanBody: true, titanIndex: index };
    napeMesh.userData = { isTitanNape: true, titanIndex: index };
    eyeMesh.userData = { isTitanEye: true, titanIndex: index };
    this.hitMeshes.push(torso, head, napeMesh, eyeMesh);

    return {
      index,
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
      state: 'patrol', // idle | patrol | detect | attack | stunned | defeated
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
    return this.titans.filter((t) => t.alive).length;
  }

  getTotalCount() {
    return this.titans.length;
  }

  /**
   * Update Titan AI, animations, and check Player-vs-Weakpoint auto-slash intersections
   * Returns events: { type: 'nape_kill' | 'eye_stun' | 'titan_warning', position }
   */
  update(dt, playerPos, prevPlayerPos, playerSpeed) {
    const events = [];
    const speedFactor = THREE.MathUtils.lerp(0.75, 1.65, (this.difficulty - 1) / 9);
    const napeWorld = new THREE.Vector3();
    const eyeWorld = new THREE.Vector3();
    const segDir = new THREE.Vector3().subVectors(playerPos, prevPlayerPos);

    for (const t of this.titans) {
      if (!t.alive) {
        // Falling animation
        if (t.fallProgress < 1) {
          t.fallProgress = Math.min(1, t.fallProgress + dt * 1.15);
          t.root.rotation.x = t.fallProgress * (Math.PI * 0.48);
          t.root.position.y = -t.fallProgress * 1.2;
        }
        continue;
      }

      const toPlayer = new THREE.Vector3().subVectors(playerPos, t.root.position);
      const horizDist = Math.hypot(toPlayer.x, toPlayer.z);

      // State Machine
      if (t.state === 'stunned') {
        t.stunTimer -= dt;
        // Clutch face animation while stunned
        t.leftArm.rotation.x = THREE.MathUtils.lerp(t.leftArm.rotation.x, -2.2, dt * 6);
        t.rightArm.rotation.x = THREE.MathUtils.lerp(t.rightArm.rotation.x, -2.2, dt * 6);
        t.headGroup.rotation.z = Math.sin(performance.now() * 0.018) * 0.22;
        if (t.stunTimer <= 0) {
          t.state = 'detect';
          t.headGroup.rotation.z = 0;
        }
      } else {
        if (horizDist < 16 && playerPos.y < 18 * t.scale) {
          t.state = 'attack';
        } else if (horizDist < 75) {
          t.state = 'detect';
        } else {
          t.state = 'patrol';
        }

        if (t.state === 'patrol') {
          t.animPhase += dt * 2.1 * speedFactor;
          t.root.position.x += t.patrolDir * 2.2 * speedFactor * dt;
          if (Math.abs(t.root.position.x - t.homePos.x) > 10) {
            t.patrolDir *= -1;
          }
          t.leftLeg.rotation.x = Math.sin(t.animPhase) * 0.35;
          t.rightLeg.rotation.x = -Math.sin(t.animPhase) * 0.35;
          t.leftArm.rotation.x = -Math.sin(t.animPhase) * 0.25;
          t.rightArm.rotation.x = Math.sin(t.animPhase) * 0.25;
        } else if (t.state === 'detect') {
          // Slowly turn & lumber toward player, leaving room to flank behind
          const targetYaw = Math.atan2(toPlayer.x, toPlayer.z);
          let diff = targetYaw - t.root.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          t.root.rotation.y += Math.sign(diff) * Math.min(Math.abs(diff), dt * 0.65 * speedFactor);

          t.animPhase += dt * 3.0 * speedFactor;
          const step = 3.2 * speedFactor * dt;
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
          t.leftLeg.rotation.x = Math.sin(t.animPhase) * 0.45;
          t.rightLeg.rotation.x = -Math.sin(t.animPhase) * 0.45;
          t.leftArm.rotation.x = -0.6 + Math.sin(t.animPhase) * 0.3;
          t.rightArm.rotation.x = -0.6 - Math.sin(t.animPhase) * 0.3;
        } else if (t.state === 'attack') {
          t.animPhase += dt * 5.0;
          t.leftArm.rotation.x = -1.7 + Math.sin(t.animPhase) * 0.45;
          t.rightArm.rotation.x = -1.7 - Math.sin(t.animPhase) * 0.45;
          t.attackCooldown -= dt;
          if (t.attackCooldown <= 0) {
            t.attackCooldown = 2.4;
            events.push({ type: 'titan_warning', position: t.root.position.clone() });
          }
        }
      }

      // Pulse nape weakpoint beacon
      const pulse = 1 + Math.sin(performance.now() * 0.008) * 0.14;
      t.napeRing.scale.setScalar(pulse);

      // ---- Weakpoint Hitbox Detection (Segment-to-Sphere intersection for high-speed reliability) ----
      t.napeMesh.getWorldPosition(napeWorld);
      t.eyeMesh.getWorldPosition(eyeWorld);

      // A) NAPE KILL: forgiving intersection + approachable speed (>= 10 m/s, or >= 7 m/s when stunned)
      const requiredSpeed = t.state === 'stunned' ? 7 : 10;
      const napeDist = this._pointToSegmentDist(napeWorld, prevPlayerPos, playerPos, segDir);
      if (napeDist <= 5.8 * t.scale && playerSpeed >= requiredSpeed) {
        t.alive = false;
        t.state = 'defeated';
        t.napeMesh.visible = false;
        t.napeRing.visible = false;
        t.eyeMesh.visible = false;
        this.world.emitParticles(napeWorld, 28, 0xdc2626, 16, 0.85, 1.3);
        this.world.emitParticles(napeWorld, 16, 0xf8fafc, 10, 1.1, 1.5);
        events.push({ type: 'nape_kill', position: napeWorld.clone(), titan: t });
        continue;
      }

      // B) EYE STUN: accurate pass near eyes (speed >= 5 m/s) -> 5s Stun
      if (t.state !== 'stunned') {
        const eyeDist = this._pointToSegmentDist(eyeWorld, prevPlayerPos, playerPos, segDir);
        if (eyeDist <= 4.8 * t.scale && playerSpeed >= 5) {
          t.state = 'stunned';
          t.stunTimer = 5.0;
          this.world.emitParticles(eyeWorld, 18, 0xfacc15, 12, 0.65, 1.1);
          events.push({ type: 'eye_stun', position: eyeWorld.clone(), titan: t });
        }
      }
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
