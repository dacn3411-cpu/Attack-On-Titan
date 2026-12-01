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
      holdTime: 0,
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
    w.holdTime = 0;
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
    const held = w.holdTime;
    w.active = false;
    w.retractProgress = 1.0;
    w.retractEnd.copy(w.anchor);
    w.attachedTitan = null;

    // Proportional upward vault: short tap -> gentle hop (14..18), long fast swing -> high launch (34..38)
    if (!silent) {
      const timeFactor = THREE.MathUtils.clamp((held - 0.12) / 0.68, 0, 1);
      const speedFactor = THREE.MathUtils.clamp((this.getSpeed() - 12) / 30, 0, 1);
      const charge = Math.max(timeFactor, speedFactor * 0.85);
      const vaultImpulse = THREE.MathUtils.lerp(13, 37, charge);
      this.launchUpward(vaultImpulse);
      this.sound.playWireRelease();
    }
  }

  /**
   * Launch player high into the air (used on wire release, boost start, target hit, and titan slash)
   */
  launchUpward(minUpVel = 42) {
    this.velocity.y = Math.max(this.velocity.y + minUpVel * 0.45, minUpVel);
    const burstPos = this.position.clone();
    burstPos.y -= 1.2;
    this.world.emitParticles(burstPos, 8, 0xeef6ff, 12, 0.4, 1.1);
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

    if (controls.railAssist && Math.abs(controls.edgePanX || 0) < 0.05) {
      if (Math.abs(this.position.x) > 22) {
        this.velocity.x += -Math.sign(this.position.x) * 8.0 * dt;
      }
    }

    // 2. Gravity (light & floaty for dramatic high-altitude ODM soaring)
    const activeGravity = this.assistMode ? 9.5 : this.gravity;
    this.velocity.y -= activeGravity * dt;

    if (this.assistMode) {
      if (this.velocity.y < -13) {
        this.velocity.y = THREE.MathUtils.lerp(this.velocity.y, -13, Math.min(1, dt * 6));
      }
      if (this.position.y < 14 && this.velocity.y < 3) {
        this.velocity.y += (14 - this.position.y) * 2.5 * dt;
      }
    }

    // 3. WASD / Micro-thrust adjustments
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
      w.holdTime += dt;

      // Keep wire anchor locked onto the moving Titan's head/neck in real time (prevents dangling in empty air!)
      if (w.attachedTitan) {
        if (!w.attachedTitan.alive) {
          this.releaseWire(w.side, true);
          continue;
        }
        w.attachedTitan.napeMesh.getWorldPosition(w.anchor);
      }

      const toAnchor = new THREE.Vector3().subVectors(w.anchor, this.position);
      const dist = toAnchor.length();
      if (dist < 0.5) continue;
      const dir = toAnchor.divideScalar(dist);

      if (w.attachedTitan) {
        // Direct high-speed homing pull straight into Titan head/neck + damp sideways pendulum dangling!
        const speedAlong = this.velocity.dot(dir);
        const lateralX = this.velocity.x - dir.x * speedAlong;
        const lateralY = this.velocity.y - dir.y * speedAlong;
        const lateralZ = this.velocity.z - dir.z * speedAlong;
        const damp = Math.min(1, dt * 6.5);
        this.velocity.x -= lateralX * damp;
        this.velocity.y -= lateralY * damp;
        this.velocity.z -= lateralZ * damp;

        this.velocity.addScaledVector(dir, 82.0 * dt);
      } else {
        // Building swing physics (with gentle sway damping when close to anchor)
        w.restLength = Math.max(this.minWireLength, w.restLength - 28.0 * dt);
        this.velocity.addScaledVector(dir, this.wirePullAccel * dt);

        if (dist > w.restLength) {
          const stretch = dist - w.restLength;
          this.velocity.addScaledVector(dir, stretch * this.springK * dt);

          const radialVel = this.velocity.dot(dir);
          if (radialVel < 0) {
            this.velocity.addScaledVector(dir, -radialVel * 0.92);
          }
        }
        // Prevent wild dangling when lingering right next to a wall anchor
        if (dist < 7.5) {
          this.velocity.multiplyScalar(Math.max(0.85, 1 - 3.2 * dt));
        }
      }

      lateralTorque += right.dot(dir);
    }

    // 5. Gas Booster (Both hands fist OR Spacebar — rockets upward!)
    const wantsBoost = controls.boost && this.gas > 1;
    this.isBoosting = wantsBoost;
    if (wantsBoost) {
      const camFwd = this.getForwardVector();
      this.velocity.addScaledVector(camFwd, this.boostAccel * dt);
      this.velocity.y += 38.0 * dt;
      this.gas = Math.max(0, this.gas - 14.0 * dt);

      if (Math.random() < 0.45) {
        const rearPos = this.position.clone().addScaledVector(camFwd, -1.8);
        rearPos.y -= 0.7;
        this.world.emitParticles(rearPos, 1, 0xeef6ff, 7, 0.3, 0.85);
      }
      this.sound.setGasLoop(true);
    } else {
      this.gas = Math.min(this.maxGas, this.gas + 16.0 * dt);
      this.sound.setGasLoop(false);
    }

    // 6. Horizontal Drag & Separate Speed Caps (never squash upward launch velocity!)
    const horizDrag = Math.max(0, 1 - 0.24 * dt);
    this.velocity.x *= horizDrag;
    this.velocity.z *= horizDrag;
    // Only apply very light vertical drag when rising so jumps soar high
    if (this.velocity.y > 0) {
      this.velocity.y *= Math.max(0, 1 - 0.08 * dt);
    }

    const maxHoriz = wantsBoost ? 64 : 48;
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (horizSpeed > maxHoriz) {
      const s = maxHoriz / horizSpeed;
      this.velocity.x *= s;
      this.velocity.z *= s;
    }
    this.velocity.y = THREE.MathUtils.clamp(this.velocity.y, -28, 60);
    const speed = this.velocity.length();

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
