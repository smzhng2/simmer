import type { Kitchen } from './kitchen';
import type { Effects } from './effects';

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

/**
 * The "noticeable but not annoying" driver. Design: a slow breathing rhythm —
 * steam density swells and relaxes on a ~7.5s cycle, nothing sudden — that
 * lives in peripheral vision without grabbing focus. In the final stretch of
 * the countdown the breath visibly quickens and the lid starts to rattle, so
 * "almost done" is legible from across the room before the ring ever fires.
 */
export class Ambient {
  private phase = 0;
  private lastRattle = 0;

  constructor(private kitchen: Kitchen, private effects: Effects) {}

  /** Called every frame while cooking. */
  updateCooking(dt: number, remainingSeconds: number, totalSeconds: number): void {
    // Escalation window: the last ~15% of the cook, but never shorter than
    // 12s (short test timers still get a legible finale) or longer than 45s
    // (a 90-minute stew shouldn't rattle for 10 minutes). sqrt makes the
    // ramp readable early in the window instead of all-at-the-buzzer.
    const window = Math.min(45, Math.max(12, totalSeconds * 0.15));
    const escal = Math.sqrt(clamp01(1 - remainingSeconds / window));

    const period = 7.5 - 4.9 * escal; // breath: 7.5s calm → ~2.6s urgent
    this.phase += (dt * Math.PI * 2) / period;
    const breath = 0.5 + 0.5 * Math.sin(this.phase);

    // steam breathes: a floor so the pot never looks dead, a swell at the
    // top of each breath; overall presence grows slightly over the cook
    const progress = clamp01(1 - remainingSeconds / totalSeconds);
    const presence = 0.8 + 0.2 * progress;
    const base = 1.0 + 2.6 * Math.pow(breath, 1.7);
    this.effects.steamOrigin = 'lid';
    this.effects.steamRate = base * presence * (1 + escal * 1.8);
    this.effects.steamEnergy = escal;
    this.effects.bubbleRate = 0; // lid is on; broth hidden

    // lid rattle in the escalation phase, synced to the quickened breath
    const beat = Math.max(0, Math.sin(this.phase * 2)) ** 3;
    const rattle = escal * beat;
    this.kitchen.setLidJiggle(rattle * 0.09, rattle * 0.028 * Math.sin(this.phase * 7));

    // a "psst" of steam escapes at each rattle peak
    if (escal > 0.2 && beat > 0.85 && this.phase - this.lastRattle > 2) {
      this.lastRattle = this.phase;
      this.effects.steamBurst(5, 'lid');
    }

    // flame under the pot: steady warm flicker; in the escalation it brightens
    // and throbs with the quickened breath — glow you can catch sideways
    this.kitchen.setFlame(0.7 + escal * (0.3 + 0.35 * breath));
  }

  /** Gentle "ready and resting" state after the lid pops. */
  updateDone(dt: number): void {
    this.phase += (dt * Math.PI * 2) / 6;
    const breath = 0.5 + 0.5 * Math.sin(this.phase);
    this.effects.steamOrigin = 'broth';
    this.effects.steamRate = 0.8 + 1.6 * Math.pow(breath, 1.5);
    this.effects.steamEnergy = 0;
    this.effects.bubbleRate = 1.6 + breath * 1.2;
    this.kitchen.setFlame(0);
    this.kitchen.setLidJiggle(0, 0);
  }

  idle(): void {
    this.effects.steamRate = 0;
    this.effects.bubbleRate = 0;
    this.kitchen.setFlame(0);
    this.kitchen.setLidJiggle(0, 0);
  }
}
