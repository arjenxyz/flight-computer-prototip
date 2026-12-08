/**
 * A320-style aircraft systems layer: configuration (flaps / gear / speedbrake),
 * failures, a simplified Flight Warning Computer (FWC) with ECAM procedures,
 * master lamps, aural event queue, radio-altimeter callouts and a flight score.
 *
 * It sits next to FlightSimEngine: it reads NavState every tick and feeds limits
 * (VFE/VLE, engine-out, emergency descent) back via engine.setLimits().
 */
import type { FlightPhase, NavState } from "../types/navigation";
import type { FlightSimEngine } from "../simulation/flightSim";
import { iasFromTas, machFromTas } from "../lib/air";
import {
  FAILURES,
  FLAP_LABELS,
  type EcamItem,
  type EcpKey,
  type FailureId,
  type SdPage,
  type SysTelemetry,
} from "../link/protocol";

export type SoundKind = "CHIME" | "CCHORD" | "CAVALRY" | "SAY" | "CLICK";
export interface SoundEvent {
  seq: number;
  kind: SoundKind;
  text?: string;
}

export interface Alert {
  id: string;
  lvl: 2 | 3;
  title: string;
  actions: string[];
  done: boolean[];
  page: SdPage | null;
  since: number;
  cleared: boolean;
  failure?: FailureId;
}

export interface FlightReport {
  at: number;
  grade: string;
  vs: number;
  score: number;
  lines: string[];
}

export interface SystemsState {
  flapLever: number;
  flapPos: number;
  gearLever: boolean;
  gearPos: number;
  spdbrk: number;
  autoCrew: boolean;
  fails: FailureId[];
  secured: FailureId[];
  alerts: Alert[];
  status: string[];
  mwLit: boolean;
  mcLit: boolean;
  crc: boolean;
  sdManual: SdPage | null;
  sdPage: SdPage;
  n1: [number, number];
  egt: [number, number];
  ff: [number, number];
  ra: number | null;
  ias: number;
  mach: number;
  cabAlt: number;
  hydPsi: [number, number, number];
  randomFails: boolean;
  score: number;
  landingVs: number | null;
  grade: string | null;
  report: FlightReport | null;
  audio: { unlocked: boolean; muted: boolean; volume: number };
  events: SoundEvent[];
  overspeed: boolean;
}

/* ------------------------------------------------------------------ */
/* Static data                                                          */
/* ------------------------------------------------------------------ */

/** VFE (kt IAS) per flap lever position; index 0 = clean (VMO handled separately). */
export const VFE = [350, 230, 200, 185, 177];
export const VLE = 280;
const VMO = 350;
const MMO = 0.82;

interface FailDef {
  title: string;
  lvl: 2 | 3;
  page: SdPage;
  actions: string[];
  status: string;
  /** Chance the system recovers when the procedure is completed. */
  recover?: number;
}

const FAIL_DEFS: Record<FailureId, FailDef> = {
  ENG1_FIRE: {
    title: "ENG 1 FIRE",
    lvl: 3,
    page: "ENG",
    actions: ["THR LEVER 1.........IDLE", "ENG MASTER 1.........OFF", "ENG 1 FIRE P/B......PUSH", "AGENT 1............DISCH", "ATC..............NOTIFY"],
    status: "ENG 1 SHUT DOWN",
  },
  ENG2_FIRE: {
    title: "ENG 2 FIRE",
    lvl: 3,
    page: "ENG",
    actions: ["THR LEVER 2.........IDLE", "ENG MASTER 2.........OFF", "ENG 2 FIRE P/B......PUSH", "AGENT 2............DISCH", "ATC..............NOTIFY"],
    status: "ENG 2 SHUT DOWN",
  },
  ENG1_FAIL: {
    title: "ENG 1 FAIL",
    lvl: 2,
    page: "ENG",
    actions: ["ENG MODE SEL.........IGN", "THR LEVER 1.........IDLE", "ENG MASTER 1.........OFF"],
    status: "ENG 1 SHUT DOWN",
  },
  ENG2_FAIL: {
    title: "ENG 2 FAIL",
    lvl: 2,
    page: "ENG",
    actions: ["ENG MODE SEL.........IGN", "THR LEVER 2.........IDLE", "ENG MASTER 2.........OFF"],
    status: "ENG 2 SHUT DOWN",
  },
  HYD_G: {
    title: "HYD G SYS LO PR",
    lvl: 2,
    page: "HYD",
    actions: ["PTU................AUTO", "GREEN ENG 1 PUMP.....OFF"],
    status: "INOP SYS: G HYD",
  },
  HYD_B: {
    title: "HYD B SYS LO PR",
    lvl: 2,
    page: "HYD",
    actions: ["BLUE ELEC PUMP.......OFF"],
    status: "INOP SYS: B HYD",
  },
  HYD_Y: {
    title: "HYD Y SYS LO PR",
    lvl: 2,
    page: "HYD",
    actions: ["PTU................AUTO", "YELLOW ENG 2 PUMP....OFF"],
    status: "INOP SYS: Y HYD",
  },
  GEN1: {
    title: "ELEC GEN 1 FAULT",
    lvl: 2,
    page: "ELEC",
    actions: ["GEN 1.......OFF THEN ON", "IF UNSUCCESSFUL: GEN 1.OFF"],
    status: "INOP SYS: GEN 1",
    recover: 0.5,
  },
  GEN2: {
    title: "ELEC GEN 2 FAULT",
    lvl: 2,
    page: "ELEC",
    actions: ["GEN 2.......OFF THEN ON", "IF UNSUCCESSFUL: GEN 2.OFF"],
    status: "INOP SYS: GEN 2",
    recover: 0.5,
  },
  CAB_PR: {
    title: "CAB PR EXCESS CAB ALT",
    lvl: 3,
    page: "PRESS",
    actions: ["CREW OXY MASKS........USE", "SIGNS..................ON", "EMER DESCENT.....INITIATE", "MAX FL...........100/MEA", "ATC..............NOTIFY"],
    status: "MAX FL 100/MEA",
  },
  BLEED1: {
    title: "AIR ENG 1 BLEED FAULT",
    lvl: 2,
    page: "BLEED",
    actions: ["ENG 1 BLEED..........OFF"],
    status: "INOP SYS: ENG 1 BLEED",
  },
};

const N1_TARGET: Record<FlightPhase, number> = {
  PARKED: 0,
  TAXI: 21.5,
  TAKEOFF: 93.6,
  CLIMB: 88.4,
  CRUISE: 82.1,
  DESCENT: 26.8,
  APPROACH: 52.3,
  LANDING: 38.0,
};

const RA_CALLOUTS: { ft: number; say: string }[] = [
  { ft: 2500, say: "twenty five hundred" },
  { ft: 1000, say: "one thousand" },
  { ft: 500, say: "five hundred" },
  { ft: 400, say: "four hundred" },
  { ft: 300, say: "three hundred" },
  { ft: 200, say: "minimum" },
  { ft: 100, say: "one hundred" },
  { ft: 50, say: "fifty" },
  { ft: 40, say: "forty" },
  { ft: 30, say: "thirty" },
  { ft: 20, say: "twenty" },
  { ft: 10, say: "ten" },
];

/* ------------------------------------------------------------------ */

function initialState(): SystemsState {
  return {
    flapLever: 1,
    flapPos: 1,
    gearLever: true,
    gearPos: 1,
    spdbrk: 0,
    autoCrew: true,
    fails: [],
    secured: [],
    alerts: [],
    status: [],
    mwLit: false,
    mcLit: false,
    crc: false,
    sdManual: null,
    sdPage: "WHEEL",
    n1: [0, 0],
    egt: [20, 20],
    ff: [0, 0],
    ra: null,
    ias: 0,
    mach: 0,
    cabAlt: 0,
    hydPsi: [3000, 3000, 3000],
    randomFails: false,
    score: 1000,
    landingVs: null,
    grade: null,
    report: null,
    audio: { unlocked: false, muted: false, volume: 0.8 },
    events: [],
    overspeed: false,
  };
}

type Listener = (s: SystemsState) => void;

export class AircraftSystems {
  private s: SystemsState = initialState();
  private listeners = new Set<Listener>();
  private seq = 0;
  private lastNav: NavState | null = null;
  private lastSimSec = 0;
  private lastRa: number | null = null;
  private calloutsDone = new Set<number>();
  private altAlertArmed = true;
  private altAlertTarget: number | null = null;
  private wasEngaged = false;
  private apOffUntil = 0;
  private nextRandomAt = 0;
  private crewTimer = 0;
  private penalized = new Set<string>();
  private touchedDown = false;
  private wasRetard = false;
  private engine: FlightSimEngine;

  constructor(engine: FlightSimEngine) {
    this.engine = engine;
  }

  get state(): SystemsState {
    return this.s;
  }

  onUpdate(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  private emit() {
    for (const l of this.listeners) l(this.s);
  }

  private patch(p: Partial<SystemsState>) {
    this.s = { ...this.s, ...p };
  }

  private sound(kind: SoundKind, text?: string) {
    this.seq += 1;
    const events = [...this.s.events, { seq: this.seq, kind, text }].slice(-24);
    this.patch({ events });
  }

  /* ------------------------------ commands ----------------------------- */

  setFlaps(pos: number) {
    const p = Math.max(0, Math.min(4, Math.round(pos)));
    this.patch({ flapLever: p, autoCrew: false });
    this.sound("CLICK");
    this.emit();
  }

  setGear(down: boolean) {
    this.patch({ gearLever: down, autoCrew: false });
    this.sound("CLICK");
    this.emit();
  }

  setSpeedbrake(pos: number) {
    this.patch({ spdbrk: Math.max(0, Math.min(1, pos)), autoCrew: false });
    this.emit();
  }

  setAutoCrew(enabled: boolean) {
    this.patch({ autoCrew: enabled });
    this.emit();
  }

  master(which: "WARN" | "CAUT") {
    if (which === "WARN") this.patch({ mwLit: false, crc: false });
    else this.patch({ mcLit: false });
    this.emit();
  }

  ecp(key: EcpKey) {
    if (key === "CLR") {
      const top = this.visibleAlerts()[0];
      if (top) {
        this.patch({ alerts: this.s.alerts.map((a) => (a.id === top.id ? { ...a, cleared: true } : a)) });
        if (top.lvl === 3) this.patch({ mwLit: false, crc: false });
        else this.patch({ mcLit: false });
      } else if (this.s.sdManual) {
        this.patch({ sdManual: null });
      }
    } else if (key === "RCL") {
      this.patch({ alerts: this.s.alerts.map((a) => ({ ...a, cleared: false })) });
    } else if (key === "ALL") {
      const order: SdPage[] = ["ENG", "BLEED", "PRESS", "ELEC", "HYD", "WHEEL", "CRUISE"];
      const cur = this.s.sdManual ? order.indexOf(this.s.sdManual) : -1;
      this.patch({ sdManual: order[(cur + 1) % order.length] });
    } else {
      this.patch({ sdManual: this.s.sdManual === key ? null : key });
    }
    this.sound("CLICK");
    this.recompute();
    this.emit();
  }

  ecamDo(id: string, idx: number) {
    const alerts = this.s.alerts.map((a) => {
      if (a.id !== id || idx < 0 || idx >= a.actions.length) return a;
      const done = a.done.slice();
      done[idx] = !done[idx];
      return { ...a, done };
    });
    this.patch({ alerts });
    const a = alerts.find((x) => x.id === id);
    if (a && a.failure && a.done.every(Boolean)) this.secure(a.failure);
    this.emit();
  }

  setFailure(id: FailureId, active: boolean) {
    if (!FAILURES.includes(id)) return;
    let fails = this.s.fails.filter((f) => f !== id);
    let secured = this.s.secured.filter((f) => f !== id);
    let status = this.s.status;
    if (active) {
      fails = [...fails, id];
    } else {
      status = status.filter((x) => x !== FAIL_DEFS[id].status);
    }
    // A fire implies the engine is lost too once secured — keep it simple: fire alone.
    this.patch({ fails, secured, status });
    this.recompute();
    this.emit();
  }

  setRandomFailures(enabled: boolean) {
    this.patch({ randomFails: enabled });
    this.nextRandomAt = this.lastSimSec + 90 + Math.random() * 150;
    this.emit();
  }

  clearFailures() {
    this.patch({ fails: [], secured: [], status: [], alerts: this.s.alerts.filter((a) => !a.failure) });
    this.recompute();
    this.emit();
  }

  setAudio(p: { volume?: number; muted?: boolean; unlocked?: boolean }) {
    this.patch({
      audio: {
        unlocked: p.unlocked ?? this.s.audio.unlocked,
        muted: p.muted ?? this.s.audio.muted,
        volume: p.volume != null ? Math.max(0, Math.min(1, p.volume)) : this.s.audio.volume,
      },
    });
    this.emit();
  }

  /** New flight: restore configuration and score, keep failures cleared. */
  resetFlight() {
    const audio = this.s.audio;
    const random = this.s.randomFails;
    const events = this.s.events;
    const report = this.s.report;
    this.s = { ...initialState(), audio, randomFails: random, events, report };
    this.calloutsDone.clear();
    this.penalized.clear();
    this.touchedDown = false;
    this.lastRa = null;
    this.nextRandomAt = 0;
    this.emit();
  }

  private secure(f: FailureId) {
    const def = FAIL_DEFS[f];
    let fails = this.s.fails;
    let status = this.s.status;
    let secured = this.s.secured;
    if (def.recover && Math.random() < def.recover) {
      fails = fails.filter((x) => x !== f);
    } else {
      secured = secured.includes(f) ? secured : [...secured, f];
      if (!status.includes(def.status)) status = [...status, def.status];
    }
    this.patch({ fails, secured, status, score: this.s.score + 75 });
  }

  /* ------------------------------ tick --------------------------------- */

  update(nav: NavState) {
    const prev = this.lastNav;
    this.lastNav = nav;
    const dt = Math.max(0, Math.min(2, nav.simElapsedSec - this.lastSimSec));
    // Restarted flight (sim time went backwards) → new flight.
    if (nav.simElapsedSec + 0.5 < this.lastSimSec) {
      this.lastSimSec = nav.simElapsedSec;
      this.resetFlight();
      return;
    }
    this.lastSimSec = nav.simElapsedSec;
    if (prev && prev.routeMeta !== nav.routeMeta && prev.routeMeta?.to.icao !== nav.routeMeta?.to.icao) {
      this.resetFlight();
    }

    const ac = nav.aircraft;
    const phase = ac.phase;
    const alt = ac.attitude.altitudeFt;
    const vs = ac.attitude.verticalSpeedFpm;
    const meta = nav.routeMeta;
    const depElev = meta?.from.elevationFt ?? 0;
    const arrElev = meta?.to.elevationFt ?? 0;
    const secondHalf = phase === "DESCENT" || phase === "APPROACH" || phase === "LANDING";
    const ra = alt - (secondHalf ? arrElev : depElev);
    const ias = iasFromTas(ac.tas, alt);
    const mach = machFromTas(ac.tas, alt);
    const onGround = phase === "PARKED" || phase === "TAXI" || ra < 3;

    let { flapLever, gearLever, spdbrk } = this.s;

    /* -------- simulated pilot-monitoring (auto crew) -------- */
    if (this.s.autoCrew) {
      if (phase === "PARKED" || phase === "TAXI" || phase === "TAKEOFF") {
        flapLever = 1;
        gearLever = !(phase === "TAKEOFF" && ra > 80 && vs > 300);
        spdbrk = 0;
      } else if (phase === "CLIMB" || phase === "CRUISE") {
        gearLever = false;
        flapLever = ra > 1500 || ias > 215 ? 0 : flapLever;
        spdbrk = 0;
      } else if (phase === "DESCENT") {
        gearLever = false;
        flapLever = 0;
        spdbrk = 0;
      } else {
        if (ias < 225) flapLever = Math.max(flapLever, 1);
        if (ias < 195) flapLever = Math.max(flapLever, 2);
        if (ias < 182 && ra < 3000) flapLever = Math.max(flapLever, 3);
        if (ias < 172 && ra < 2000) flapLever = 4;
        if (ra < 2200 || flapLever >= 2) gearLever = true;
        spdbrk = phase === "LANDING" && onGround ? 1 : 0;
      }
    }

    /* -------- actuators -------- */
    const hydLost = (sys: FailureId) => this.s.fails.includes(sys);
    const flapRate = hydLost("HYD_G") && hydLost("HYD_Y") ? 0 : hydLost("HYD_G") || hydLost("HYD_Y") ? 0.07 : 0.14;
    let flapPos = this.s.flapPos;
    if (flapPos < flapLever) flapPos = Math.min(flapLever, flapPos + flapRate * dt);
    else if (flapPos > flapLever) flapPos = Math.max(flapLever, flapPos - flapRate * dt);
    let gearPos = this.s.gearPos;
    const gearRate = hydLost("HYD_G") ? 1 / 30 : 1 / 9;
    if (gearLever) gearPos = Math.min(1, gearPos + gearRate * dt);
    else if (!onGround) gearPos = Math.max(0, gearPos - gearRate * dt);

    /* -------- engines -------- */
    const engOut = (n: 1 | 2) =>
      this.s.fails.includes(n === 1 ? "ENG1_FAIL" : "ENG2_FAIL") ||
      this.s.secured.includes(n === 1 ? "ENG1_FIRE" : "ENG2_FIRE");
    const out1 = engOut(1);
    const out2 = engOut(2);
    let base = N1_TARGET[phase] + (vs > 800 && phase === "CRUISE" ? 6 : 0);
    if (phase === "LANDING" && onGround && ac.tas > 60) base = 72; // reverse thrust
    if (out1 !== out2 && !onGround && phase !== "DESCENT") base = Math.min(base + 9, 95);
    const spool = (cur: number, tgt: number) => cur + (tgt - cur) * Math.min(1, 0.35 * dt);
    const n1a = spool(this.s.n1[0], out1 ? (onGround ? 0 : 4.5) : base);
    const n1b = spool(this.s.n1[1], out2 ? (onGround ? 0 : 4.5) : base * 0.996 + (base > 0 ? 0.2 : 0));
    const egtOf = (n: number, fire: boolean) => (fire ? 1080 : n < 1 ? 20 : n < 6 ? 160 : 380 + n * 4.6);
    const fire1 = this.s.fails.includes("ENG1_FIRE") && !this.s.secured.includes("ENG1_FIRE");
    const fire2 = this.s.fails.includes("ENG2_FIRE") && !this.s.secured.includes("ENG2_FIRE");
    const egt: [number, number] = [
      spool(this.s.egt[0], egtOf(n1a, fire1)),
      spool(this.s.egt[1], egtOf(n1b, fire2) + 6),
    ];
    const ffOf = (n: number) => (n < 6 ? 0 : Math.round(((n / 100) ** 2.4 * 3200) / 20) * 20);

    /* -------- pressurisation / hydraulics -------- */
    const cabTarget = this.s.fails.includes("CAB_PR") && !this.s.secured.includes("CAB_PR") ? Math.min(alt, 14000) : Math.min(8000, Math.max(0, alt * 0.2));
    const cabAlt = this.s.cabAlt + (cabTarget - this.s.cabAlt) * Math.min(1, (this.s.fails.includes("CAB_PR") ? 0.03 : 0.08) * dt);
    const hydTarget = (f: FailureId, engIdx: 0 | 1 | null) =>
      this.s.fails.includes(f) ? 0 : engIdx != null && (engIdx === 0 ? n1a : n1b) < 10 && phase !== "PARKED" ? 0 : 3000;
    const hydPsi: [number, number, number] = [
      this.s.hydPsi[0] + (hydTarget("HYD_G", 0) - this.s.hydPsi[0]) * Math.min(1, 0.6 * dt),
      this.s.hydPsi[1] + (hydTarget("HYD_B", null) - this.s.hydPsi[1]) * Math.min(1, 0.6 * dt),
      this.s.hydPsi[2] + (hydTarget("HYD_Y", 1) - this.s.hydPsi[2]) * Math.min(1, 0.6 * dt),
    ];

    this.patch({
      flapLever,
      flapPos,
      gearLever,
      gearPos,
      spdbrk,
      n1: [n1a, n1b],
      egt,
      ff: [ffOf(n1a), ffOf(n1b)],
      ra: secondHalf || ra < 2600 ? Math.max(0, ra) : null,
      ias,
      mach,
      cabAlt,
      hydPsi,
    });

    /* -------- engine feedback (limits) -------- */
    const vfe = VFE[Math.ceil(flapPos - 0.05)] ?? VMO;
    const cfgLimit = Math.min(flapPos > 0.05 ? vfe - 8 : 999, gearPos > 0.02 ? VLE - 8 : 999);
    const both = out1 && out2;
    const tasFactor = both ? 0.62 : out1 || out2 ? 0.86 : 1;
    const maxAlt =
      this.s.fails.includes("CAB_PR") || both ? 10000 : out1 || out2 ? 24000 : null;
    this.engine.setLimits(cfgLimit < 900 ? cfgLimit : null, maxAlt, tasFactor);

    /* -------- random failures -------- */
    if (this.s.randomFails && (phase === "CLIMB" || phase === "CRUISE" || phase === "DESCENT")) {
      if (this.nextRandomAt === 0) this.nextRandomAt = nav.simElapsedSec + 120 + Math.random() * 180;
      if (nav.simElapsedSec >= this.nextRandomAt) {
        const pool = FAILURES.filter((f) => !this.s.fails.includes(f) && !(f.endsWith("FIRE") && this.s.fails.some((x) => x.endsWith("FIRE"))));
        const pick = pool[Math.floor(Math.random() * pool.length)];
        if (pick) this.patch({ fails: [...this.s.fails, pick] });
        this.nextRandomAt = nav.simElapsedSec + 240 + Math.random() * 300;
      }
    }

    /* -------- AP disconnect (phone takes manual control) -------- */
    const engaged = nav.phoneLink.engaged;
    if (engaged && !this.wasEngaged) {
      this.apOffUntil = Date.now() + 3000;
      this.sound("CAVALRY");
    }
    this.wasEngaged = engaged;

    /* -------- altitude alert (C-chord) -------- */
    const target = nav.apAlt ?? (phase === "CLIMB" || phase === "CRUISE" ? meta?.cruiseAltFt ?? null : null);
    if (target !== this.altAlertTarget) {
      this.altAlertTarget = target;
      this.altAlertArmed = true;
    }
    if (target != null && this.altAlertArmed && Math.abs(vs) > 400) {
      const d = Math.abs(target - alt);
      if (d < 750 && d > 250) {
        this.sound("CCHORD");
        this.altAlertArmed = false;
      }
    }

    /* -------- RA callouts -------- */
    if (secondHalf && this.lastRa != null && vs < -50) {
      for (const c of RA_CALLOUTS) {
        if (this.lastRa > c.ft && ra <= c.ft && !this.calloutsDone.has(c.ft)) {
          this.calloutsDone.add(c.ft);
          this.sound("SAY", c.say);
          if (c.ft === 10) this.wasRetard = true;
        }
      }
      if (this.wasRetard && ra < 6) {
        this.sound("SAY", "retard");
        this.wasRetard = false;
      }
    }
    if (!secondHalf) this.calloutsDone.clear();

    /* -------- touchdown & scoring -------- */
    if (phase === "LANDING" && !this.touchedDown && this.lastRa != null && this.lastRa > 2.5 && ra <= 2.5) {
      this.touchedDown = true;
      this.touchdown(prev?.aircraft.attitude.verticalSpeedFpm ?? vs);
    }
    this.lastRa = ra;

    /* overspeed penalty */
    const overspeed = !onGround && (ias > VMO + 4 || mach > MMO + 0.006 || (ias > vfe + 4 && flapPos > 0.05) || (ias > VLE + 4 && gearPos > 0.02));
    if (overspeed) this.patch({ score: this.s.score - 2 * dt });
    this.patch({ overspeed });

    this.recompute(nav, { ias, mach, ra, onGround, vfe });

    /* -------- simulated PM runs ECAM when nobody is on the remote -------- */
    if (this.s.autoCrew && !nav.phoneLink.connected) {
      this.crewTimer += dt;
      const pending = this.visibleAlerts().find((a) => a.failure && a.done.some((d) => !d));
      if (pending && this.crewTimer > 4) {
        this.crewTimer = 0;
        const idx = pending.done.findIndex((d) => !d);
        if (Date.now() - pending.since > 5000) this.ecamDo(pending.id, idx);
      } else if (!pending) {
        const mw = this.s.mwLit || this.s.mcLit;
        if (mw && this.crewTimer > 6) {
          this.crewTimer = 0;
          this.patch({ mwLit: false, mcLit: false, crc: false });
        }
      }
    }

    this.emit();
  }

  private touchdown(vs: number) {
    const v = Math.abs(Math.round(vs));
    const gearUp = this.s.gearPos < 0.95;
    let grade: string;
    let delta: number;
    if (gearUp) {
      grade = "GEAR UP";
      delta = -600;
    } else if (v <= 100) {
      grade = "BUTTER";
      delta = 250;
    } else if (v <= 200) {
      grade = "SMOOTH";
      delta = 150;
    } else if (v <= 360) {
      grade = "FIRM";
      delta = 40;
    } else if (v <= 600) {
      grade = "HARD";
      delta = -150;
    } else {
      grade = "STRUCTURAL";
      delta = -400;
    }
    if (this.s.flapLever < 3) delta -= 60;
    const score = Math.round(this.s.score + delta);
    const lines = [
      `TOUCHDOWN ${v} FPM  ${grade}`,
      `CONFIG ${FLAP_LABELS[this.s.flapLever]} · GEAR ${gearUp ? "UP" : "DN"}`,
      `FAILURES HANDLED ${this.s.secured.length}`,
      `SCORE ${score}`,
    ];
    this.patch({
      landingVs: -v,
      grade,
      score,
      report: { at: Date.now(), grade, vs: -v, score, lines },
    });
  }

  /* ------------------------------ FWC ---------------------------------- */

  visibleAlerts(): Alert[] {
    return this.s.alerts.filter((a) => !a.cleared).sort((a, b) => b.lvl - a.lvl || a.since - b.since);
  }

  private recompute(
    nav: NavState | null = this.lastNav,
    v?: { ias: number; mach: number; ra: number; onGround: boolean; vfe: number },
  ) {
    if (!nav) return;
    const want = new Map<string, Omit<Alert, "since" | "cleared" | "done">>();
    for (const f of this.s.fails) {
      if (this.s.secured.includes(f)) continue;
      const d = FAIL_DEFS[f];
      want.set(f, { id: f, lvl: d.lvl, title: d.title, actions: d.actions, page: d.page, failure: f });
    }
    const phase = nav.aircraft.phase;
    if (v) {
      if (!v.onGround && (v.ias > VMO + 4 || v.mach > MMO + 0.006)) {
        want.set("OVSPD", { id: "OVSPD", lvl: 3, title: "OVER SPEED", actions: ["VMO/MMO........350/.82", "SPD..............REDUCE"], page: null });
      } else if (!v.onGround && this.s.flapPos > 0.05 && v.ias > v.vfe + 4) {
        want.set("OVSPD", { id: "OVSPD", lvl: 3, title: "OVER SPEED", actions: [`VFE..................${v.vfe}`, "SPD..............REDUCE"], page: null });
      } else if (!v.onGround && this.s.gearPos > 0.02 && v.ias > VLE + 4) {
        want.set("OVSPD", { id: "OVSPD", lvl: 3, title: "OVER SPEED", actions: [`VLE..................${VLE}`, "SPD..............REDUCE"], page: "WHEEL" });
      }
      if ((phase === "APPROACH" || phase === "LANDING") && v.ra < 750 && !v.onGround && this.s.gearPos < 0.99) {
        want.set("GEAR", { id: "GEAR", lvl: 3, title: "L/G GEAR NOT DOWN", actions: ["L/G LEVER.............DN"], page: "WHEEL" });
        this.penalty("GEAR", 150);
      }
      if (phase === "TAKEOFF" && v.ra < 50 && nav.aircraft.tas > 40) {
        if (this.s.flapLever === 0 || this.s.flapLever === 4) {
          want.set("CFG_FLAP", { id: "CFG_FLAP", lvl: 3, title: "CONFIG FLAPS NOT IN T.O CONFIG", actions: ["FLAPS.............1 TO 3"], page: null });
          this.penalty("CFG_FLAP", 100);
        }
        if (this.s.spdbrk > 0.05) {
          want.set("CFG_SB", { id: "CFG_SB", lvl: 3, title: "CONFIG SPD BRK NOT RETRACTED", actions: ["SPEED BRAKE.....RETRACT"], page: null });
          this.penalty("CFG_SB", 100);
        }
      }
      if (!v.onGround && this.s.spdbrk > 0.05 && this.s.flapLever === 4) {
        want.set("SB_FULL", { id: "SB_FULL", lvl: 2, title: "F/CTL SPD BRK DISAGREE", actions: ["SPEED BRAKE.....RETRACT"], page: null });
      }
    }
    if (Date.now() < this.apOffUntil) {
      want.set("APOFF", { id: "APOFF", lvl: 3, title: "AUTO FLT AP OFF", actions: [], page: null });
    }

    const now = Date.now();
    const kept: Alert[] = [];
    let newWarn = false;
    let newCaut = false;
    for (const [id, w] of want) {
      const old = this.s.alerts.find((a) => a.id === id);
      if (old) kept.push({ ...old, title: w.title, actions: w.actions, done: old.done.length === w.actions.length ? old.done : w.actions.map(() => false) });
      else {
        kept.push({ ...w, since: now, cleared: false, done: w.actions.map(() => false) });
        if (w.lvl === 3) newWarn = true;
        else newCaut = true;
      }
    }
    let { mwLit, mcLit, crc } = this.s;
    if (newWarn) {
      mwLit = true;
      if (!want.has("APOFF") || want.size > 1) crc = true;
    }
    if (newCaut) {
      mcLit = true;
      this.sound("CHIME");
    }
    if (!kept.some((a) => a.lvl === 3 && !a.cleared)) {
      mwLit = false;
      crc = false;
    }
    if (!kept.some((a) => a.lvl === 2 && !a.cleared)) mcLit = false;
    // AP OFF alone: cavalry charge only, no CRC
    if (kept.length === 1 && kept[0].id === "APOFF") crc = false;

    const vis = kept.filter((a) => !a.cleared).sort((a, b) => b.lvl - a.lvl || a.since - b.since);
    const sdPage = this.s.sdManual ?? vis.find((a) => a.page)?.page ?? autoPage(phase, this.s.gearPos);
    this.patch({ alerts: kept, mwLit, mcLit, crc, sdPage });
  }

  private penalty(key: string, pts: number) {
    if (this.penalized.has(key)) return;
    this.penalized.add(key);
    this.patch({ score: this.s.score - pts });
  }

  telemetry(): SysTelemetry {
    const s = this.s;
    const ecam: EcamItem[] = this.visibleAlerts()
      .slice(0, 4)
      .map((a) => ({ id: a.id, lvl: a.lvl, title: a.title, actions: a.actions.map((t, i) => ({ t, done: a.done[i] })) }));
    return {
      flaps: s.flapLever,
      flapsTxt: flapText(s.flapLever, s.flapPos, this.lastNav?.aircraft.phase),
      gear: s.gearLever,
      gearPos: Math.round(s.gearPos * 100) / 100,
      spdbrk: s.spdbrk,
      autoCrew: s.autoCrew,
      mw: s.mwLit,
      mc: s.mcLit,
      ecam,
      status: s.status,
      fails: s.fails,
      random: s.randomFails,
      page: s.sdPage,
      ra: s.ra == null ? null : Math.round(s.ra),
      n1: [Math.round(s.n1[0] * 10) / 10, Math.round(s.n1[1] * 10) / 10],
      score: Math.round(s.score),
      grade: s.grade,
      landingVs: s.landingVs,
      audio: s.audio.unlocked,
      muted: s.audio.muted,
      volume: s.audio.volume,
    };
  }
}

export function flapText(lever: number, pos: number, phase?: FlightPhase): string {
  const tkof = phase === "PARKED" || phase === "TAXI" || phase === "TAKEOFF" || phase === "CLIMB";
  if (lever === 1 && pos > 0.5 && tkof) return "1+F";
  return FLAP_LABELS[lever];
}

function autoPage(phase: FlightPhase, gearPos: number): SdPage {
  if (phase === "PARKED" || phase === "TAXI") return "WHEEL";
  if (phase === "TAKEOFF") return "ENG";
  if ((phase === "APPROACH" || phase === "LANDING") && gearPos > 0.5) return "WHEEL";
  return "CRUISE";
}
