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

    // Optional real MP3 SFX slots (e.g. ElevenLabs SFX placed in ./audio/sfx/)
    this.customSfx = {};
    this.customSfxReady = {};
    this._preloadCustomSfx();
  }

  _preloadCustomSfx() {
    const files = {
      wire: './audio/sfx/wire.mp3',
      slash: './audio/sfx/slash.mp3',
      gas: './audio/sfx/gas.mp3',
      devour: './audio/sfx/devour.mp3',
    };
    for (const [key, url] of Object.entries(files)) {
      const a = new Audio();
      a.preload = 'auto';
      a.addEventListener('canplaythrough', () => {
        this.customSfxReady[key] = true;
      }, { once: true });
      a.src = url;
      this.customSfx[key] = a;
    }
  }

  _playCustomSfx(key, volume = 0.72) {
    if (this.muted || !this.customSfxReady[key]) return false;
    try {
      const clone = this.customSfx[key].cloneNode();
      clone.volume = volume;
      clone.play().catch(() => {});
      return true;
    } catch (e) {
      return false;
    }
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

  /** Realistic mechanical ODM pneumatic anchor launch + steel cable zip + metal clank */
  playWireShoot(side = 'left') {
    if (this._playCustomSfx('wire', 0.65)) return;
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const sr = this.ctx.sampleRate;

    // 1. Pneumatic compressed-gas shot transient (0..0.09s)
    const shotLen = Math.floor(sr * 0.11);
    const shotBuf = this.ctx.createBuffer(1, shotLen, sr);
    const sd = shotBuf.getChannelData(0);
    for (let i = 0; i < shotLen; i++) {
      sd[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / shotLen, 1.8);
    }
    const shotSrc = this.ctx.createBufferSource();
    shotSrc.buffer = shotBuf;
    const shotHp = this.ctx.createBiquadFilter();
    shotHp.type = 'highpass';
    shotHp.frequency.setValueAtTime(1400, t);
    const shotGain = this.ctx.createGain();
    shotGain.gain.setValueAtTime(0.24, t);
    shotGain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    shotSrc.connect(shotHp);
    shotHp.connect(shotGain);
    shotGain.connect(this.ctx.destination);
    shotSrc.start(t);

    // 2. High-speed steel cable spool zip (0.01..0.18s)
    const zipLen = Math.floor(sr * 0.18);
    const zipBuf = this.ctx.createBuffer(1, zipLen, sr);
    const zd = zipBuf.getChannelData(0);
    for (let i = 0; i < zipLen; i++) {
      zd[i] = (Math.random() * 2 - 1) * Math.sin((i / zipLen) * Math.PI);
    }
    const zipSrc = this.ctx.createBufferSource();
    zipSrc.buffer = zipBuf;
    const zipBp = this.ctx.createBiquadFilter();
    zipBp.type = 'bandpass';
    zipBp.Q.value = 3.2;
    const startHz = side === 'left' ? 3100 : 3500;
    zipBp.frequency.setValueAtTime(startHz, t + 0.01);
    zipBp.frequency.exponentialRampToValueAtTime(950, t + 0.18);
    const zipGain = this.ctx.createGain();
    zipGain.gain.setValueAtTime(0.18, t + 0.01);
    zipGain.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
    zipSrc.connect(zipBp);
    zipBp.connect(zipGain);
    zipGain.connect(this.ctx.destination);
    zipSrc.start(t + 0.01);

    // 3. Heavy metallic grapple hook clank on impact (+0.07s)
    const clankT = t + 0.07;
    const thump = this.ctx.createOscillator();
    const thumpG = this.ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(175, clankT);
    thump.frequency.exponentialRampToValueAtTime(52, clankT + 0.09);
    thumpG.gain.setValueAtTime(0.24, clankT);
    thumpG.gain.exponentialRampToValueAtTime(0.001, clankT + 0.1);
    thump.connect(thumpG);
    thumpG.connect(this.ctx.destination);
    thump.start(clankT);
    thump.stop(clankT + 0.11);

    // Short metallic overtones (inharmonic iron clink, no laser sweep)
    for (const freq of [1380, 2190]) {
      const m = this.ctx.createOscillator();
      const mg = this.ctx.createGain();
      m.type = 'square';
      m.frequency.setValueAtTime(freq, clankT);
      mg.gain.setValueAtTime(0.045, clankT);
      mg.gain.exponentialRampToValueAtTime(0.001, clankT + 0.06);
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1200;
      m.connect(hp);
      hp.connect(mg);
      mg.connect(this.ctx.destination);
      m.start(clankT);
      m.stop(clankT + 0.065);
    }
  }

  /** Wire reel-in release mechanical click */
  playWireRelease() {
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * 0.07);
    const buf = this.ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1900, t);
    bp.Q.value = 2.0;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(t);
  }

  /** Pressurized ODM gas burst */
  playGasBurst() {
    if (this._playCustomSfx('gas', 0.65)) return;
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

  /** Dynamic high-speed wire-reeling & wind-rush loop while swinging on ODM cables */
  setWireReelLoop(active, speed = 25) {
    if (!this._canPlay()) {
      if (this.wireLoopGain && this.ctx) {
        this.wireLoopGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      }
      return;
    }

    if (!this.wireLoopGain) {
      const sr = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sr * 1, sr);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) {
        d[i] = Math.random() * 2 - 1;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      this.wireLoopFilter = this.ctx.createBiquadFilter();
      this.wireLoopFilter.type = 'bandpass';
      this.wireLoopFilter.frequency.value = 1100;
      this.wireLoopFilter.Q.value = 1.8;

      this.wireLoopGain = this.ctx.createGain();
      this.wireLoopGain.gain.value = 0;

      src.connect(this.wireLoopFilter);
      this.wireLoopFilter.connect(this.wireLoopGain);
      this.wireLoopGain.connect(this.ctx.destination);
      src.start();
    }

    const t = this.ctx.currentTime;
    if (active) {
      const norm = Math.max(0, Math.min(1, (speed - 8) / 45));
      this.wireLoopFilter.frequency.setTargetAtTime(750 + norm * 1750, t, 0.06);
      this.wireLoopGain.gain.setTargetAtTime(0.05 + norm * 0.11, t, 0.05);
    } else {
      this.wireLoopGain.gain.setTargetAtTime(0, t, 0.05);
    }
  }

  /** Visceral ultrahard steel twin-blade X-slash + heavy impact boom + Titan steam hiss */
  playBladeSlash(isKill = true) {
    if (this._playCustomSfx('slash', isKill ? 0.8 : 0.55)) return;
    if (!this._canPlay()) return;
    const t = this.ctx.currentTime;
    const sr = this.ctx.sampleRate;

    // 1. Staggered Twin-Blade Steel X-Slash (two crisp metallic air-rending cuts: 0ms & +55ms)
    const slashOffsets = isKill ? [0, 0.055] : [0];
    for (const offset of slashOffsets) {
      const st = t + offset;
      const len = Math.floor(sr * 0.16);
      const buf = this.ctx.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const env = Math.sin((i / len) * Math.PI) * Math.pow(1 - i / len, 0.6);
        d[i] = (Math.random() * 2 - 1) * env;
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buf;

      // Sharp metallic blade edge filter
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(5200, st);
      bp.frequency.exponentialRampToValueAtTime(1100, st + 0.15);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.42, st);
      gain.gain.exponentialRampToValueAtTime(0.001, st + 0.16);

      noise.connect(bp);
      bp.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start(st);

      // Subtle razor-steel metallic sheen (constant high freq, NO laser pitch-drop!)
      const steel = this.ctx.createOscillator();
      const steelG = this.ctx.createGain();
      steel.type = 'sawtooth';
      steel.frequency.setValueAtTime(offset === 0 ? 4150 : 4680, st);
      const steelHp = this.ctx.createBiquadFilter();
      steelHp.type = 'highpass';
      steelHp.frequency.value = 3600;
      steelG.gain.setValueAtTime(0.045, st);
      steelG.gain.exponentialRampToValueAtTime(0.001, st + 0.085);
      steel.connect(steelHp);
      steelHp.connect(steelG);
      steelG.connect(this.ctx.destination);
      steel.start(st);
      steel.stop(st + 0.09);
    }

    // 2. Heavy Visceral Flesh/Impact Sub-Bass Boom + Titan Steam Hiss (on Kill)
    if (isKill) {
      const boomT = t + 0.04;
      const boom = this.ctx.createOscillator();
      const boomG = this.ctx.createGain();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(105, boomT);
      boom.frequency.exponentialRampToValueAtTime(28, boomT + 0.34);
      boomG.gain.setValueAtTime(0.48, boomT);
      boomG.gain.exponentialRampToValueAtTime(0.001, boomT + 0.36);
      boom.connect(boomG);
      boomG.connect(this.ctx.destination);
      boom.start(boomT);
      boom.stop(boomT + 0.38);

      // Crunch impact layer
      const crunchLen = Math.floor(sr * 0.14);
      const crunchBuf = this.ctx.createBuffer(1, crunchLen, sr);
      const cd = crunchBuf.getChannelData(0);
      for (let i = 0; i < crunchLen; i++) {
        cd[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / crunchLen, 2.2);
      }
      const crunchSrc = this.ctx.createBufferSource();
      crunchSrc.buffer = crunchBuf;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(750, boomT);
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.45, boomT);
      cg.gain.exponentialRampToValueAtTime(0.001, boomT + 0.14);
      crunchSrc.connect(lp);
      lp.connect(cg);
      cg.connect(this.ctx.destination);
      crunchSrc.start(boomT);

      // Titan evaporating steam hiss (+0.10s..0.60s)
      const steamLen = Math.floor(sr * 0.5);
      const steamBuf = this.ctx.createBuffer(1, steamLen, sr);
      const std = steamBuf.getChannelData(0);
      for (let i = 0; i < steamLen; i++) {
        std[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / steamLen, 1.3);
      }
      const steamSrc = this.ctx.createBufferSource();
      steamSrc.buffer = steamBuf;
      const steamHp = this.ctx.createBiquadFilter();
      steamHp.type = 'highpass';
      steamHp.frequency.setValueAtTime(1600, t + 0.1);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.14, t + 0.1);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
      steamSrc.connect(steamHp);
      steamHp.connect(sg);
      sg.connect(this.ctx.destination);
      steamSrc.start(t + 0.1);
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
    if (this._playCustomSfx('devour', 0.85)) return;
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
