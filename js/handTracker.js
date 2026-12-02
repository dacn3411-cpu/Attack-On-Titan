/**
 * MediaPipe HandLandmarker (@mediapipe/tasks-vision) Real-Time Dual-Hand Tracker
 * - Decoupled inference loop from 60fps Three.js rendering to minimize input lag
 * - Consecutive-frame hold (3 frames) + Hysteresis threshold to prevent wire jitter
 * - Screen-X based left/right hand disambiguation to avoid mirrored handedness flips
 * - 4-Step Interactive Calibration (Detect -> Open Palm -> Fist -> Range)
 * - Mirrored Mini Webcam Preview + 21-Landmark Skeleton Overlay
 */

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

export class HandTracker {
  constructor(videoEl, canvasEl) {
    this.videoEl = videoEl;
    this.canvasEl = canvasEl;
    this.ctx = canvasEl ? canvasEl.getContext('2d') : null;

    this.landmarker = null;
    this.stream = null;
    this.running = false;
    this.ready = false;
    this.lastVideoTime = -1;

    // Smoothing & Sensitivity (adjustable via HUD slider)
    this.smoothing = 0.32;
    this.sensitivity = 1.25;
    this.deadzone = 0.012;

    // Calibration baselines (normalized finger-tip to palm-center ratio)
    this.calibration = {
      openRatio: 1.62,
      fistRatio: 0.65,
      minX: 0.15,
      maxX: 0.85,
      minY: 0.18,
      maxY: 0.82,
    };

    // Hysteresis + consecutive frame state per hand
    this.hands = {
      left: this._createHandState(0.32, 0.5),
      right: this._createHandState(0.68, 0.5),
    };

    this.onError = null;
  }

  _createHandState(initX, initY) {
    return {
      detected: false,
      lostFrames: 0,
      rawX: initX,
      rawY: initY,
      screenX: initX, // 0..1 (left to right on mirrored screen)
      screenY: initY, // 0..1 (top to bottom)
      curlRatio: 1.6,
      fullFist: false,
      fullOpen: false,
      isFist: false,
      fistConfirmFrames: 0,
      openConfirmFrames: 0,
      landmarks: null,
    };
  }

  async init() {
    if (this.ready) return true;

    // Check secure context (HTTPS or localhost)
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error(
        '웹캠을 사용할 수 없습니다. 브라우저 보안 정책상 HTTPS 또는 localhost 환경에서 접속해야 합니다.'
      );
    }

    // Request lightweight 320x240 camera stream (MediaPipe downscales to 224x224 internally -> 4x faster on weak PCs!)
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 320 },
          height: { ideal: 240 },
          facingMode: 'user',
        },
        audio: false,
      });
    } catch (err) {
      throw new Error(
        '웹캠 권한이 거부되었거나 카메라를 찾을 수 없습니다. PC 마우스/키보드 모드로 전환해 플레이할 수 있습니다.'
      );
    }

    this.videoEl.srcObject = this.stream;
    await this.videoEl.play();

    // Load official @mediapipe/tasks-vision dynamically
    try {
      const vision = await import(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs'
      );
      const { FilesetResolver, HandLandmarker } = vision;
      const fileset = await FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm'
      );
      this.landmarker = await HandLandmarker.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath:
            'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.55,
        minTrackingConfidence: 0.55,
      });
    } catch (err) {
      this.stop();
      throw new Error(
        'MediaPipe AI 모델 로딩에 실패했습니다 (CDN/네트워크 확인). PC 또는 태블릿 모드로 즉시 플레이할 수 있습니다.'
      );
    }

    this.ready = true;
    return true;
  }

  start() {
    if (!this.ready || this.running) return;
    this.running = true;
    this._inferenceLoop();
  }

  stop() {
    this.running = false;
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.ready = false;
  }

  /**
   * Decoupled inference loop (~25Hz) so 60fps Three.js loop stays smooth even on weak classroom PCs
   */
  _inferenceLoop() {
    if (!this.running) return;

    if (this.videoEl.readyState >= 2 && this.videoEl.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = this.videoEl.currentTime;
      try {
        const result = this.landmarker.detectForVideo(this.videoEl, performance.now());
        this._processResults(result);
        this._drawOverlay();
      } catch (e) {
        // Ignore transient frame errors
      }
    }

    setTimeout(() => this._inferenceLoop(), 40);
  }

  _processResults(result) {
    const detectedList = [];
    const landmarksArr = result.landmarks || [];

    for (let i = 0; i < landmarksArr.length; i++) {
      const lm = landmarksArr[i];
      // Mirrored screen X: 1 - x so moving hand right moves cursor right
      const palmX = 1 - (lm[0].x + lm[5].x + lm[9].x + lm[13].x + lm[17].x) / 5;
      const palmY = (lm[0].y + lm[5].y + lm[9].y + lm[13].y + lm[17].y) / 5;
      const posture = this._evaluateHandPosture(lm);
      detectedList.push({
        lm,
        palmX,
        palmY,
        curlRatio: posture.curlRatio,
        fullFist: posture.fullFist,
        fullOpen: posture.fullOpen,
      });
    }

    // Assign left/right consistently by screen-X position when 2 hands are visible
    // (Prevents MediaPipe mirrored handedness label inversions)
    let leftMatch = null;
    let rightMatch = null;

    if (this.singleHandMode) {
      // Single-hand mode: whichever hand is visible drives the primary reticle
      if (detectedList.length > 0) {
        leftMatch = detectedList[0];
      }
    } else if (detectedList.length === 2) {
      detectedList.sort((a, b) => a.palmX - b.palmX);
      leftMatch = detectedList[0];
      rightMatch = detectedList[1];
    } else if (detectedList.length === 1) {
      const h = detectedList[0];
      if (h.palmX < 0.5) leftMatch = h;
      else rightMatch = h;
    }

    this._updateSingleHand(this.hands.left, leftMatch, 'left');
    this._updateSingleHand(this.hands.right, rightMatch, 'right');
  }

  getPrimaryHand() {
    if (this.hands.left.detected) return this.hands.left;
    if (this.hands.right.detected) return this.hands.right;
    return this.hands.left;
  }

  /**
   * Anatomical posture check:
   * - fullFist: ALL 4 fingers (index, middle, ring, pinky) folded tightly into the palm
   *   (tip closer to wrist than PIP & MCP, and tucked close to palm center) PLUS thumb tucked in.
   * - fullOpen: ALL 4 fingers fully extended straight out beyond PIP & MCP PLUS thumb spread open.
   */
  _evaluateHandPosture(lm) {
    const wrist = lm[0];
    const palmCenterX = (lm[0].x + lm[5].x + lm[9].x + lm[13].x + lm[17].x) / 5;
    const palmCenterY = (lm[0].y + lm[5].y + lm[9].y + lm[13].y + lm[17].y) / 5;
    const scale = Math.hypot(lm[9].x - wrist.x, lm[9].y - wrist.y) || 0.001;

    const fingers = [
      [5, 6, 8],   // Index:  MCP, PIP, TIP
      [9, 10, 12], // Middle: MCP, PIP, TIP
      [13, 14, 16],// Ring:   MCP, PIP, TIP
      [17, 18, 20],// Pinky:  MCP, PIP, TIP
    ];

    let curlSum = 0;
    let curledFingers = 0;
    let extendedFingers = 0;

    for (let i = 0; i < 4; i++) {
      const [mcpIdx, pipIdx, tipIdx] = fingers[i];
      const mcp = lm[mcpIdx];
      const pip = lm[pipIdx];
      const tip = lm[tipIdx];

      const tipPalmRatio = Math.hypot(tip.x - palmCenterX, tip.y - palmCenterY) / scale;
      curlSum += tipPalmRatio;

      const tipWrist = Math.hypot(tip.x - wrist.x, tip.y - wrist.y);
      const pipWrist = Math.hypot(pip.x - wrist.x, pip.y - wrist.y);
      const mcpWrist = Math.hypot(mcp.x - wrist.x, mcp.y - wrist.y);

      // Tightly rolled into palm: tip folded past PIP toward wrist AND close to palm center
      if (tipWrist < pipWrist * 0.96 && tipWrist < mcpWrist * 1.18 && tipPalmRatio <= 0.82) {
        curledFingers++;
      }

      // Fully stretched out: tip clearly extended beyond PIP and MCP away from palm
      if (tipWrist > pipWrist * 1.14 && tipWrist > mcpWrist * 1.38 && tipPalmRatio >= 1.15) {
        extendedFingers++;
      }
    }

    // Thumb check (tip=4, IP=3, indexMCP=5, middleMCP=9, pinkyMCP=17)
    const thumbToMidMcp = Math.hypot(lm[4].x - lm[9].x, lm[4].y - lm[9].y) / scale;
    const thumbToIdxMcp = Math.hypot(lm[4].x - lm[5].x, lm[4].y - lm[5].y) / scale;
    const thumbSpanPinky = Math.hypot(lm[4].x - lm[17].x, lm[4].y - lm[17].y) / scale;

    const thumbTucked = thumbToMidMcp <= 0.92 || thumbToIdxMcp <= 0.72;
    const thumbSpread = thumbToMidMcp >= 0.78 && thumbSpanPinky >= 1.05;

    const curlRatio = curlSum / 4;
    const fullFist = curledFingers === 4 && thumbTucked;
    const fullOpen = extendedFingers === 4 && thumbSpread;

    return { curlRatio, fullFist, fullOpen };
  }

  _updateSingleHand(state, match, side = 'left') {
    if (!match) {
      state.lostFrames++;
      if (state.lostFrames >= 3) {
        state.detected = false;
        state.fullFist = false;
        state.fullOpen = false;
        state.isFist = false;
        state.fistConfirmFrames = 0;
        state.openConfirmFrames = 0;
        state.landmarks = null;
      }
      return;
    }

    state.detected = true;
    state.lostFrames = 0;
    state.rawX = match.palmX;
    state.rawY = match.palmY;
    state.curlRatio = match.curlRatio;
    state.fullFist = match.fullFist;
    state.fullOpen = match.fullOpen;
    state.landmarks = match.lm;

    const c = this.calibration;
    let normX;
    if (!this.singleHandMode) {
      // Ergonomic overlap: Left hand reaches 0.04..0.72 from comfortable left side;
      // Right hand reaches 0.28..0.96 from comfortable right side (no need to smash hands together!)
      if (side === 'left') {
        const minL = Math.min(c.minX, 0.12);
        const t = (match.palmX - minL) / Math.max(0.22, 0.48 - minL);
        normX = 0.04 + Math.max(0, Math.min(1, t)) * 0.68;
      } else {
        const maxR = Math.max(c.maxX, 0.88);
        const t = (match.palmX - 0.52) / Math.max(0.22, maxR - 0.52);
        normX = 0.28 + Math.max(0, Math.min(1, t)) * 0.68;
      }
    } else {
      normX = (match.palmX - c.minX) / Math.max(0.08, c.maxX - c.minX);
    }

    const normY = (match.palmY - c.minY) / Math.max(0.08, c.maxY - c.minY);
    const scaledX = 0.5 + (normX - 0.5) * this.sensitivity;
    const scaledY = 0.5 + (normY - 0.5) * this.sensitivity;
    const clampedX = Math.max(0.02, Math.min(0.98, scaledX));
    const clampedY = Math.max(0.02, Math.min(0.98, scaledY));

    // Deadzone + EMA smoothing
    if (Math.hypot(clampedX - state.screenX, clampedY - state.screenY) > this.deadzone) {
      state.screenX += (clampedX - state.screenX) * this.smoothing;
      state.screenY += (clampedY - state.screenY) * this.smoothing;
    }

    // Strict full-fist & full-open hysteresis:
    // - Enter FIST only when all fingers + thumb are curled into palm (fullFist) AND curlRatio <= fistEnter
    // - Exit to OPEN only when hand is genuinely spread wide open (fullOpen) AND curlRatio >= openExit
    const span = Math.max(0.08, c.openRatio - c.fistRatio);
    const fistEnter = c.fistRatio + span * 0.14;
    const openExit = c.fistRatio + span * 0.76;

    if (!state.isFist) {
      if (match.fullFist && match.curlRatio <= fistEnter) {
        state.fistConfirmFrames++;
        if (state.fistConfirmFrames >= 3) {
          state.isFist = true;
          state.fistConfirmFrames = 0;
        }
      } else {
        state.fistConfirmFrames = 0;
      }
    } else {
      if (match.fullOpen && match.curlRatio >= openExit) {
        state.openConfirmFrames++;
        if (state.openConfirmFrames >= 2) {
          state.isFist = false;
          state.openConfirmFrames = 0;
        }
      } else {
        state.openConfirmFrames = 0;
      }
    }
  }

  _drawOverlay() {
    if (!this.ctx || !this.canvasEl) return;
    const w = this.canvasEl.width;
    const h = this.canvasEl.height;
    const ctx = this.ctx;

    // Hands-only dark tactical canvas (no raw camera video / face shown)
    ctx.fillStyle = '#0c1116';
    ctx.fillRect(0, 0, w, h);

    // Subtle tactical grid
    ctx.strokeStyle = 'rgba(111, 132, 88, 0.16)';
    ctx.lineWidth = 1;
    for (let x = 24; x < w; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 24; y < h; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Center L/R divider
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.beginPath();
    ctx.moveTo(w * 0.5, 0);
    ctx.lineTo(w * 0.5, h);
    ctx.stroke();

    const drawHand = (handState, color, label) => {
      if (!handState.detected || !handState.landmarks) return;
      const lm = handState.landmarks;

      // Hand skeleton bones
      ctx.strokeStyle = handState.isFist ? '#ef4444' : color;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (const [a, b] of HAND_CONNECTIONS) {
        ctx.beginPath();
        ctx.moveTo((1 - lm[a].x) * w, lm[a].y * h);
        ctx.lineTo((1 - lm[b].x) * w, lm[b].y * h);
        ctx.stroke();
      }

      // 21 landmark joints
      ctx.fillStyle = handState.isFist ? '#fecaca' : '#f8fafc';
      for (let i = 0; i < lm.length; i++) {
        ctx.beginPath();
        ctx.arc((1 - lm[i].x) * w, lm[i].y * h, i === 0 ? 4 : 2.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // State badge above wrist
      const wx = Math.max(24, Math.min(w - 24, (1 - lm[0].x) * w));
      const wy = Math.max(14, lm[0].y * h - 10);
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = handState.isFist ? '#fca5a5' : color;
      ctx.fillText(`${label} ${handState.isFist ? '주먹' : '펼침'}`, wx, wy);
    };

    drawHand(this.hands.left, '#38bdf8', 'L');
    drawHand(this.hands.right, '#f97316', 'R');
  }

  resetCalibration() {
    this.calibration = {
      openRatio: 1.62,
      fistRatio: 0.65,
      minX: 0.45,
      maxX: 0.55,
      minY: 0.45,
      maxY: 0.55,
    };
  }

  /**
   * Sample current hand ratios for Calibration steps
   */
  sampleOpenPalm() {
    const vals = [];
    if (this.hands.left.detected) vals.push(this.hands.left.curlRatio);
    if (this.hands.right.detected) vals.push(this.hands.right.curlRatio);
    if (vals.length) {
      this.calibration.openRatio = vals.reduce((a, b) => a + b, 0) / vals.length;
      return true;
    }
    return false;
  }

  sampleClosedFist() {
    const vals = [];
    if (this.hands.left.detected) vals.push(this.hands.left.curlRatio);
    if (this.hands.right.detected) vals.push(this.hands.right.curlRatio);
    if (vals.length) {
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      // Keep at least a small valid gap below openRatio for reliable trigger
      this.calibration.fistRatio = Math.min(avg, this.calibration.openRatio - 0.06);
      return true;
    }
    return false;
  }

  expandRangeSample() {
    for (const h of [this.hands.left, this.hands.right]) {
      if (!h.detected) continue;
      this.calibration.minX = Math.min(this.calibration.minX, h.rawX);
      this.calibration.maxX = Math.max(this.calibration.maxX, h.rawX);
      this.calibration.minY = Math.min(this.calibration.minY, h.rawY);
      this.calibration.maxY = Math.max(this.calibration.maxY, h.rawY);
    }
  }
}
