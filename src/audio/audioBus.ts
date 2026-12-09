/**
 * Cockpit aural warnings.
 *
 * Every alert has a synthesised default (Web Audio tones + speechSynthesis voice);
 * no aircraft recordings are shipped. If the user loaded their own audio file for
 * a slot (see customSounds.ts) that file is played instead.
 *
 *  Tones:  CRC (master warning, loops), CHIME (master caution), CCHORD (altitude),
 *          CAVALRY (AP disconnect), CRICKET (stall), CLICK
 *  Voices: GPWS, windshear, stall, TCAS, low energy, radio-altimeter callouts.
 *          One voice at a time; a higher-priority voice cuts a lower one.
 * Browsers only allow audio after a user gesture: call unlock() from a click.
 */
import { SOUND_IDS, type SoundId } from "../link/protocol";
import type { SoundEvent } from "../systems/aircraftSystems";
import { clearUserSounds, loadAllCustomSounds, saveUserSound, soundIdForFile } from "./customSounds";

const TONES = new Set<SoundId>(["CRC", "CHIME", "CCHORD", "CAVALRY", "CRICKET", "CLICK"]);

/** Default spoken text for voice slots. */
export const SPEECH: Partial<Record<SoundId, string>> = {
  WINDSHEAR: "wind shear, wind shear, wind shear",
  PULL_UP: "pull up",
  TERRAIN: "terrain, terrain",
  SINK_RATE: "sink rate",
  DONT_SINK: "don't sink",
  TOO_LOW_GEAR: "too low, gear",
  TOO_LOW_FLAPS: "too low, flaps",
  TOO_LOW_TERRAIN: "too low, terrain",
  STALL: "stall, stall",
  SPEED: "speed, speed, speed",
  TRAFFIC: "traffic, traffic",
  CLIMB: "climb, climb",
  DESCEND: "descend, descend",
  CLEAR_OF_CONFLICT: "clear of conflict",
  RA_2500: "twenty five hundred",
  RA_1000: "one thousand",
  RA_500: "five hundred",
  RA_400: "four hundred",
  RA_300: "three hundred",
  RA_200: "two hundred",
  RA_100: "one hundred",
  RA_50: "fifty",
  RA_40: "forty",
  RA_30: "thirty",
  RA_20: "twenty",
  RA_10: "ten",
  HUNDRED_ABOVE: "hundred above",
  MINIMUM: "minimum",
  RETARD: "retard, retard",
};

/** Voice priority (higher interrupts lower). */
const PRIO: Partial<Record<SoundId, number>> = {
  WINDSHEAR: 7,
  STALL: 6,
  PULL_UP: 5,
  TERRAIN: 5,
  TRAFFIC: 4,
  CLIMB: 4,
  DESCEND: 4,
  CLEAR_OF_CONFLICT: 4,
  SINK_RATE: 3,
  DONT_SINK: 3,
  TOO_LOW_GEAR: 3,
  TOO_LOW_FLAPS: 3,
  TOO_LOW_TERRAIN: 3,
  SPEED: 2,
};
const prio = (id: SoundId) => PRIO[id] ?? 1;

class AudioBus {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private crcTimer: ReturnType<typeof setInterval> | null = null;
  private crcLoop: AudioBufferSourceNode | null = null;
  private eng: { noise: AudioBufferSourceNode; filt: BiquadFilterNode; gain: GainNode; whine: OscillatorNode; wGain: GainNode } | null = null;
  private lastSeq = 0;
  private volume = 0.8;
  private muted = false;
  private raw = new Map<SoundId, ArrayBuffer>();
  private buffers = new Map<SoundId, AudioBuffer>();
  private vq: SoundId[] = [];
  private vCur: { id: SoundId; token: number; stop: () => void } | null = null;
  private vToken = 0;
  private customListener: ((ids: SoundId[]) => void) | null = null;

  get unlocked(): boolean {
    return this.ctx?.state === "running";
  }

  /** Slots that currently use a user file. */
  get customIds(): SoundId[] {
    return SOUND_IDS.filter((id) => this.raw.has(id));
  }

  onCustomChange(fn: (ids: SoundId[]) => void) {
    this.customListener = fn;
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
        void this.decodeAll();
      }
      if (this.ctx.state !== "running") await this.ctx.resume();
      return this.ctx.state === "running";
    } catch {
      return false;
    }
  }

  /* --------------------------- custom files --------------------------- */

  /** Load user files (folder + browser storage). Safe to call before unlock(). */
  async loadCustom(): Promise<SoundId[]> {
    this.raw = await loadAllCustomSounds();
    this.buffers.clear();
    await this.decodeAll();
    this.customListener?.(this.customIds);
    return this.customIds;
  }

  /** Store picked files in this browser; returns matched slots and unknown names. */
  async importFiles(files: FileList | File[]): Promise<{ ok: SoundId[]; skipped: string[] }> {
    const ok: SoundId[] = [];
    const skipped: string[] = [];
    for (const f of Array.from(files)) {
      const id = soundIdForFile(f.name);
      if (!id) {
        skipped.push(f.name);
        continue;
      }
      await saveUserSound(id, await f.arrayBuffer());
      ok.push(id);
    }
    await this.loadCustom();
    return { ok, skipped };
  }

  async clearCustom() {
    await clearUserSounds();
    await this.loadCustom();
  }

  private async decodeAll() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    await Promise.all(
      [...this.raw].map(async ([id, data]) => {
        if (this.buffers.has(id)) return;
        try {
          this.buffers.set(id, await ctx.decodeAudioData(data.slice(0)));
        } catch {
          console.warn(`[audio] could not decode custom sound ${id}`);
        }
      }),
    );
  }

  private playBuffer(id: SoundId, onEnd?: () => void, loop = false): AudioBufferSourceNode | null {
    const buf = this.buffers.get(id);
    if (!buf || !this.ctx || !this.master) return null;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = loop;
    src.connect(this.master);
    if (onEnd) src.onended = onEnd;
    src.start();
    return src;
  }

  /* ------------------------------ control ----------------------------- */

  setVolume(v: number, muted: boolean) {
    this.volume = v;
    this.muted = muted;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : v, this.ctx.currentTime, 0.05);
    if (muted) this.stopVoices();
  }

  /** Play queued events that have not been played yet. */
  consume(events: SoundEvent[]) {
    const fresh = events.filter((e) => e.seq > this.lastSeq);
    if (events.length) this.lastSeq = Math.max(this.lastSeq, events[events.length - 1].seq);
    if (!this.unlocked || this.muted) return;
    for (const e of fresh) this.play(e.id);
  }

  /** Play one alert now (tones immediately, voices through the voice queue). */
  play(id: SoundId) {
    if (!this.unlocked || this.muted) return;
    if (id === "CRC") {
      // one cycle for a test; continuous CRC is driven by setCrc()
      if (!this.playBuffer("CRC")) for (let i = 0; i < 3; i++) setTimeout(() => this.crcDing(), i * 520);
      return;
    }
    if (TONES.has(id)) {
      if (this.playBuffer(id)) return;
      if (id === "CHIME") this.chime();
      else if (id === "CCHORD") this.cChord();
      else if (id === "CAVALRY") this.cavalry();
      else if (id === "CRICKET") this.cricket();
      else this.click();
      return;
    }
    // Stall: cricket under the voice unless the user's STALL file already has it.
    if (id === "STALL" && (!this.buffers.has("STALL") || this.buffers.has("CRICKET"))) this.play("CRICKET");
    this.voice(id);
  }

  setCrc(on: boolean) {
    if (on && !this.crcTimer && !this.crcLoop) {
      this.crcLoop = this.playBuffer("CRC", undefined, true);
      if (!this.crcLoop) {
        this.crcDing();
        this.crcTimer = setInterval(() => this.crcDing(), 520);
      }
    } else if (!on) {
      if (this.crcTimer) clearInterval(this.crcTimer);
      this.crcTimer = null;
      try {
        this.crcLoop?.stop();
      } catch {
        /* already stopped */
      }
      this.crcLoop = null;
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

  /* ------------------------------ voice queue ------------------------- */

  private voice(id: SoundId) {
    const p = prio(id);
    if (this.vCur?.id === id || this.vq.includes(id)) return;
    if (this.vCur && p > prio(this.vCur.id)) {
      this.vCur.stop();
      this.vCur = null;
    }
    // a warning makes pending lower-priority callouts pointless
    if (p > 1) this.vq = this.vq.filter((q) => prio(q) >= p);
    this.vq.push(id);
    this.vq.sort((a, b) => prio(b) - prio(a));
    if (!this.vCur) this.nextVoice();
  }

  private stopVoices() {
    this.vq = [];
    this.vCur?.stop();
    this.vCur = null;
    window.speechSynthesis?.cancel();
  }

  private nextVoice() {
    const id = this.vq.shift();
    if (!id || this.muted) return;
    const token = ++this.vToken;
    const done = () => {
      if (this.vCur?.token !== token) return;
      this.vCur = null;
      this.nextVoice();
    };
    const src = this.playBuffer(id, done);
    if (src) {
      this.vCur = { id, token, stop: () => { try { src.onended = null; src.stop(); } catch { /* */ } } };
      return;
    }
    const text = SPEECH[id];
    const synth = window.speechSynthesis;
    if (!text || !synth) {
      this.nextVoice();
      return;
    }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-US";
    u.rate = id.startsWith("RA_") ? 1.25 : 1.1;
    u.pitch = 0.75;
    u.volume = Math.min(1, this.volume + 0.1);
    const voices = synth.getVoices();
    const v = voices.find((x) => /en[-_]US/i.test(x.lang) && /male|david|alex|daniel|fred|guy/i.test(x.name)) ?? voices.find((x) => /^en/i.test(x.lang));
    if (v) u.voice = v;
    // some browsers never fire onend: fall back on a timer
    const guard = setTimeout(done, 900 + text.length * 110);
    u.onend = u.onerror = () => {
      clearTimeout(guard);
      done();
    };
    this.vCur = {
      id,
      token,
      stop: () => {
        clearTimeout(guard);
        u.onend = u.onerror = null;
        synth.cancel();
      },
    };
    synth.speak(u);
  }

  /* ------------------------------ tones ------------------------------- */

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

  /** Stall "cricket": fast chirping burst (original synthesis). */
  private cricket() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 6; i++) {
      this.tone(4100, t + i * 0.075, 0.05, 0.06, "square");
      this.tone(4600, t + i * 0.075 + 0.02, 0.04, 0.03, "square");
    }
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
