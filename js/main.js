import * as THREE from 'three';
import { SoundEngine } from './audio.js';
import { WalledCityWorld } from './world.js';
import { TitanManager } from './titans.js';
import { ODMPhysics } from './physics.js';
import { VMISystem } from './vmi.js';
import { HandTracker } from './handTracker.js';
import { InputController } from './input.js';

/**
 * Attack on Titan: Omni-Directional Mobility (ODM) VMI Training
 * Main Application Entry & 60fps Game Loop
 */
class AOTGameApp {
  constructor() {
    this.state = 'menu'; // 'menu' | 'calibrating' | 'playing' | 'paused' | 'report'
    this.gameMode = 'combined'; // 'hunt' | 'vmi' | 'combined'
    this.inputMode = 'webcam1'; // 'webcam1' | 'webcam' | 'pc' | 'tablet'
    this.difficulty = 1;
    this.sessionDuration = 90;  // seconds
    this.timeRemaining = 90;

    this.lastFrameTime = performance.now();
    this.fpsAccum = 0;
    this.fpsFrames = 0;
    this.fpsDisplay = 60;

    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 160;
    this.ndc = new THREE.Vector2();

    this.feedbackTimer = 0;
    this.calibStep = 0;
    this.calibTimer = 0;

    this._cacheDOM();
    this._initThree();
    this._initSubsystems();
    this._bindUI();

    this._animate();
  }

  _cacheDOM() {
    this.dom = {
      canvas: document.getElementById('game-canvas'),
      speedLines: document.getElementById('speed-lines'),
      // Menus & Overlays
      startOverlay: document.getElementById('start-overlay'),
      calibOverlay: document.getElementById('calibration-overlay'),
      pauseOverlay: document.getElementById('pause-overlay'),
      reportOverlay: document.getElementById('report-overlay'),
      errorBanner: document.getElementById('error-banner'),
      errorText: document.getElementById('error-text'),
      // Start Controls
      modeBtns: document.querySelectorAll('[data-game-mode]'),
      inputBtns: document.querySelectorAll('[data-input-mode]'),
      diffSlider: document.getElementById('difficulty-slider'),
      diffValue: document.getElementById('difficulty-value'),
      sensSlider: document.getElementById('sensitivity-slider'),
      sensValue: document.getElementById('sensitivity-value'),
      startBtn: document.getElementById('btn-start'),
      recalibrateBtn: document.getElementById('btn-recalibrate'),
      pauseRecalibrateBtn: document.getElementById('btn-pause-recalibrate'),
      // Calibration
      calibTitle: document.getElementById('calib-step-title'),
      calibDesc: document.getElementById('calib-step-desc'),
      calibBar: document.getElementById('calib-progress-bar'),
      calibSkipBtn: document.getElementById('btn-calib-skip'),
      // HUD Top
      hud: document.getElementById('hud'),
      hudKills: document.getElementById('hud-kills'),
      hudScore: document.getElementById('hud-score'),
      hudCombo: document.getElementById('hud-combo'),
      hudRt: document.getElementById('hud-rt'),
      hudAcc: document.getElementById('hud-acc'),
      hudTimer: document.getElementById('hud-timer'),
      hudSpeed: document.getElementById('hud-speed'),
      hudFps: document.getElementById('hud-fps'),
      gasFill: document.getElementById('gas-fill'),
      // Reticles & Feedback
      reticleLeft: document.getElementById('reticle-left'),
      reticleRight: document.getElementById('reticle-right'),
      feedbackBanner: document.getElementById('feedback-banner'),
      // HUD Bottom
      wireStatusL: document.getElementById('wire-status-l'),
      wireStatusR: document.getElementById('wire-status-r'),
      boostStatus: document.getElementById('boost-status'),
      // Webcam Mini Feed
      webcamBox: document.getElementById('webcam-box'),
      webcamVideo: document.getElementById('webcam-video'),
      webcamCanvas: document.getElementById('webcam-canvas'),
      webcamStatus: document.getElementById('webcam-status'),
      // Tablet Controls
      tabletControls: document.getElementById('tablet-controls'),
      tabLeft: document.getElementById('tab-btn-left'),
      tabRight: document.getElementById('tab-btn-right'),
      tabBoost: document.getElementById('tab-btn-boost'),
      // Action buttons
      assistBtn: document.getElementById('btn-assist'),
      muteBtn: document.getElementById('btn-mute'),
      pauseBtn: document.getElementById('btn-pause'),
      finishBtn: document.getElementById('btn-finish'),
      resumeBtn: document.getElementById('btn-resume'),
      restartBtn: document.getElementById('btn-restart'),
      toMenuBtn: document.getElementById('btn-to-menu'),
      reportRestartBtn: document.getElementById('btn-report-restart'),
      reportMenuBtn: document.getElementById('btn-report-menu'),
      // Report fields
      reportTotal: document.getElementById('report-total-score'),
      reportGrade: document.getElementById('report-grade'),
      reportBars: document.getElementById('report-bars'),
      reportDetails: document.getElementById('report-details'),
    };
  }

  _initThree() {
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.dom.canvas,
        antialias: false,
        powerPreference: 'high-performance',
      });
    } catch (err) {
      this._showError('WebGL 초기화에 실패했습니다. 브라우저의 하드웨어 가속을 확인해 주세요.');
      throw err;
    }

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.0));
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      74,
      window.innerWidth / window.innerHeight,
      0.2,
      850
    );
    this.scene.add(this.camera);

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  _initSubsystems() {
    this.sound = new SoundEngine();
    this.world = new WalledCityWorld(this.scene);
    this.titans = new TitanManager(this.scene, this.world);
    this.physics = new ODMPhysics(this.scene, this.camera, this.world, this.sound);
    this.vmi = new VMISystem(this.scene, this.world.textures.oreBlock);
    this.handTracker = new HandTracker(this.dom.webcamVideo, this.dom.webcamCanvas);
    this.input = new InputController(this.dom.canvas, this.handTracker);
    this.input.bindTabletButtons(this.dom.tabLeft, this.dom.tabRight, this.dom.tabBoost);
    this.input.onPauseToggle = () => {
      if (this.state === 'playing') this.pauseGame();
      else if (this.state === 'paused') this.resumeGame();
    };

    // Auto-detect touch devices for default convenience
    if ('ontouchstart' in window && window.innerWidth <= 1180) {
      this._selectInputMode('tablet');
    }

    // Safe auto-pause on tab switch
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') {
        this.pauseGame();
      }
    });

    // Initial scenic camera on the 150m wall
    this.physics.resetToWallSpawn();
    this.titans.spawnEightTitans();
  }

  _bindUI() {
    this.dom.modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.dom.modeBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.gameMode = btn.dataset.gameMode;
      });
    });

    this.dom.inputBtns.forEach((btn) => {
      btn.addEventListener('click', () => this._selectInputMode(btn.dataset.inputMode));
    });

    this.dom.diffSlider.addEventListener('input', () => {
      this.difficulty = Number(this.dom.diffSlider.value);
      this.dom.diffValue.textContent = `Lv.${this.difficulty}`;
      this.vmi.setDifficulty(this.difficulty);
      this.titans.setDifficulty(this.difficulty);
    });

    this.dom.sensSlider.addEventListener('input', () => {
      const val = Number(this.dom.sensSlider.value);
      this.dom.sensValue.textContent = `${val.toFixed(2)}x`;
      this.handTracker.sensitivity = val;
    });

    this.dom.startBtn.addEventListener('click', () => this.handleStartClicked());
    this.dom.recalibrateBtn.addEventListener('click', () => this.handleRecalibrateClicked(false));
    this.dom.pauseRecalibrateBtn.addEventListener('click', () => this.handleRecalibrateClicked(true));
    this.dom.calibSkipBtn.addEventListener('click', () => this._finishCalibration());

    this.dom.assistBtn.addEventListener('click', () => {
      this.physics.assistMode = !this.physics.assistMode;
      this.dom.assistBtn.textContent = this.physics.assistMode ? '🎯 보조 ON' : '🎯 보조 OFF';
      this._showFeedback(
        this.physics.assistMode
          ? '비행·자석 조준 보조 ON (완속 낙하 + 락온 확대)'
          : '비행·자석 조준 보조 OFF (리얼 하드코어 모드)',
        'info',
        1.6
      );
    });

    this.dom.muteBtn.addEventListener('click', () => {
      this.sound.setMuted(!this.sound.muted);
      this.dom.muteBtn.textContent = this.sound.muted ? '🔇 음소거' : '🔊 효과음';
    });

    this.dom.pauseBtn.addEventListener('click', () => this.pauseGame());
    this.dom.finishBtn.addEventListener('click', () => this.finishSession());
    this.dom.resumeBtn.addEventListener('click', () => this.resumeGame());
    this.dom.restartBtn.addEventListener('click', () => this._beginGameplay());
    this.dom.toMenuBtn.addEventListener('click', () => this.returnToMenu());
    this.dom.reportRestartBtn.addEventListener('click', () => this._beginGameplay());
    this.dom.reportMenuBtn.addEventListener('click', () => this.returnToMenu());
  }

  _selectInputMode(mode) {
    this.inputMode = mode;
    this.dom.inputBtns.forEach((b) => {
      b.classList.toggle('active', b.dataset.inputMode === mode);
    });
  }

  _showError(msg) {
    this.dom.errorText.textContent = msg;
    this.dom.errorBanner.classList.remove('hidden');
  }

  _hideError() {
    this.dom.errorBanner.classList.add('hidden');
  }

  _isWebcamMode() {
    return this.inputMode === 'webcam' || this.inputMode === 'webcam1';
  }

  async handleStartClicked() {
    this._hideError();
    this.sound.init();

    if (this._isWebcamMode()) {
      this.dom.startBtn.disabled = true;
      this.dom.startBtn.textContent = '웹캠 및 MediaPipe 로딩 중...';
      try {
        this.handTracker.singleHandMode = this.inputMode === 'webcam1';
        await this.handTracker.init();
        this.handTracker.start();
        this.dom.webcamBox.classList.remove('hidden');
        this._startCalibration();
      } catch (err) {
        this._showError(err.message);
        this._selectInputMode('pc');
      } finally {
        this.dom.startBtn.disabled = false;
        this.dom.startBtn.textContent = '출격 시작 (DEPLOY)';
      }
    } else {
      this.dom.webcamBox.classList.add('hidden');
      this._beginGameplay();
    }
  }

  async handleRecalibrateClicked(fromPause = false) {
    this._hideError();
    this.sound.init();
    if (!this._isWebcamMode()) {
      this._selectInputMode('webcam1');
    }
    this.calibReturnToPause = fromPause;

    const btn = fromPause ? this.dom.pauseRecalibrateBtn : this.dom.recalibrateBtn;
    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = '웹캠 준비 중...';
    try {
      this.handTracker.singleHandMode = this.inputMode === 'webcam1';
      await this.handTracker.init();
      this.handTracker.resetCalibration();
      this.handTracker.start();
      this.dom.webcamBox.classList.remove('hidden');
      this.dom.pauseOverlay.classList.add('hidden');
      this._startCalibration();
    } catch (err) {
      this._showError(err.message);
      if (fromPause) this.returnToMenu();
    } finally {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }

  _finishCalibration() {
    this.dom.calibOverlay.classList.add('hidden');
    this.dom.webcamBox.classList.remove('calibrating');
    if (this.calibReturnToPause) {
      this.calibReturnToPause = false;
      this.input.setMode(this.inputMode);
      this.dom.reticleRight.classList.toggle('hidden', this.inputMode !== 'webcam');
      this.dom.tabletControls.classList.add('hidden');
      this.resumeGame();
      this._showFeedback('웹캠 손 재보정 완료!', 'success', 1.8);
    } else {
      this._beginGameplay();
    }
  }

  _startCalibration() {
    this.state = 'calibrating';
    this.calibStep = 1;
    this.calibTimer = 0;
    this.dom.startOverlay.classList.add('hidden');
    this.dom.calibOverlay.classList.remove('hidden');
    this.dom.webcamBox.classList.add('calibrating');
    this._updateCalibUI();
  }

  _updateCalibUI() {
    const isOne = this.inputMode === 'webcam1';
    const steps = isOne ? {
      1: ['1/4 한손 인식 확인', '편한 손 하나를 카메라 화면 안에 보여주세요.'],
      2: ['2/4 손바닥 펼치기 측정', '손가락을 편 상태를 1.5초간 유지하세요.'],
      3: ['3/4 주먹 쥐기 측정', '주먹을 쥔 상태를 1.5초간 유지하세요.'],
      4: ['4/4 이동 범위 보정', '손을 좌우·상하로 편안하게 움직여 감도를 자동 보정합니다.'],
    } : {
      1: ['1/4 양손 인식 확인', '카메라 화면 안에 왼손(파랑)과 오른손(주황)을 모두 보여주세요.'],
      2: ['2/4 손바닥 펼치기 측정', '양손 손가락을 활짝 편 상태를 1.5초간 유지하세요.'],
      3: ['3/4 주먹 쥐기 측정', '양손 주먹을 꽉 쥔 상태를 1.5초간 유지하세요.'],
      4: ['4/4 이동 범위 보정', '양손을 좌우·상하로 편안하게 움직여 감도를 자동 보정합니다.'],
    };
    const [title, desc] = steps[this.calibStep] || steps[1];
    this.dom.calibTitle.textContent = title;
    this.dom.calibDesc.textContent = desc;
  }

  _tickCalibration(dt) {
    const isOne = this.inputMode === 'webcam1';
    const lh = this.handTracker.hands.left;
    const rh = this.handTracker.hands.right;
    const readyDetected = isOne ? (lh.detected || rh.detected) : (lh.detected && rh.detected);

    if (this.calibStep === 1) {
      if (readyDetected) this.calibTimer += dt;
      else this.calibTimer = Math.max(0, this.calibTimer - dt);
      this.dom.calibBar.style.width = `${Math.min(100, (this.calibTimer / 1.2) * 100)}%`;
      if (this.calibTimer >= 1.2) {
        this.calibStep = 2;
        this.calibTimer = 0;
        this._updateCalibUI();
      }
    } else if (this.calibStep === 2) {
      if (readyDetected) {
        this.calibTimer += dt;
        this.handTracker.sampleOpenPalm();
      }
      this.dom.calibBar.style.width = `${Math.min(100, (this.calibTimer / 1.5) * 100)}%`;
      if (this.calibTimer >= 1.5) {
        this.calibStep = 3;
        this.calibTimer = 0;
        this._updateCalibUI();
      }
    } else if (this.calibStep === 3) {
      if (readyDetected) {
        this.calibTimer += dt;
        this.handTracker.sampleClosedFist();
      }
      this.dom.calibBar.style.width = `${Math.min(100, (this.calibTimer / 1.5) * 100)}%`;
      if (this.calibTimer >= 1.5) {
        this.calibStep = 4;
        this.calibTimer = 0;
        this._updateCalibUI();
      }
    } else if (this.calibStep === 4) {
      this.calibTimer += dt;
      this.handTracker.expandRangeSample();
      this.dom.calibBar.style.width = `${Math.min(100, (this.calibTimer / 2.2) * 100)}%`;
      if (this.calibTimer >= 2.2) {
        this._finishCalibration();
      }
    }
  }

  _beginGameplay() {
    this.state = 'playing';
    this.timeRemaining = this.sessionDuration;
    this.dom.startOverlay.classList.add('hidden');
    this.dom.calibOverlay.classList.add('hidden');
    this.dom.pauseOverlay.classList.add('hidden');
    this.dom.reportOverlay.classList.add('hidden');
    this.dom.hud.classList.remove('hidden');

    this.dom.tabletControls.classList.toggle('hidden', this.inputMode !== 'tablet');
    this.dom.reticleRight.classList.toggle('hidden', this.inputMode !== 'webcam');

    this.input.setMode(this.inputMode);
    this.input.setActive(true);

    this.vmi.setDifficulty(this.difficulty);
    this.vmi.resetMetrics();
    this.titans.setDifficulty(this.difficulty);

    this.physics.resetToWallSpawn();

    if (this.gameMode === 'vmi') {
      this.titans.clear();
      this.vmi.spawnTrainingWave(
        new THREE.Vector3(0, 42, -10),
        new THREE.Vector3(0, 0, -1),
        'vmi'
      );
      this._showFeedback('표적 집중 훈련 개시! 파랑=왼손 / 주황=오른손 / 빨강=양손', 'info', 3.0);
    } else if (this.gameMode === 'hunt') {
      this.vmi.clearTargets();
      this.titans.spawnEightTitans();
      this._showFeedback('성벽 하강! 거인 목덜미(18m/s+) 또는 눈을 공략하라!', 'info', 3.0);
    } else {
      this.titans.spawnEightTitans();
      this.vmi.spawnTrainingWave(
        new THREE.Vector3(0, 42, -10),
        new THREE.Vector3(0, 0, -1),
        'combined'
      );
      this._showFeedback('종합 평가 모드! 표적 협응 + 거인 약점 토벌 동시 진행', 'info', 3.0);
    }
  }

  pauseGame() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.input.setActive(false);
    this.sound.setGasLoop(false);
    this.dom.pauseOverlay.classList.remove('hidden');
  }

  resumeGame() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.input.setActive(true);
    this.dom.pauseOverlay.classList.add('hidden');
    this.lastFrameTime = performance.now();
  }

  returnToMenu() {
    this.state = 'menu';
    this.input.setActive(false);
    this.sound.setGasLoop(false);
    this.dom.hud.classList.add('hidden');
    this.dom.pauseOverlay.classList.add('hidden');
    this.dom.reportOverlay.classList.add('hidden');
    this.dom.calibOverlay.classList.add('hidden');
    this.dom.webcamBox.classList.remove('calibrating');
    this.dom.startOverlay.classList.remove('hidden');
  }

  finishSession() {
    this.state = 'report';
    this.input.setActive(false);
    this.sound.setGasLoop(false);
    this.dom.pauseOverlay.classList.add('hidden');
    this.dom.reportOverlay.classList.remove('hidden');

    const report = this.vmi.computeReport();
    this.dom.reportTotal.textContent = `${report.totalScore} / 100`;
    this.dom.reportGrade.textContent = report.grade;

    this.dom.reportBars.innerHTML = Object.values(report.breakdown)
      .map((item) => {
        const pct = Math.round((item.score / item.max) * 100);
        return `
          <div class="score-row">
            <div class="score-row-head">
              <span>${item.label}</span>
              <strong>${item.score} / ${item.max}점</strong>
            </div>
            <div class="score-bar-track"><div class="score-bar-fill" style="width:${pct}%"></div></div>
          </div>
        `;
      })
      .join('');

    const d = report.details;
    this.dom.reportDetails.innerHTML = `
      <div><span>조준 시도 / 성공</span><strong>${d.totalAttempts}회 / ${d.successfulHits}회</strong></div>
      <div><span>와이어 연결률</span><strong>${d.wireRate}%</strong></div>
      <div><span>시각-조준 도달 RT</span><strong>${d.avgAimRT || '-'} ms</strong></div>
      <div><span>운동-실행 RT</span><strong>${d.avgMotorRT || '-'} ms</strong></div>
      <div><span>왼손 / 오른손 성공률</span><strong>${d.leftRate}% / ${d.rightRate}%</strong></div>
      <div><span>좌우 교대 콤보 성공</span><strong>${d.alternatingSuccesses}회</strong></div>
      <div><span>목덜미 처치 / 눈 기절</span><strong>${d.napeKills} / ${d.eyeStuns}</strong></div>
      <div><span>반대 손 오입력 / 최대 콤보</span><strong>${d.misinputs}회 / ${d.maxCombo}x</strong></div>
    `;
  }

  _showFeedback(text, kind = 'info', duration = 1.7) {
    this.dom.feedbackBanner.textContent = text;
    this.dom.feedbackBanner.className = `feedback-banner ${kind}`;
    this.feedbackTimer = duration;
  }

  _raycastScreenPoint(screenX, screenY) {
    this.ndc.set(screenX * 2 - 1, -(screenY * 2 - 1));
    this.raycaster.setFromCamera(this.ndc, this.camera);

    const assistRadius = this.physics.assistMode ? 0.085 : 0.032; // Normalized screen radius
    const proj = new THREE.Vector3();

    // 0. Magnetic Aim Assist for VMI Targets (screen-space cone lock-on)
    let bestVmi = null;
    let bestVmiDist = assistRadius;
    for (const t of this.vmi.targets) {
      if (!t.alive) continue;
      const dist3d = this.camera.position.distanceTo(t.mesh.position);
      if (dist3d > 175) continue;
      proj.copy(t.mesh.position).project(this.camera);
      if (proj.z > 1) continue; // Behind camera
      const sx = (proj.x + 1) * 0.5;
      const sy = (1 - proj.y) * 0.5;
      const d = Math.hypot(sx - screenX, sy - screenY);
      if (d < bestVmiDist) {
        bestVmiDist = d;
        bestVmi = t;
      }
    }
    if (bestVmi) {
      return {
        point: bestVmi.mesh.position.clone(),
        vmiTarget: bestVmi,
        titan: null,
        valid: true,
      };
    }

    // 1. Magnetic Aim Assist for Titan Nape & Eye Weakpoints
    let bestTitanHit = null;
    let bestTitanDist = assistRadius * 0.95;
    const wpPos = new THREE.Vector3();
    for (const titan of this.titans.titans) {
      if (!titan.alive) continue;
      for (const mesh of [titan.napeMesh, titan.eyeMesh]) {
        mesh.getWorldPosition(wpPos);
        const dist3d = this.camera.position.distanceTo(wpPos);
        if (dist3d > 170) continue;
        proj.copy(wpPos).project(this.camera);
        if (proj.z > 1) continue;
        const sx = (proj.x + 1) * 0.5;
        const sy = (1 - proj.y) * 0.5;
        const d = Math.hypot(sx - screenX, sy - screenY);
        if (d < bestTitanDist) {
          bestTitanDist = d;
          bestTitanHit = { point: wpPos.clone(), titan };
        }
      }
    }
    if (bestTitanHit) {
      return {
        point: bestTitanHit.point,
        vmiTarget: null,
        titan: bestTitanHit.titan,
        valid: true,
      };
    }

    // 2. Exact Raycast for Titan bodies
    if (this.titans.hitMeshes.length > 0) {
      const titanHits = this.raycaster.intersectObjects(this.titans.hitMeshes, false);
      if (titanHits.length > 0) {
        const hit = titanHits[0];
        const idx = hit.object.userData.titanIndex;
        const titan = this.titans.titans[idx];
        if (titan && titan.alive) {
          return {
            point: hit.point,
            vmiTarget: null,
            titan,
            valid: true,
          };
        }
      }
    }

    // 3. Ultra-fast O(N) AABB Raycast for Buildings & Outer Walls
    const worldPoint = this.world.raycastBuildings(this.raycaster.ray, 185);
    if (worldPoint) {
      return {
        point: worldPoint,
        vmiTarget: null,
        titan: null,
        valid: true,
      };
    }

    return { point: null, vmiTarget: null, titan: null, valid: false };
  }

  _handleFireWire(side, rayHit, isBothBoost = false) {
    if (!rayHit.valid) {
      this.vmi.recordWireAttempt(false);
      return;
    }

    // Check VMI Target evaluation
    if (rayHit.vmiTarget) {
      const handArg = this.inputMode === 'webcam1' ? 'any' : (isBothBoost ? 'both' : side);
      const res = this.vmi.evaluateHit(handArg, rayHit.vmiTarget);
      if (res.misinput) {
        this.sound.playMisinput();
        this._showFeedback(res.message, 'danger', 1.4);
        return;
      }
      if (res.hit) {
        this.sound.playTargetHit(this.vmi.metrics.combo);
        this.world.emitParticles(rayHit.point, 10, side === 'left' ? 0x38bdf8 : 0xf97316, 12, 0.45, 1.0);
        this._showFeedback(res.message, 'success', 1.3);
        this.physics.launchUpward(42);
      }
    }

    const connected = this.physics.attachWire(side, rayHit.point, rayHit.titan);
    this.vmi.recordWireAttempt(connected);
  }

  _updatePlaying(dt) {
    this.timeRemaining -= dt;
    if (this.timeRemaining <= 0) {
      this.timeRemaining = 0;
      this.finishSession();
      return;
    }

    const ctrl = this.input.poll();

    // Raycast for Left & Right reticles
    const hitL = this._raycastScreenPoint(ctrl.leftPos.x, ctrl.leftPos.y);
    const hitR = ctrl.mode === 'webcam'
      ? this._raycastScreenPoint(ctrl.rightPos.x, ctrl.rightPos.y)
      : hitL;

    // Update Reticle UI Positions & Lock-on state
    this._positionReticle(this.dom.reticleLeft, ctrl.leftPos.x, ctrl.leftPos.y, hitL.valid, hitL.vmiTarget || hitL.titan);
    if (ctrl.mode === 'webcam') {
      this._positionReticle(this.dom.reticleRight, ctrl.rightPos.x, ctrl.rightPos.y, hitR.valid, hitR.vmiTarget || hitR.titan);
    }

    // Handle Wire Firing / Release / Booster
    if (ctrl.boostPressed) {
      this.sound.playGasBurst();
      this.physics.launchUpward(36);
      // If aiming at a red 'both' target, evaluate immediately
      if (hitL.vmiTarget && hitL.vmiTarget.handType === 'both') {
        this._handleFireWire('left', hitL, true);
      } else if (hitR.vmiTarget && hitR.vmiTarget.handType === 'both') {
        this._handleFireWire('right', hitR, true);
      }
    }

    if (ctrl.leftPressed) this._handleFireWire('left', hitL, ctrl.boostDown);
    if (ctrl.leftReleased) this.physics.releaseWire('left');

    if (ctrl.rightPressed) this._handleFireWire('right', hitR, ctrl.boostDown);
    if (ctrl.rightReleased) this.physics.releaseWire('right');

    // Physics Step
    this.physics.update(dt, {
      lookDeltaX: ctrl.lookDeltaX,
      lookDeltaY: ctrl.lookDeltaY,
      edgePanX: ctrl.edgePanX,
      edgePanY: ctrl.edgePanY,
      railAssist: ctrl.railAssist,
      moveX: ctrl.moveX,
      moveZ: ctrl.moveZ,
      sprint: ctrl.sprint,
      boost: ctrl.boostDown,
    });

    const speed = this.physics.getSpeed();

    // VMI System Update & Wave Respawn
    if (this.gameMode !== 'hunt') {
      this.vmi.update(dt, this.camera, hitL.vmiTarget, hitR.vmiTarget);
      if (this.vmi.getAliveCount() === 0) {
        this.vmi.spawnTrainingWave(
          this.physics.position,
          this.physics.getForwardVector(),
          this.gameMode
        );
      }
    }

    // Titans Update & Auto-Slash Events
    if (this.gameMode !== 'vmi') {
      const titanEvents = this.titans.update(
        dt,
        this.physics.position,
        this.physics.prevPosition,
        speed
      );
      for (const ev of titanEvents) {
        if (ev.type === 'nape_kill') {
          this.physics.triggerSlash(0.55);
          this.physics.launchUpward(52);
          this.sound.playBladeSlash(true);
          this.vmi.recordTitanHit('nape');
          this._showFeedback("CRITICAL HIT! TITAN'S NAPE DESTROYED!", 'critical', 2.4);
          if (this.titans.getAliveCount() === 0) {
            setTimeout(() => {
              if (this.state === 'playing') this.finishSession();
            }, 1600);
          }
        } else if (ev.type === 'eye_stun') {
          this.physics.triggerSlash(0.3);
          this.physics.launchUpward(44);
          this.sound.playBladeSlash(false);
          this.vmi.recordTitanHit('eye');
          this._showFeedback("CRITICAL HIT! TITAN'S EYE DAMAGED! STUNNED FOR 5 SECONDS!", 'stun', 2.4);
        } else if (ev.type === 'titan_warning') {
          this.sound.playWarning();
          this._showFeedback('경고! 거인의 팔 공격 범위 — 즉시 회피 기동!', 'danger', 1.2);
        }
      }
    }

    // Particles & Speed Lines
    this.world.updateParticles(dt);
    const speedOpacity = THREE.MathUtils.clamp((speed - 22) / 38, 0, 0.75);
    this.dom.speedLines.style.opacity = speedOpacity.toFixed(2);

    // Feedback fade
    if (this.feedbackTimer > 0) {
      this.feedbackTimer -= dt;
      if (this.feedbackTimer <= 0) {
        this.dom.feedbackBanner.className = 'feedback-banner hidden';
      }
    }

    this._updateHUD(speed);
  }

  _positionReticle(el, sx, sy, valid, lockedTarget) {
    el.style.left = `${(sx * 100).toFixed(2)}%`;
    el.style.top = `${(sy * 100).toFixed(2)}%`;
    el.classList.toggle('valid', valid);
    el.classList.toggle('locked', Boolean(lockedTarget));
  }

  _updateHUD(speed) {
    const killed = this.titans.getTotalCount() - this.titans.getAliveCount();
    this.dom.hudKills.textContent = `${killed} / ${this.titans.getTotalCount()}`;
    this.dom.hudScore.textContent = this.vmi.metrics.score.toLocaleString();
    this.dom.hudCombo.textContent = `${this.vmi.metrics.combo}x`;

    const aimRt = this.vmi.getAvgAimRT();
    const motorRt = this.vmi.getAvgMotorRT();
    this.dom.hudRt.textContent = `${aimRt || '-'} / ${motorRt || '-'} ms`;
    this.dom.hudAcc.textContent = `${this.vmi.getAccuracyPct()}%`;

    const mins = Math.floor(this.timeRemaining / 60);
    const secs = Math.floor(this.timeRemaining % 60);
    this.dom.hudTimer.textContent = `${mins}:${secs.toString().padStart(2, '0')}`;
    this.dom.hudSpeed.textContent = `${Math.round(speed)} m/s`;
    this.dom.hudFps.textContent = `${this.fpsDisplay} FPS`;
    this.dom.gasFill.style.width = `${Math.round(this.physics.gas)}%`;

    this.dom.wireStatusL.classList.toggle('active', this.physics.wires.left.active);
    this.dom.wireStatusR.classList.toggle('active', this.physics.wires.right.active);
    this.dom.boostStatus.classList.toggle('active', this.physics.isBoosting);

    if (this.inputMode === 'webcam1') {
      const h = this.handTracker.getPrimaryHand();
      this.dom.webcamStatus.textContent = h.detected
        ? `한손: ${h.isFist ? '주먹 (발사)' : '펼침 (조준)'}`
        : '한손: 대기 중';
    } else if (this.inputMode === 'webcam') {
      const lOk = this.handTracker.hands.left.detected ? 'L:인식' : 'L:대기';
      const rOk = this.handTracker.hands.right.detected ? 'R:인식' : 'R:대기';
      this.dom.webcamStatus.textContent = `${lOk} | ${rOk}`;
    }
  }

  _animate() {
    requestAnimationFrame(() => this._animate());

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    // FPS counter
    this.fpsAccum += dt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.5) {
      this.fpsDisplay = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    if (this.state === 'calibrating') {
      this._tickCalibration(dt);
    } else if (this.state === 'playing') {
      this._updatePlaying(dt);
    } else if (this.state === 'menu') {
      // Subtle scenic camera sway atop the 150m wall
      this.camera.position.set(Math.sin(now * 0.00025) * 6, 152, 52);
      this.camera.lookAt(0, 12, -160);
    }

    this.renderer.render(this.scene, this.camera);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new AOTGameApp();
});
