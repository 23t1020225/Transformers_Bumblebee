/**
 * Real-Audio + Web Audio API Transformers Sound Engine.
 * Loads the user-provided movie transformation sound (`public/audio/transform_sfx.m4a`),
 * slices exact sample-accurate clips in memory:
 *  - Car -> Robot (`0.00s -> 4.18s`): original authentic transformation crash & gear sound
 *  - Robot -> Car (`4.18s -> 0.00s` reversed + crisp fade): authentic reverse collapse sound
 *  - Arm Cannon Deploy / Charge (`4.22s -> 5.65s`): real cannon charge whine
 *  - Arm Cannon Fire (`5.65s -> 7.65s`): real plasma blast + recoil tail
 * Includes clean mid-transform offset resumption, instant interruption when scrubbing/muting,
 * and automatic synth fallback if audio buffer is still loading.
 */
export class TransformersAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private enabled = true;
  private lastScrubTime = 0;

  // Decoded real audio clips from `/audio/transform_sfx.m4a` & `/audio/camaro_v8_roar.ogg`
  private rawAudioBytesPromise: Promise<ArrayBuffer | null> | null = null;
  private rawCamaroBytesPromise: Promise<ArrayBuffer | null> | null = null;
  private decodePromise: Promise<void> | null = null;
  private bufToRobot: AudioBuffer | null = null;
  private bufToCar: AudioBuffer | null = null;
  private bufCannonDeploy: AudioBuffer | null = null;
  private bufCannonFire: AudioBuffer | null = null;
  private bufCamaroRoar: AudioBuffer | null = null;

  // Currently playing transform/engine sources (stopped cleanly on reverse, scrub, or mute)
  private activeTransformSource: AudioBufferSourceNode | null = null;
  private activeTransformGain: GainNode | null = null;
  private activeEngineSource: AudioBufferSourceNode | null = null;
  private activeEngineGain: GainNode | null = null;

  // Noise buffer for tactile UI / mask / scrub mechanical clicks
  private noiseBuffer: AudioBuffer | null = null;

  constructor() {
    // Prefetch both tiny audio assets immediately (does NOT require user gesture!)
    const baseUrl = import.meta.env.BASE_URL;
    this.rawAudioBytesPromise = this.prefetchAudioBytes(`${baseUrl}audio/transform_sfx.m4a`);
    this.rawCamaroBytesPromise = this.prefetchAudioBytes(`${baseUrl}audio/camaro_v8_roar.ogg`);
  }

  private async prefetchAudioBytes(url: string): Promise<ArrayBuffer | null> {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      return await res.arrayBuffer();
    } catch {
      return null;
    }
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-10, this.ctx.currentTime);
      compressor.knee.setValueAtTime(12, this.ctx.currentTime);
      compressor.ratio.setValueAtTime(4.5, this.ctx.currentTime);
      compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
      compressor.release.setValueAtTime(0.16, this.ctx.currentTime);

      const master = this.ctx.createGain();
      master.gain.setValueAtTime(1.0, this.ctx.currentTime);
      master.connect(compressor);
      compressor.connect(this.ctx.destination);

      this.masterGain = master;
      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 0.5);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.decodePromise) {
      this.decodePromise = this.decodeRealClips(this.ctx);
    }
    return this.ctx;
  }

  private sliceAudioBuffer(
    ctx: AudioContext,
    src: AudioBuffer,
    startSec: number,
    endSec: number,
    reverse = false,
    fadeInSec = 0.012,
    fadeOutSec = 0.045
  ): AudioBuffer {
    const sr = src.sampleRate;
    const startIdx = Math.max(0, Math.min(src.length - 1, Math.floor(startSec * sr)));
    const endIdx = Math.max(startIdx + 1, Math.min(src.length, Math.floor(endSec * sr)));
    const len = endIdx - startIdx;
    const out = ctx.createBuffer(src.numberOfChannels, len, sr);

    const fadeInSamples = Math.min(Math.floor(fadeInSec * sr), Math.floor(len * 0.2));
    const fadeOutSamples = Math.min(Math.floor(fadeOutSec * sr), Math.floor(len * 0.25));

    for (let ch = 0; ch < src.numberOfChannels; ch++) {
      const sData = src.getChannelData(ch);
      const dData = out.getChannelData(ch);
      if (reverse) {
        for (let i = 0; i < len; i++) {
          dData[i] = sData[endIdx - 1 - i];
        }
      } else {
        for (let i = 0; i < len; i++) {
          dData[i] = sData[startIdx + i];
        }
      }
      // Smooth micro-fades to guarantee zero click/pop at clip edges
      for (let i = 0; i < fadeInSamples; i++) {
        dData[i] *= i / Math.max(1, fadeInSamples);
      }
      for (let i = 0; i < fadeOutSamples; i++) {
        dData[len - 1 - i] *= i / Math.max(1, fadeOutSamples);
      }
    }
    return out;
  }

  private async decodeRealClips(ctx: AudioContext): Promise<void> {
    try {
      const [tfBytes, camaroBytes] = await Promise.all([
        this.rawAudioBytesPromise,
        this.rawCamaroBytesPromise,
      ]);

      if (tfBytes) {
        const decoded = await ctx.decodeAudioData(tfBytes.slice(0));
        const dur = decoded.duration;
        const transformEnd = Math.min(4.18, dur);
        this.bufToRobot = this.sliceAudioBuffer(ctx, decoded, 0.0, transformEnd, false, 0.008, 0.055);
        this.bufToCar = this.sliceAudioBuffer(ctx, decoded, 0.0, transformEnd, true, 0.02, 0.055);

        if (dur > 5.8) {
          this.bufCannonDeploy = this.sliceAudioBuffer(ctx, decoded, 4.22, 5.64, false, 0.015, 0.045);
          this.bufCannonFire = this.sliceAudioBuffer(
            ctx,
            decoded,
            5.62,
            Math.min(7.68, dur),
            false,
            0.008,
            0.08
          );
        }
      }

      if (camaroBytes) {
        // Real Chevrolet Camaro Z28 V8 engine & exhaust recording (Wikimedia Commons CC BY 3.0):
        // Slice the thunderous full-throttle V8 roar + exhaust crackle-pop settling into muscle idle (11.55s -> 16.65s)!
        const camDecoded = await ctx.decodeAudioData(camaroBytes.slice(0));
        const startS = camDecoded.duration > 16.5 ? 11.55 : 0;
        const endS = Math.min(camDecoded.duration, startS + 5.1);
        this.bufCamaroRoar = this.sliceAudioBuffer(ctx, camDecoded, startS, endS, false, 0.04, 0.95);
      }
    } catch (err) {
      console.warn('Could not decode audio assets, using fallback audio:', err);
    }
  }

  public stopEngineAudio() {
    if (this.activeEngineSource && this.activeEngineGain && this.ctx) {
      try {
        const now = this.ctx.currentTime;
        this.activeEngineGain.gain.cancelScheduledValues(now);
        this.activeEngineGain.gain.setValueAtTime(this.activeEngineGain.gain.value, now);
        this.activeEngineGain.gain.linearRampToValueAtTime(0.0001, now + 0.08);
        this.activeEngineSource.stop(now + 0.09);
      } catch {
        // Ignore already-stopped source
      }
    }
    this.activeEngineSource = null;
    this.activeEngineGain = null;
  }

  public stopTransformAudio() {
    if (this.activeTransformSource && this.activeTransformGain && this.ctx) {
      try {
        const now = this.ctx.currentTime;
        this.activeTransformGain.gain.cancelScheduledValues(now);
        this.activeTransformGain.gain.setValueAtTime(this.activeTransformGain.gain.value, now);
        this.activeTransformGain.gain.linearRampToValueAtTime(0.0001, now + 0.045);
        this.activeTransformSource.stop(now + 0.05);
      } catch {
        // Ignore already-stopped source
      }
    }
    this.activeTransformSource = null;
    this.activeTransformGain = null;
    this.stopEngineAudio();
  }

  /**
   * Plays the real thunderous Chevrolet Camaro V8 exhaust roar + crackle-pop idle settle
   * the instant Robot -> Car transformation completes!
   */
  public playCamaroEngineRoar() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const launch = () => {
      if (!this.enabled || !this.ctx || !this.masterGain || !this.bufCamaroRoar) return;
      this.stopEngineAudio();

      const src = this.ctx.createBufferSource();
      src.buffer = this.bufCamaroRoar;

      // Subtle low-shelf warmth (+3dB at 110Hz) so the real Camaro V8 roar feels visceral & deep!
      const bassBoost = this.ctx.createBiquadFilter();
      bassBoost.type = 'lowshelf';
      bassBoost.frequency.setValueAtTime(125, this.ctx.currentTime);
      bassBoost.gain.setValueAtTime(3.2, this.ctx.currentTime);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(1.15, this.ctx.currentTime);

      src.connect(bassBoost);
      bassBoost.connect(gain);
      gain.connect(this.masterGain);
      src.start(this.ctx.currentTime);

      this.activeEngineSource = src;
      this.activeEngineGain = gain;
      src.onended = () => {
        if (this.activeEngineSource === src) {
          this.activeEngineSource = null;
          this.activeEngineGain = null;
        }
      };
    };

    if (this.bufCamaroRoar) {
      launch();
    } else if (this.decodePromise) {
      void this.decodePromise.then(launch);
    }
  }

  public setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (!enabled) {
      this.stopTransformAudio();
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private createNoiseBuffer(ctx: AudioContext, duration: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private playBufferClip(
    ctx: AudioContext,
    buffer: AudioBuffer,
    offsetSec = 0,
    gainLevel = 1.0,
    trackAsTransform = false
  ) {
    if (!this.masterGain) return;
    if (trackAsTransform) {
      this.stopTransformAudio();
    }
    const clampedOffset = Math.max(0, Math.min(buffer.duration - 0.05, offsetSec));
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainLevel, ctx.currentTime);
    src.connect(gain);
    gain.connect(this.masterGain);

    src.start(ctx.currentTime, clampedOffset);

    if (trackAsTransform) {
      this.activeTransformSource = src;
      this.activeTransformGain = gain;
      src.onended = () => {
        if (this.activeTransformSource === src) {
          this.activeTransformSource = null;
          this.activeTransformGain = null;
        }
      };
    }
  }

  /**
   * Plays the EXACT real video transformation sound for Car -> Robot (`toRobot = true`)
   * and its sample-accurate reversed collapse counterpart for Robot -> Car (`toRobot = false`),
   * resuming cleanly from `startProgress` (0..1) if triggered partway along the timeline!
   */
  public playTransformSequence(toRobot: boolean, startProgress = toRobot ? 0 : 1) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const launch = () => {
      if (!this.enabled || !this.ctx) return;
      const clip = toRobot ? this.bufToRobot : this.bufToCar;
      if (clip) {
        // Compute exact clip offset matching current slider position!
        const fracDone = toRobot ? startProgress : 1 - startProgress;
        const offsetSec = Math.max(0, Math.min(clip.duration - 0.12, fracDone * clip.duration));
        this.playBufferClip(this.ctx, clip, offsetSec, 1.05, true);
      } else {
        this.playFallbackMetallicClick(this.ctx, toRobot ? 320 : 210, 0.2);
      }
    };

    if (this.bufToRobot && this.bufToCar) {
      launch();
    } else if (this.decodePromise) {
      // On the very first click of the session, wait ~10ms for decodeAudioData to finish then fire immediately!
      void this.decodePromise.then(launch);
    }
  }

  public playScrubTick(progress: number) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    this.stopTransformAudio();
    const perfNow = performance.now();
    if (perfNow - this.lastScrubTime < 68) return;
    this.lastScrubTime = perfNow;

    const now = ctx.currentTime;
    const pitch = 720 + progress * 1500;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer || this.createNoiseBuffer(ctx, 0.1);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(pitch, now);
    bp.Q.setValueAtTime(8.5, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.036);

    noise.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    noise.start(now, Math.random() * 0.3, 0.042);
  }

  public playBattleMask(deployed: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playFallbackMetallicClick(ctx, deployed ? 540 : 360, 0.22);
  }

  public playCannonDeploy(deployed: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (deployed && this.bufCannonDeploy) {
      this.playBufferClip(ctx, this.bufCannonDeploy, 0, 0.95, false);
    } else if (deployed && this.decodePromise) {
      void this.decodePromise.then(() => {
        if (this.enabled && this.ctx && this.bufCannonDeploy) {
          this.playBufferClip(this.ctx, this.bufCannonDeploy, 0, 0.95, false);
        }
      });
    } else {
      this.playFallbackMetallicClick(ctx, 360, 0.2);
    }
  }

  public playBlasterFire() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.bufCannonFire) {
      this.playBufferClip(ctx, this.bufCannonFire, 0, 1.05, false);
      return;
    }
    if (this.decodePromise) {
      void this.decodePromise.then(() => {
        if (this.enabled && this.ctx && this.bufCannonFire) {
          this.playBufferClip(this.ctx, this.bufCannonFire, 0, 1.05, false);
        }
      });
    }
  }

  private playFallbackMetallicClick(ctx: AudioContext, pitch: number, gainPeak: number) {
    if (!this.masterGain) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer || this.createNoiseBuffer(ctx, 0.2);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(pitch * 3.2, now);
    bp.Q.setValueAtTime(5.5, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(gainPeak, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    noise.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    noise.start(now, Math.random() * 0.2, 0.16);
  }

  public playUiClick() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.042);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.048);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.052);
  }
}
