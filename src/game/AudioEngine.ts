import { SurfaceType } from '../types';

/**
 * 100% procedural Web Audio API sound engine for MicroDuck:
 * - Formant-filtered electronic duck voice synth ("quack", trills, recovery fanfare)
 * - Surface-aware footsteps (grass, stone, cedar wood, sand, water splash)
 * - Roller skate rolling bearing hum & snap click
 * - Resonant pentatonic brass wind-chimes
 * - ST VL53L8CX LiDAR sonar ping & Polaroid mechanical shutter click
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private skateGain: GainNode | null = null;
  private skateFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private unlocked = false;

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.42;
    this.masterGain.connect(this.ctx.destination);

    // Pre-generate 1.5s white noise buffer for footsteps, breeze, skate roll & shutter
    const sr = this.ctx.sampleRate;
    this.noiseBuffer = this.ctx.createBuffer(1, Math.floor(sr * 1.5), sr);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Continuous subtle roller-skate bearing hum modulated by speed
    const skateSrc = this.ctx.createBufferSource();
    skateSrc.buffer = this.noiseBuffer;
    skateSrc.loop = true;
    this.skateFilter = this.ctx.createBiquadFilter();
    this.skateFilter.type = 'bandpass';
    this.skateFilter.frequency.value = 320;
    this.skateFilter.Q.value = 2.0;
    this.skateGain = this.ctx.createGain();
    this.skateGain.gain.value = 0;
    skateSrc.connect(this.skateFilter);
    this.skateFilter.connect(this.skateGain);
    this.skateGain.connect(this.masterGain);
    skateSrc.start();

    this.unlocked = true;
  }

  public updateSkateHum(skatesOn: boolean, grounded: boolean, speed: number, surface: SurfaceType): void {
    if (!this.ctx || !this.skateGain || !this.skateFilter) return;
    const targetVol = skatesOn && grounded && speed > 0.6 ? Math.min(0.22, speed * 0.016) : 0;
    const freqBase = surface === 'wood' ? 380 : surface === 'stone' ? 520 : 210;
    this.skateGain.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.05);
    this.skateFilter.frequency.setTargetAtTime(freqBase + speed * 42, this.ctx.currentTime, 0.06);
  }

  // The continuous noise source is otherwise idle in the flying expedition.
  public travel(speed: number, immersed: boolean, grounded: boolean): void {
    if (!this.ctx || !this.skateGain || !this.skateFilter) return;
    const now = this.ctx.currentTime;
    const motion = grounded ? 0 : Math.min(speed / 18, 1);
    this.skateFilter.frequency.setTargetAtTime(immersed ? 164 + 110 * motion : 380 + motion * 820, now, .16);
    this.skateFilter.Q.value = immersed ? 1.2 : .45;
    this.skateGain.gain.setTargetAtTime(immersed ? .09 + motion * .27 : motion * .17, now, .13);
  }

  public splash(speed: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(5800, now);
    filter.frequency.exponentialRampToValueAtTime(270, now + .52);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(.001, now);
    gain.gain.exponentialRampToValueAtTime(.14 + Math.min(1, speed/10) * .45, now + .03);
    gain.gain.exponentialRampToValueAtTime(.001, now + .68);
    noise.connect(filter).connect(gain).connect(this.masterGain);
    noise.start(now);
    noise.stop(now + .7);
  }

  public playQuack(pitchMult = 1.0): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340 * pitchMult, now);
    osc.frequency.exponentialRampToValueAtTime(490 * pitchMult, now + 0.055);
    osc.frequency.exponentialRampToValueAtTime(280 * pitchMult, now + 0.19);

    const formant = this.ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(920 * pitchMult, now);
    formant.frequency.exponentialRampToValueAtTime(1480 * pitchMult, now + 0.06);
    formant.frequency.exponentialRampToValueAtTime(760 * pitchMult, now + 0.19);
    formant.Q.value = 3.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.45, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);

    osc.connect(formant);
    formant.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playFootstep(surface: SurfaceType, intensity = 0.7): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const freq =
      surface === 'wood' ? 280 : surface === 'stone' ? 980 : surface === 'water' ? 620 : surface === 'sand' ? 1400 : 820;
    filter.frequency.value = freq * (0.9 + Math.random() * 0.22);
    filter.Q.value = surface === 'wood' ? 2.4 : 1.3;

    const gain = this.ctx.createGain();
    const vol = (surface === 'wood' ? 0.16 : surface === 'stone' ? 0.12 : 0.08) * intensity;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (surface === 'water' ? 0.14 : 0.07));

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.16);
  }

  public playJump(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.14);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playKick(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.13);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.36, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playSkateToggle(on: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const freqs = on ? [380, 620] : [520, 290];
    freqs.forEach((f, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f, now + i * 0.06);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.08, now + i * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.065);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.07);
    });
  }

  public playLidarPing(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1240, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.36);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.44);
  }

  public playNFCScan(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.16, now + i * 0.075);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.075 + 0.28);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + i * 0.075);
      osc.stop(now + i * 0.075 + 0.3);
    });
  }

  public playChime(freqHz: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    [1, 2.01, 3.03].forEach((mult, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freqHz * mult;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.22 / (idx + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 2.2 / (idx * 0.5 + 1));
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 2.3);
    });
  }

  public playShutter(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1800;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    src.connect(hp);
    hp.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.07);

    // Subtle Polaroid eject motor whirr
    const motor = this.ctx.createOscillator();
    motor.type = 'sawtooth';
    motor.frequency.setValueAtTime(140, now + 0.08);
    motor.frequency.linearRampToValueAtTime(165, now + 0.35);
    const mg = this.ctx.createGain();
    mg.gain.setValueAtTime(0.04, now + 0.08);
    mg.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    motor.connect(mg);
    mg.connect(this.masterGain);
    motor.start(now + 0.08);
    motor.stop(now + 0.4);
  }

  public playStumble(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.28);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  public playGoalFanfare(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    [392, 523.25, 659.25, 783.99].forEach((f, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.2, now + i * 0.1);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.1 + 0.45);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + i * 0.1);
      osc.stop(now + i * 0.1 + 0.48);
    });
  }
}
