/**
 * Procedural Web Audio API sound effects synthesizer.
 * Zero external audio assets required.
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.gasGain = null;
    this.gasActive = false;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
  }

  setMuted(muted) {
    this.muted = muted;
    if (muted && this.gasGain && this.ctx) {
      this.gasGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    }
  }

  _canPlay() {
    if (this.muted) return false;
    if (!this.ctx) this.init();
    if (!this.ctx) return false;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  /** Metallic wire hook launch sound */
  playWireShoot(side = 'left') {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;

    // Metallic ping + zip
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    const baseFreq = side === 'left' ? 920 : 1040;
    osc.frequency.setValueAtTime(baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(220, t + 0.14);

    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1800, t);
    filter.Q.value = 1.6;

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.17);

    // Mechanical anchor clank
    const click = this.ctx.createOscillator();
    const clickGain = this.ctx.createGain();
    click.type = 'triangle';
    click.frequency.setValueAtTime(1600, t + 0.05);
    click.frequency.exponentialRampToValueAtTime(340, t + 0.11);
    clickGain.gain.setValueAtTime(0.09, t + 0.05);
    clickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    click.connect(clickGain);
    clickGain.connect(this.ctx.destination);
    click.start(t + 0.05);
    click.stop(t + 0.13);
  }

  /** Wire reel-in release click */
  playWireRelease() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(360, t);
    osc.frequency.exponentialRampToValueAtTime(680, t + 0.07);
    gain.gain.setValueAtTime(0.06, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  /** Pressurized ODM gas burst */
  playGasBurst() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.28);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 0.7);
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(1200, t);
    filter.frequency.exponentialRampToValueAtTime(420, t + 0.28);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.22, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start(t);
  }

  /** Continuous subtle gas hiss while boosting */
  setGasLoop(active) {
    if (!this._canPlay()) return;
    if (active === this.gasActive) return;
    this.gasActive = active;

    if (!this.gasGain) {
      const bufferSize = this.ctx.sampleRate * 1;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1600;
      filter.Q.value = 0.8;

      this.gasGain = this.ctx.createGain();
      this.gasGain.gain.value = 0;

      src.connect(filter);
      filter.connect(this.gasGain);
      this.gasGain.connect(this.ctx.destination);
      src.start();
    }

    const t = this.ctx.currentTime;
    this.gasGain.gain.setTargetAtTime(active ? 0.08 : 0, t, 0.04);
  }

  /** Ultrahard steel twin-blade slash + impact */
  playBladeSlash(isNapeKill = true) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;

    // High metallic ring
    const ring = this.ctx.createOscillator();
    const ringGain = this.ctx.createGain();
    ring.type = 'triangle';
    ring.frequency.setValueAtTime(isNapeKill ? 2400 : 1900, t);
    ring.frequency.exponentialRampToValueAtTime(isNapeKill ? 420 : 520, t + 0.32);
    ringGain.gain.setValueAtTime(0.22, t);
    ringGain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    ring.connect(ringGain);
    ringGain.connect(this.ctx.destination);
    ring.start(t);
    ring.stop(t + 0.35);

    // Air slice noise
    const bufLen = Math.floor(this.ctx.sampleRate * 0.22);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.sin((i / bufLen) * Math.PI);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2800, t);
    bp.frequency.exponentialRampToValueAtTime(700, t + 0.2);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.28, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(t);

    // Deep impact thud for nape kill
    if (isNapeKill) {
      const thud = this.ctx.createOscillator();
      const thudGain = this.ctx.createGain();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(135, t + 0.03);
      thud.frequency.exponentialRampToValueAtTime(38, t + 0.38);
      thudGain.gain.setValueAtTime(0.32, t + 0.03);
      thudGain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
      thud.connect(thudGain);
      thudGain.connect(this.ctx.destination);
      thud.start(t + 0.03);
      thud.stop(t + 0.42);
    }
  }

  /** VMI Target hit / Combo chime */
  playTargetHit(combo = 1) {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const pitch = Math.min(1200, 520 + combo * 45);

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitch, t);
    osc.frequency.setValueAtTime(pitch * 1.25, t + 0.06);
    gain.gain.setValueAtTime(0.15, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.22);
  }

  /** Wrong-hand misinput buzzer */
  playMisinput() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(170, t);
    osc.frequency.linearRampToValueAtTime(120, t + 0.18);
    gain.gain.setValueAtTime(0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.21);
  }

  /** Titan attack / proximity warning beep */
  playWarning() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(660, t);
    osc.frequency.setValueAtTime(440, t + 0.09);
    gain.gain.setValueAtTime(0.09, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.19);
  }

  /** Dramatic Titan grab & devour crunch SFX */
  playDevour() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.65);
    gain.gain.setValueAtTime(0.35, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.72);

    const bufLen = Math.floor(this.ctx.sampleRate * 0.3);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufLen, 1.4);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, t);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.38, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    noise.connect(lp);
    lp.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(t);
  }

  // ---- Dual-Context Preloaded BGM System ----
  // Menu BGM (bgm1.mp3): preloaded at startup, starts at 35s with 2.5s fade-in (loops)
  // Battle BGM (bgm2.mp3): preloaded at startup, plays INSTANTLY with zero delay on deploy (loops)

  _initBGM() {
    if (this.menuAudio) return;
    this.bgmMuted = false;
    this.bgmContext = 'none'; // 'menu' | 'battle'
    this._fadeInterval = null;
    this._menuUnlockBound = false;

    this.menuAudio = new Audio('./audio/bgm1.mp3');
    this.menuAudio.preload = 'auto';
    this.menuAudio.loop = true;
    this.menuAudio.volume = 0;

    this.battleAudio = new Audio('./audio/bgm2.mp3');
    this.battleAudio.preload = 'auto';
    this.battleAudio.loop = true;
    this.battleAudio.volume = 0.52;

    // Kick off background buffering immediately so Battle BGM starts with 0ms delay
    this.menuAudio.load();
    this.battleAudio.load();
  }

  _clearFade() {
    if (this._fadeInterval) {
      clearInterval(this._fadeInterval);
      this._fadeInterval = null;
    }
  }

  _fadeIn(audioEl, targetVol = 0.52, durationMs = 2500) {
    this._clearFade();
    if (!audioEl) return;
    const steps = 25;
    const stepTime = durationMs / steps;
    let currentStep = 0;
    audioEl.volume = 0;
    this._fadeInterval = setInterval(() => {
      currentStep++;
      if (!audioEl || this.bgmMuted || audioEl.paused) {
        this._clearFade();
        return;
      }
      audioEl.volume = Math.min(targetVol, (currentStep / steps) * targetVol);
      if (currentStep >= steps) this._clearFade();
    }, stepTime);
  }

  /**
   * Play Track 1 (bgm1.mp3) from 35 seconds with 2.5s fade-in on Main Menu
   */
  playMenuBGM() {
    this._initBGM();
    this.bgmContext = 'menu';
    this._clearFade();
    this.battleAudio.pause();
    this.battleAudio.currentTime = 0;
    if (this.bgmMuted) return;

    const audio = this.menuAudio;

    const attemptStart = () => {
      if (this.bgmContext !== 'menu' || this.bgmMuted) return;
      if (!audio.paused && audio.currentTime >= 34) return;

      const seekTo35 = () => {
        try {
          audio.currentTime = 35;
        } catch (e) {}
      };

      if (audio.readyState >= 1) {
        seekTo35();
      } else {
        audio.addEventListener('loadedmetadata', seekTo35, { once: true });
      }

      audio.volume = 0;
      const p = audio.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (audio.currentTime < 34) seekTo35();
          this._fadeIn(audio, 0.52, 2500);
        }).catch(() => {
          // Browser blocked autoplay before user interaction -> bind capture-phase unlock on any menu click/key
          if (!this._menuUnlockBound) {
            this._menuUnlockBound = true;
            const onFirstGesture = () => {
              this._menuUnlockBound = false;
              if (this.bgmContext === 'menu' && !this.bgmMuted) {
                attemptStart();
              }
            };
            window.addEventListener('pointerdown', onFirstGesture, { once: true, capture: true });
            window.addEventListener('keydown', onFirstGesture, { once: true, capture: true });
          }
        });
      }
    };

    attemptStart();
  }

  /**
   * Play preloaded Track 2 (bgm2.mp3) INSTANTLY and loop continuously during gameplay
   */
  playBattleBGM() {
    this._initBGM();
    this.bgmContext = 'battle';
    this._clearFade();
    this.menuAudio.pause();
    if (this.bgmMuted) return;

    const audio = this.battleAudio;
    audio.volume = 0.52;
    audio.loop = true;
    if (audio.paused) {
      audio.currentTime = 0;
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          const retry = () => {
            if (!this.bgmMuted && this.bgmContext === 'battle' && audio.paused) {
              audio.play().catch(() => {});
            }
          };
          window.addEventListener('pointerdown', retry, { once: true });
          window.addEventListener('keydown', retry, { once: true });
        });
      }
    }
  }

  stopBGM() {
    this._clearFade();
    if (this.menuAudio) this.menuAudio.pause();
    if (this.battleAudio) this.battleAudio.pause();
  }

  toggleBGM() {
    this._initBGM();
    this.bgmMuted = !this.bgmMuted;
    if (this.bgmMuted) {
      this.stopBGM();
    } else if (this.bgmContext === 'menu') {
      this.playMenuBGM();
    } else {
      this.playBattleBGM();
    }
    return this.getBgmLabel();
  }

  getBgmLabel() {
    this._initBGM();
    return this.bgmMuted ? '🎵 BGM OFF' : '🎵 BGM ON';
  }
}
