import * as THREE from 'three';

/**
 * Combat-Integrated VMI (Visual-Motor Integration) Metrics & 100-Point Assessment
 * Measures Eye-Hand Coordination directly during Titan Hunt without distracting floating cubes:
 * - Aim Accuracy (30 pts): Wire grapple precision & weakpoint lock rate
 * - 2-Stage Reaction Time (20 pts): Visual-Aim lock-on RT (ms) & Motor-Execution RT (ms)
 * - Bilateral / Wire Control (20 pts): Left/Right wire balance & combo control
 * - Visual Tracking (15 pts): Maintaining aim lock on moving Titans
 * - Weakpoint Precision (15 pts): Nape kills & Eye stuns scaled by difficulty tier
 */
export class VMISystem {
  constructor() {
    this.tier = 'easy';
    this.lastLockTitan = null;
    this.lastLockTime = 0;
    this.lastTitanSeenTime = performance.now();
    this.resetMetrics();
  }

  setDifficultyTier(tier) {
    this.tier = tier;
  }

  resetMetrics() {
    this.lastLockTitan = null;
    this.lastLockTime = 0;
    this.lastTitanSeenTime = performance.now();
    this.metrics = {
      wireConnectAttempts: 0,
      wireConnectSuccess: 0,
      leftWires: 0,
      rightWires: 0,
      combo: 0,
      maxCombo: 0,
      score: 0,
      visualAimTimes: [],
      motorExecutionTimes: [],
      trackingFramesTotal: 0,
      trackingFramesLocked: 0,
      napeKills: 0,
      eyeStuns: 0,
      escapes: 0,
      devoured: false,
    };
  }

  /**
   * Track visual pursuit & Stage-1 Aim Arrival RT on Titans
   */
  recordFrameLock(lockedTitan) {
    this.metrics.trackingFramesTotal++;
    const now = performance.now();

    if (lockedTitan) {
      this.metrics.trackingFramesLocked++;
      if (this.lastLockTitan !== lockedTitan) {
        this.lastLockTitan = lockedTitan;
        this.lastLockTime = now;
        // Wide 10,000ms cap preserves true clinical progression for slower children (outliers handled by trimmed mean)
        const aimRt = Math.max(80, Math.min(10000, now - this.lastTitanSeenTime));
        this.metrics.visualAimTimes.push(aimRt);
      }
    } else if (this.lastLockTitan !== null) {
      this.lastLockTitan = null;
      this.lastTitanSeenTime = now;
    }
  }

  recordWireAttempt(side, connected, lockedTitan) {
    this.metrics.wireConnectAttempts++;
    if (connected) {
      this.metrics.wireConnectSuccess++;
      if (side === 'left') this.metrics.leftWires++;
      else this.metrics.rightWires++;

      if (lockedTitan && this.lastLockTime > 0) {
        // Wide 5,000ms cap preserves true motor initiation latency without artificial ceiling
        const motorRt = Math.max(30, Math.min(5000, performance.now() - this.lastLockTime));
        this.metrics.motorExecutionTimes.push(motorRt);
        this.lastLockTime = 0;
      }
    }
  }

  recordTitanHit(type) {
    const tierBonus = this.tier === 'master' ? 1.8 : this.tier === 'hard' ? 1.5 : this.tier === 'normal' ? 1.2 : 1.0;
    if (type === 'nape') {
      this.metrics.napeKills++;
      this.metrics.combo++;
      this.metrics.maxCombo = Math.max(this.metrics.maxCombo, this.metrics.combo);
      this.metrics.score += Math.round((500 + this.metrics.combo * 50) * tierBonus);
      this.lastTitanSeenTime = performance.now();
    } else if (type === 'eye') {
      this.metrics.eyeStuns++;
      this.metrics.score += Math.round(250 * tierBonus);
    }
  }

  recordEscape() {
    this.metrics.escapes++;
    this.metrics.score += 150;
  }

  recordDevoured() {
    this.metrics.devoured = true;
    this.metrics.combo = 0;
  }

  /**
   * Trimmed Mean (절사평균): drops highest & lowest extremes (e.g., initial wall-dive travel time
   * or accidental edge graze) while preserving genuine slow or fast performance across sessions.
   */
  _computeTrimmedMean(arr) {
    const n = arr.length;
    if (n === 0) return 0;
    if (n <= 2) {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += arr[i];
      return Math.round(sum / n);
    }

    const sorted = arr.slice().sort((a, b) => a - b);
    // For 3..4 samples, drop 1 min & 1 max (leaves middle 1..2); for >=5 samples, trim 20% from each tail (min 1)
    const trimCount = n <= 4 ? 1 : Math.max(1, Math.floor(n * 0.2));
    let sum = 0;
    let count = 0;
    for (let i = trimCount; i < n - trimCount; i++) {
      sum += sorted[i];
      count++;
    }
    return count > 0 ? Math.round(sum / count) : Math.round(sorted[Math.floor(n / 2)]);
  }

  getAvgAimRT() {
    return this._computeTrimmedMean(this.metrics.visualAimTimes);
  }

  getAvgMotorRT() {
    return this._computeTrimmedMean(this.metrics.motorExecutionTimes);
  }

  getAccuracyPct() {
    if (this.metrics.wireConnectAttempts === 0) return 100;
    return Math.round((this.metrics.wireConnectSuccess / this.metrics.wireConnectAttempts) * 100);
  }

  computeReport(totalTitans = 8) {
    const m = this.metrics;

    // 1. Aim Accuracy (30 pts)
    const accRatio = m.wireConnectAttempts > 0
      ? m.wireConnectSuccess / m.wireConnectAttempts
      : 0.7;
    const aimScore = Math.max(0, Math.min(30, Math.round(accRatio * 30)));

    // 2. 2-Stage Reaction Time (20 pts — Trimmed Mean, calibrated for 3D flight & pediatric progression)
    const avgAim = this.getAvgAimRT();
    const avgMotor = this.getAvgMotorRT();
    const aimRtScore = avgAim === 0 ? 10 : Math.round(
      THREE.MathUtils.clamp((4800 - avgAim) / (4800 - 1200), 0, 1) * 12
    );
    const motorRtScore = avgMotor === 0 ? 7 : Math.round(
      THREE.MathUtils.clamp((3200 - avgMotor) / (3200 - 900), 0, 1) * 8
    );
    const rtScore = Math.max(0, Math.min(20, aimRtScore + motorRtScore));

    // 3. Wire & Control Mastery (20 pts — scaled to totalTitans so 1-shot-1-kill is rewarded, never penalized!)
    const killRatio = totalTitans > 0 ? Math.min(1, m.napeKills / totalTitans) : 0;
    const comboRatio = totalTitans > 0 ? Math.min(1, (m.maxCombo + m.escapes) / totalTitans) : 0;
    const comboPts = Math.round(comboRatio * 12);
    const wireGoal = Math.max(1, totalTitans);
    const wirePts = Math.min(8, Math.round(Math.min(1, m.wireConnectSuccess / wireGoal) * 8));
    const controlScore = Math.max(0, Math.min(20, comboPts + wirePts));

    // 4. Visual Tracking (15 pts — accounts for fast clean kills)
    const rawTrack = m.trackingFramesTotal > 20
      ? (m.trackingFramesLocked / m.trackingFramesTotal) * 4.2
      : 0.6;
    const trackRatio = Math.min(1, rawTrack + killRatio * 0.25);
    const trackingScore = Math.max(0, Math.min(15, Math.round(trackRatio * 15)));

    // 5. Weakpoint Precision (15 pts — full 15/15 for clearing all Titans; eye stuns give bonus up to 15)
    const weakpointScore = Math.min(15, Math.round(killRatio * 15 + m.eyeStuns * 1.5));

    const totalScore = Math.min(100, aimScore + rtScore + controlScore + trackingScore + weakpointScore);
    const grade = m.devoured
      ? 'KIA (거인에게 포식됨)'
      : totalScore >= 90 ? 'S (리바이반 정예)'
      : totalScore >= 78 ? 'A (조사병단 에이스)'
      : totalScore >= 65 ? 'B (우수 병사)'
      : totalScore >= 50 ? 'C (훈련병 통과)'
      : 'D (추가 기동 훈련 권장)';

    return {
      totalScore,
      grade,
      devoured: m.devoured,
      breakdown: {
        aim: { score: aimScore, max: 30, label: '와이어 조준 정확도' },
        rt: { score: rtScore, max: 20, label: '반응속도 (2단계)' },
        bilateral: { score: controlScore, max: 20, label: '입체기동 제어 · 탈출' },
        tracking: { score: trackingScore, max: 15, label: '거인 시각 추적' },
        weakpoint: { score: weakpointScore, max: 15, label: '약점(목덜미/눈) 타격' },
      },
      details: {
        wireRate: this.getAccuracyPct(),
        wireTotal: `${m.wireConnectSuccess} / ${m.wireConnectAttempts}`,
        avgAimRT: avgAim,
        avgMotorRT: avgMotor,
        napeKills: `${m.napeKills} / ${totalTitans}`,
        eyeStuns: m.eyeStuns,
        escapes: m.escapes,
        maxCombo: m.maxCombo,
        gameScore: m.score,
      },
    };
  }
}
