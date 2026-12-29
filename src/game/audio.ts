export class EngineAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private osc1: OscillatorNode | null = null;
  private osc2: OscillatorNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private screechGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private gravelGain: GainNode | null = null;
  private muted = false;
  private initialized = false;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.34;
      this.masterGain.connect(this.ctx.destination);

      // Multi-harmonic sports car engine synthesis
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 340;
      this.engineFilter.Q.value = 2.4;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0;
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);

      this.osc1 = this.ctx.createOscillator();
      this.osc1.type = 'sawtooth';
      this.osc1.frequency.value = 72;
      this.osc1.connect(this.engineFilter);
      this.osc1.start();

      this.osc2 = this.ctx.createOscillator();
      this.osc2.type = 'triangle';
      this.osc2.frequency.value = 144;
      this.osc2.connect(this.engineFilter);
      this.osc2.start();

      this.subOsc = this.ctx.createOscillator();
      this.subOsc.type = 'square';
      this.subOsc.frequency.value = 36;
      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.22;
      this.subOsc.connect(subGain);
      subGain.connect(this.engineFilter);
      this.subOsc.start();

      // Shared white noise buffer for tire screech & gravel spray
      const bufSize = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;

      const screechSrc = this.ctx.createBufferSource();
      screechSrc.buffer = buf;
      screechSrc.loop = true;
      this.screechFilter = this.ctx.createBiquadFilter();
      this.screechFilter.type = 'bandpass';
      this.screechFilter.frequency.value = 1450;
      this.screechFilter.Q.value = 5.5;
      this.screechGain = this.ctx.createGain();
      this.screechGain.gain.value = 0;
      screechSrc.connect(this.screechFilter);
      this.screechFilter.connect(this.screechGain);
      this.screechGain.connect(this.masterGain);
      screechSrc.start();

      const gravelSrc = this.ctx.createBufferSource();
      gravelSrc.buffer = buf;
      gravelSrc.loop = true;
      const gravelFilter = this.ctx.createBiquadFilter();
      gravelFilter.type = 'lowpass';
      gravelFilter.frequency.value = 520;
      this.gravelGain = this.ctx.createGain();
      this.gravelGain.gain.value = 0;
      gravelSrc.connect(gravelFilter);
      gravelFilter.connect(this.gravelGain);
      this.gravelGain.connect(this.masterGain);
      gravelSrc.start();

      this.initialized = true;
    } catch {
      // Web Audio blocked or unavailable
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.34, this.ctx.currentTime, 0.05);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public update(
    active: boolean,
    rpmNorm: number,
    throttle: number,
    driftAmount: number,
    offroadSpray: number,
    boosting: boolean,
  ): void {
    if (!this.initialized || !this.ctx || !this.osc1 || !this.osc2 || !this.subOsc || !this.engineFilter || !this.engineGain || !this.screechGain || !this.gravelGain) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.12);
      this.screechGain.gain.setTargetAtTime(0, now, 0.08);
      this.gravelGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    const baseFreq = 58 + rpmNorm * 145 + (boosting ? 32 : 0);
    this.osc1.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.osc2.frequency.setTargetAtTime(baseFreq * 1.99, now, 0.04);
    this.subOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.04);
    this.engineFilter.frequency.setTargetAtTime(280 + rpmNorm * 950 + throttle * 420 + (boosting ? 600 : 0), now, 0.05);
    this.engineGain.gain.setTargetAtTime(0.16 + throttle * 0.14 + (boosting ? 0.08 : 0), now, 0.06);

    const screechLvl = Math.min(0.22, driftAmount * 0.18);
    this.screechGain.gain.setTargetAtTime(screechLvl, now, 0.04);
    if (this.screechFilter) {
      this.screechFilter.frequency.setTargetAtTime(1250 + driftAmount * 680, now, 0.05);
    }

    this.gravelGain.gain.setTargetAtTime(Math.min(0.24, offroadSpray * 0.2), now, 0.06);
  }

  public playTone(freq: number, duration = 0.18, type: OscillatorType = 'triangle', vol = 0.22): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playShiftPop(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    this.playTone(110, 0.09, 'sawtooth', 0.12);
  }

  public playBoardSmash(): void {
    this.playTone(520, 0.12, 'triangle', 0.28);
    setTimeout(() => this.playTone(780, 0.22, 'triangle', 0.24), 70);
  }

  public playSpeedTrap(): void {
    this.playTone(660, 0.1, 'sine', 0.25);
    setTimeout(() => this.playTone(990, 0.24, 'sine', 0.26), 90);
  }

  public playCheckpoint(): void {
    this.playTone(587.3, 0.12, 'triangle', 0.22);
    setTimeout(() => this.playTone(880, 0.16, 'triangle', 0.2), 65);
  }

  public dispose(): void {
    try {
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.initialized = false;
  }
}
