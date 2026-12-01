import * as THREE from 'three';

/**
 * deltaTime-based Omni-Directional Mobility (ODM) Physics & Visual Rig
 * - Gravity, Wire Tension, Spring Elasticity, Pendulum Swing, Inertia, Air Drag, Rope Constraint
 * - Orbit Assist when grappling a Titan body/nape to help flank behind the neck
 * - Gentle Avenue Rail Assist + Edge-Panning camera separation (for webcam mode)
 * - First-person Twin Ultrahard Blades + Black Metallic Wires + Grapple Hooks
 */
export class ODMPhysics {
  constructor(scene, camera, world, sound) {
    this.scene = scene;
    this.camera = camera;
    this.world = world;
    this.sound = sound;

    this.position = new THREE.Vector3(0, 152, 52);
    this.prevPosition = this.position.clone();
    this.velocity = new THREE.Vector3(0, 0, -6);

    // Camera Euler (YXZ order)
    this.yaw = 0;        // 0 looks down -Z (central avenue)
    this.pitch = -0.35;  // Initially looking down from 150m wall over the city
    this.roll = 0;

    // Gas & Boost
    this.gas = 100;
    this.maxGas = 100;
    this.isBoosting = false;

    // Physics constants (tuned for responsive, accessible ODM flight)
    this.assistMode = true; // Beginner flight assist (gentle glide + anti-stall)
    this.gravity = 11.5;
    this.maxWireLength = 185;
    this.minWireLength = 4;
    this.airDrag = 0.34;
    this.wirePullAccel = 64.0;
    this.springK = 22.0;
    this.boostAccel = 48.0;

    // Wires state
    this.wires = {
      left: this._createWireState('left'),
      right: this._createWireState('right'),
    };

    // First-person twin blades & hip gear attached to camera
    this.slashTimer = 0;
    this.screenShake = 0;
    this._buildFirstPersonRig();
    this._buildWireVisuals();
  }

  _createWireState(side) {
    return {
      side,
      active: false,
      anchor: new THREE.Vector3(),
      restLength: 60,
      reelingIn: false,
      retractProgress: 0,
      retractEnd: new THREE.Vector3(),
      attachedTitan: null,
    };
  }

  _buildFirstPersonRig() {
    this.rig = new THREE.Group();
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0xdbe2ea,
      metalness: 0.85,
      roughness: 0.2,
    });
    const hiltMat = new THREE.MeshLambertMaterial({ color: 0x2c333a });

    const makeSword = (sign) => {
      const sword = new THREE.Group();
      const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.24), hiltMat);
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.04), hiltMat);
      guard.position.set(0, 0, -0.12);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.075, 1.15), bladeMat);
      blade.position.set(0, 0.01, -0.72);
      sword.add(hilt, guard, blade);
      sword.position.set(sign * 0.48, -0.34, -0.55);
      sword.rotation.set(0.18, sign * -0.15, sign * 0.22);
      return sword;
    };

    this.leftSword = makeSword(-1);
    this.rightSword = makeSword(1);
    this.rig.add(this.leftSword, this.rightSword);
    this.camera.add(this.rig);
  }

  _buildWireVisuals() {
    const makeLine = (color) => {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(),
      ]);
      const mat = new THREE.LineBasicMaterial({ color, linewidth: 2 });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      this.scene.add(line);

      const hookGeo = new THREE.ConeGeometry(0.32, 1.1, 6);
      const hookMat = new THREE.MeshBasicMaterial({ color: 0x181c20 });
      const hook = new THREE.Mesh(hookGeo, hookMat);
      hook.visible = false;
      this.scene.add(hook);

      return { line, hook };
    };

    this.wireVisuals = {
      left: makeLine(0x161b22),
      right: makeLine(0x161b22),
    };
  }

  resetToWallSpawn() {
    this.position.set(0, 152, 52);
    this.prevPosition.copy(this.position);
    // Gentle forward dive impulse off the 150m wall
    this.velocity.set(0, 2, -16);
    this.yaw = 0;
    this.pitch = -0.38;
    this.roll = 0;
    this.gas = this.maxGas;
    this.isBoosting = false;
    this.releaseWire('left', true);
    this.releaseWire('right', true);
    this.slashTimer = 0;
    this.screenShake = 0;
    this.syncCamera(0.016);
  }

  triggerSlash(shakeIntensity = 0.35) {
    this.slashTimer = 0.28;
    this.screenShake = Math.max(this.screenShake, shakeIntensity);
  }

  /**
   * Attach wire to a validated Raycast world point
   */
  attachWire(side, worldPoint, attachedTitan = null) {
    const w = this.wires[side];
    const dist = this.position.distanceTo(worldPoint);
    if (dist > this.maxWireLength || dist < 2) return false;

    w.active = true;
    w.anchor.copy(worldPoint);
    w.restLength = Math.max(this.minWireLength, dist * 0.88);
    w.retractProgress = 0;
    w.attachedTitan = attachedTitan;

    // Flash sparks at anchor point
    const flashColor = side === 'left' ? 0x38bdf8 : 0xf97316;
    this.world.emitParticles(worldPoint, 7, flashColor, 9, 0.28, 0.7);
    this.sound.playWireShoot(side);
    return true;
  }

  releaseWire(side, silent = false) {
    const w = this.wires[side];
    if (!w.active) return;
    w.active = false;
    w.retractProgress = 1.0;
    w.retractEnd.copy(w.anchor);
    w.attachedTitan = null;

    // Slingshot upward vault after wire movement so player soars high into the air
    if (!silent) {
      this.launchUpward(22);
      this.sound.playWireRelease();
    }
  }

  /**
   * Launch player high into the air (used on wire release, target hit, and titan slash)
   */
  launchUpward(minUpVel = 22) {
    this.velocity.y = Math.max(this.velocity.y + minUpVel * 0.55, minUpVel);
    // Emit upward gas burst particles beneath player
    const burstPos = this.position.clone();
    burstPos.y -= 1.2;
    this.world.emitParticles(burstPos, 10, 0xeef6ff, 11, 0.45, 1.15);
  }

  getSpeed() {
    return this.velocity.length();
  }

  getForwardVector(out = new THREE.Vector3()) {
    return out.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
  }

  /**
   * Main physics integration step
   */
  update(dt, controls) {
    dt = Math.min(dt, 0.05);
    this.prevPosition.copy(this.position);

    // 1. Camera look update (Mouse/Touch delta OR Edge-Panning in Webcam mode)
    if (controls.lookDeltaX || controls.lookDeltaY) {
      this.yaw -= controls.lookDeltaX;
      this.pitch = THREE.MathUtils.clamp(this.pitch - controls.lookDeltaY, -1.25, 1.15);
    }

    if (controls.edgePanX) {
      this.yaw -= controls.edgePanX * dt * 1.45;
    }
    if (controls.edgePanY) {
      this.pitch = THREE.MathUtils.clamp(this.pitch - controls.edgePanY * dt * 0.95, -1.1, 0.95);
    }

    // Gentle Avenue Rail Assist in Webcam mode (keeps flight aligned toward central avenue unless turning)
    if (controls.railAssist && Math.abs(controls.edgePanX || 0) < 0.05) {
      // Gently steer back toward -Z axis if drifting too far sideways
      if (Math.abs(this.position.x) > 22) {
        const pullCenter = -Math.sign(this.position.x) * 8.0 * dt;
        this.velocity.x += pullCenter;
      }
    }

    // 2. Gravity (with gentle air-glide & low-altitude cushion when assistMode is active)
    const activeGravity = this.assistMode ? this.gravity * 0.78 : this.gravity;
    this.velocity.y -= activeGravity * dt;

    if (this.assistMode) {
      // Cap downward fall speed so player never plummets uncontrollably
      if (this.velocity.y < -14) {
        this.velocity.y = THREE.MathUtils.lerp(this.velocity.y, -14, Math.min(1, dt * 6));
      }
      // Gentle low-altitude gas cushion so player stays in comfortable combat altitude
      if (this.position.y < 12 && this.velocity.y < 2) {
        this.velocity.y += (12 - this.position.y) * 2.2 * dt;
      }
    }

    // 3. WASD / Micro-thrust adjustments (responsive jetpack-like steering for PC)
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const moveAccel = controls.sprint ? 36 : 24;
    if (controls.moveZ) {
      this.velocity.addScaledVector(forward, controls.moveZ * moveAccel * dt);
    }
    if (controls.moveX) {
      this.velocity.addScaledVector(right, controls.moveX * moveAccel * dt);
    }

    // 4. Wire Tension, Spring Force, Pendulum Constraint & Orbit Assist
    const activeWires = [this.wires.left, this.wires.right].filter((w) => w.active);
    let lateralTorque = 0;

    for (const w of activeWires) {
      const toAnchor = new THREE.Vector3().subVectors(w.anchor, this.position);
      const dist = toAnchor.length();
      if (dist < 0.5) continue;
      const dir = toAnchor.divideScalar(dist);

      // Reel in restLength smoothly while wire is engaged
      w.restLength = Math.max(this.minWireLength, w.restLength - 26.0 * dt);

      // Direct ODM winch pull force
      this.velocity.addScaledVector(dir, this.wirePullAccel * dt);

      // Spring tension + Pendulum Rope Constraint when taut
      if (dist > w.restLength) {
        const stretch = dist - w.restLength;
        this.velocity.addScaledVector(dir, stretch * this.springK * dt);

        // Remove outward radial velocity component for crisp pendulum swing
        const radialVel = this.velocity.dot(dir);
        if (radialVel < 0) {
          this.velocity.addScaledVector(dir, -radialVel * 0.92);
        }
      }

      // Orbit Assist: if attached to a Titan, pull cleanly toward the Titan's nape
      if (w.attachedTitan && w.attachedTitan.alive && dist < 45) {
        const napeTarget = new THREE.Vector3();
        w.attachedTitan.napeMesh.getWorldPosition(napeTarget);
        const toNape = napeTarget.sub(this.position).normalize();
        this.velocity.addScaledVector(toNape, 28.0 * dt);
      }

      lateralTorque += right.dot(dir);
    }

    // 5. Gas Booster (Both hands fist OR Spacebar)
    const wantsBoost = controls.boost && this.gas > 1;
    this.isBoosting = wantsBoost;
    if (wantsBoost) {
      const camFwd = this.getForwardVector();
      this.velocity.addScaledVector(camFwd, this.boostAccel * dt);
      // Strong upward lift during boost to soar high into the air
      this.velocity.y += 22.0 * dt;
      this.gas = Math.max(0, this.gas - 15.0 * dt);

      // Emit white gas burst particles behind player
      const rearPos = this.position.clone().addScaledVector(camFwd, -1.8);
      rearPos.y -= 0.7;
      if (Math.random() < 0.65) {
        this.world.emitParticles(rearPos, 1, 0xeef6ff, 7, 0.35, 0.9);
      }
      this.sound.setGasLoop(true);
    } else {
      this.gas = Math.min(this.maxGas, this.gas + 15.0 * dt);
      this.sound.setGasLoop(false);
    }

    // 6. Air Resistance & Speed Cap
    const dragFactor = Math.max(0, 1 - this.airDrag * dt);
    this.velocity.multiplyScalar(dragFactor);

    const maxSpeed = wantsBoost ? 68 : 48;
    const speed = this.velocity.length();
    if (speed > maxSpeed) {
      this.velocity.multiplyScalar(maxSpeed / speed);
    }

    // 7. Integrate Position + AABB Building Collisions
    this.position.addScaledVector(this.velocity, dt);
    this.world.resolveCollision(this.position, this.velocity, 1.6);

    // Keep within city bounds
    this.position.x = THREE.MathUtils.clamp(this.position.x, -235, 235);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -595, 58);

    // 8. Camera Roll (Banking on sharp swings) + Dynamic FOV
    const targetRoll = THREE.MathUtils.clamp(-lateralTorque * 0.14 - (controls.edgePanX || 0) * 0.1, -0.22, 0.22);
    this.roll = THREE.MathUtils.lerp(this.roll, targetRoll, Math.min(1, dt * 6));

    const targetFov = THREE.MathUtils.clamp(74 + Math.max(0, speed - 18) * 0.42, 74, 96);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 7));
      this.camera.updateProjectionMatrix();
    }

    this.syncCamera(dt);
    this._updateWireVisuals(dt);
    this._updateSwords(dt, speed);
  }

  syncCamera(dt) {
    this.camera.position.copy(this.position);

    if (this.screenShake > 0) {
      this.screenShake = Math.max(0, this.screenShake - dt * 1.6);
      const s = this.screenShake * 0.45;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
    }

    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
    this.camera.rotation.z = this.roll;
  }

  _updateWireVisuals(dt) {
    const hipOffsets = {
      left: new THREE.Vector3(-0.65, -0.55, -0.35),
      right: new THREE.Vector3(0.65, -0.55, -0.35),
    };

    for (const side of ['left', 'right']) {
      const w = this.wires[side];
      const vis = this.wireVisuals[side];
      const hipWorld = hipOffsets[side].clone().applyMatrix4(this.camera.matrixWorld);

      if (w.active) {
        vis.line.visible = true;
        vis.hook.visible = true;
        const posAttr = vis.line.geometry.attributes.position;
        posAttr.setXYZ(0, hipWorld.x, hipWorld.y, hipWorld.z);
        posAttr.setXYZ(1, w.anchor.x, w.anchor.y, w.anchor.z);
        posAttr.needsUpdate = true;

        vis.hook.position.copy(w.anchor);
        vis.hook.lookAt(hipWorld);
      } else if (w.retractProgress > 0) {
        w.retractProgress = Math.max(0, w.retractProgress - dt * 6.5);
        vis.line.visible = w.retractProgress > 0.02;
        vis.hook.visible = false;
        const curEnd = new THREE.Vector3().lerpVectors(hipWorld, w.retractEnd, w.retractProgress);
        const posAttr = vis.line.geometry.attributes.position;
        posAttr.setXYZ(0, hipWorld.x, hipWorld.y, hipWorld.z);
        posAttr.setXYZ(1, curEnd.x, curEnd.y, curEnd.z);
        posAttr.needsUpdate = true;
      } else {
        vis.line.visible = false;
        vis.hook.visible = false;
      }
    }
  }

  _updateSwords(dt, speed) {
    const sway = Math.sin(performance.now() * 0.006) * Math.min(0.03, speed * 0.0008);
    if (this.slashTimer > 0) {
      this.slashTimer = Math.max(0, this.slashTimer - dt);
      const t = 1 - this.slashTimer / 0.28;
      const swing = Math.sin(t * Math.PI) * 1.45;
      this.leftSword.rotation.set(0.18 + swing * 0.6, 0.15 + swing, 0.22 - swing);
      this.rightSword.rotation.set(0.18 + swing * 0.6, -0.15 - swing, -0.22 + swing);
    } else {
      this.leftSword.rotation.set(0.18 + sway, 0.15, 0.22);
      this.rightSword.rotation.set(0.18 - sway, -0.15, -0.22);
    }
  }
}
