// All sound is synthesised in the browser: soft plucked notes for pickups,
// a low bell for the gate, a breathy hush when a wisp brushes past. No
// audio files, nothing fetched — the game stays fully offline.
export class Soundscape {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.master = null;
  }

  wake() {
    if (this.ctx || typeof window === "undefined") return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.master) this.master.gain.value = this.enabled ? 0.5 : 0;
    return this.enabled;
  }

  tone(freq, { type = "sine", seconds = 0.25, gain = 0.18, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx || !this.enabled) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + seconds);
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.02);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    osc.connect(amp).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.05);
  }

  step(sprinting) {
    this.tone(sprinting ? 150 : 120, { type: "triangle", seconds: 0.07, gain: 0.035 });
  }

  bump() {
    this.tone(82, { type: "square", seconds: 0.09, gain: 0.05, slideTo: 60 });
  }

  gem() {
    this.tone(1174, { seconds: 0.22, gain: 0.12 });
    this.tone(1760, { seconds: 0.3, gain: 0.08, delay: 0.06 });
  }

  rune(count) {
    const base = [523, 659, 784][Math.min(count - 1, 2)] || 784;
    this.tone(base, { type: "triangle", seconds: 0.7, gain: 0.2 });
    this.tone(base * 1.5, { seconds: 0.9, gain: 0.12, delay: 0.12 });
    this.tone(base * 2, { seconds: 1.1, gain: 0.07, delay: 0.24 });
  }

  gateOpen() {
    for (const [i, f] of [392, 523, 659, 784].entries()) {
      this.tone(f, { type: "triangle", seconds: 1.2, gain: 0.16, delay: i * 0.14 });
    }
  }

  hurt() {
    this.tone(330, { type: "sawtooth", seconds: 0.35, gain: 0.1, slideTo: 140 });
  }

  hint() {
    this.tone(880, { seconds: 0.5, gain: 0.09, slideTo: 1320 });
  }

  fanfare() {
    for (const [i, f] of [523, 659, 784, 1046, 784, 1046].entries()) {
      this.tone(f, { type: "triangle", seconds: 0.8, gain: 0.16, delay: i * 0.16 });
    }
  }

  descend() {
    this.tone(440, { seconds: 1.0, gain: 0.14, slideTo: 196 });
    this.tone(220, { type: "triangle", seconds: 1.2, gain: 0.12, delay: 0.2, slideTo: 98 });
  }
}
