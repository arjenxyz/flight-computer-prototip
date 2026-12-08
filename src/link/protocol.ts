/**
 * ArjenHub ⇄ Flight monitor link protocol (v2).
 *
 * Transport: Supabase Realtime Broadcast, channel `fcc:<PAIR_CODE>`.
 *   phone → monitor : event "cmd"  (FccCommand)       — discrete commands
 *   phone → monitor : event "ctl"  (PhoneControlData) — gyro stick, ~15 Hz
 *   monitor → phone : event "tlm"  (Telemetry)        — ~4 Hz
 * Presence key = role ("monitor" | "remote").
 *
 * Keep this file identical to ArjenHub's src/modules/flight/protocol.ts.
 */

export const PROTOCOL_VERSION = 2;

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
  | { t: "PING" };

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
}

export type Role = "monitor" | "remote";

export const PAIR_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function channelName(code: string): string {
  return `fcc:${code.toUpperCase()}`;
}

export function isValidCode(code: string): boolean {
  return /^[A-HJ-NP-Z2-9]{6}$/.test(code.toUpperCase());
}
