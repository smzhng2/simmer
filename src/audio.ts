/**
 * All sound is synthesized with WebAudio — no assets, works offline.
 * The context is created lazily on the first user gesture (autoplay policy).
 */
class AudioKit {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted: boolean;

  constructor() {
    this.muted = localStorage.getItem('simmer.muted') === '1';
  }

  /** Call from any pointerdown to unlock audio. */
  unlock(): void {
    this.ensure();
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    localStorage.setItem('simmer.muted', m ? '1' : '0');
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.02);
    }
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!AC) return null;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
    return this.ctx;
  }

  private tone(opts: {
    freq: number;
    endFreq?: number;
    type?: OscillatorType;
    dur: number;
    gain: number;
    attack?: number;
    when?: number;
  }): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + (opts.when ?? 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(opts.freq, t0);
    if (opts.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), t0 + opts.dur);
    }
    const attack = opts.attack ?? 0.005;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(opts.gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0004, t0 + opts.dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + opts.dur + 0.05);
  }

  private noise(opts: {
    dur: number;
    gain: number;
    filterFreq: number;
    filterType?: BiquadFilterType;
    when?: number;
  }): void {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const t0 = ctx.currentTime + (opts.when ?? 0);
    const len = Math.max(1, Math.floor(ctx.sampleRate * opts.dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType ?? 'bandpass';
    filter.frequency.value = opts.filterFreq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(opts.gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0004, t0 + opts.dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0);
  }

  /** Soft pip when an ingredient is picked up. */
  pick(): void {
    this.tone({ freq: 480, endFreq: 560, dur: 0.06, gain: 0.1 });
  }

  /** Water plop, pitched by mass — heavier ingredients land deeper. */
  plop(mass: number): void {
    const f0 = 340 / (0.65 + 0.55 * mass);
    this.tone({ freq: f0, endFreq: f0 * 0.36, dur: 0.13, gain: 0.42 });
    this.noise({ dur: 0.07, gain: 0.1, filterFreq: 900 });
    this.tone({ freq: f0 * 1.9, endFreq: f0 * 0.9, dur: 0.09, gain: 0.1, when: 0.05 });
  }

  /** Dull thud when an ingredient lands back on the board. */
  thud(): void {
    this.tone({ freq: 170, endFreq: 110, dur: 0.09, gain: 0.16 });
  }

  /** Lid coming off / going on. */
  lidPop(): void {
    this.noise({ dur: 0.08, gain: 0.14, filterFreq: 1300 });
    this.tone({ freq: 260, endFreq: 175, dur: 0.11, gain: 0.22 });
  }

  private bell(freq: number, when: number, dur: number, gain: number): void {
    const partials: Array<[number, number]> = [
      [1, 1],
      [2.76, 0.36],
      [5.4, 0.14],
    ];
    for (const [mult, pgain] of partials) {
      this.tone({
        freq: freq * mult,
        dur,
        gain: gain * pgain,
        attack: 0.008,
        when,
      });
    }
  }

  /** The completion ring: a warm four-note bell arpeggio, soft attack. */
  chime(): void {
    this.bell(523.25, 0.0, 1.1, 0.22); // C5
    this.bell(659.25, 0.17, 1.1, 0.2); // E5
    this.bell(783.99, 0.34, 1.2, 0.2); // G5
    this.bell(1046.5, 0.58, 2.4, 0.24); // C6, lingers
  }
}

export const audio = new AudioKit();
