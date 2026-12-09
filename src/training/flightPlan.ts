/**
 * Training flight planner: turns a loaded route into a simple, realistic plan a
 * beginner can follow — cruise level (with the semicircular rule), initial climb
 * (SID) altitude, optional step climb, top of descent, STAR / approach altitudes
 * and the A320 speed schedule. Numbers are rules of thumb, not airline data.
 */
import type { LoadedRoutePayload } from "../types/navigation";
import { bearingDeg, distanceNm } from "../simulation/navMath";

export type Segment = "SID" | "ENR" | "STAR";

export interface PlanFix {
  ident: string;
  segment: Segment;
  /** distance from departure along the route, nm */
  cumNm: number;
  /** planned altitude over the fix, ft */
  alt: number;
  /** planned speed (kt IAS, or Mach when mach is set) */
  spd: number;
  mach: number | null;
}

export interface TrainingPlan {
  dep: string;
  arr: string;
  depName: string;
  arrName: string;
  depElev: number;
  arrElev: number;
  totalNm: number;
  /** great-circle course departure → arrival */
  courseDeg: number;
  eastbound: boolean;
  /** final cruise level, ft */
  cruiseFt: number;
  /** first cruise level when a step climb is planned (else = cruiseFt) */
  initialCruiseFt: number;
  /** distance flown where the step climb starts, nm (null = none) */
  stepAtNm: number | null;
  /** first ATC clearance / end of SID, ft */
  sidAltFt: number;
  /** flaps up (acceleration) height above the runway, ft */
  accelAglFt: number;
  /** distance to destination where descent starts, nm */
  todNm: number;
  /** first descent clearance, ft */
  descentClrFt: number;
  /** approach (initial approach) altitude, ft */
  appAltFt: number;
  v1: number;
  vr: number;
  v2: number;
  vapp: number;
  climbSpd: number;
  climbMach: number;
  cruiseMach: number;
  descentSpd: number;
  fixes: PlanFix[];
  /** cruise level the route source suggested (for comparison) */
  sourceCruiseFt: number;
  estMinutes: number;
}

const CLIMB_FT_PER_NM = 350;
const DESC_FT_PER_NM = 300;

const round100Up = (v: number) => Math.ceil(v / 100) * 100;
const round1000Up = (v: number) => Math.ceil(v / 1000) * 1000;

/** RVSM semicircular rule: eastbound odd (FL330, 350, 370), westbound even. */
export function semicircularLevel(maxFt: number, eastbound: boolean): number {
  // Simplified for training: odd thousands eastbound, even westbound
  // (above FL290 this matches RVSM: FL330/350/370 east, FL340/360 west).
  const fl = Math.floor(maxFt / 1000);
  const odd = fl % 2 === 1;
  const best = eastbound === odd ? fl : fl - 1;
  return Math.max(5, best) * 1000;
}

export function buildTrainingPlan(route: LoadedRoutePayload): TrainingPlan {
  const depElev = route.from.elevationFt;
  const arrElev = route.to.elevationFt;
  const totalNm = Math.max(route.distanceNm, 10);
  const course = bearingDeg(route.from, route.to);
  const eastbound = course >= 0 && course < 180;

  // Climb + descent should use at most ~70 % of the trip; A320 ceiling FL390 → use ≤ FL370.
  const climbAndDescPerFt = 1 / CLIMB_FT_PER_NM + 1 / DESC_FT_PER_NM;
  const maxByDistance = (totalNm * 0.7) / climbAndDescPerFt + Math.min(depElev, arrElev);
  const cruiseFt = Math.max(9000, semicircularLevel(Math.min(37000, maxByDistance), eastbound));

  // Long flight: start 2000 ft lower (heavy with fuel), step up near 40 % of the trip.
  const step = totalNm > 900 && cruiseFt >= 33000;
  const initialCruiseFt = step ? cruiseFt - 2000 : cruiseFt;
  const stepAtNm = step ? Math.round(totalNm * 0.4) : null;

  const sidAltFt = Math.min(initialCruiseFt, Math.max(5000, round1000Up(depElev + 4000)));
  const appAltFt = round100Up(arrElev + 3000);
  const descentClrFt = cruiseFt > 12000 ? Math.max(10000, round1000Up(arrElev + 6000)) : appAltFt;
  const todNm = Math.round((cruiseFt - arrElev) / DESC_FT_PER_NM + 1);

  // Waypoints with cumulative distance, scaled to the distance the simulator uses.
  const pts = [
    { ident: route.from.icao, position: { lat: route.from.lat, lon: route.from.lon } },
    ...route.waypoints,
  ];
  let acc = 0;
  const raw: { ident: string; cum: number }[] = [];
  for (let i = 0; i < pts.length; i++) {
    if (i > 0) acc += distanceNm(pts[i - 1].position, pts[i].position);
    raw.push({ ident: pts[i].ident, cum: acc });
  }
  const scale = acc > 1 ? totalNm / acc : 1;

  const climbSpd = 250;
  const climbMach = 0.76;
  const cruiseMach = 0.78;
  const descentSpd = 280;

  const fixes: PlanFix[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    const cum = r.cum * scale;
    if (cum < 0.5 && r.ident === route.from.icao && seen.has(r.ident)) continue;
    seen.add(r.ident);
    const remaining = totalNm - cum;
    const climbAlt = depElev + cum * CLIMB_FT_PER_NM;
    const descAlt = arrElev + Math.max(0, remaining - 0.7) * DESC_FT_PER_NM;
    const levelNow = stepAtNm != null && cum >= stepAtNm ? cruiseFt : initialCruiseFt;
    const alt = Math.round(Math.max(Math.min(depElev, arrElev), Math.min(levelNow, climbAlt, descAlt)) / 100) * 100;
    const segment: Segment =
      cum <= 30 && alt < cruiseFt - 500 ? "SID" : remaining <= Math.max(40, todNm * 0.45) ? "STAR" : "ENR";
    let spd = 250;
    let mach: number | null = null;
    if (cum < 1 || remaining < 1) spd = 0;
    else if (remaining < 12) spd = remaining < 6 ? 140 : 180;
    else if (alt <= 10000) spd = 250;
    else if (alt >= 28000) mach = remaining < todNm ? null : cruiseMach;
    else spd = remaining < todNm ? descentSpd : 290;
    if (mach == null && spd === 250 && alt > 10000) spd = 290;
    fixes.push({ ident: r.ident, segment, cumNm: Math.round(cum), alt, spd, mach });
  }

  // Rough block time: climb/descent ~ 300 kt GS, cruise ~ 450 kt.
  const climbNm = (initialCruiseFt - depElev) / CLIMB_FT_PER_NM;
  const cruiseNm = Math.max(0, totalNm - climbNm - todNm);
  const estMinutes = Math.round(((climbNm + todNm) / 300) * 60 + (cruiseNm / 450) * 60 + 8);

  return {
    dep: route.from.icao,
    arr: route.to.icao,
    depName: route.from.name,
    arrName: route.to.name,
    depElev,
    arrElev,
    totalNm: Math.round(totalNm),
    courseDeg: Math.round(course),
    eastbound,
    cruiseFt,
    initialCruiseFt,
    stepAtNm,
    sidAltFt,
    accelAglFt: 1500,
    todNm,
    descentClrFt,
    appAltFt,
    v1: 140,
    vr: 145,
    v2: 150,
    vapp: 137,
    climbSpd,
    climbMach,
    cruiseMach,
    descentSpd,
    fixes,
    sourceCruiseFt: route.cruiseAltFt,
    estMinutes,
  };
}

export function fmtAlt(ft: number): string {
  return ft >= 10000 ? `FL${Math.round(ft / 100)}` : `${Math.round(ft).toLocaleString("en-US")} ft`;
}
