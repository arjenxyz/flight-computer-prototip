import type { ReactElement } from "react";
import { useNav } from "../store/navState";
import { bearingDeg, distanceNm } from "../simulation/navMath";
import type { LatLon } from "../types/navigation";
import { C, FONT } from "./colors";

function norm(h: number) {
  return ((h % 360) + 360) % 360;
}

function utcPlus(sec: number) {
  const d = new Date(Date.now() + sec * 1000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

/** Airbus-style Navigation Display (ROSE NAV / ARC / PLAN). */
export function ND() {
  const { state } = useNav();
  const ac = state.aircraft;
  const mode = state.displayMode;
  const range = state.rangeNm;
  const plan = state.flightPlan;
  const active = plan.activeIndex;

  // geometry per mode
  const arc = mode === "ARC";
  const planMode = mode === "PLAN";
  const cx = 500;
  const cy = arc ? 860 : 530;
  const R = arc ? 690 : 360; // pixel radius of `range` (ARC) / range/2 ring (ROSE: outer = range/2)
  const outerNm = arc ? range : range / 2;
  const pxPerNm = R / outerNm;
  const up = planMode ? 0 : ac.heading;

  // PLAN centre = active waypoint (or aircraft)
  const centre: LatLon = planMode
    ? (plan.waypoints[Math.min(active, plan.waypoints.length - 1)]?.position ?? ac.position)
    : ac.position;

  const project = (p: LatLon) => {
    const d = distanceNm(centre, p);
    const b = bearingDeg(centre, p);
    const a = ((b - up) * Math.PI) / 180;
    return { x: cx + Math.sin(a) * d * pxPerNm, y: cy - Math.cos(a) * d * pxPerNm, d };
  };

  // compass
  const compass: ReactElement[] = [];
  if (!planMode) {
    for (let h = 0; h < 360; h += 5) {
      const rel = ((h - up) * Math.PI) / 180;
      const relDeg = ((h - up + 540) % 360) - 180;
      if (arc && Math.abs(relDeg) > 52) continue;
      const len = h % 10 === 0 ? 26 : 14;
      const x1 = cx + Math.sin(rel) * R;
      const y1 = cy - Math.cos(rel) * R;
      const x2 = cx + Math.sin(rel) * (R - len);
      const y2 = cy - Math.cos(rel) * (R - len);
      compass.push(<line key={`t${h}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={C.white} strokeWidth={3} />);
      if (h % 10 === 0) {
        const tx = cx + Math.sin(rel) * (R - 52);
        const ty = cy - Math.cos(rel) * (R - 52);
        compass.push(
          <text
            key={`l${h}`}
            x={tx}
            y={ty + 10}
            fill={C.white}
            fontSize={h % 30 === 0 ? 34 : 26}
            textAnchor="middle"
            transform={`rotate(${relDeg} ${tx} ${ty})`}
          >
            {h / 10}
          </text>,
        );
      }
    }
  }

  // route
  const pts = plan.waypoints.map((w) => ({ w, ...project(w.position) }));
  const segs: ReactElement[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    if (i + 1 < active) continue;
    const a = i + 1 === active ? project(ac.position) : pts[i];
    const b = pts[i + 1];
    segs.push(
      <line
        key={`s${i}`}
        x1={a.x}
        y1={a.y}
        x2={b.x}
        y2={b.y}
        stroke={i + 1 === active ? C.white : C.green}
        strokeWidth={4}
      />,
    );
  }
  const wpts = pts.map((p, i) => {
    if (i < active) return null;
    const isTo = i === active;
    const isApt = i === 0 || i === pts.length - 1;
    const col = isTo ? C.white : C.green;
    return (
      <g key={`w${i}`}>
        {isApt ? (
          <g stroke={C.white} strokeWidth={3}>
            <line x1={p.x - 14} y1={p.y} x2={p.x + 14} y2={p.y} />
            <line x1={p.x} y1={p.y - 14} x2={p.x} y2={p.y + 14} />
            <line x1={p.x - 10} y1={p.y - 10} x2={p.x + 10} y2={p.y + 10} />
            <line x1={p.x - 10} y1={p.y + 10} x2={p.x + 10} y2={p.y - 10} />
          </g>
        ) : (
          <path d={`M ${p.x} ${p.y - 11} l 11 11 l -11 11 l -11 -11 z`} fill="none" stroke={col} strokeWidth={3} />
        )}
        <text x={p.x + 18} y={p.y + 30} fill={isApt ? C.white : col} fontSize={28}>
          {p.w.ident}
        </text>
      </g>
    );
  });

  // trail
  const trail = state.trail.map((t) => project(t));
  const trailPath = trail.length > 1 ? `M ${trail.map((t) => `${t.x} ${t.y}`).join(" L ")}` : "";

  const to = state.toWaypoint;
  const wind = ac.wind;
  const relWind = ((wind.direction + 180 - ac.heading) * 1 + 360) % 360;
  const trkRel = ((ac.track - ac.heading + 540) % 360) - 180;
  const selHdgRel = state.hdgHold && state.hdgHoldTarget != null ? ((state.hdgHoldTarget - ac.heading + 540) % 360) - 180 : null;
  const acPos = project(ac.position);

  const modeLabel = mode === "ROSE_NAV" ? "NAV" : mode === "ARC" ? "ARC" : "PLAN";
  const ringR = R / 2;

  return (
    <svg viewBox="0 0 1000 1000" className="du-svg" fontFamily={FONT}>
      <defs>
        <clipPath id="ndClip">
          {arc ? (
            <path d={`M 0 140 H 1000 V 1000 H 0 Z`} />
          ) : (
            <circle cx={cx} cy={cy} r={R} />
          )}
        </clipPath>
      </defs>
      <rect width={1000} height={1000} fill={C.bg} />

      {/* range rings */}
      {planMode ? (
        <g fill="none" stroke={C.white} strokeWidth={3}>
          <circle cx={cx} cy={cy} r={R} />
          <circle cx={cx} cy={cy} r={ringR} strokeDasharray="14 14" />
          {["N", "E", "S", "W"].map((l, i) => {
            const a = (i * Math.PI) / 2;
            return (
              <text key={l} x={cx + Math.sin(a) * (R + 34)} y={cy - Math.cos(a) * (R + 34) + 12} fill={C.white} stroke="none" fontSize={34} textAnchor="middle">
                {l}
              </text>
            );
          })}
        </g>
      ) : arc ? (
        <g fill="none" stroke={C.white} strokeWidth={3}>
          <path d={`M ${cx - Math.sin(0.91) * R} ${cy - Math.cos(0.91) * R} A ${R} ${R} 0 0 1 ${cx + Math.sin(0.91) * R} ${cy - Math.cos(0.91) * R}`} />
          {[0.25, 0.5, 0.75].map((f) => (
            <path key={f} d={`M ${cx - Math.sin(0.91) * R * f} ${cy - Math.cos(0.91) * R * f} A ${R * f} ${R * f} 0 0 1 ${cx + Math.sin(0.91) * R * f} ${cy - Math.cos(0.91) * R * f}`} strokeDasharray="14 14" stroke={C.white} opacity={0.8} />
          ))}
        </g>
      ) : (
        <g fill="none" stroke={C.white} strokeWidth={3}>
          <circle cx={cx} cy={cy} r={R} />
          <circle cx={cx} cy={cy} r={ringR} strokeDasharray="14 14" />
        </g>
      )}

      {/* range labels */}
      {!planMode && (
        <g fill={C.cyan} fontSize={26}>
          {arc ? (
            <>
              <text x={cx - Math.sin(0.91) * R * 0.5 - 20} y={cy - Math.cos(0.91) * R * 0.5}>{range / 2}</text>
              <text x={cx - Math.sin(0.91) * R * 0.75 - 20} y={cy - Math.cos(0.91) * R * 0.75}>{(range * 3) / 4}</text>
            </>
          ) : (
            <text x={cx - ringR * 0.72 - 30} y={cy + ringR * 0.72 + 30}>{range / 4}</text>
          )}
        </g>
      )}
      {planMode && (
        <text x={cx - ringR * 0.72 - 30} y={cy + ringR * 0.72 + 30} fill={C.cyan} fontSize={26}>{range / 4}</text>
      )}

      <g clipPath="url(#ndClip)">
        {trailPath && <path d={trailPath} fill="none" stroke={C.white} strokeWidth={2} strokeDasharray="4 8" opacity={0.5} />}
        {segs}
        {wpts}
        {!planMode && (
          <line x1={cx} y1={cy} x2={cx + Math.sin((trkRel * Math.PI) / 180) * R} y2={cy - Math.cos((trkRel * Math.PI) / 180) * R} stroke={C.green} strokeWidth={3} strokeDasharray="16 12" />
        )}
      </g>

      {compass}

      {/* lubber line + selected heading + track diamond */}
      {!planMode && (
        <>
          <path d={`M ${cx} ${cy - R - 2} v -38`} stroke={C.yellow} strokeWidth={6} />
          {selHdgRel != null && (
            <g transform={`rotate(${selHdgRel} ${cx} ${cy})`}>
              <path d={`M ${cx} ${cy - R} l -14 -26 h 28 z`} fill="none" stroke={C.cyan} strokeWidth={4} />
            </g>
          )}
          <g transform={`rotate(${trkRel} ${cx} ${cy})`}>
            <path d={`M ${cx} ${cy - R + 4} l 10 16 l -10 16 l -10 -16 z`} fill="none" stroke={C.green} strokeWidth={3} />
          </g>
        </>
      )}

      {/* own aircraft */}
      {planMode ? (
        acPos.d < outerNm * 1.05 && (
          <g transform={`translate(${acPos.x} ${acPos.y}) rotate(${ac.heading})`}>
            <path d="M 0 -26 V 34 M -30 -2 H 30 M -12 26 H 12" stroke={C.yellow} strokeWidth={6} fill="none" />
          </g>
        )
      ) : (
        <g transform={`translate(${cx} ${cy})`}>
          <path d="M 0 -34 V 44 M -42 -6 H 42 M -16 32 H 16" stroke={C.yellow} strokeWidth={7} fill="none" />
        </g>
      )}

      {/* top-left GS / TAS / wind */}
      <g fontSize={30}>
        <text x={18} y={40} fill={C.white}>
          GS<tspan fill={C.green} fontSize={36}> {Math.round(ac.groundSpeed)}</tspan>
          <tspan dx={16}>TAS</tspan>
          <tspan fill={C.green} fontSize={36}> {Math.round(ac.tas)}</tspan>
        </text>
        <text x={18} y={80} fill={C.green}>
          {String(Math.round(wind.direction)).padStart(3, "0")}°/{Math.round(wind.speed)}
        </text>
        {!planMode && (
          <g transform={`translate(44 125) rotate(${relWind})`}>
            <path d="M 0 -24 V 24 M -9 12 L 0 24 L 9 12" stroke={C.green} strokeWidth={4} fill="none" />
          </g>
        )}
      </g>

      {/* top-right TO waypoint */}
      {to && (
        <g fontSize={30} textAnchor="end">
          <text x={982} y={40} fill={C.white}>
            {to.ident}
            <tspan fill={C.green} dx={22}>{String(Math.round(norm(to.bearing))).padStart(3, "0")}°</tspan>
          </text>
          <text x={982} y={80} fill={C.green}>
            {to.distanceNm < 100 ? to.distanceNm.toFixed(1) : Math.round(to.distanceNm)}
            <tspan fill={C.cyan} fontSize={24}> NM</tspan>
          </text>
          <text x={982} y={120} fill={C.green}>
            {Number.isFinite(to.eteSeconds) ? utcPlus(to.eteSeconds) : "--:--"}
          </text>
        </g>
      )}

      {/* bottom mode / messages */}
      <g fontSize={28}>
        <text x={18} y={980} fill={C.green}>{modeLabel}</text>
        <text x={110} y={980} fill={C.cyan}>{range}</text>
        {state.routeMeta && (
          <text x={982} y={980} fill={C.white} textAnchor="end">
            {state.routeMeta.from.icao}
            <tspan fill={C.grey}>–</tspan>
            {state.routeMeta.to.icao}
          </text>
        )}
        {state.routeLoad.loading && (
          <text x={cx} y={940} fill={C.white} textAnchor="middle">LOADING FLT PLN…</text>
        )}
        {state.routeLoad.error && (
          <text x={cx} y={940} fill={C.amber} textAnchor="middle">{state.routeLoad.error}</text>
        )}
      </g>
    </svg>
  );
}
