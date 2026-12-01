import * as THREE from 'three';
import { createVoxelTextures } from './textures.js';

/**
 * Lightweight 60fps Minecraft-Style Voxel Walled City (Shiganshina)
 * - Crisp 16x16 NearestFilter pixel textures (grass, cobblestone, stone bricks, half-timbered houses, terracotta roofs)
 * - 150m Stone Brick Wall Maria spawn overlooking the 40m x 600m cobblestone central avenue
 * - 90+ blocky European voxel buildings with stepped voxel roofs + oak trees + drifting Minecraft clouds
 * - Separate AABB array for collision & sliding physics
 * - Cube voxel particle pool
 */
export class WalledCityWorld {
  constructor(scene) {
    this.scene = scene;
    this.textures = createVoxelTextures();
    this.buildingAABBs = [];
    this.raycastMeshes = [];
    this.particlePool = [];
    this.clouds = [];

    this._buildSkyAndLights();
    this._buildGroundAndAvenue();
    this._buildOuterWalls();
    this._buildBuildings();
    this._buildVoxelTrees();
    this._buildMinecraftClouds();
    this._initParticlePool(180);
  }

  _buildSkyAndLights() {
    // Classic bright Minecraft daytime sky
    this.scene.background = new THREE.Color(0x78b9ff);
    this.scene.fog = new THREE.Fog(0x9bd0ff, 180, 720);

    const hemi = new THREE.HemisphereLight(0xf0f9ff, 0x5c6b4d, 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffbe6, 1.3);
    sun.position.set(160, 280, 110);
    this.scene.add(sun);

    // Blocky Minecraft Sun in the sky
    const sunBlock = new THREE.Mesh(
      new THREE.BoxGeometry(34, 34, 6),
      new THREE.MeshBasicMaterial({ color: 0xfff59d })
    );
    sunBlock.position.set(180, 310, -480);
    this.scene.add(sunBlock);

    const fill = new THREE.DirectionalLight(0xbbe0ff, 0.35);
    fill.position.set(-140, 100, -180);
    this.scene.add(fill);
  }

  _buildGroundAndAvenue() {
    // Grass block city floor
    const groundGeo = new THREE.PlaneGeometry(700, 900);
    const groundMat = new THREE.MeshLambertMaterial({ map: this.textures.grass });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, -250);
    this.scene.add(ground);

    // Central Avenue: 40m wide, 600m long Cobblestone road
    const roadGeo = new THREE.PlaneGeometry(40, 620);
    const roadMat = new THREE.MeshLambertMaterial({ map: this.textures.cobble });
    const road = new THREE.Mesh(roadGeo, roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.08, -270);
    this.scene.add(road);

    // Stone slab curb blocks along both edges of the avenue
    const curbMat = new THREE.MeshLambertMaterial({ color: 0x9ca3af });
    const curbGeo = new THREE.BoxGeometry(1.5, 0.4, 620);
    const curbL = new THREE.Mesh(curbGeo, curbMat);
    curbL.position.set(-20.5, 0.2, -270);
    const curbR = new THREE.Mesh(curbGeo, curbMat);
    curbR.position.set(20.5, 0.2, -270);
    this.scene.add(curbL, curbR);
  }

  _buildOuterWalls() {
    const wallMat = new THREE.MeshLambertMaterial({ map: this.textures.stoneBrick });
    const darkStoneMat = new THREE.MeshLambertMaterial({ color: 0x4b5563 });

    // South Starting Wall (150m tall Stone Brick Wall Maria)
    const southWall = new THREE.Mesh(new THREE.BoxGeometry(520, 150, 24), wallMat);
    southWall.position.set(0, 75, 65);
    this.scene.add(southWall);
    this.raycastMeshes.push(southWall);
    this.buildingAABBs.push(new THREE.Box3().setFromObject(southWall));

    // Gate Arch recess
    const gate = new THREE.Mesh(new THREE.BoxGeometry(28, 34, 26), darkStoneMat);
    gate.position.set(0, 17, 65);
    this.scene.add(gate);

    // Blocky Battlement Merlons along top of South Wall
    const merlonGeo = new THREE.BoxGeometry(6, 3.5, 3);
    for (let x = -220; x <= 220; x += 14) {
      if (Math.abs(x) < 16) continue; // Keep spawn jump opening clear
      const m = new THREE.Mesh(merlonGeo, wallMat);
      m.position.set(x, 151.75, 54.5);
      this.scene.add(m);
    }

    // North Wall
    const northWall = new THREE.Mesh(new THREE.BoxGeometry(520, 150, 24), wallMat);
    northWall.position.set(0, 75, -610);
    this.scene.add(northWall);
    this.raycastMeshes.push(northWall);
    this.buildingAABBs.push(new THREE.Box3().setFromObject(northWall));

    // Side Boundary Walls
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
    let seed = 421337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const specs = [];
    for (const side of [-1, 1]) {
      for (let row = 0; row < 3; row++) {
        let zCursor = 15;
        while (zCursor > -555) {
          // Snap dimensions to integer voxel blocks!
          const w = Math.round(13 + rand() * 8);
          const d = Math.round(14 + rand() * 10);
          const h = Math.round(16 + rand() * 16 + row * 4);
          const alleyGap = Math.round(10 + rand() * 8);

          const xBase = Math.round(side * (22 + w * 0.5 + row * 30 + (rand() * 4 - 2)));
          const zCenter = Math.round(zCursor - d * 0.5);

          specs.push({ x: xBase, z: zCenter, w, h, d });
          zCursor -= d + alleyGap;
        }
      }
    }

    // Tall voxel watchtowers along the avenue
    const towerPositions = [
      [-28, -90], [28, -160], [-28, -260], [28, -340], [-28, -440], [28, -500],
    ];
    for (const [tx, tz] of towerPositions) {
      specs.push({ x: tx, z: tz, w: 12, h: 48, d: 12, isTower: true });
    }

    const count = specs.length;

    // 1) Half-Timbered Voxel Wall InstancedMesh
    const wallGeo = new THREE.BoxGeometry(1, 1, 1);
    const wallMat = new THREE.MeshLambertMaterial({ map: this.textures.houseWall });
    const wallInst = new THREE.InstancedMesh(wallGeo, wallMat, count);
    wallInst.instanceMatrix.setUsage(THREE.StaticDrawUsage);

    // 2) Stepped Minecraft Voxel Roof (3 stacked blocky tiers!)
    const roofGeo = new THREE.BoxGeometry(1, 1, 1);
    const roofMat = new THREE.MeshLambertMaterial({ map: this.textures.roofTile });
    const roofInst = new THREE.InstancedMesh(roofGeo, roofMat, count * 3);
    roofInst.instanceMatrix.setUsage(THREE.StaticDrawUsage);

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const b = specs[i];

      // Main house block
      dummy.position.set(b.x, b.h * 0.5, b.z);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      wallInst.setMatrixAt(i, dummy.matrix);

      const shade = 0.88 + rand() * 0.14;
      tint.setRGB(shade, shade, shade);
      wallInst.setColorAt(i, tint);

      // 3-tier Minecraft stepped voxel roof
      const tierH = b.isTower ? 3.2 : 2.0;
      const tierScales = [1.08, 0.78, 0.46];
      for (let t = 0; t < 3; t++) {
        const s = tierScales[t];
        dummy.position.set(b.x, b.h + tierH * (t + 0.5), b.z);
        dummy.scale.set(b.w * s, tierH, b.d * s);
        dummy.updateMatrix();
        roofInst.setMatrixAt(i * 3 + t, dummy.matrix);
      }

      // Separate AABB for collision resolution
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

    wallInst.computeBoundingSphere();
    roofInst.computeBoundingSphere();

    this.scene.add(wallInst);
    this.scene.add(roofInst);

    this.raycastMeshes.push(wallInst, roofInst);
    this.buildingCount = count;
  }

  _buildVoxelTrees() {
    const positions = [];
    for (let z = -30; z >= -540; z -= 48) {
      positions.push([-17.5, z]);
      positions.push([17.5, z - 24]);
    }

    const trunkGeo = new THREE.BoxGeometry(1.6, 6, 1.6);
    const trunkMat = new THREE.MeshLambertMaterial({ map: this.textures.oakLog });
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, positions.length);

    const leavesGeo = new THREE.BoxGeometry(5.6, 4.4, 5.6);
    const leavesMat = new THREE.MeshLambertMaterial({ map: this.textures.oakLeaves });
    const leavesInst = new THREE.InstancedMesh(leavesGeo, leavesMat, positions.length * 2);

    const dummy = new THREE.Object3D();
    for (let i = 0; i < positions.length; i++) {
      const [tx, tz] = positions[i];
      dummy.position.set(tx, 3, tz);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      // Lower canopy block
      dummy.position.set(tx, 7.4, tz);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      leavesInst.setMatrixAt(i * 2, dummy.matrix);

      // Upper smaller canopy block
      dummy.position.set(tx, 10.6, tz);
      dummy.scale.set(0.62, 0.65, 0.62);
      dummy.updateMatrix();
      leavesInst.setMatrixAt(i * 2 + 1, dummy.matrix);
    }

    trunkInst.instanceMatrix.needsUpdate = true;
    leavesInst.instanceMatrix.needsUpdate = true;
    this.scene.add(trunkInst, leavesInst);
  }

  _buildMinecraftClouds() {
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
    });
    for (let i = 0; i < 18; i++) {
      const w = 26 + (i % 4) * 14;
      const d = 18 + (i % 3) * 12;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 4.5, d), cloudMat);
      mesh.position.set(
        ((i * 73) % 440) - 220,
        185 + (i % 3) * 12,
        -((i * 47) % 620)
      );
      this.scene.add(mesh);
      this.clouds.push(mesh);
    }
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

    if (position.y > 195) {
      position.y = 195;
      if (velocity.y > 0) velocity.y = 0;
    }

    const closest = new THREE.Vector3();
    const diff = new THREE.Vector3();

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

  // ---- Cube Voxel Particle Pool ----

  _initParticlePool(size) {
    const geo = new THREE.BoxGeometry(0.65, 0.65, 0.65);
    for (let i = 0; i < size; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.9,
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
        p.mesh.material.opacity = 0.92;
        p.mesh.scale.setScalar(scale * (0.65 + Math.random() * 0.6));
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
    // Drift Minecraft clouds gently
    for (let i = 0; i < this.clouds.length; i++) {
      this.clouds[i].position.x += dt * 1.4;
      if (this.clouds[i].position.x > 250) this.clouds[i].position.x = -250;
    }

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
      p.mesh.rotation.x += dt * 3;
      p.mesh.rotation.y += dt * 2.5;
      p.vel.y += 2.0 * dt;
      const ratio = p.life / p.maxLife;
      p.mesh.material.opacity = ratio * 0.9;
    }
  }
}
