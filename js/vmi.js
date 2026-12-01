import * as THREE from 'three';

/**
 * VMI (Visual-Motor Integration) & Eye-Hand Coordination System
 * - 1:1 Color-Hand Mapping: Blue (Left), Orange (Right), Red (Both/Booster)
 * - 4 Training Elements: Static Aim, Bilateral Alternating (1.5s), Visual Tracking, 2-Stage RT
 * - Explicit 100-Point Scoring Formula
 */

export const TARGET_COLORS = {
  left: 0x38bdf8,   // 파란색 — 왼손 전용
  right: 0xf97316,  // 주황색 — 오른손 전용
  both: 0xef4444,   // 붉은색 — 양손 동시 부스터
};

export class VMISystem {
  constructor(scene, oreTexture = null) {
    this.scene = scene;
    this.oreTexture = oreTexture;
    this.targets = [];
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.difficulty = 3; // 1..10
    this.mode = 'combined'; // 'hunt' | 'vmi' | 'combined'
    this.nextAlternatingSide = 'left';
    this.lastAlternatingHitTime = 0;

    this.resetMetrics();
  }

  resetMetrics() {
    this.metrics = {
      totalAttempts: 0,
      successfulHits: 0,
      wireConnectAttempts: 0,
      wireConnectSuccess: 0,
      leftAttempts: 0,
      leftHits: 0,
      rightAttempts: 0,
      rightHits: 0,
      bothAttempts: 0,
      bothHits: 0,
      misinputs: 0,
      alternatingSuccesses: 0,
      alternatingTotal: 0,
      combo: 0,
      maxCombo: 0,
      score: 0,
      // 2-stage Reaction Time (ms)
      visualAimTimes: [],      // Target spawn -> reticle enters target
      motorExecutionTimes: [], // Reticle enters target -> fist/click completed
      // Visual Tracking
      trackingFramesTotal: 0,
      trackingFramesOnTarget: 0,
      // Titan Weakpoints
      napeKills: 0,
      eyeStuns: 0,
      weakpointAttempts: 0,
    };
  }

  setDifficulty(level) {
    this.difficulty = Math.max(1, Math.min(10, Math.round(level)));
  }

  clearTargets() {
    for (const t of this.targets) {
      this.group.remove(t.mesh);
      t.mesh.geometry.dispose();
      t.mesh.material.dispose();
      if (t.ring) {
        t.ring.geometry.dispose();
        t.ring.material.dispose();
      }
    }
    this.targets = [];
  }

  /**
   * Spawn VMI training targets around the player's forward flight corridor
   */
  spawnTrainingWave(playerPos, forwardDir, mode = 'vmi') {
    this.mode = mode;
    this.clearTargets();

    const diff = this.difficulty;
    const baseRadius = THREE.MathUtils.lerp(3.9, 1.8, (diff - 1) / 9);
    const moveSpeed = THREE.MathUtils.lerp(1.6, 8.5, (diff - 1) / 9);

    const flatFwd = new THREE.Vector3(forwardDir.x, 0, forwardDir.z);
    if (flatFwd.lengthSq() < 0.01) flatFwd.set(0, 0, -1);
    flatFwd.normalize();
    const rightVec = new THREE.Vector3(-flatFwd.z, 0, flatFwd.x);

    const count = mode === 'vmi' ? 5 : 3;
    const now = performance.now();

    for (let i = 0; i < count; i++) {
      const dist = 28 + i * 24;
      const isAlternating = i % 2 === 0;
      let handType = 'left';
      let taskType = 'static';

      if (i === count - 1) {
        handType = 'both';
        taskType = 'tracking';
      } else if (isAlternating) {
        handType = this.nextAlternatingSide;
        this.nextAlternatingSide = this.nextAlternatingSide === 'left' ? 'right' : 'left';
        taskType = 'alternating';
      } else {
        handType = i % 3 === 1 ? 'right' : 'left';
        taskType = i % 2 === 1 ? 'tracking' : 'static';
      }

      const lateralSign = handType === 'left' ? -1 : handType === 'right' ? 1 : 0;
      const lateralOffset = lateralSign * (8 + Math.random() * 8);
      const height = THREE.MathUtils.clamp(playerPos.y - 4 + (Math.random() * 14 - 5), 10, 65);

      const pos = new THREE.Vector3()
        .copy(playerPos)
        .addScaledVector(flatFwd, dist)
        .addScaledVector(rightVec, lateralOffset);
      pos.y = height;
      // Keep inside central avenue corridor
      pos.x = THREE.MathUtils.clamp(pos.x, -26, 26);
      pos.z = THREE.MathUtils.clamp(pos.z, -560, 40);

      this._createTarget({
        position: pos,
        radius: baseRadius,
        handType,
        taskType,
        moveSpeed: taskType === 'tracking' ? moveSpeed : 0,
        moveAxis: taskType === 'tracking'
          ? new THREE.Vector3(Math.random() - 0.5, (Math.random() - 0.5) * 0.6, 0).normalize()
          : new THREE.Vector3(),
        spawnTime: now,
      });
    }
  }

  _createTarget(cfg) {
    const color = TARGET_COLORS[cfg.handType];
    const size = cfg.radius * 1.45;
    const geo = new THREE.BoxGeometry(size, size, size);
    const mat = new THREE.MeshStandardMaterial({
      map: this.oreTexture || null,
      color,
      emissive: color,
      emissiveIntensity: 0.45,
      roughness: 0.4,
      metalness: 0.15,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(cfg.position);

    // Square Minecraft-style tactical lock-on frame
    const ringGeo = new THREE.RingGeometry(cfg.radius * 1.35, cfg.radius * 1.62, 4);
    const ringMat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.z = Math.PI / 4;
    mesh.add(ring);

    const target = {
      id: Math.random().toString(36).slice(2, 9),
      mesh,
      ring,
      basePos: cfg.position.clone(),
      radius: cfg.radius,
      handType: cfg.handType, // 'left' | 'right' | 'both'
      taskType: cfg.taskType, // 'static' | 'alternating' | 'tracking'
      moveSpeed: cfg.moveSpeed,
      moveAxis: cfg.moveAxis,
      phase: Math.random() * Math.PI * 2,
      spawnTime: cfg.spawnTime,
      aimEnteredTime: null,
      alive: true,
    };

    mesh.userData = { isVMITarget: true, targetRef: target };
    this.group.add(mesh);
    this.targets.push(target);
  }

  /**
   * Update moving tracking targets and record Stage 1 (Visual-Aim Arrival) & Tracking metrics
   */
  update(dt, camera, hoveredLeftTarget, hoveredRightTarget) {
    const now = performance.now();
    const activeTargets = this.targets.filter((t) => t.alive);

    for (const t of activeTargets) {
      t.mesh.rotation.y += dt * 1.4;
      t.ring.lookAt(camera.position);

      if (t.taskType === 'tracking' && t.moveSpeed > 0) {
        t.phase += dt * (t.moveSpeed * 0.28);
        const amp = 6.5;
        t.mesh.position.copy(t.basePos).addScaledVector(t.moveAxis, Math.sin(t.phase) * amp);
        t.mesh.position.y = Math.max(6, t.mesh.position.y);

        // Track visual pursuit accuracy
        this.metrics.trackingFramesTotal++;
        const isTracked =
          (t.handType === 'left' && hoveredLeftTarget === t) ||
          (t.handType === 'right' && hoveredRightTarget === t) ||
          (t.handType === 'both' && (hoveredLeftTarget === t || hoveredRightTarget === t));
        if (isTracked) {
          this.metrics.trackingFramesOnTarget++;
        }
      }

      // Stage 1 RT: Visual-Aim Arrival Time (ms) — excludes gesture hysteresis delay
      const matchedHover =
        (t.handType === 'left' && hoveredLeftTarget === t) ||
        (t.handType === 'right' && hoveredRightTarget === t) ||
        (t.handType === 'both' && (hoveredLeftTarget === t || hoveredRightTarget === t));

      if (matchedHover && t.aimEnteredTime === null) {
        t.aimEnteredTime = now;
        const aimRt = Math.max(40, Math.min(4000, now - t.spawnTime));
        this.metrics.visualAimTimes.push(aimRt);
      }

      // Highlight scale on hover
      const anyHover = hoveredLeftTarget === t || hoveredRightTarget === t;
      const targetScale = anyHover ? 1.18 : 1.0;
      t.mesh.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), Math.min(1, dt * 12));
    }
  }

  /**
   * Evaluate wire firing / boost execution against a VMI target
   * @param {'left'|'right'|'both'} usedHand
   * @param {object} target
   * @returns {{ hit: boolean, misinput: boolean, alternatingCombo: boolean, points: number, message: string }}
   */
  evaluateHit(usedHand, target) {
    if (!target || !target.alive) {
      return { hit: false, misinput: false, alternatingCombo: false, points: 0, message: '' };
    }

    const now = performance.now();
    this.metrics.totalAttempts++;
    if (usedHand === 'left') this.metrics.leftAttempts++;
    else if (usedHand === 'right') this.metrics.rightAttempts++;
    else this.metrics.bothAttempts++;

    const isCorrectHand =
      usedHand === 'any' ||
      target.handType === usedHand ||
      (target.handType === 'both' && usedHand === 'both');

    if (!isCorrectHand) {
      this.metrics.misinputs++;
      this.metrics.combo = 0;
      const expectedLabel =
        target.handType === 'left' ? '왼손(파랑)' :
        target.handType === 'right' ? '오른손(주황)' : '양손 동시(빨강)';
      return {
        hit: false,
        misinput: true,
        alternatingCombo: false,
        points: 0,
        message: `오입력! ${expectedLabel}으로 조준하세요`,
      };
    }

    // Valid hit!
    target.alive = false;
    this.group.remove(target.mesh);
    this.metrics.successfulHits++;

    if (usedHand === 'left') this.metrics.leftHits++;
    else if (usedHand === 'right') this.metrics.rightHits++;
    else this.metrics.bothHits++;

    // Stage 2 RT: Motor-Execution Time (ms)
    if (target.aimEnteredTime !== null) {
      const motorRt = Math.max(20, Math.min(2500, now - target.aimEnteredTime));
      this.metrics.motorExecutionTimes.push(motorRt);
    }

    // Bilateral alternating check (within 1.5s window)
    let alternatingCombo = false;
    if (target.taskType === 'alternating') {
      this.metrics.alternatingTotal++;
      if (this.lastAlternatingHitTime > 0 && now - this.lastAlternatingHitTime <= 1500) {
        this.metrics.alternatingSuccesses++;
        alternatingCombo = true;
      }
      this.lastAlternatingHitTime = now;
    }

    this.metrics.combo++;
    if (this.metrics.combo > this.metrics.maxCombo) {
      this.metrics.maxCombo = this.metrics.combo;
    }

    const basePts = target.handType === 'both' ? 200 : 120;
    const comboBonus = this.metrics.combo * 15;
    const altBonus = alternatingCombo ? 80 : 0;
    const points = basePts + comboBonus + altBonus;
    this.metrics.score += points;

    return {
      hit: true,
      misinput: false,
      alternatingCombo,
      points,
      message: alternatingCombo
        ? `양손 교대 콤보! +${points}`
        : target.handType === 'both'
          ? `부스터 표적 격파! +${points}`
          : `표적 명중! +${points}`,
    };
  }

  recordWireAttempt(connected) {
    this.metrics.wireConnectAttempts++;
    if (connected) this.metrics.wireConnectSuccess++;
  }

  recordTitanHit(type) {
    this.metrics.weakpointAttempts++;
    if (type === 'nape') {
      this.metrics.napeKills++;
      this.metrics.combo++;
      this.metrics.maxCombo = Math.max(this.metrics.maxCombo, this.metrics.combo);
      this.metrics.score += 500 + this.metrics.combo * 25;
    } else if (type === 'eye') {
      this.metrics.eyeStuns++;
      this.metrics.score += 250;
    }
  }

  getActiveMeshes() {
    return this.targets.filter((t) => t.alive).map((t) => t.mesh);
  }

  getAliveCount() {
    return this.targets.filter((t) => t.alive).length;
  }

  getAvgAimRT() {
    const arr = this.metrics.visualAimTimes;
    if (!arr.length) return 0;
    return Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
  }

  getAvgMotorRT() {
    const arr = this.metrics.motorExecutionTimes;
    if (!arr.length) return 0;
    return Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
  }

  getAccuracyPct() {
    const total = this.metrics.totalAttempts + this.metrics.wireConnectAttempts;
    if (total === 0) return 100;
    const hits = this.metrics.successfulHits + this.metrics.wireConnectSuccess;
    return Math.round((hits / total) * 100);
  }

  /**
   * Explicit 100-Point VMI Assessment Report
   * - Aim Accuracy (30 pts): (success / attempts) * 30 - misinput penalty (2 pts each, max -10)
   * - Reaction Time (20 pts): Visual-Aim RT (<=400ms full 12pts, >=1800ms 0pts) + Motor RT (<=220ms full 8pts, >=1000ms 0pts)
   * - Bilateral Coordination (20 pts): Left/Right balance (10pts) + Alternating combo ratio (10pts)
   * - Visual Tracking (15 pts): On-target tracking frame ratio * 15
   * - Weakpoint Precision (15 pts): Nape kills * 4 + Eye stuns * 2 (capped at 15; scaled in VMI-only mode by combo)
   */
  computeReport() {
    const m = this.metrics;

    // 1. Aim Accuracy (30 pts)
    const accRatio = m.totalAttempts > 0
      ? m.successfulHits / m.totalAttempts
      : (m.wireConnectAttempts > 0 ? m.wireConnectSuccess / m.wireConnectAttempts : 0.7);
    const misinputPenalty = Math.min(10, m.misinputs * 2);
    const aimScore = Math.max(0, Math.min(30, Math.round(accRatio * 30 - misinputPenalty)));

    // 2. Reaction Time (20 pts)
    const avgAim = this.getAvgAimRT();
    const avgMotor = this.getAvgMotorRT();
    const aimRtScore = avgAim === 0 ? 10 : Math.round(
      THREE.MathUtils.clamp((1800 - avgAim) / (1800 - 400), 0, 1) * 12
    );
    const motorRtScore = avgMotor === 0 ? 6 : Math.round(
      THREE.MathUtils.clamp((1000 - avgMotor) / (1000 - 220), 0, 1) * 8
    );
    const rtScore = Math.max(0, Math.min(20, aimRtScore + motorRtScore));

    // 3. Bilateral Coordination (20 pts)
    const leftRate = m.leftAttempts > 0 ? m.leftHits / m.leftAttempts : 0.7;
    const rightRate = m.rightAttempts > 0 ? m.rightHits / m.rightAttempts : 0.7;
    const balance = 1 - Math.abs(leftRate - rightRate);
    const altRate = m.alternatingTotal > 0 ? m.alternatingSuccesses / m.alternatingTotal : 0.5;
    const bilateralScore = Math.max(0, Math.min(20, Math.round(balance * 10 + altRate * 10)));

    // 4. Visual Tracking (15 pts)
    const trackRatio = m.trackingFramesTotal > 30
      ? m.trackingFramesOnTarget / m.trackingFramesTotal
      : 0.6;
    const trackingScore = Math.max(0, Math.min(15, Math.round(trackRatio * 15)));

    // 5. Weakpoint Precision (15 pts)
    let weakpointScore = 0;
    if (this.mode === 'vmi') {
      // In pure VMI mode, evaluate combo consistency & both-hand booster targets
      weakpointScore = Math.min(15, m.bothHits * 4 + Math.min(7, m.maxCombo));
    } else {
      weakpointScore = Math.min(15, m.napeKills * 4 + m.eyeStuns * 2);
    }

    const totalScore = Math.min(100, aimScore + rtScore + bilateralScore + trackingScore + weakpointScore);
    const grade =
      totalScore >= 90 ? 'S (조사병단 정예)' :
      totalScore >= 78 ? 'A (우수 협응)' :
      totalScore >= 65 ? 'B (양호)' :
      totalScore >= 50 ? 'C (훈련 필요)' : 'D (기초 교정 권장)';

    return {
      totalScore,
      grade,
      breakdown: {
        aim: { score: aimScore, max: 30, label: '조준 정확도' },
        rt: { score: rtScore, max: 20, label: '반응속도 (2단계)' },
        bilateral: { score: bilateralScore, max: 20, label: '좌우 손 협응' },
        tracking: { score: trackingScore, max: 15, label: '목표물 추적' },
        weakpoint: { score: weakpointScore, max: 15, label: '약점 타격 성공률' },
      },
      details: {
        totalAttempts: m.totalAttempts,
        successfulHits: m.successfulHits,
        wireRate: m.wireConnectAttempts > 0
          ? Math.round((m.wireConnectSuccess / m.wireConnectAttempts) * 100)
          : 0,
        avgAimRT: avgAim,
        avgMotorRT: avgMotor,
        leftRate: m.leftAttempts > 0 ? Math.round((m.leftHits / m.leftAttempts) * 100) : 0,
        rightRate: m.rightAttempts > 0 ? Math.round((m.rightHits / m.rightAttempts) * 100) : 0,
        alternatingSuccesses: m.alternatingSuccesses,
        napeKills: m.napeKills,
        eyeStuns: m.eyeStuns,
        misinputs: m.misinputs,
        maxCombo: m.maxCombo,
        gameScore: m.score,
      },
    };
  }
}
