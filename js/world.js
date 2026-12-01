import * as THREE from 'three';

/**
 * Lightweight 60fps Walled City Environment (Shiganshina-inspired)
 * - 150m outer stone wall with spawn platform overlooking the central avenue
 * - 40m wide x 600m long central avenue
 * - 90+ European-style 3-5 story buildings using InstancedMesh (walls, roofs, windows)
 * - Separate AABB array for collision & sliding physics
 * - Pooled particle system (gas mist, sparks, crimson blood/steam)
 */
export class WalledCityWorld {
  constructor(scene) {
    this.scene = scene;
    this.buildingAABBs = []; // Array of THREE.Box3
    this.raycastMeshes = []; // Meshes valid for ODM wire grappling
    this.particles = [];
    this.particlePool = [];

    this._buildSkyAndLights();
    this._buildGroundAndAvenue();
    this._buildOuterWalls();
    this._buildBuildings();
    this._initParticlePool(180);
  }

  _buildSkyAndLights() {
    this.scene.background = new THREE.Color(0x8ec5e8);
    this.scene.fog = new THREE.Fog(0xa8d1ea, 160, 680);

    const hemi = new THREE.HemisphereLight(0xdff2ff, 0x5c5346, 0.85);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff5e0, 1.35);
    sun.position.set(160, 260, 120);
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(0x9ec5e6, 0.35);
    fill.position.set(-140, 100, -180);
    this.scene.add(fill);
  }

  _buildGroundAndAvenue() {
    // Wide city ground
    const groundGeo = new THREE.PlaneGeometry(700, 900);
    const groundMat = new THREE.MeshLambertMaterial({ color: 0x6f7368 });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -250);
    this.scene.add(ground);

    // Central Avenue: 40m wide, 600m long (z: +30 to -570)
    const roadGeo = new THREE.PlaneGeometry(40, 620);
    const roadMat = new THREE.MeshLambertMaterial({ color: 0x9b9589 });
    const road = new THREE.Mesh(roadGeo, roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.08, -270);
    this.scene.add(road);

    // Subtle cobblestone center lane strips
    const stripGeo = new THREE.PlaneGeometry(2.2, 600);
    const stripMat = new THREE.MeshBasicMaterial({ color: 0xb6afa2 });
    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(0, 0.12, -270);
    this.scene.add(strip);
  }

  _buildOuterWalls() {
    const wallMat = new THREE.MeshLambertMaterial({ color: 0x9c988e });
    const darkStoneMat = new THREE.MeshLambertMaterial({ color: 0x767268 });

    // South Starting Wall (150m tall, overlooking the city toward -Z)
    const southWall = new THREE.Mesh(new THREE.BoxGeometry(520, 150, 24), wallMat);
    southWall.position.set(0, 75, 65);
    this.scene.add(southWall);
    this.raycastMeshes.push(southWall);
    this.buildingAABBs.push(new THREE.Box3().setFromObject(southWall));

    // Gate Arch recess on South Wall
    const gate = new THREE.Mesh(new THREE.BoxGeometry(28, 34, 26), darkStoneMat);
    gate.position.set(0, 17, 65);
    this.scene.add(gate);

    // Wall top parapet rail (for visual grounding at spawn)
    const parapetL = new THREE.Mesh(new THREE.BoxGeometry(220, 3, 2), darkStoneMat);
    parapetL.position.set(-125, 151.5, 54);
    this.scene.add(parapetL);
    const parapetR = new THREE.Mesh(new THREE.BoxGeometry(220, 3, 2), darkStoneMat);
    parapetR.position.set(125, 151.5, 54);
    this.scene.add(parapetR);

    // Distant North Wall (at z = -610)
    const northWall = new THREE.Mesh(new THREE.BoxGeometry(520, 150, 24), wallMat);
    northWall.position.set(0, 75, -610);
    this.scene.add(northWall);
    this.raycastMeshes.push(northWall);
    this.buildingAABBs.push(new THREE.Box3().setFromObject(northWall));

    // Side Boundary Walls (West & East)
    const westWall = new THREE.Mesh(new THREE.BoxGeometry(20, 150, 700), wallMat);
    westWall.position.set(-250, 75, -270);
    this.scene.add(westWall);
    this.buildingAABBs.push(new THREE.Box3().setFromObject(westWall));

    const eastWall = new THREE.Mesh(new THREE.BoxGeometry(20, 150, 700), wallMat);
    eastWall.position.set(250, 75, -270);
    this.scene.add(eastWall);
    this.buildingAABBs.push(new THREE.Box3().setFromObject(eastWall));
  }

  _buildBuildings() {
    // Deterministic seeded PRNG so city layout is balanced and repeatable
    let seed = 421337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const specs = [];
    // Generate 2 rows on each side of the 40m central avenue (x: +-22m outward)
    // With generous alleys (8-14m) for ODM swinging
    for (const side of [-1, 1]) {
      for (let row = 0; row < 3; row++) {
        let zCursor = 15;
        while (zCursor > -555) {
          const w = 13 + rand() * 9;   // 13..22m
          const d = 14 + rand() * 12;  // 14..26m
          // 3~5 stories (15m ~ 32m), slightly taller further back for good grapple anchors
          const h = 16 + rand() * 18 + row * 4;
          const alleyGap = 9 + rand() * 9;

          const xBase = side * (22 + w * 0.5 + row * 30 + (rand() * 4 - 2));
          const zCenter = zCursor - d * 0.5;

          specs.push({ x: xBase, z: zCenter, w, h, d });
          zCursor -= d + alleyGap;
        }
      }
    }

    // Add several tall clock/watch towers along the avenue for high-altitude anchor points
    const towerPositions = [
      [-28, -90], [28, -160], [-28, -260], [28, -340], [-28, -440], [28, -500],
    ];
    for (const [tx, tz] of towerPositions) {
      specs.push({ x: tx, z: tz, w: 11, h: 48, d: 11, isTower: true });
    }

    const count = specs.length;

    // 1) Stone Wall InstancedMesh
    const wallGeo = new THREE.BoxGeometry(1, 1, 1);
    const wallMat = new THREE.MeshLambertMaterial({ color: 0xe6e1d6 });
    const wallInst = new THREE.InstancedMesh(wallGeo, wallMat, count);
    wallInst.instanceMatrix.setUsage(THREE.StaticDrawUsage);

    // 2) Orange Tiled Roof InstancedMesh (4-sided pyramid/cone rotated 45 deg)
    const roofGeo = new THREE.ConeGeometry(0.76, 1, 4);
    roofGeo.rotateY(Math.PI / 4);
    const roofMat = new THREE.MeshLambertMaterial({ color: 0xc45a33 });
    const roofInst = new THREE.InstancedMesh(roofGeo, roofMat, count);
    roofInst.instanceMatrix.setUsage(THREE.StaticDrawUsage);

    // 3) Window Trim Bands (lightweight detail)
    const winGeo = new THREE.BoxGeometry(1.02, 0.12, 1.02);
    const winMat = new THREE.MeshBasicMaterial({ color: 0x3b444f });
    const winInst = new THREE.InstancedMesh(winGeo, winMat, count * 2);

    const dummy = new THREE.Object3D();
    const wallColor = new THREE.Color();
    const roofColor = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const b = specs[i];

      // Wall matrix
      dummy.position.set(b.x, b.h * 0.5, b.z);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      wallInst.setMatrixAt(i, dummy.matrix);

      // Subtle architectural color variation
      const shade = 0.82 + rand() * 0.16;
      wallColor.setRGB(shade, shade * 0.97, shade * 0.92);
      wallInst.setColorAt(i, wallColor);

      // Roof matrix
      const roofH = b.isTower ? 11 : 4.5 + rand() * 2.5;
      dummy.position.set(b.x, b.h + roofH * 0.5, b.z);
      dummy.scale.set(b.w * 1.04, roofH, b.d * 1.04);
      dummy.updateMatrix();
      roofInst.setMatrixAt(i, dummy.matrix);

      roofColor.setHSL(0.04 + rand() * 0.03, 0.58, 0.42 + rand() * 0.1);
      roofInst.setColorAt(i, roofColor);

      // Two window bands per building
      for (let f = 0; f < 2; f++) {
        const wy = b.h * (0.4 + f * 0.34);
        dummy.position.set(b.x, wy, b.z);
        dummy.scale.set(b.w, b.h * 0.28, b.d);
        dummy.updateMatrix();
        winInst.setMatrixAt(i * 2 + f, dummy.matrix);
      }

      // Separate AABB for collision resolution
      const halfW = b.w * 0.5;
      const halfD = b.d * 0.5;
      this.buildingAABBs.push(
        new THREE.Box3(
          new THREE.Vector3(b.x - halfW, 0, b.z - halfD),
          new THREE.Vector3(b.x + halfW, b.h + roofH * 0.4, b.z + halfD)
        )
      );
    }

    wallInst.instanceMatrix.needsUpdate = true;
    wallInst.instanceColor.needsUpdate = true;
    roofInst.instanceMatrix.needsUpdate = true;
    roofInst.instanceColor.needsUpdate = true;
    winInst.instanceMatrix.needsUpdate = true;

    // Bounding spheres needed for Three.js Raycaster on InstancedMesh
    wallInst.computeBoundingSphere();
    roofInst.computeBoundingSphere();

    this.scene.add(wallInst);
    this.scene.add(roofInst);
    this.scene.add(winInst);

    this.raycastMeshes.push(wallInst, roofInst);
    this.buildingCount = count;
  }

  /**
   * Resolve player sphere vs building AABBs (sliding/bounce response)
   */
  resolveCollision(position, velocity, radius = 1.6) {
    let collided = false;

    // Ground collision
    if (position.y < radius) {
      position.y = radius;
      if (velocity.y < 0) velocity.y = 0;
      velocity.x *= 0.88;
      velocity.z *= 0.88;
      collided = true;
    }

    // Ceiling clamp
    if (position.y > 195) {
      position.y = 195;
      if (velocity.y > 0) velocity.y = 0;
    }

    const closest = new THREE.Vector3();
    const diff = new THREE.Vector3();

    for (let i = 0; i < this.buildingAABBs.length; i++) {
      const box = this.buildingAABBs[i];
      // Fast coarse check
      if (
        position.x + radius < box.min.x || position.x - radius > box.max.x ||
        position.y + radius < box.min.y || position.y - radius > box.max.y ||
        position.z + radius < box.min.z || position.z - radius > box.max.z
      ) {
        continue;
      }

      box.clampPoint(position, closest);
      diff.subVectors(position, closest);
      const distSq = diff.lengthSq();

      if (distSq < radius * radius) {
        collided = true;
        if (distSq < 1e-6) {
          // Inside box fallback: push upward
          position.y = box.max.y + radius;
          if (velocity.y < 0) velocity.y = 0;
        } else {
          const dist = Math.sqrt(distSq);
          const normal = diff.divideScalar(dist);
          position.addScaledVector(normal, radius - dist);

          // Slide along wall with slight bounce
          const vn = velocity.dot(normal);
          if (vn < 0) {
            velocity.addScaledVector(normal, -1.18 * vn);
          }
        }
      }
    }

    return collided;
  }

  // ---- Object-Pooled Particle System ----

  _initParticlePool(size) {
    const geo = new THREE.SphereGeometry(0.35, 6, 6);
    for (let i = 0; i < size; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.8,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particlePool.push({
        mesh,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        active: false,
      });
    }
  }

  emitParticles(origin, count, colorHex, speed = 10, maxLife = 0.55, scale = 1.0) {
    let spawned = 0;
    for (let i = 0; i < this.particlePool.length && spawned < count; i++) {
      const p = this.particlePool[i];
      if (!p.active) {
        p.active = true;
        p.life = maxLife * (0.7 + Math.random() * 0.5);
        p.maxLife = p.life;
        p.mesh.visible = true;
        p.mesh.position.copy(origin);
        p.mesh.material.color.setHex(colorHex);
        p.mesh.material.opacity = 0.9;
        p.mesh.scale.setScalar(scale * (0.7 + Math.random() * 0.6));
        p.vel.set(
          (Math.random() - 0.5) * 2,
          (Math.random() - 0.3) * 2,
          (Math.random() - 0.5) * 2
        ).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8));
        spawned++;
      }
    }
  }

  updateParticles(dt) {
    for (let i = 0; i < this.particlePool.length; i++) {
      const p = this.particlePool[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      p.vel.y += 2.2 * dt; // Slight steam rise
      const ratio = p.life / p.maxLife;
      p.mesh.material.opacity = ratio * 0.85;
      p.mesh.scale.multiplyScalar(1 + dt * 0.8);
    }
  }
}
