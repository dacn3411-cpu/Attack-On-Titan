import * as THREE from 'three';
import { SoundEngine } from './audio.js?v=20';
import { WalledCityWorld } from './world.js?v=25';
import { TitanManager } from './titans.js?v=27';
import { ODMPhysics } from './physics.js?v=25';
import { VMISystem } from './vmi.js?v=16';
import { HandTracker } from './handTracker.js?v=30';
import { InputController } from './input.js';

/**
 * Attack on Titan: Omni-Directional Mobility (ODM) VMI Training
 * Ultra-Optimized 120fps-Capped Engine for Classroom / Integrated-GPU Laptops & Tablets
 */
class AOTGameApp {
  constructor() {
    this.state = 'menu'; // 'menu' | 'calibrating' | 'playing' | 'devoured' | 'paused' | 'report'
    this.difficultyTier = 'easy'; // 'easy' | 'normal' | 'hard' | 'master'
    this.inputMode = 'webcam1';   // 'webcam1' | 'webcam' | 'pc' | 'tablet'
    this.sessionDuration = 120;
    this.timeRemaining = 120;

    this.maxFps = 120;
    this._minFrameIntervalMs = 1000 / this.maxFps; // 8.333ms (120 FPS cap)
    this._nextFrameTargetMs = performance.now();
    this.lastFrameTime = performance.now();
    this.fpsAccum = 0;
    this.fpsFrames = 0;
    this.fpsDisplay = 60;
    this._hudAccum = 0;
    const isMobileOrTablet = (navigator.maxTouchPoints > 1) || /Android|iPad|iPhone|Tablet/i.test(navigator.userAgent);
    this._maxDpr = Math.min(window.devicePixelRatio || 1, isMobileOrTablet ? 1.25 : 1.0);
    this._currentDpr = this._maxDpr;

    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 185;
    this.ndc = new THREE.Vector2();
    this._scratchProj = new THREE.Vector3();
    this._scratchWpPos = new THREE.Vector3();
    this._scratchMouthPos = new THREE.Vector3();
    this._scratchStartHand = new THREE.Vector3();
    this._rayHitPool = {
      left: { point: new THREE.Vector3(), titan: null, valid: false },
      right: { point: new THREE.Vector3(), titan: null, valid: false },
    };
    this._lastSpeedOpacity = '';
    this._lastDangerOpacity = '';

    this.feedbackTimer = 0;
    this.calibStep = 0;
    this.calibTimer = 0;
    this.calibReturnToPause = false;
    this.devourAnimTimer = 0;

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
      dangerVignette: document.getElementById('danger-vignette'),
      grabWarning: document.getElementById('grab-warning'),
      grabTimerText: document.getElementById('grab-timer-text'),
      grabBarFill: document.getElementById('grab-bar-fill'),
      // Overlays
      startOverlay: document.getElementById('start-overlay'),
      calibOverlay: document.getElementById('calibration-overlay'),
      pauseOverlay: document.getElementById('pause-overlay'),
      reportOverlay: document.getElementById('report-overlay'),
      errorBanner: document.getElementById('error-banner'),
      errorText: document.getElementById('error-text'),
      // Start Menu Controls
      diffBtns: document.querySelectorAll('[data-difficulty]'),
      inputBtns: document.querySelectorAll('[data-input-mode]'),
      sensSlider: document.getElementById('sensitivity-slider'),
      sensValue: document.getElementById('sensitivity-value'),
      startBtn: document.getElementById('btn-start'),
      recalibrateBtn: document.getElementById('btn-recalibrate'),
      pauseRecalibrateBtn: document.getElementById('btn-pause-recalibrate'),
      // Calibration
      calibTitle: document.getElementById('calib-step-title'),
      calibDesc: document.getElementById('calib-step-desc'),
      calibBar: document.getElementById('calib-progress-bar'),
      calibCaptureBtn: document.getElementById('btn-calib-capture'),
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
      menuBgmBtn: document.getElementById('btn-menu-bgm'),
      bgmBtn: document.getElementById('btn-bgm'),
      assistBtn: document.getElementById('btn-assist'),
      muteBtn: document.getElementById('btn-mute'),
      pauseBtn: document.getElementById('btn-pause'),
      finishBtn: document.getElementById('btn-finish'),
      resumeBtn: document.getElementById('btn-resume'),
      restartBtn: document.getElementById('btn-restart'),
      toMenuBtn: document.getElementById('btn-to-menu'),
      reportRestartBtn: document.getElementById('btn-report-restart'),
      reportMenuBtn: document.getElementById('btn-report-menu'),
      // History
      historyBtn: document.getElementById('btn-history'),
      historyOverlay: document.getElementById('history-overlay'),
      historySummary: document.getElementById('history-summary'),
      historyList: document.getElementById('history-list'),
      historyDetail: document.getElementById('history-detail'),
      historyCsvBtn: document.getElementById('btn-history-csv'),
      historyClearBtn: document.getElementById('btn-history-clear'),
      historyCloseBtn: document.getElementById('btn-history-close'),
      // Report fields
      reportTitle: document.getElementById('report-title'),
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
        antialias: true,
        stencil: false,
        precision: 'highp',
        powerPreference: 'high-performance',
      });
    } catch (err) {
      this._showError('WebGL 초기화에 실패했습니다. 브라우저의 하드웨어 가속을 확인해 주세요.');
      throw err;
    }

    this.renderer.shadowMap.enabled = false;
    this.renderer.setPixelRatio(this._currentDpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      74,
      window.innerWidth / window.innerHeight,
      0.35,
      450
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
    this.vmi = new VMISystem();
    this.handTracker = new HandTracker(this.dom.webcamVideo, this.dom.webcamCanvas);
    this.input = new InputController(this.dom.canvas, this.handTracker);
    this.input.bindTabletButtons(this.dom.tabLeft, this.dom.tabRight, this.dom.tabBoost);
    this.input.onPauseToggle = () => {
      if (this.state === 'playing') this.pauseGame();
      else if (this.state === 'paused') this.resumeGame();
    };

    if ('ontouchstart' in window && window.innerWidth <= 1180) {
      this._selectInputMode('tablet');
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') {
        this.pauseGame();
      }
    });

    this.physics.resetToWallSpawn();
    this.titans.setDifficultyTier(this.difficultyTier);
    this.titans.spawnForDifficulty();
    // Start Menu BGM 1 from 35s with fade-in (auto-retries on first menu click if browser blocks autoplay)
    this.sound.playMenuBGM();
  }

  _bindUI() {
    this.dom.diffBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.dom.diffBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.difficultyTier = btn.dataset.difficulty;
        this.titans.setDifficultyTier(this.difficultyTier);
        this.vmi.setDifficultyTier(this.difficultyTier);
      });
    });

    this.dom.inputBtns.forEach((btn) => {
      btn.addEventListener('click', () => this._selectInputMode(btn.dataset.inputMode));
    });

    this.dom.sensSlider.addEventListener('input', () => {
      const val = Number(this.dom.sensSlider.value);
      this.dom.sensValue.textContent = `${val.toFixed(2)}x`;
      this.handTracker.sensitivity = val;
    });

    this.dom.startBtn.addEventListener('click', () => this.handleStartClicked());
    this.dom.recalibrateBtn.addEventListener('click', () => this.handleRecalibrateClicked(false));
    this.dom.pauseRecalibrateBtn.addEventListener('click', () => this.handleRecalibrateClicked(true));
    this.dom.calibCaptureBtn.addEventListener('click', () => this._handleManualCalibCapture());
    this.dom.calibSkipBtn.addEventListener('click', () => this._finishCalibration());

    const handleBgmToggle = () => {
      const label = this.sound.toggleBGM();
      this.dom.bgmBtn.textContent = label;
      if (this.dom.menuBgmBtn) this.dom.menuBgmBtn.textContent = label;
    };
    this.dom.bgmBtn.addEventListener('click', handleBgmToggle);
    if (this.dom.menuBgmBtn) {
      this.dom.menuBgmBtn.addEventListener('click', handleBgmToggle);
    }

    this.dom.assistBtn.addEventListener('click', () => {
      this.physics.assistMode = !this.physics.assistMode;
      this.dom.assistBtn.textContent = this.physics.assistMode ? '🎯 보조 ON' : '🎯 보조 OFF';
      this._showFeedback(
        this.physics.assistMode
          ? '비행·자석 조준 보조 ON'
          : '비행·자석 조준 보조 OFF (리얼 모드)',
        'info',
        1.5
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

    this.dom.historyBtn.addEventListener('click', () => this.openHistoryModal());
    this.dom.historyCloseBtn.addEventListener('click', () => {
      this.dom.historyOverlay.classList.add('hidden');
    });
    this.dom.historyCsvBtn.addEventListener('click', () => this._exportHistoryCSV());
    this.dom.historyClearBtn.addEventListener('click', () => {
      if (confirm('저장된 역대 훈련 기록을 모두 삭제할까요?')) {
        localStorage.removeItem('aot_vmi_history_v1');
        this.openHistoryModal();
      }
    });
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
    // Switch synchronously to Battle BGM 2 (loop) inside the user click gesture
    this.sound.playBattleBGM();
    this.dom.bgmBtn.textContent = this.sound.getBgmLabel();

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
      1: ['1/4 한손 인식 확인', '편한 손 하나를 위쪽 스켈레톤 창에 3초간 보여주세요.'],
      2: ['2/4 손바닥 펼치기 측정', '손가락을 활짝 편 상태를 3초간 유지하세요.'],
      3: ['3/4 주먹 쥐기 측정', '주먹을 꽉 쥔 상태를 3초간 유지하세요.'],
      4: ['4/4 이동 범위 보정', '3초 동안 손을 좌우·상하로 편안하게 움직여 주세요.'],
    } : {
      1: ['1/4 양손 인식 확인', '양손을 어깨 너비로 위쪽 스켈레톤 창에 3초간 보여주세요.'],
      2: ['2/4 손바닥 펼치기 측정', '양손 손가락을 활짝 편 상태를 3초간 유지하세요.'],
      3: ['3/4 주먹 쥐기 측정', '양손 주먹을 꽉 쥔 상태를 3초간 유지하세요.'],
      4: ['4/4 이동 범위 보정', '3초 동안 양손을 좌우·상하로 편안하게 움직여 주세요.'],
    };
    const [title, desc] = steps[this.calibStep] || steps[1];
    this.dom.calibTitle.textContent = title;
    this.dom.calibDesc.textContent = desc;
    if (this.dom.calibCaptureBtn) {
      const btnLabels = {
        1: '✋ 현재 손 인식 확인 → 다음 단계',
        2: '✋ 지금 펼친 상태를 기준으로 저장 (다음 단계)',
        3: '✊ 지금 쥔 상태를 기준으로 저장 (다음 단계)',
        4: '✅ 현재 움직임 범위로 보정 완료',
      };
      this.dom.calibCaptureBtn.textContent = btnLabels[this.calibStep] || btnLabels[1];
    }
  }

  _handleManualCalibCapture() {
    if (this.state !== 'calibrating') return;
    const isOne = this.inputMode === 'webcam1';
    const lh = this.handTracker.hands.left;
    const rh = this.handTracker.hands.right;
    const activeHands = isOne
      ? (lh.detected ? [lh] : rh.detected ? [rh] : [])
      : (lh.detected && rh.detected ? [lh, rh] : (lh.detected ? [lh] : rh.detected ? [rh] : []));

    if (activeHands.length === 0) {
      this.dom.calibDesc.textContent = '먼저 카메라 안에 손이 보이도록 올려주세요!';
      return;
    }

    if (this.calibStep === 1) {
      this.calibStep = 2;
      this.calibTimer = 0;
      this._updateCalibUI();
    } else if (this.calibStep === 2) {
      // Save child's personal maximum extension (even if fingers don't fully open)
      this.handTracker.sampleOpenPalm();
      this.calibStep = 3;
      this.calibTimer = 0;
      this._updateCalibUI();
    } else if (this.calibStep === 3) {
      // Save child's personal maximum flexion (even if fingers don't fully curl)
      this.handTracker.sampleClosedFist();
      const h0 = activeHands[0];
      this.handTracker.calibration.minX = h0.rawX;
      this.handTracker.calibration.maxX = h0.rawX;
      this.handTracker.calibration.minY = h0.rawY;
      this.handTracker.calibration.maxY = h0.rawY;
      this.calibStep = 4;
      this.calibTimer = 0;
      this._updateCalibUI();
    } else if (this.calibStep === 4) {
      // Accept child's personal comfortable ROM (pad gently if span is very small)
      const c = this.handTracker.calibration;
      if (c.maxX - c.minX < 0.08) {
        const cx = (c.minX + c.maxX) * 0.5;
        c.minX = Math.max(0.05, cx - 0.14);
        c.maxX = Math.min(0.95, cx + 0.14);
      }
      if (c.maxY - c.minY < 0.08) {
        const cy = (c.minY + c.maxY) * 0.5;
        c.minY = Math.max(0.05, cy - 0.12);
        c.maxY = Math.min(0.95, cy + 0.12);
      }
      this._finishCalibration();
    }
  }

  _tickCalibration(dt) {
    const STEP_DURATION = 3.0;
    const isOne = this.inputMode === 'webcam1';
    const lh = this.handTracker.hands.left;
    const rh = this.handTracker.hands.right;
    const activeHands = isOne
      ? (lh.detected ? [lh] : rh.detected ? [rh] : [])
      : (lh.detected && rh.detected ? [lh, rh] : []);
    const readyDetected = activeHands.length > 0;

    if (this.calibStep === 1) {
      if (readyDetected) {
        this.calibTimer += dt;
        const rem = Math.max(0, STEP_DURATION - this.calibTimer).toFixed(1);
        this.dom.calibDesc.textContent = isOne
          ? `손 인식 중... 그대로 유지해 주세요! (${rem}초)`
          : `양손 인식 중... 그대로 유지해 주세요! (${rem}초)`;
      } else {
        this.calibTimer = Math.max(0, this.calibTimer - dt * 1.5);
        this.dom.calibDesc.textContent = isOne
          ? '편한 손 하나를 위쪽 스켈레톤 창에 보여주세요.'
          : '왼손(파랑)과 오른손(주황)을 모두 위쪽 스켈레톤 창에 보여주세요.';
      }
      this.dom.calibBar.style.width = `${Math.min(100, (this.calibTimer / STEP_DURATION) * 100)}%`;
      if (this.calibTimer >= STEP_DURATION) {
        this.calibStep = 2;
        this.calibTimer = 0;
        this._updateCalibUI();
      }
    } else if (this.calibStep === 2) {
      // 80%-relaxed open-palm check (curlRatio >= 0.98 & not curled into a fist — matches blue open skeleton!)
      const allOpen = readyDetected && activeHands.every((h) => !h.fullFist && h.curlRatio >= 0.98);
      if (allOpen) {
        this.calibTimer += dt;
        this.handTracker.sampleOpenPalm();
        const rem = Math.max(0, STEP_DURATION - this.calibTimer).toFixed(1);
        this.dom.calibDesc.textContent = `손바닥 펼침 측정 중... 그대로 유지하세요! (${rem}초)`;
      } else {
        this.calibTimer = Math.max(0, this.calibTimer - dt);
        this.dom.calibDesc.textContent = readyDetected
          ? '손가락을 조금 더 펴주세요! (아직 주먹/접힘 상태입니다)'
          : '손이 인식되지 않았습니다. 카메라 안에 손을 보여주세요.';
      }
      this.dom.calibBar.style.width = `${Math.min(100, (this.calibTimer / STEP_DURATION) * 100)}%`;
      if (this.calibTimer >= STEP_DURATION) {
        this.calibStep = 3;
        this.calibTimer = 0;
        this._updateCalibUI();
      }
    } else if (this.calibStep === 3) {
      // Strictly require ALL fingers + thumb rolled tightly into the palm (fullFist)
      const allFist = readyDetected && activeHands.every((h) => h.fullFist);
      if (allFist) {
        this.calibTimer += dt;
        this.handTracker.sampleClosedFist();
        const rem = Math.max(0, STEP_DURATION - this.calibTimer).toFixed(1);
        this.dom.calibDesc.textContent = `주먹 꽉 말아쥐기 측정 중... 그대로 유지하세요! (${rem}초)`;
      } else {
        this.calibTimer = Math.max(0, this.calibTimer - dt);
        this.dom.calibDesc.textContent = readyDetected
          ? '네 손가락과 엄지를 손바닥 안으로 끝까지 다 말아 꽉 쥐어주세요!'
          : '손이 인식되지 않았습니다. 카메라 안에 손을 보여주세요.';
      }
      this.dom.calibBar.style.width = `${Math.min(100, (this.calibTimer / STEP_DURATION) * 100)}%`;
      if (this.calibTimer >= STEP_DURATION) {
        this.calibStep = 4;
        this.calibTimer = 0;
        // Reset min/max range right before step 4 so progress reflects real movement
        const h0 = activeHands[0];
        this.handTracker.calibration.minX = h0.rawX;
        this.handTracker.calibration.maxX = h0.rawX;
        this.handTracker.calibration.minY = h0.rawY;
        this.handTracker.calibration.maxY = h0.rawY;
        this._updateCalibUI();
      }
    } else if (this.calibStep === 4) {
      // Measure comfortable left-right & up-down movement over 3.0 seconds
      if (readyDetected) {
        this.calibTimer += dt;
        this.handTracker.expandRangeSample();
        const rem = Math.max(0, STEP_DURATION - this.calibTimer).toFixed(1);
        this.dom.calibDesc.textContent = `손을 좌우·위아래로 크게 움직여 주세요! (${rem}초)`;
      } else {
        this.calibTimer = Math.max(0, this.calibTimer - dt);
        this.dom.calibDesc.textContent = '손을 카메라 안에 보여주고 좌우·상하로 움직여 주세요.';
      }

      this.dom.calibBar.style.width = `${Math.min(100, (this.calibTimer / STEP_DURATION) * 100)}%`;

      if (this.calibTimer >= STEP_DURATION) {
        const c = this.handTracker.calibration;
        if (c.maxX - c.minX < 0.08) {
          const cx = (c.minX + c.maxX) * 0.5;
          c.minX = Math.max(0.05, cx - 0.14);
          c.maxX = Math.min(0.95, cx + 0.14);
        }
        if (c.maxY - c.minY < 0.08) {
          const cy = (c.minY + c.maxY) * 0.5;
          c.minY = Math.max(0.05, cy - 0.12);
          c.maxY = Math.min(0.95, cy + 0.12);
        }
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
    this.dom.grabWarning.classList.add('hidden');
    this.dom.dangerVignette.style.opacity = '0';
    this.dom.hud.classList.remove('hidden');

    this.dom.tabletControls.classList.toggle('hidden', this.inputMode !== 'tablet');
    this.dom.reticleRight.classList.toggle('hidden', this.inputMode !== 'webcam');

    this.input.setMode(this.inputMode);
    this.input.setActive(true);

    // Apply difficulty tier preset cleanly
    this.titans.setDifficultyTier(this.difficultyTier);
    this.vmi.setDifficultyTier(this.difficultyTier);
    this.vmi.resetMetrics();

    // Auto-set flight assist based on difficulty (Stages 1-3 ON, Stage 4 Master OFF by default)
    this.physics.assistMode = this.difficultyTier !== 'master';
    this.dom.assistBtn.textContent = this.physics.assistMode ? '🎯 보조 ON' : '🎯 보조 OFF';

    // Apply per-tier atmospheric fog (Stages 3 & 4 add dense fog for figure-ground challenge!)
    const preset = this.titans.getPreset();
    if (this.scene.fog) {
      this.scene.fog.near = preset.fogNear;
      this.scene.fog.far = preset.fogFar;
    }

    this.physics.resetToWallSpawn();
    this.titans.spawnForDifficulty();
    this.sound.playBattleBGM();
    this.dom.bgmBtn.textContent = this.sound.getBgmLabel();

    const intro = this.difficultyTier === 'master'
      ? `[${preset.label}] 25m 보스 거인 출현! 안개 속 1.2초 포식 주의!`
      : this.difficultyTier === 'hard'
        ? `[${preset.label}] 짙은 안개 + 고속 기행종 출현! 1.5초 내 탈출!`
        : `[${preset.label}] 거인 ${preset.titanCount}마리 토벌 개시! 머리·목 약점을 공략하라!`;
    this._showFeedback(intro, this.difficultyTier === 'master' || this.difficultyTier === 'hard' ? 'danger' : 'info', 3.2);
  }

  pauseGame() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.input.setActive(false);
    this.sound.setGasLoop(false);
    this.sound.setWireReelLoop(false, 0);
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
    this._cleanupDevourDummy();
    this.state = 'menu';
    this.input.setActive(false);
    this.sound.setGasLoop(false);
    this.sound.setWireReelLoop(false, 0);
    this.sound.playMenuBGM();
    if (this.scene.fog) {
      this.scene.fog.near = 180;
      this.scene.fog.far = 680;
    }
    this.dom.hud.classList.add('hidden');
    this.dom.pauseOverlay.classList.add('hidden');
    this.dom.reportOverlay.classList.add('hidden');
    this.dom.calibOverlay.classList.add('hidden');
    this.dom.grabWarning.classList.add('hidden');
    this.dom.dangerVignette.style.opacity = '0';
    this.dom.webcamBox.classList.remove('calibrating');
    this.dom.startOverlay.classList.remove('hidden');
  }

  _createSurveySoldierDummy() {
    const g = new THREE.Group();
    const cloakMat = new THREE.MeshLambertMaterial({ color: 0x1f4d2e }); // Survey Corps green cape
    const jacketMat = new THREE.MeshLambertMaterial({ color: 0xc29b6b });
    const pantsMat = new THREE.MeshLambertMaterial({ color: 0xf1ece1 });
    const skinMat = new THREE.MeshLambertMaterial({ color: 0xf0c7a8 });
    const hairMat = new THREE.MeshLambertMaterial({ color: 0x2b211a });

    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.9, 0.36), pantsMat);
    legs.position.set(0, -0.55, 0);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.85, 0.42), jacketMat);
    torso.position.set(0, 0.3, 0);
    const cloak = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.95, 0.16), cloakMat);
    cloak.position.set(0, 0.28, -0.24);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.56), skinMat);
    head.position.set(0, 1.02, 0);
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.22, 0.6), hairMat);
    hair.position.set(0, 1.24, -0.02);

    g.add(legs, torso, cloak, head, hair);
    g.scale.setScalar(1.35);
    return g;
  }

  _cleanupDevourDummy() {
    if (this._devourSoldier) {
      this.scene.remove(this._devourSoldier);
      this._devourSoldier = null;
    }
    if (this.physics && this.physics.rig) {
      this.physics.rig.visible = true;
    }
  }

  _triggerDevourSequence(titan) {
    this.state = 'devoured';
    this.devourElapsed = 0;
    this.devourDuration = 2.85;
    this.devourBiteDone = false;
    this.input.setActive(false);
    this.sound.setGasLoop(false);
    this.sound.playDevour();
    this.vmi.recordDevoured();

    this.physics.releaseWire('left', true);
    this.physics.releaseWire('right', true);
    this.physics.screenShake = 1.4;

    this._cleanupDevourDummy();
    this._devourSoldier = this._createSurveySoldierDummy();
    this._devourSoldier.visible = false; // Shown when cutting to 3rd-person observer cam!
    this.scene.add(this._devourSoldier);

    this.dom.grabWarning.classList.add('hidden');
    this.dom.dangerVignette.style.opacity = '0.88';
    this._showFeedback('거인에게 포식당했습니다! (DEVOURED)', 'critical', 2.8);
    this._devourTitan = titan;
  }

  finishSession() {
    this._cleanupDevourDummy();
    this.state = 'report';
    this.input.setActive(false);
    this.sound.setGasLoop(false);
    this.sound.stopBGM();
    this.dom.pauseOverlay.classList.add('hidden');
    this.dom.grabWarning.classList.add('hidden');
    this.dom.dangerVignette.style.opacity = '0';
    this.dom.reportOverlay.classList.remove('hidden');

    const report = this.vmi.computeReport(this.titans.getTotalCount());
    this._saveSessionHistory(report);
    this.dom.reportTitle.textContent = report.devoured
      ? '임무 실패 — 거인에게 포식당했습니다'
      : '조사병단 거인 토벌 · VMI 평가 리포트';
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
      <div><span>난이도</span><strong>${this.titans.getPreset().label}</strong></div>
      <div><span>거인 목덜미 처치</span><strong>${d.napeKills}</strong></div>
      <div><span>와이어 연결률</span><strong>${d.wireRate}% (${d.wireTotal})</strong></div>
      <div><span>시각-조준 / 실행 RT</span><strong>${d.avgAimRT || '-'} / ${d.avgMotorRT || '-'} ms</strong></div>
      <div><span>눈 기절 타격</span><strong>${d.eyeStuns}회</strong></div>
      <div><span>위기 탈출 / 최대 콤보</span><strong>${d.escapes}회 / ${d.maxCombo}x</strong></div>
    `;
  }

  _loadHistory() {
    try {
      return JSON.parse(localStorage.getItem('aot_vmi_history_v1') || '[]');
    } catch (e) {
      return [];
    }
  }

  _saveSessionHistory(report) {
    const list = this._loadHistory();
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const dateStr = `${pad(now.getMonth() + 1)}/${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;

    list.unshift({
      date: dateStr,
      tier: this.titans.getPreset().label,
      inputMode: this.inputMode,
      score: report.totalScore,
      grade: report.grade,
      devoured: Boolean(report.devoured),
      kills: report.details.napeKills,
      wireRate: report.details.wireRate,
      wireTotal: report.details.wireTotal,
      aimRT: report.details.avgAimRT || 0,
      motorRT: report.details.avgMotorRT || 0,
      eyeStuns: report.details.eyeStuns || 0,
      escapes: report.details.escapes || 0,
      maxCombo: report.details.maxCombo || 0,
      breakdown: report.breakdown,
    });

    try {
      localStorage.setItem('aot_vmi_history_v1', JSON.stringify(list.slice(0, 30)));
    } catch (e) {}
  }

  _buildOTClinicalNotes(r) {
    const notes = [];
    const wr = typeof r.wireRate === 'number' ? r.wireRate : parseInt(String(r.wireRate), 10) || 0;

    // 1. Spatial Aiming Accuracy
    if (wr >= 85) {
      notes.push(`<li><strong>시지각-공간 조준 정확도 (우수)</strong>: 와이어 명중률 ${wr}%로 시각 표적 위치와 상지 조준 지점의 일치도가 매우 높습니다.</li>`);
    } else if (wr >= 65) {
      notes.push(`<li><strong>시지각-공간 조준 정확도 (양호)</strong>: 명중률 ${wr}%로 기본 조준은 안정적이나, 이동 중 헛발사를 줄이는 정밀 도달 연습이 도움이 됩니다.</li>`);
    } else {
      notes.push(`<li><strong>시지각-공간 조준 정확도 (집중 훈련)</strong>: 명중률 ${wr}%로 조준점-표적 일치에 어려움이 관찰됩니다. 감도 조절 및 초급 단계 반복을 권장합니다.</li>`);
    }

    // 2. 2-Stage RT Differentiation (Visual Switching vs Motor Initiation)
    if (r.aimRT > 0 || r.motorRT > 0) {
      if (r.aimRT <= 1300 && r.motorRT <= 950) {
        notes.push(`<li><strong>2단계 반응속도 (빠름)</strong>: 타겟 전환 탐색(${r.aimRT}ms)과 운동 개시(${r.motorRT}ms) 모두 민첩해 지각-행동 결합이 원활합니다.</li>`);
      } else if (r.aimRT > 1600 && r.motorRT <= 950) {
        notes.push(`<li><strong>시각 탐색 지연 패턴</strong>: 손 동작 개시(${r.motorRT}ms)는 빠르나 다음 표적 탐색(${r.aimRT}ms)이 상대적으로 길어, 시각적 주사(Visual Scanning) 훈련이 효과적입니다.</li>`);
      } else if (r.motorRT > 1100) {
        notes.push(`<li><strong>운동 개시 지연 패턴</strong>: 표적 포착 후 주먹 쥐기 실행(${r.motorRT}ms)까지 시간이 걸려, 즉각적인 수지 굴곡 개시 및 타이밍 훈련을 권장합니다.</li>`);
      } else {
        notes.push(`<li><strong>2단계 반응속도 (보통)</strong>: 탐색 ${r.aimRT || '-'}ms / 실행 ${r.motorRT || '-'}ms로 안정적인 수준이며 회기 반복 시 단축이 기대됩니다.</li>`);
      }
    }

    // 3. Motor Control & Next-Session OT Recommendation
    if (r.devoured) {
      notes.push(`<li><strong>위기 대응 · 처방</strong>: 거인 근접 시 회피 반응이 지연되어 포식되었습니다. 한 단계 낮은 난이도에서 즉각적 와이어/부스터 탈출 연습을 권장합니다.</li>`);
    } else if (r.score >= 90) {
      notes.push(`<li><strong>다음 회기 권장 처방</strong>: 최상위(S) 수행을 달성했습니다. 상위 난이도 승급, <strong>비행 보조 OFF</strong>, 또는 <strong>양손 협응 모드</strong>로의 활동 등급화(Grading)를 권장합니다.</li>`);
    } else if (r.score >= 75) {
      notes.push(`<li><strong>다음 회기 권장 처방</strong>: 우수한 협응 수준입니다. 동일 난이도에서 1~2회기 더 안정화한 뒤 상위 난이도 도전을 권장합니다.</li>`);
    } else {
      notes.push(`<li><strong>다음 회기 권장 처방</strong>: 팔꿈치를 책상에 지지한 한손 모드(초급)로 정확도 80% 이상을 먼저 확보한 뒤 단계적으로 속도를 높이는 것이 좋습니다.</li>`);
    }

    return notes.join('');
  }

  _renderHistoryDetail(list, idx) {
    const r = list[idx];
    if (!r) return;
    const sessionNum = list.length - idx;
    const modeLabel =
      r.inputMode === 'webcam1' ? '웹캠 한손' :
      r.inputMode === 'webcam' ? '웹캠 양손' :
      r.inputMode === 'tablet' ? '태블릿 터치' : 'PC 마우스';

    const barsHtml = r.breakdown
      ? Object.values(r.breakdown).map((item) => {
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
        }).join('')
      : `<div style="font-size:12px;color:#94a3b8;margin-bottom:8px;">(이전 버전 기록 — 세부 막대 없음)</div>`;

    this.dom.historyDetail.innerHTML = `
      <div class="ot-detail-head">
        <div>
          <h3>#${sessionNum}회기 · ${r.tier} (${modeLabel})</h3>
          <span style="font-size:11px;color:#a89f8d;">${r.date} · 토벌 ${r.kills} · 명중률 ${typeof r.wireRate === 'number' ? r.wireRate + '%' : r.wireRate}</span>
        </div>
        <div class="ot-detail-score">${r.score}점 <small style="font-size:12px;color:#d9f99d;">${r.grade.split(' ')[0]}</small></div>
      </div>

      ${barsHtml}

      <div class="ot-clinical-box">
        <h4>🩺 작업치료 눈-손 협응(VMI) 상세 임상 소견</h4>
        <ul class="ot-clinical-list">
          ${this._buildOTClinicalNotes(r)}
        </ul>
      </div>
    `;
  }

  openHistoryModal() {
    const list = this._loadHistory();
    this.dom.historyOverlay.classList.remove('hidden');

    if (list.length === 0) {
      this.dom.historySummary.innerHTML = `
        <div class="hist-stat"><span>총 훈련 회기</span><strong>0회</strong></div>
        <div class="hist-stat"><span>최고 점수</span><strong>-</strong></div>
        <div class="hist-stat"><span>평균 점수</span><strong>-</strong></div>
        <div class="hist-stat"><span>직전 대비</span><strong>-</strong></div>
      `;
      this.dom.historyList.innerHTML = `<div class="history-empty">저장된 기록 없음</div>`;
      this.dom.historyDetail.innerHTML = `<div class="history-empty">한 판을 완료하면 회기별 눈-손 협응 상세 평가 리포트가 자동으로 누적됩니다.</div>`;
      return;
    }

    const scores = list.map((r) => r.score);
    const best = Math.max(...scores);
    const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    const delta = list.length >= 2 ? list[0].score - list[1].score : 0;
    const deltaStr = list.length >= 2 ? `${delta >= 0 ? '+' : ''}${delta}점` : '-';

    this.dom.historySummary.innerHTML = `
      <div class="hist-stat"><span>총 훈련 회기</span><strong>${list.length}회</strong></div>
      <div class="hist-stat"><span>최고 점수</span><strong>${best}점</strong></div>
      <div class="hist-stat"><span>평균 점수</span><strong>${avg}점</strong></div>
      <div class="hist-stat"><span>직전 회기 대비</span><strong>${deltaStr}</strong></div>
    `;

    this.dom.historyList.innerHTML = list.map((r, i) => `
      <button type="button" class="hist-item ${i === 0 ? 'active' : ''}" data-hist-idx="${i}">
        <div class="hist-item-top">
          <span class="hist-score-pill">#${list.length - i}회기 · ${r.score}점 (${r.grade.split(' ')[0]})</span>
        </div>
        <div class="hist-meta">
          <span>${r.tier}</span>
          <span>${r.date}</span>
        </div>
      </button>
    `).join('');

    this._renderHistoryDetail(list, 0);

    this.dom.historyList.querySelectorAll('.hist-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.dom.historyList.querySelectorAll('.hist-item').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this._renderHistoryDetail(list, Number(btn.dataset.histIdx));
      });
    });
  }

  _exportHistoryCSV() {
    const list = this._loadHistory();
    if (!list.length) {
      alert('내보낼 기록이 아직 없습니다.');
      return;
    }
    const header = '회기,일시,난이도,총점,등급,거인처치,와이어명중률,조준RT(ms),실행RT(ms)\n';
    const body = list.map((r, i) =>
      `${list.length - i},"${r.date}","${r.tier}",${r.score},"${r.grade}","${r.kills}","${r.wireRate}",${r.aimRT},${r.motorRT}`
    ).join('\n');
    const blob = new Blob(['\uFEFF' + header + body], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'aot_vmi_training_history.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  _showFeedback(text, kind = 'info', duration = 1.7) {
    this.dom.feedbackBanner.textContent = text;
    this.dom.feedbackBanner.className = `feedback-banner ${kind}`;
    this.feedbackTimer = duration;
  }

  _raycastScreenPoint(screenX, screenY, outObj) {
    outObj.titan = null;
    outObj.valid = false;

    this.ndc.set(screenX * 2 - 1, -(screenY * 2 - 1));
    this.raycaster.setFromCamera(this.ndc, this.camera);

    const preset = this.titans.getPreset();
    const assistRadius = this.physics.assistMode ? preset.aimAssistRadius : 0.020;
    const proj = this._scratchProj;
    const wpPos = this._scratchWpPos;

    // 1. Magnetic Aim Assist for Titan Nape & Eye Weakpoints
    let bestTitan = null;
    let bestTitanDist = assistRadius;
    for (let i = 0; i < this.titans.titans.length; i++) {
      const titan = this.titans.titans[i];
      if (!titan.alive) continue;
      // Quick 3D horizontal/distance reject before matrix projection
      const dx = this.camera.position.x - titan.root.position.x;
      const dz = this.camera.position.z - titan.root.position.z;
      if (dx * dx + dz * dz > 185 * 185) continue;

      for (let m = 0; m < 2; m++) {
        const mesh = m === 0 ? titan.napeMesh : titan.eyeMesh;
        mesh.getWorldPosition(wpPos);
        if (this.camera.position.distanceToSquared(wpPos) > 175 * 175) continue;
        proj.copy(wpPos).project(this.camera);
        if (proj.z > 1) continue;
        const sx = (proj.x + 1) * 0.5;
        const sy = (1 - proj.y) * 0.5;
        const d = Math.hypot(sx - screenX, sy - screenY);
        if (d < bestTitanDist) {
          bestTitanDist = d;
          bestTitan = titan;
          outObj.point.copy(wpPos);
        }
      }
    }
    if (bestTitan) {
      outObj.titan = bestTitan;
      outObj.valid = true;
      return outObj;
    }

    // 2. Exact Raycast for Titan bodies
    if (this.titans.hitMeshes.length > 0) {
      const titanHits = this.raycaster.intersectObjects(this.titans.hitMeshes, false);
      if (titanHits.length > 0) {
        const hit = titanHits[0];
        const idx = hit.object.userData.titanIndex;
        const titan = this.titans.titans[idx];
        if (titan && titan.alive) {
          outObj.point.copy(hit.point);
          outObj.titan = titan;
          outObj.valid = true;
          return outObj;
        }
      }
    }

    // 3. Ultra-fast O(N) AABB Raycast for Buildings & Outer Walls
    const worldPoint = this.world.raycastBuildings(this.raycaster.ray, 185);
    if (worldPoint) {
      outObj.point.copy(worldPoint);
      outObj.valid = true;
      return outObj;
    }

    return outObj;
  }

  _handleFireWire(side, rayHit) {
    if (!rayHit.valid) {
      this.vmi.recordWireAttempt(side, false, null);
      return;
    }

    if (this.titans.escapeGrab()) {
      this.vmi.recordEscape();
      this.physics.launchUpward(26);
      this._showFeedback('긴급 탈출 성공! +150', 'success', 1.2);
    }

    const dualSound = this.inputMode === 'webcam1';
    const connected = this.physics.attachWire(side, rayHit.point, rayHit.titan, dualSound);
    this.vmi.recordWireAttempt(side, connected, rayHit.titan);
  }

  _updatePlaying(dt) {
    this.timeRemaining -= dt;
    if (this.timeRemaining <= 0) {
      this.timeRemaining = 0;
      this.finishSession();
      return;
    }

    const ctrl = this.input.poll();

    const hitL = this._raycastScreenPoint(ctrl.leftPos.x, ctrl.leftPos.y, this._rayHitPool.left);
    const hitR = ctrl.mode === 'webcam'
      ? this._raycastScreenPoint(ctrl.rightPos.x, ctrl.rightPos.y, this._rayHitPool.right)
      : hitL;

    // Record combat VMI lock & tracking
    this.vmi.recordFrameLock(hitL.titan || hitR.titan);

    this._positionReticle(this.dom.reticleLeft, ctrl.leftPos.x, ctrl.leftPos.y, hitL.valid, hitL.titan);
    if (ctrl.mode === 'webcam') {
      this._positionReticle(this.dom.reticleRight, ctrl.rightPos.x, ctrl.rightPos.y, hitR.valid, hitR.titan);
    }

    if (ctrl.boostPressed) {
      this.sound.playGasBurst();
      this.physics.launchUpward(22);
      if (this.titans.escapeGrab()) {
        this.vmi.recordEscape();
        this._showFeedback('부스터 긴급 탈출! +150', 'success', 1.2);
      }
    }

    if (ctrl.leftPressed) this._handleFireWire('left', hitL);
    if (ctrl.leftReleased) this.physics.releaseWire('left');

    if (ctrl.rightPressed) this._handleFireWire('right', hitR);
    if (ctrl.rightReleased) this.physics.releaseWire('right');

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

    // Titans Update & Grab/Devour/Slash Events
    const titanEvents = this.titans.update(
      dt,
      this.physics.position,
      this.physics.prevPosition,
      speed
    );

    for (const ev of titanEvents) {
      if (ev.type === 'boss_armor_break') {
        this.physics.triggerSlash(0.45);
        this.physics.launchUpward(34);
        this.sound.playBladeSlash(false);
        this._showFeedback('25m 보스 거인 장갑 파괴! 한 번 더 마무리하라!', 'stun', 2.4);
      } else if (ev.type === 'nape_kill') {
        this.physics.triggerSlash(0.55);
        this.physics.launchUpward(38);
        this.sound.playBladeSlash(true);
        this.vmi.recordTitanHit('nape');
        const msg = ev.titan && ev.titan.isBoss
          ? 'BOSS TITAN DESTROYED! 25m 초대형 보스 토벌!'
          : "CRITICAL HIT! TITAN'S NAPE DESTROYED!";
        this._showFeedback(msg, 'critical', 2.4);
        if (this.titans.getAliveCount() === 0) {
          setTimeout(() => {
            if (this.state === 'playing') this.finishSession();
          }, 1500);
        }
      } else if (ev.type === 'eye_stun') {
        this.physics.triggerSlash(0.3);
        this.physics.launchUpward(30);
        this.sound.playBladeSlash(false);
        this.vmi.recordTitanHit('eye');
        this._showFeedback("CRITICAL HIT! TITAN'S EYE DAMAGED! STUNNED 5s!", 'stun', 2.2);
      } else if (ev.type === 'titan_warning') {
        this.sound.playWarning();
      } else if (ev.type === 'devoured') {
        this._triggerDevourSequence(ev.titan);
        return;
      }
    }

    // Grab Danger HUD & Crimson Vignette
    const danger = this.titans.grabDanger;
    if (danger > 0.05) {
      if (this.dom.grabWarning.classList.contains('hidden')) {
        this.dom.grabWarning.classList.remove('hidden');
      }
      this.dom.grabBarFill.style.width = `${Math.round(danger * 100)}%`;
      const remSec = Math.max(0, (1 - danger) * this.titans.getPreset().grabDuration);
      this.dom.grabTimerText.textContent = `거인에게 잡히기 직전! 와이어/부스터로 탈출! (${remSec.toFixed(1)}초)`;
      const dOp = (danger * 0.78).toFixed(2);
      if (this._lastDangerOpacity !== dOp) {
        this._lastDangerOpacity = dOp;
        this.dom.dangerVignette.style.opacity = dOp;
      }
    } else if (this._lastDangerOpacity !== '0') {
      this._lastDangerOpacity = '0';
      this.dom.grabWarning.classList.add('hidden');
      this.dom.dangerVignette.style.opacity = '0';
    }

    this.world.updateParticles(dt);
    const speedOp = THREE.MathUtils.clamp((speed - 22) / 38, 0, 0.7).toFixed(2);
    if (this._lastSpeedOpacity !== speedOp) {
      this._lastSpeedOpacity = speedOp;
      this.dom.speedLines.style.opacity = speedOp;
    }

    if (this.feedbackTimer > 0) {
      this.feedbackTimer -= dt;
      if (this.feedbackTimer <= 0) {
        this.dom.feedbackBanner.className = 'feedback-banner hidden';
      }
    }

    this._hudAccum += dt;
    if (this._hudAccum >= 0.1) {
      this._hudAccum = 0;
      this._updateHUD(speed);
    }
  }

  _positionReticle(el, sx, sy, valid, lockedTitan) {
    const px = Math.round(sx * window.innerWidth);
    const py = Math.round(sy * window.innerHeight);
    if (el._lastPx !== px || el._lastPy !== py) {
      el._lastPx = px;
      el._lastPy = py;
      el.style.transform = `translate3d(${px}px, ${py}px, 0)`;
    }
    const isLocked = Boolean(lockedTitan);
    if (el._lastValid !== valid) {
      el._lastValid = valid;
      el.classList.toggle('valid', valid);
    }
    if (el._lastLocked !== isLocked) {
      el._lastLocked = isLocked;
      el.classList.toggle('locked', isLocked);
    }
  }

  _updateHUD(speed) {
    const totalCount = this.titans.getTotalCount();
    const killed = totalCount - this.titans.getAliveCount();
    this.dom.hudKills.textContent = `${killed} / ${totalCount}`;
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
    // 120 FPS frame rate cap (prevents overheating & battery drain on 144Hz/240Hz monitors & 120Hz+ tablets)
    if (now < this._nextFrameTargetMs - 0.35) {
      return;
    }
    this._nextFrameTargetMs = Math.max(now, this._nextFrameTargetMs + this._minFrameIntervalMs);
    if (this._nextFrameTargetMs - now > this._minFrameIntervalMs) {
      this._nextFrameTargetMs = now + this._minFrameIntervalMs;
    }

    const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    this.fpsAccum += dt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.6) {
      this.fpsDisplay = Math.min(this.maxFps, Math.round(this.fpsFrames / this.fpsAccum));
      this.fpsAccum = 0;
      this.fpsFrames = 0;

      // Adaptive Resolution Scaling for classroom GPUs & tablets (keeps gameplay smooth & crisp)
      if (this.state === 'playing') {
        if (this.fpsDisplay < 38 && this._currentDpr > 0.8) {
          this._currentDpr = Math.max(0.8, +(this._currentDpr - 0.1).toFixed(2));
          this.renderer.setPixelRatio(this._currentDpr);
        } else if (this.fpsDisplay >= 54 && this._currentDpr < this._maxDpr) {
          this._currentDpr = Math.min(this._maxDpr, +(this._currentDpr + 0.05).toFixed(2));
          this.renderer.setPixelRatio(this._currentDpr);
        }
      }
    }

    if (this.state === 'paused') {
      return;
    }

    if (this.state === 'calibrating') {
      this._tickCalibration(dt);
    } else if (this.state === 'playing') {
      this._updatePlaying(dt);
    } else if (this.state === 'devoured') {
      this.devourElapsed += dt;
      this.world.updateParticles(dt);

      if (this._devourTitan) {
        const t = this._devourTitan;
        const mouthPos = this._scratchMouthPos;
        t.eyeMesh.getWorldPosition(mouthPos);
        mouthPos.y -= 0.75 * t.scale;

        if (this.devourElapsed < 1.05) {
          // PHASE 1: First-person terror — dragged straight toward Titan's jaws
          this.camera.position.lerp(mouthPos, Math.min(1, dt * 3.8));
          this.camera.lookAt(mouthPos);
          this.camera.position.x += (Math.random() - 0.5) * 0.45;
          this.camera.position.y += (Math.random() - 0.5) * 0.45;
          t.rightArm.rotation.x = THREE.MathUtils.lerp(t.rightArm.rotation.x, -2.0, dt * 5);
        } else {
          // PHASE 2: Cut to 3rd-person Observer Camera watching the Titan devour the soldier!
          if (this.physics && this.physics.rig) this.physics.rig.visible = false;
          this.dom.dangerVignette.style.opacity = '0.35';

          const p2 = THREE.MathUtils.clamp((this.devourElapsed - 1.05) / 1.0, 0, 1); // 0..1 lift to mouth
          const yaw = t.root.rotation.y;
          const fwdX = Math.sin(yaw);
          const fwdZ = Math.cos(yaw);
          const rightX = Math.cos(yaw);
          const rightZ = -Math.sin(yaw);

          // Dramatic low-angle observer camera orbiting slightly to front-right of Titan
          const orbit = (this.devourElapsed - 1.05) * 0.28;
          const camX = t.root.position.x + (fwdX * 13.5 + rightX * (9.5 + Math.sin(orbit) * 3)) * t.scale;
          const camZ = t.root.position.z + (fwdZ * 13.5 + rightZ * (9.5 + Math.sin(orbit) * 3)) * t.scale;
          const camY = 10.5 * t.scale;
          this.camera.position.set(camX, camY, camZ);
          this.camera.lookAt(mouthPos.x, mouthPos.y - 0.5 * t.scale, mouthPos.z);

          // Titan raises right hand up to its mouth
          t.rightArm.rotation.x = THREE.MathUtils.lerp(-1.55, -2.65, p2);
          t.headGroup.rotation.x = p2 > 0.85 ? -0.28 : 0.12;

          // Position Survey Corps soldier lifting into Titan's jaws
          if (this._devourSoldier) {
            if (p2 < 0.96) {
              this._devourSoldier.visible = true;
              const startHand = this._scratchStartHand.set(
                t.root.position.x + (fwdX * 4.4 + rightX * 2.3) * t.scale,
                9.2 * t.scale,
                t.root.position.z + (fwdZ * 4.4 + rightZ * 2.3) * t.scale
              );
              this._devourSoldier.position.lerpVectors(startHand, mouthPos, p2);
              this._devourSoldier.rotation.y = yaw + Math.PI;
              this._devourSoldier.rotation.z = Math.sin(this.devourElapsed * 18) * 0.28; // Struggling!
            } else if (!this.devourBiteDone) {
              // CHOMP! Soldier disappears into jaws + crimson & steam burst!
              this.devourBiteDone = true;
              this._devourSoldier.visible = false;
              this.world.emitParticles(mouthPos, 24, 0xdc2626, 14, 0.85, 1.3);
              this.world.emitParticles(mouthPos, 14, 0xf8fafc, 9, 0.95, 1.4);
              this.dom.dangerVignette.style.opacity = '0.9';
            }
          }
        }
      }

      if (this.devourElapsed >= this.devourDuration) {
        this.finishSession();
      }
    } else if (this.state === 'menu') {
      this.camera.position.set(Math.sin(now * 0.00025) * 6, 152, 52);
      this.camera.lookAt(0, 12, -160);
    }

    this.renderer.render(this.scene, this.camera);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new AOTGameApp();
});
