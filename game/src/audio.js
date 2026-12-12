// Procedural WebAudio: a soft music-box loop per world (pentatonic,
// seeded by world index) plus synthesized effects. No audio files,
// no network. Starts on first user gesture; M mutes.

const SCALES = [
  [262, 294, 330, 392, 440, 523], [220, 262, 294, 330, 392, 440],
  [294, 330, 370, 440, 494, 587], [247, 294, 330, 370, 440, 494],
  [330, 370, 415, 494, 554, 659], [262, 330, 392, 440, 523, 587],
  [196, 247, 294, 370, 440, 494], [349, 392, 440, 523, 587, 698],
];

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.world = 0;
    this.noteTimer = 0;
    this.step = 0;
  }

  ensure() {
    if (this.ctx || typeof window === 'undefined') return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  tone(freq, dur = 0.18, type = 'sine', gain = 0.16, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  // Gentle arpeggio, called from the game loop with dt seconds.
  updateMusic(dt, playing) {
    if (!this.ctx || this.muted || !playing) return;
    this.noteTimer -= dt;
    if (this.noteTimer > 0) return;
    this.noteTimer = 0.42;
    const scale = SCALES[this.world % SCALES.length];
    const pattern = [0, 2, 4, 3, 5, 4, 2, 1];
    const idx = pattern[this.step++ % pattern.length];
    this.tone(scale[idx], 0.5, 'triangle', 0.045);
    if (this.step % 8 === 0) this.tone(scale[0] / 2, 1.4, 'sine', 0.05);
  }

  step_() { this.tone(180 + Math.random() * 40, 0.05, 'sine', 0.02); }
  key() { this.tone(880, 0.16, 'triangle', 0.16); setTimeout(() => this.tone(1318, 0.22, 'triangle', 0.14), 70); }
  door() { this.tone(196, 0.4, 'sawtooth', 0.05, 98); this.tone(523, 0.3, 'triangle', 0.1); }
  gem() { this.tone(1568, 0.14, 'sine', 0.12, 2093); }
  hurt() { this.tone(320, 0.28, 'square', 0.1, 110); }
  portal() { this.tone(440, 0.35, 'sine', 0.13, 1320); }
  switchOn() { this.tone(659, 0.15, 'triangle', 0.14); setTimeout(() => this.tone(988, 0.25, 'triangle', 0.14), 90); }
  flare() { this.tone(523, 0.4, 'sine', 0.1, 1046); }
  dash() { this.tone(392, 0.16, 'sine', 0.07, 784); }
  win() { [523, 659, 784, 1046, 1318].forEach((f, i) => setTimeout(() => this.tone(f, 0.45, 'triangle', 0.15), i * 120)); }
  lose() { [392, 330, 262, 196].forEach((f, i) => setTimeout(() => this.tone(f, 0.4, 'triangle', 0.13), i * 150)); }
}
