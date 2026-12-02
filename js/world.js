import * as THREE from 'three';
import { createVoxelTextures } from './textures.js?v=24';

/**
 * Ultra-Lightweight 60fps Minecraft-Style Voxel Walled City (Shiganshina)
 * - Crisp 16x16 NearestFilter pixel textures
 * - Fast O(N) AABB Raycasting (30x faster than InstancedMesh triangle raycasting)
 * - InstancedMesh buildings, stepped voxel roofs, oak trees, merlons, and drifting clouds
 */
export class WalledCityWorld {
  constructor(scene) {
    this.scene = scene;
    this.textures = createVoxelTextures();
    this.buildingAABBs = [];
    this.particlePool = [];
    this.cloudMesh = null;
    this.cloudOffsets = [];

    this._scratchClosest = new THREE.Vector3();
    this._scratchDiff = new THREE.Vector3();
    this._scratchHit = new THREE.Vector3();
    this._scratchBestHit = new THREE.Vector3();
    this._scratchDummy = new THREE.Object3D();

    this._buildSkyAndLights();
    this._buildGroundAndAvenue();
    this._buildOuterWalls();
    this._buildBuildings();
    this._buildVoxelTrees();
    this._buildMinecraftClouds();
    this._initParticlePool(24);
    this._freezeStaticWorldMatrices();
  }

  _freezeStaticWorldMatrices() {
    this.scene.updateMatrixWorld(true);
    this.scene.traverse((obj) => {
      if (obj === this.scene || obj.isCamera) return;
      obj.matrixAutoUpdate = false;
    });
    // Re-enable dynamic particle meshes
    for (let i = 0; i < this.particlePool.length; i++) {
      this.particlePool[i].mesh.matrixAutoUpdate = true;
    }
  }

  _buildSkyAndLights() {
    this.scene.background = new THREE.Color(0x78b9ff);
    this.scene.fog = new THREE.Fog(0x9bd0ff, 120, 420);

    const hemi = new THREE.HemisphereLight(0xf0f9ff, 0x5c6b4d, 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffbe6, 1.25);
    sun.position.set(160, 280, 110);
    this.scene.add(sun);

    const sunBlock = new THREE.Mesh(
      new THREE.BoxGeometry(34, 34, 6),
      new THREE.MeshBasicMaterial({ color: 0xfff59d })
    );
    sunBlock.position.set(180, 310, -480);
    this.scene.add(sunBlock);
  }

  _buildGroundAndAvenue() {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(700, 900),
      new THREE.MeshLambertMaterial({ map: this.textures.grass })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -250);
    this.scene.add(ground);

    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 620),
      new THREE.MeshLambertMaterial({
        map: this.textures.cobble,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.18, -270);
    this.scene.add(road);

    const curbMat = new THREE.MeshLambertMaterial({ color: 0x9ca3af });
    const curbGeo = new THREE.BoxGeometry(1.5, 0.4, 620);
    const curbL = new THREE.Mesh(curbGeo, curbMat);
    curbL.position.set(-20.5, 0.2, -270);
    const curbR = new THREE.Mesh(curbGeo, curbMat);
    curbR.position.set(20.5, 0.2, -270);
    this.scene.add(curbL, curbR);
  }

  _buildWallGate(x, z, rotY, frameMat, ironMat, gateMat) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = rotY;

    // Massive protruding stone pillars flanking the gate
    const pillarGeo = new THREE.BoxGeometry(7, 50, 7);
    const pillarL = new THREE.Mesh(pillarGeo, frameMat);
    pillarL.position.set(-20.5, 25, 0);
    const pillarR = new THREE.Mesh(pillarGeo, frameMat);
    pillarR.position.set(20.5, 25, 0);
    group.add(pillarL, pillarR);

    // Stepped stone arch lintel & top keystone overhang
    const lintelMain = new THREE.Mesh(new THREE.BoxGeometry(48, 8, 8), frameMat);
    lintelMain.position.set(0, 48, 0.5);
    const lintelTop = new THREE.Mesh(new THREE.BoxGeometry(52, 4, 9), frameMat);
    lintelTop.position.set(0, 54, 0.8);
    const keystone = new THREE.Mesh(new THREE.BoxGeometry(8, 10, 9.5), ironMat);
    keystone.position.set(0, 49, 1.0);
    group.add(lintelMain, lintelTop, keystone);

    // Fortified double-leaf gate door (recessed cleanly inside stone frame, no Z-fighting)
    const door = new THREE.Mesh(new THREE.BoxGeometry(34, 44, 3), gateMat);
    door.position.set(0, 22, -1.2);
    group.add(door);

    // Iron portcullis grille bars across upper gate
    const barGeo = new THREE.BoxGeometry(1.1, 44, 1.2);
    for (let bx = -13; bx <= 13; bx += 6.5) {
      const bar = new THREE.Mesh(barGeo, ironMat);
      bar.position.set(bx, 22, 0.7);
      group.add(bar);
    }
    const crossGeo = new THREE.BoxGeometry(34, 1.4, 1.3);
    for (const by of [12, 26, 38]) {
      const cross = new THREE.Mesh(crossGeo, ironMat);
      cross.position.set(0, by, 0.8);
      group.add(cross);
    }

    this.scene.add(group);
  }

  _buildOuterWalls() {
    const wallMat = new THREE.MeshLambertMaterial({ map: this.textures.stoneBrick });
    const frameMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
    const ironMat = new THREE.MeshLambertMaterial({ color: 0x1f2937 });
    const gateMat = new THREE.MeshLambertMaterial({ map: this.textures.wallGate });

    const southWall = new THREE.Mesh(new THREE.BoxGeometry(520, 150, 24), wallMat);
    southWall.position.set(0, 75, 65);
    this.scene.add(southWall);
    this.buildingAABBs.push(new THREE.Box3().setFromObject(southWall));

    // South Wall Gate (facing -Z into city)
    this._buildWallGate(0, 52.5, Math.PI, frameMat, ironMat, gateMat);

    // Instanced battlements (1 draw call)
    const merlonXs = [];
    for (let x = -220; x <= 220; x += 16) {
      if (Math.abs(x) >= 16) merlonXs.push(x);
    }
    const merlonInst = new THREE.InstancedMesh(new THREE.BoxGeometry(6, 3.5, 3), wallMat, merlonXs.length);
    const dummy = this._scratchDummy;
    for (let i = 0; i < merlonXs.length; i++) {
      dummy.position.set(merlonXs[i], 151.75, 54.5);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      merlonInst.setMatrixAt(i, dummy.matrix);
    }
    merlonInst.instanceMatrix.needsUpdate = true;
    this.scene.add(merlonInst);

    const northWall = new THREE.Mesh(new THREE.BoxGeometry(520, 150, 24), wallMat);
    northWall.position.set(0, 75, -610);
    this.scene.add(northWall);
    this.buildingAABBs.push(new THREE.Box3().setFromObject(northWall));

    // North Wall Main Gate (facing +Z straight down central avenue!)
    this._buildWallGate(0, -597.5, 0, frameMat, ironMat, gateMat);

    const westWall = new THREE.Mesh(new THREE.BoxGeometry(20, 150, 700), wallMat);
    westWall.position.set(-250, 75, -270);
    this.scene.add(westWall);
    this.buildingAABBs.push(new THREE.Box3().setFromObject(westWall));
    this._buildWallGate(-239.5, -270, Math.PI / 2, frameMat, ironMat, gateMat);

    const eastWall = new THREE.Mesh(new THREE.BoxGeometry(20, 150, 700), wallMat);
    eastWall.position.set(250, 75, -270);
    this.scene.add(eastWall);
    this.buildingAABBs.push(new THREE.Box3().setFromObject(eastWall));
    this._buildWallGate(239.5, -270, -Math.PI / 2, frameMat, ironMat, gateMat);
  }

  _buildBuildings() {
    let seed = 421337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const specs = [];
    // 2 clean rows on each side of the 40m avenue (~84 buildings, high FPS)
    for (const side of [-1, 1]) {
      for (let row = 0; row < 2; row++) {
        let zCursor = 12;
        while (zCursor > -555) {
          const w = Math.round(14 + rand() * 8);
          const d = Math.round(16 + rand() * 10);
          const h = Math.round(18 + rand() * 16 + row * 6);
          const alleyGap = Math.round(12 + rand() * 8);

          const xBase = Math.round(side * (23 + w * 0.5 + row * 34 + (rand() * 4 - 2)));
          const zCenter = Math.round(zCursor - d * 0.5);

          specs.push({ x: xBase, z: zCenter, w, h, d });
          zCursor -= d + alleyGap;
        }
      }
    }

    const towerPositions = [
      [-28, -90], [28, -160], [-28, -260], [28, -340], [-28, -440], [28, -500],
    ];
    for (const [tx, tz] of towerPositions) {
      specs.push({ x: tx, z: tz, w: 12, h: 48, d: 12, isTower: true });
    }

    const count = specs.length;

    const wallInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshLambertMaterial({ map: this.textures.houseWall }),
      count
    );
    wallInst.instanceMatrix.setUsage(THREE.StaticDrawUsage);

    // 2-tier Minecraft stepped voxel roof (fast & crisp)
    const roofInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshLambertMaterial({ map: this.textures.roofTile }),
      count * 2
    );
    roofInst.instanceMatrix.setUsage(THREE.StaticDrawUsage);

    const dummy = this._scratchDummy;
    const tint = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const b = specs[i];

      dummy.position.set(b.x, b.h * 0.5, b.z);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      wallInst.setMatrixAt(i, dummy.matrix);

      const shade = 0.88 + rand() * 0.14;
      tint.setRGB(shade, shade, shade);
      wallInst.setColorAt(i, tint);

      const tierH = b.isTower ? 4.0 : 2.6;
      const tierScales = [1.08, 0.66];
      for (let t = 0; t < 2; t++) {
        const s = tierScales[t];
        dummy.position.set(b.x, b.h + tierH * (t + 0.5), b.z);
        dummy.scale.set(b.w * s, tierH, b.d * s);
        dummy.updateMatrix();
        roofInst.setMatrixAt(i * 2 + t, dummy.matrix);
      }

      const halfW = b.w * 0.5;
      const halfD = b.d * 0.5;
      this.buildingAABBs.push(
        new THREE.Box3(
          new THREE.Vector3(b.x - halfW, 0, b.z - halfD),
          new THREE.Vector3(b.x + halfW, b.h + tierH * 2, b.z + halfD)
        )
      );
    }

    wallInst.instanceMatrix.needsUpdate = true;
    wallInst.instanceColor.needsUpdate = true;
    roofInst.instanceMatrix.needsUpdate = true;

    this.scene.add(wallInst, roofInst);
    this.buildingCount = count;
  }

  _buildVoxelTrees() {
    const positions = [];
    for (let z = -35; z >= -535; z -= 64) {
      positions.push([-17.5, z]);
      positions.push([17.5, z - 32]);
    }

    const trunkInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.6, 6, 1.6),
      new THREE.MeshLambertMaterial({ map: this.textures.oakLog }),
      positions.length
    );
    const leavesInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(5.6, 4.8, 5.6),
      new THREE.MeshLambertMaterial({ map: this.textures.oakLeaves }),
      positions.length
    );

    const dummy = this._scratchDummy;
    for (let i = 0; i < positions.length; i++) {
      const [tx, tz] = positions[i];
      dummy.position.set(tx, 3, tz);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tx, 7.6, tz);
      dummy.updateMatrix();
      leavesInst.setMatrixAt(i, dummy.matrix);
    }

    trunkInst.instanceMatrix.needsUpdate = true;
    leavesInst.instanceMatrix.needsUpdate = true;
    this.scene.add(trunkInst, leavesInst);
  }

  _buildMinecraftClouds() {
    const count = 14;
    const cloudInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      count
    );
    const dummy = this._scratchDummy;
    for (let i = 0; i < count; i++) {
      const w = 28 + (i % 4) * 14;
      const d = 18 + (i % 3) * 12;
      const x = ((i * 79) % 440) - 220;
      const y = 185 + (i % 3) * 12;
      const z = -((i * 53) % 620);
      this.cloudOffsets.push({ x, y, z, w, d });

      dummy.position.set(x, y, z);
      dummy.scale.set(w, 4.5, d);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      cloudInst.setMatrixAt(i, dummy.matrix);
    }
    cloudInst.instanceMatrix.needsUpdate = true;
    this.scene.add(cloudInst);
    this.cloudMesh = cloudInst;
  }

  /**
   * Ultra-fast ray-vs-AABB intersection (replaces slow InstancedMesh triangle raycasting)
   */
  raycastBuildings(ray, maxDist = 185) {
    let closestDistSq = maxDist * maxDist;
    let found = false;
    const bestPoint = this._scratchBestHit;
    const hit = this._scratchHit;

    for (let i = 0; i < this.buildingAABBs.length; i++) {
      const res = ray.intersectBox(this.buildingAABBs[i], hit);
      if (res) {
        const dSq = ray.origin.distanceToSquared(res);
        if (dSq < closestDistSq && dSq > 4) {
          closestDistSq = dSq;
          bestPoint.copy(res);
          found = true;
        }
      }
    }

    return found ? bestPoint : null;
  }

  resolveCollision(position, velocity, radius = 1.6) {
    let collided = false;

    if (position.y < radius) {
      position.y = radius;
      if (velocity.y < 0) velocity.y = 0;
      velocity.x *= 0.88;
      velocity.z *= 0.88;
      collided = true;
    }

    if (position.y > 210) {
      position.y = 210;
      if (velocity.y > 0) velocity.y = 0;
    }

    const closest = this._scratchClosest;
    const diff = this._scratchDiff;

    for (let i = 0; i < this.buildingAABBs.length; i++) {
      const box = this.buildingAABBs[i];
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
          position.y = box.max.y + radius;
          if (velocity.y < 0) velocity.y = 0;
        } else {
          const dist = Math.sqrt(distSq);
          const normal = diff.divideScalar(dist);
          position.addScaledVector(normal, radius - dist);
          const vn = velocity.dot(normal);
          if (vn < 0) {
            velocity.addScaledVector(normal, -1.18 * vn);
          }
        }
      }
    }

    return collided;
  }

  // ---- Lightweight Cube Voxel Particle Pool ----

  _initParticlePool(size) {
    const geo = new THREE.BoxGeometry(0.65, 0.65, 0.65);
    for (let i = 0; i < size; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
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

  emitParticles(origin, count, colorHex, speed = 10, maxLife = 0.45, scale = 1.0) {
    let spawned = 0;
    for (let i = 0; i < this.particlePool.length && spawned < count; i++) {
      const p = this.particlePool[i];
      if (!p.active) {
        p.active = true;
        p.life = maxLife * (0.7 + Math.random() * 0.4);
        p.maxLife = p.life;
        p.mesh.visible = true;
        p.mesh.position.copy(origin);
        p.mesh.material.color.setHex(colorHex);
        p.mesh.scale.setScalar(scale * (0.65 + Math.random() * 0.5));
        p.vel.set(
          (Math.random() - 0.5) * 2,
          (Math.random() - 0.3) * 2,
          (Math.random() - 0.5) * 2
        ).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.7));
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
      p.vel.y += 2.0 * dt;
      const ratio = p.life / p.maxLife;
      p.mesh.scale.setScalar(Math.max(0.1, ratio));
    }
  }
}
