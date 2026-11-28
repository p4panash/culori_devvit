/**
 * Sound (PLAN §9.71): one cue for a right pick, one for a miss, no music.
 * Both are synthesised with Web Audio, so there is nothing to download and
 * the inline entry stays light. The context is made on the first pick (a
 * tap or a key, so browsers allow it) and only while sound is on.
 */

/** Mirrors the header button; App sets it from storage (on until turned off, §9.71). */
let on = true;
let ctx: AudioContext | null = null;

export const setSoundOn = (value: boolean): void => {
  on = value;
  if (!value) void ctx?.suspend().catch(() => undefined);
};

const audio = (): AudioContext | null => {
  if (!on || typeof AudioContext === 'undefined') return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    return ctx;
  } catch {
    return null;
  }
};

type Note = {
  /** Start, in seconds from now. */
  at: number;
  freq: number;
  /** Frequency it glides to, if any. */
  to?: number;
  dur: number;
  gain: number;
  type: OscillatorType;
};

const play = (notes: readonly Note[]): void => {
  const a = audio();
  if (a === null) return;
  const t0 = a.currentTime + 0.01;
  for (const n of notes) {
    const osc = a.createOscillator();
    const amp = a.createGain();
    const start = t0 + n.at;
    const end = start + n.dur;
    osc.type = n.type;
    osc.frequency.setValueAtTime(n.freq, start);
    if (n.to !== undefined) osc.frequency.exponentialRampToValueAtTime(n.to, end);
    // A soft attack and a natural decay: no clicks at either end.
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(n.gain, start + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(amp).connect(a.destination);
    osc.start(start);
    osc.stop(end + 0.02);
  }
};

/** A bright rising fifth, like a glass tapped twice. */
export const soundRight = (): void =>
  play([
    { at: 0, freq: 659.25, dur: 0.22, gain: 0.12, type: 'sine' },
    { at: 0, freq: 1318.5, dur: 0.12, gain: 0.03, type: 'sine' },
    { at: 0.09, freq: 987.77, dur: 0.38, gain: 0.12, type: 'sine' },
    { at: 0.09, freq: 1975.5, dur: 0.18, gain: 0.025, type: 'sine' },
  ]);

/** A low, muted step down: a miss, not an alarm. */
export const soundWrong = (): void =>
  play([
    { at: 0, freq: 220, to: 196, dur: 0.16, gain: 0.1, type: 'triangle' },
    { at: 0.11, freq: 174.61, to: 146.83, dur: 0.3, gain: 0.1, type: 'triangle' },
  ]);

/** The cue for a pick's verdict. */
export const soundFor = (correct: boolean): void => (correct ? soundRight() : soundWrong());
