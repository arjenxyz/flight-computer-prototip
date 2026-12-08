/**
 * Cockpit aural warnings, synthesised with Web Audio (no recordings are shipped).
 *  - CRC: continuous repetitive chime while a red warning is unacknowledged
 *  - CHIME: single chime for amber cautions
 *  - CCHORD: altitude alert
 *  - CAVALRY: autopilot disconnect fanfare
 *  - SAY: synthetic voice (radio-altimeter callouts) via speechSynthesis
 *  - engine ambience driven by N1
 * Browsers only allow audio after a user gesture: call unlock() from a click.
 */
import type { SoundEvent } from "../systems/aircraftSystems";

class AudioBus {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private crcTimer: ReturnType<typeof setInterval> | null = null;
  private eng: { noise: AudioBufferSourceNode; filt: BiquadFilterNode; gain: GainNode; whine: OscillatorNode; wGain: GainNode } | null = null;
  private lastSeq = 0;
  private volume = 0.8;
  private muted = false;

  get unlocked(): boolean {
    return this.ctx?.state === "running";
  }

  async unlock(): Promise<boolean> {
    try {
      if (!this.ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : this.volume;
        this.master.connect(this.ctx.destination);
        this.startEngine();
      }
      if (this.ctx.state !== "running") await this.ctx.resume();
      return this.ctx.state === "running";
    } catch {
      return false;
    }
  }

  setVolume(v: number, muted: boolean) {
    this.volume = v;
    this.muted = muted;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : v, this.ctx.currentTime, 0.05);
    if (muted) window.speechSynthesis?.cancel();
  }

  /** Play queued events that have not been played yet. */
  consume(events: SoundEvent[]) {
    const fresh = events.filter((e) => e.seq > this.lastSeq);
    if (events.length) this.lastSeq = Math.max(this.lastSeq, events[events.length - 1].seq);
    if (!this.unlocked || this.muted) return;
    for (const e of fresh) {
      if (e.kind === "CHIME") this.chime();
      else if (e.kind === "CCHORD") this.cChord();
      else if (e.kind === "CAVALRY") this.cavalry();
      else if (e.kind === "CLICK") this.click();
      else if (e.kind === "SAY" && e.text) this.say(e.text);
    }
  }

  setCrc(on: boolean) {
    if (on && !this.crcTimer) {
      this.crcDing();
      this.crcTimer = setInterval(() => this.crcDing(), 520);
    } else if (!on && this.crcTimer) {
      clearInterval(this.crcTimer);
      this.crcTimer = null;
    }
  }

  setEngines(n1a: number, n1b: number) {
    if (!this.eng || !this.ctx) return;
    const n = (n1a + n1b) / 2;
    const t = this.ctx.currentTime;
    this.eng.gain.gain.setTargetAtTime(n < 1 ? 0 : 0.05 + (n / 100) * 0.16, t, 0.6);
    this.eng.filt.frequency.setTargetAtTime(180 + n * 9, t, 0.6);
    this.eng.whine.frequency.setTargetAtTime(380 + n * 26, t, 0.8);
    this.eng.wGain.gain.setTargetAtTime(n < 1 ? 0 : 0.004 + (n / 100) * 0.012, t, 0.6);
  }

  /* ------------------------------ voices ------------------------------ */

  private tone(freq: number, start: number, dur: number, gain: number, type: OscillatorType = "sine") {
    if (!this.ctx || !this.master) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(gain, start + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, start + dur);
    o.connect(g).connect(this.master);
    o.start(start);
    o.stop(start + dur + 0.05);
  }

  private crcDing() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    // bright two-partial bell, short decay
    this.tone(1046, t, 0.42, 0.22);
    this.tone(2093, t, 0.25, 0.07);
    this.tone(1568, t + 0.002, 0.3, 0.06, "triangle");
  }

  private chime() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(880, t, 1.6, 0.25);
    this.tone(1320, t, 1.1, 0.08);
    this.tone(2640, t, 0.5, 0.03);
  }

  private cChord() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const f of [523.25, 659.25, 783.99]) this.tone(f, t, 1.5, 0.11, "triangle");
  }

  private cavalry() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // short rising bugle-like fanfare (original pattern)
    const seq = [392, 523.25, 659.25, 783.99, 659.25, 783.99];
    seq.forEach((f, i) => this.tone(f, t + i * 0.13, 0.22, 0.16, "sawtooth"));
    seq.forEach((f, i) => this.tone(f * 2, t + i * 0.13, 0.16, 0.03, "square"));
  }

  private click() {
    if (!this.ctx) return;
    this.tone(1800, this.ctx.currentTime, 0.04, 0.05, "square");
  }

  private say(text: string) {
    const synth = window.speechSynthesis;
    if (!synth) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-US";
    u.rate = 1.15;
    u.pitch = 0.75;
    u.volume = Math.min(1, this.volume + 0.1);
    const v = synth.getVoices().find((x) => /en[-_]US/i.test(x.lang) && /male|david|alex|daniel|fred/i.test(x.name)) ?? synth.getVoices().find((x) => /^en/i.test(x.lang));
    if (v) u.voice = v;
    synth.speak(u);
  }

  private startEngine() {
    if (!this.ctx || !this.master) return;
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02; // brown noise
      d[i] = last * 3.5;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const filt = this.ctx.createBiquadFilter();
    filt.type = "lowpass";
    filt.frequency.value = 200;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    noise.connect(filt).connect(gain).connect(this.master);
    noise.start();
    const whine = this.ctx.createOscillator();
    whine.type = "sawtooth";
    whine.frequency.value = 400;
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 2400;
    bp.Q.value = 2;
    const wGain = this.ctx.createGain();
    wGain.gain.value = 0;
    whine.connect(bp).connect(wGain).connect(this.master);
    whine.start();
    this.eng = { noise, filt, gain, whine, wGain };
  }
}

export const audioBus = new AudioBus();
