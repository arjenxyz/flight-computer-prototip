/**
 * ArjenHub ⇄ Flight monitor link protocol (v3).
 *
 * Transport: Supabase Realtime Broadcast, channel `fcc:<PAIR_CODE>`.
 *   phone → monitor : event "cmd"  (FccCommand)       — discrete commands
 *   phone → monitor : event "ctl"  (PhoneControlData) — gyro stick, ~15 Hz
 *   monitor → phone : event "tlm"  (Telemetry)        — ~4 Hz
 * Presence key = role ("monitor" | "remote").
 *
 * Keep this file identical to ArjenHub's src/modules/flight/protocol.ts.
 */

export const PROTOCOL_VERSION = 3;

export type SmoothingLevel = "low" | "medium" | "high";
export type DisplayModeId = "ROSE_NAV" | "ARC" | "PLAN";

export interface PhoneControlData {
  pitch_target: number;
  roll_target: number;
  heading_target?: number | null;
  timestamp: number;
  smoothing: SmoothingLevel;
  sensitivity: number;
  hdg_hold: boolean;
}

export type FccCommand =
  | { t: "LOAD_ROUTE"; dep: string; arr: string }
  | { t: "SET_MODE"; mode: DisplayModeId }
  | { t: "SET_RANGE"; rangeNm: number }
  | { t: "PAUSE"; paused: boolean }
  | { t: "RESET" }
  | { t: "SIM_RATE"; rate: number }
  /** null value = managed (FMS) */
  | { t: "FCU_HDG"; hdg: number | null }
  | { t: "FCU_SPD"; spd: number | null }
  | { t: "FCU_ALT"; alt: number | null }
  | { t: "ENGAGE_FLY"; enabled: boolean }
  | { t: "DIM"; level: number }
  | { t: "PING" }
  /* v3: aircraft systems */
  | { t: "FLAPS"; pos: number }
  | { t: "GEAR"; down: boolean }
  | { t: "SPDBRK"; pos: number }
  | { t: "AUTO_CREW"; enabled: boolean }
  | { t: "MASTER"; which: "WARN" | "CAUT" }
  | { t: "ECP"; key: EcpKey }
  | { t: "ECAM_DO"; id: string; idx: number }
  | { t: "FAIL"; id: FailureId; active: boolean }
  | { t: "FAIL_RANDOM"; enabled: boolean }
  | { t: "FAIL_CLEAR" }
  | { t: "AUDIO"; volume?: number; muted?: boolean }
  /** Play one aural alert on the monitor (training / test). */
  | { t: "SOUND_TEST"; id: SoundId };

export const FAILURES = [
  "ENG1_FIRE",
  "ENG2_FIRE",
  "ENG1_FAIL",
  "ENG2_FAIL",
  "HYD_G",
  "HYD_B",
  "HYD_Y",
  "GEN1",
  "GEN2",
  "CAB_PR",
  "BLEED1",
  /* training scenarios (end by themselves) */
  "WINDSHEAR",
  "TERRAIN",
  "TCAS",
  "STALL",
] as const;
export type FailureId = (typeof FAILURES)[number];

/**
 * Aural alerts the monitor can play. Each has a synthesised default; a user
 * audio file named after the id (e.g. WINDSHEAR.mp3) replaces it on the monitor.
 */
export const SOUND_IDS = [
  /* tones */
  "CRC",
  "CHIME",
  "CCHORD",
  "CAVALRY",
  "CRICKET",
  "CLICK",
  /* voice: warnings */
  "WINDSHEAR",
  "PULL_UP",
  "TERRAIN",
  "SINK_RATE",
  "DONT_SINK",
  "TOO_LOW_GEAR",
  "TOO_LOW_FLAPS",
  "TOO_LOW_TERRAIN",
  "STALL",
  "SPEED",
  "TRAFFIC",
  "CLIMB",
  "DESCEND",
  "CLEAR_OF_CONFLICT",
  /* voice: radio altimeter callouts */
  "RA_2500",
  "RA_1000",
  "RA_500",
  "RA_400",
  "RA_300",
  "RA_200",
  "RA_100",
  "RA_50",
  "RA_40",
  "RA_30",
  "RA_20",
  "RA_10",
  "HUNDRED_ABOVE",
  "MINIMUM",
  "RETARD",
] as const;
export type SoundId = (typeof SOUND_IDS)[number];

export const SD_PAGES = ["ENG", "BLEED", "PRESS", "ELEC", "HYD", "WHEEL", "CRUISE", "STS"] as const;
export type SdPage = (typeof SD_PAGES)[number];
export type EcpKey = SdPage | "CLR" | "RCL" | "ALL";

/** Flap lever position labels (index = lever 0..4). */
export const FLAP_LABELS = ["0", "1", "2", "3", "FULL"] as const;

export interface EcamItem {
  id: string;
  /** 3 = warning (red), 2 = caution (amber) */
  lvl: number;
  title: string;
  actions: { t: string; done: boolean }[];
}

export interface SysTelemetry {
  flaps: number;
  flapsTxt: string;
  gear: boolean;
  gearPos: number;
  spdbrk: number;
  autoCrew: boolean;
  mw: boolean;
  mc: boolean;
  ecam: EcamItem[];
  status: string[];
  fails: FailureId[];
  random: boolean;
  page: SdPage;
  ra: number | null;
  n1: [number, number];
  score: number;
  grade: string | null;
  landingVs: number | null;
  audio: boolean;
  muted: boolean;
  volume: number;
  /** ids that have a user audio file loaded on the monitor */
  custom?: SoundId[];
}

export interface Telemetry {
  v: number;
  ts: number;
  alt: number;
  vs: number;
  ias: number;
  gs: number;
  tas: number;
  mach: number;
  hdg: number;
  trk: number;
  pitch: number;
  roll: number;
  phase: string;
  lat: number;
  lon: number;
  toWpt: string | null;
  toDist: number | null;
  toEteSec: number | null;
  windDir: number;
  windSpd: number;
  mode: DisplayModeId;
  rangeNm: number;
  paused: boolean;
  simRate: number;
  fcu: { hdg: number | null; spd: number | null; alt: number | null };
  fly: boolean;
  route: { dep: string; arr: string; distNm: number; source: string; wpts: number; active: number } | null;
  routeLoading: boolean;
  routeError: string | null;
  /** v3+ */
  sys?: SysTelemetry;
}

export type Role = "monitor" | "remote";

export const PAIR_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function channelName(code: string): string {
  return `fcc:${code.toUpperCase()}`;
}

export function isValidCode(code: string): boolean {
  return /^[A-HJ-NP-Z2-9]{6}$/.test(code.toUpperCase());
}
