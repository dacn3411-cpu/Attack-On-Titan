/**
 * Unified Input Controller
 * - 'webcam': Dual-hand MediaPipe reticles + Edge-Panning camera + Rail Assist
 * - 'pc': Mouse cursor aim + LMB (Left/Blue wire), RMB (Right/Orange wire), Space (Both/Red Booster), WASD, Shift, ESC
 * - 'tablet': Touch drag camera + Large Left/Right/Booster touch buttons
 *
 * Clearly resolves the single-cursor vs dual-reticle mismatch in PC/Tablet modes
 * by syncing both reticles to the active aim point while preserving strict 1:1
 * Left/Right/Both hand trigger evaluation for VMI color-hand mapping.
 */
export class InputController {
  constructor(canvasEl, handTracker) {
    this.canvasEl = canvasEl;
    this.handTracker = handTracker;
    this.mode = 'pc'; // 'webcam' | 'pc' | 'tablet'
    this.active = false;

    this.keys = new Set();
    this.mouseX = 0.5;
    this.mouseY = 0.5;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;

    // Raw trigger states
    this.leftTrigger = false;
    this.rightTrigger = false;
    this.boostTrigger = false;

    // Edge-triggered press/release events for current frame
    this.prevLeft = false;
    this.prevRight = false;
    this.prevBoost = false;

    // Touch drag tracking
    this.dragTouchId = null;
    this.lastTouchX = 0;
    this.lastTouchY = 0;

    this.onPauseToggle = null;

    this._bindEvents();
  }

  setMode(mode) {
    this.mode = mode;
    this.leftTrigger = false;
    this.rightTrigger = false;
    this.boostTrigger = false;
    this.prevLeft = false;
    this.prevRight = false;
    this.prevBoost = false;
  }

  setActive(active) {
    this.active = active;
    if (!active) {
      this.leftTrigger = false;
      this.rightTrigger = false;
      this.boostTrigger = false;
      this.lookDeltaX = 0;
      this.lookDeltaY = 0;
    }
  }

  bindTabletButtons(leftBtn, rightBtn, boostBtn) {
    const bindBtn = (el, setter) => {
      if (!el) return;
      const onDown = (e) => {
        e.preventDefault();
        setter(true);
        el.classList.add('pressed');
      };
      const onUp = (e) => {
        e.preventDefault();
        setter(false);
        el.classList.remove('pressed');
      };
      el.addEventListener('pointerdown', onDown);
      el.addEventListener('pointerup', onUp);
      el.addEventListener('pointerleave', onUp);
      el.addEventListener('pointercancel', onUp);
    };

    bindBtn(leftBtn, (v) => { this.leftTrigger = v; });
    bindBtn(rightBtn, (v) => { this.rightTrigger = v; });
    bindBtn(boostBtn, (v) => { this.boostTrigger = v; });
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.onPauseToggle) {
        this.onPauseToggle();
        return;
      }
      this.keys.add(e.code);
      if (e.code === 'Space' && this.active) {
        e.preventDefault();
        if (this.mode === 'pc') this.boostTrigger = true;
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Space' && this.mode === 'pc') {
        this.boostTrigger = false;
      }
    });

    this.canvasEl.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvasEl.addEventListener('mousemove', (e) => {
      if (!this.active || this.mode !== 'pc') return;
      const rect = this.canvasEl.getBoundingClientRect();
      this.mouseX = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
      this.mouseY = Math.max(0.02, Math.min(0.98, (e.clientY - rect.top) / rect.height));

      if (document.pointerLockElement === this.canvasEl) {
        this.lookDeltaX += e.movementX * 0.0024;
        this.lookDeltaY += e.movementY * 0.0024;
        this.mouseX = 0.5;
        this.mouseY = 0.5;
      } else {
        // Gentle camera turn when moving cursor toward screen edges (no pointer-lock required)
        if (e.buttons === 4 || this.keys.has('KeyQ') || this.keys.has('KeyE')) {
          this.lookDeltaX += e.movementX * 0.003;
          this.lookDeltaY += e.movementY * 0.003;
        }
      }
    });

    this.canvasEl.addEventListener('mousedown', (e) => {
      if (!this.active || this.mode !== 'pc') return;
      if (e.button === 0) this.leftTrigger = true;
      if (e.button === 2) this.rightTrigger = true;
    });

    window.addEventListener('mouseup', (e) => {
      if (this.mode !== 'pc') return;
      if (e.button === 0) this.leftTrigger = false;
      if (e.button === 2) this.rightTrigger = false;
    });

    // Tablet / Touch drag for camera look
    this.canvasEl.addEventListener('touchstart', (e) => {
      if (!this.active || this.mode !== 'tablet') return;
      if (this.dragTouchId === null && e.changedTouches.length > 0) {
        const t = e.changedTouches[0];
        this.dragTouchId = t.identifier;
        this.lastTouchX = t.clientX;
        this.lastTouchY = t.clientY;
      }
    }, { passive: true });

    this.canvasEl.addEventListener('touchmove', (e) => {
      if (!this.active || this.mode !== 'tablet') return;
      for (const t of e.changedTouches) {
        if (t.identifier === this.dragTouchId) {
          const dx = t.clientX - this.lastTouchX;
          const dy = t.clientY - this.lastTouchY;
          this.lookDeltaX += dx * 0.0042;
          this.lookDeltaY += dy * 0.0042;
          this.lastTouchX = t.clientX;
          this.lastTouchY = t.clientY;
        }
      }
    }, { passive: true });

    const endTouch = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.dragTouchId) {
          this.dragTouchId = null;
        }
      }
    };
    this.canvasEl.addEventListener('touchend', endTouch, { passive: true });
    this.canvasEl.addEventListener('touchcancel', endTouch, { passive: true });
  }

  /**
   * Poll normalized frame snapshot for physics, raycasting, and HUD reticles
   */
  poll() {
    let leftPos = { x: this.mouseX, y: this.mouseY };
    let rightPos = { x: this.mouseX, y: this.mouseY };
    let leftDown = this.leftTrigger;
    let rightDown = this.rightTrigger;
    let boostDown = this.boostTrigger;
    let edgePanX = 0;
    let edgePanY = 0;
    let railAssist = false;

    if (this.mode === 'webcam1' && this.handTracker && this.handTracker.ready) {
      const h = this.handTracker.getPrimaryHand();
      leftPos = { x: h.screenX, y: h.screenY };
      rightPos = { x: h.screenX, y: h.screenY };
      leftDown = h.detected && h.isFist;
      rightDown = false;
      boostDown = this.keys.has('Space');
      railAssist = true;

      // Smooth Edge-Panning with single hand (outer 22% L/R, outer 18% T/B)
      if (h.detected) {
        if (h.screenX < 0.22) {
          edgePanX -= ((0.22 - h.screenX) / 0.22) * 1.35;
        } else if (h.screenX > 0.78) {
          edgePanX += ((h.screenX - 0.78) / 0.22) * 1.35;
        }
        if (h.screenY < 0.18) {
          edgePanY -= ((0.18 - h.screenY) / 0.18) * 1.1;
        } else if (h.screenY > 0.82) {
          edgePanY += ((h.screenY - 0.82) / 0.18) * 1.1;
        }
      }
      // Free-hand keyboard camera turn (A/D, Q/E, Left/Right arrows)
      if (this.keys.has('KeyA') || this.keys.has('KeyQ') || this.keys.has('ArrowLeft')) edgePanX -= 1.3;
      if (this.keys.has('KeyD') || this.keys.has('KeyE') || this.keys.has('ArrowRight')) edgePanX += 1.3;
    } else if (this.mode === 'webcam' && this.handTracker && this.handTracker.ready) {
      const lh = this.handTracker.hands.left;
      const rh = this.handTracker.hands.right;
      leftPos = { x: lh.screenX, y: lh.screenY };
      rightPos = { x: rh.screenX, y: rh.screenY };
      leftDown = lh.detected && lh.isFist;
      rightDown = rh.detected && rh.isFist;
      boostDown = (leftDown && rightDown) || this.keys.has('Space');
      railAssist = true;

      // Edge-Panning deadzone (outer 15% of screen)
      const edgeThreshold = 0.15;
      if (lh.detected && lh.screenX < edgeThreshold) {
        edgePanX -= (edgeThreshold - lh.screenX) / edgeThreshold;
      }
      if (rh.detected && rh.screenX > 1 - edgeThreshold) {
        edgePanX += (rh.screenX - (1 - edgeThreshold)) / edgeThreshold;
      }
      const avgY = lh.detected && rh.detected
        ? (lh.screenY + rh.screenY) * 0.5
        : lh.detected ? lh.screenY : rh.detected ? rh.screenY : 0.5;
      if (avgY < 0.14) edgePanY -= (0.14 - avgY) / 0.14;
      if (avgY > 0.86) edgePanY += (avgY - 0.86) / 0.14;
    } else if (this.mode === 'pc') {
      // Smooth edge-panning in PC mode when cursor nears outer 14%
      if (document.pointerLockElement !== this.canvasEl) {
        if (this.mouseX < 0.14) edgePanX = -(0.14 - this.mouseX) / 0.14;
        else if (this.mouseX > 0.86) edgePanX = (this.mouseX - 0.86) / 0.14;
        if (this.mouseY < 0.12) edgePanY = -(0.12 - this.mouseY) / 0.12;
        else if (this.mouseY > 0.88) edgePanY = (this.mouseY - 0.88) / 0.12;
      }
      if (this.keys.has('KeyQ') || this.keys.has('ArrowLeft')) edgePanX -= 1.0;
      if (this.keys.has('KeyE') || this.keys.has('ArrowRight')) edgePanX += 1.0;
      if (leftDown && rightDown) boostDown = true;
    } else if (this.mode === 'tablet') {
      leftPos = { x: 0.5, y: 0.48 };
      rightPos = { x: 0.5, y: 0.48 };
      if (leftDown && rightDown) boostDown = true;
    }

    const moveZ = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
                  (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const moveX = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    const snapshot = {
      mode: this.mode,
      leftPos,
      rightPos,
      leftDown,
      rightDown,
      boostDown,
      leftPressed: leftDown && !this.prevLeft,
      leftReleased: !leftDown && this.prevLeft,
      rightPressed: rightDown && !this.prevRight,
      rightReleased: !rightDown && this.prevRight,
      boostPressed: boostDown && !this.prevBoost,
      lookDeltaX: this.lookDeltaX,
      lookDeltaY: this.lookDeltaY,
      edgePanX,
      edgePanY,
      railAssist,
      moveX,
      moveZ,
      sprint,
    };

    this.prevLeft = leftDown;
    this.prevRight = rightDown;
    this.prevBoost = boostDown;
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;

    return snapshot;
  }
}
