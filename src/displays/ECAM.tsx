import { useEffect, useRef, useState } from "react";
import { useNav } from "../store/navState";
import { satC } from "../lib/air";
import type { FlightPhase } from "../types/navigation";
import { C, FONT } from "./colors";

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

/** Smoothly follow a target (engine spool lag). */
function useSpool(target: number, rate = 0.6) {
  const [v, setV] = useState(target);
  const tRef = useRef(target);
  tRef.current = target;
  useEffect(() => {
    const id = setInterval(() => {
      setV((cur) => cur + (tRef.current - cur) * Math.min(1, rate * 0.1));
    }, 100);
    return () => clearInterval(id);
  }, [rate]);
  return v;
}

function Dial({ x, y, value, max, label, decimals, red }: { x: number; y: number; value: number; max: number; label?: string; decimals: number; red: number }) {
  const r = 92;
  const start = -210; // deg (0 = up)
  const sweep = 210;
  const ang = (start + (Math.max(0, Math.min(max, value)) / max) * sweep) * (Math.PI / 180);
  const toXY = (deg: number, rr: number) => [x + Math.sin((deg * Math.PI) / 180) * rr, y - Math.cos((deg * Math.PI) / 180) * rr];
  const [sx, sy] = toXY(start, r);
  const [ex, ey] = toXY(start + sweep, r);
  const redDeg = start + (red / max) * sweep;
  const [rx, ry] = toXY(redDeg, r);
  const ticks = [0, 0.2, 0.4, 0.6, 0.8, 1].map((f) => {
    const d = start + f * sweep;
    const [a, b] = toXY(d, r);
    const [c, e] = toXY(d, r - 16);
    return <line key={f} x1={a} y1={b} x2={c} y2={e} stroke={C.white} strokeWidth={3} />;
  });
  return (
    <g>
      <path d={`M ${sx} ${sy} A ${r} ${r} 0 1 1 ${rx} ${ry}`} fill="none" stroke={C.white} strokeWidth={3} />
      <path d={`M ${rx} ${ry} A ${r} ${r} 0 0 1 ${ex} ${ey}`} fill="none" stroke={C.red} strokeWidth={6} />
      {ticks}
      <line x1={x} y1={y} x2={x + Math.sin(ang) * (r - 6)} y2={y - Math.cos(ang) * (r - 6)} stroke={C.green} strokeWidth={6} />
      <rect x={x - 6} y={y + 14} width={108} height={50} fill="#000" stroke={C.grey} strokeWidth={2} />
      <text x={x + 96} y={y + 52} fill={C.green} fontSize={38} textAnchor="end">
        {value.toFixed(decimals)}
      </text>
      {label && (
        <text x={x} y={y - r - 12} fill={C.white} fontSize={22} textAnchor="middle">
          {label}
        </text>
      )}
    </g>
  );
}

/** Upper ECAM: Engine / Warning display */
export function EWD() {
  const { state } = useNav();
  const ac = state.aircraft;
  const phase = ac.phase;
  const n1 = useSpool(N1_TARGET[phase] + (ac.attitude.verticalSpeedFpm > 800 && phase === "CRUISE" ? 6 : 0));
  const n1b = n1 * 0.996 + 0.2;
  const egt = n1 < 1 ? 20 : 380 + n1 * 4.6;
  const n2 = n1 < 1 ? 0 : 58 + n1 * 0.4;
  const ff = n1 < 1 ? 0 : Math.round((n1 / 100) ** 2.4 * 3200 / 20) * 20;
  const fob = Math.max(0, 14600 - state.simElapsedSec * 1.1);
  const flaps = phase === "TAKEOFF" || phase === "PARKED" || phase === "TAXI" ? "1+F" : phase === "APPROACH" ? "3" : phase === "LANDING" ? "FULL" : "";
  const thrMode = phase === "TAKEOFF" ? "TOGA" : phase === "CLIMB" ? "CL" : phase === "PARKED" ? "" : "CL";
  const thrLim = phase === "TAKEOFF" ? 93.6 : 89.4;

  const memo: { t: string; c: string }[] = [];
  if (phase === "PARKED" || phase === "TAXI" || phase === "TAKEOFF") {
    memo.push({ t: "T.O MEMO", c: C.white });
    memo.push({ t: "AUTO BRK MAX", c: C.green });
    memo.push({ t: "SIGNS ON", c: C.green });
  } else if (phase === "APPROACH" || phase === "LANDING") {
    memo.push({ t: "LDG MEMO", c: C.white });
    memo.push({ t: "LDG GEAR DN", c: C.green });
    memo.push({ t: "FLAPS FULL", c: phase === "LANDING" ? C.green : C.cyan });
  }
  if (!state.simRunning) memo.push({ t: "SIM FREEZE", c: C.amber });
  if (state.phoneLink.engaged) memo.push({ t: "MAN PITCH TRIM", c: C.green });
  if (state.hdgHold) memo.push({ t: "HDG SEL", c: C.cyan });
  if (state.routeLoad.error) memo.push({ t: `FMS ${state.routeLoad.error}`, c: C.amber });

  return (
    <svg viewBox="0 0 1000 760" className="du-svg" fontFamily={FONT}>
      <rect width={1000} height={760} fill={C.bg} />
      <text x={500} y={44} fill={C.cyan} fontSize={30} textAnchor="middle">
        {thrMode} <tspan fill={C.green}>{thrLim.toFixed(1)}</tspan>%
      </text>
      <Dial x={260} y={190} value={n1} max={110} decimals={1} red={104} />
      <Dial x={640} y={190} value={n1b} max={110} decimals={1} red={104} />
      <text x={450} y={200} fill={C.white} fontSize={30} textAnchor="middle">N1</text>
      <text x={450} y={232} fill={C.cyan} fontSize={22} textAnchor="middle">%</text>
      <Dial x={260} y={420} value={egt} max={1100} decimals={0} red={1060} />
      <Dial x={640} y={420} value={egt + 6} max={1100} decimals={0} red={1060} />
      <text x={450} y={430} fill={C.white} fontSize={30} textAnchor="middle">EGT</text>
      <text x={450} y={462} fill={C.cyan} fontSize={22} textAnchor="middle">°C</text>
      <g fontSize={34}>
        <text x={330} y={560} fill={C.green} textAnchor="end">{n2.toFixed(1)}</text>
        <text x={450} y={560} fill={C.white} textAnchor="middle">N2</text>
        <text x={710} y={560} fill={C.green} textAnchor="end">{(n2 * 1.002).toFixed(1)}</text>
        <text x={330} y={604} fill={C.green} textAnchor="end">{ff}</text>
        <text x={450} y={604} fill={C.white} textAnchor="middle">FF</text>
        <text x={710} y={604} fill={C.green} textAnchor="end">{ff}</text>
      </g>
      <text x={790} y={560} fill={C.white} fontSize={28}>FOB:</text>
      <text x={990} y={560} fill={C.green} fontSize={34} textAnchor="end">{Math.round(fob / 10) * 10}</text>
      <text x={990} y={592} fill={C.cyan} fontSize={22} textAnchor="end">KG</text>
      <text x={790} y={460} fill={C.white} fontSize={28}>FLAP</text>
      <text x={900} y={500} fill={C.green} fontSize={34} textAnchor="middle">{flaps}</text>
      <line x1={20} y1={630} x2={980} y2={630} stroke={C.white} strokeWidth={3} />
      <line x1={600} y1={640} x2={600} y2={750} stroke={C.white} strokeWidth={3} />
      <g fontSize={28}>
        {memo.slice(0, 6).map((m, i) => (
          <text key={m.t} x={i < 3 ? 40 : 630} y={672 + (i % 3) * 34} fill={m.c}>
            {m.t}
          </text>
        ))}
      </g>
    </svg>
  );
}

/** Lower ECAM: System display (CRUISE page) + permanent data */
export function SD() {
  const { state } = useNav();
  const ac = state.aircraft;
  const alt = ac.attitude.altitudeFt;
  const sat = satC(alt);
  const tat = sat + (ac.tas / 100) ** 2 * 0.5 * 1.0;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const gw = 64.2 - state.simElapsedSec * 0.0011;
  const cabAlt = Math.min(8000, Math.max(0, alt * 0.2));
  const meta = state.routeMeta;
  const progress = meta ? Math.min(100, Math.round((state.flightPlan.activeIndex / Math.max(1, state.flightPlan.waypoints.length - 1)) * 100)) : 0;

  return (
    <svg viewBox="0 0 1000 760" className="du-svg" fontFamily={FONT}>
      <rect width={1000} height={760} fill={C.bg} />
      <text x={500} y={46} fill={C.white} fontSize={34} textAnchor="middle" textDecoration="underline">
        CRUISE
      </text>
      <g fontSize={28}>
        <text x={60} y={120} fill={C.white} textDecoration="underline">ENG</text>
        <text x={330} y={170} fill={C.white} textAnchor="middle">F.USED</text>
        <text x={180} y={170} fill={C.green} textAnchor="end">{Math.round(state.simElapsedSec * 0.55)}</text>
        <text x={480} y={170} fill={C.green} textAnchor="end">{Math.round(state.simElapsedSec * 0.56)}</text>
        <text x={330} y={215} fill={C.white} textAnchor="middle">OIL</text>
        <text x={180} y={215} fill={C.green} textAnchor="end">15.5</text>
        <text x={480} y={215} fill={C.green} textAnchor="end">15.0</text>
        <text x={330} y={260} fill={C.white} textAnchor="middle">VIB N1</text>
        <text x={180} y={260} fill={C.green} textAnchor="end">0.8</text>
        <text x={480} y={260} fill={C.green} textAnchor="end">0.9</text>

        <text x={560} y={120} fill={C.white} textDecoration="underline">AIR</text>
        <text x={600} y={170} fill={C.white}>LDG ELEV</text>
        <text x={960} y={170} fill={C.green} textAnchor="end">{meta ? Math.round(meta.to.elevationFt) : "--"} <tspan fill={C.cyan}>FT</tspan></text>
        <text x={600} y={215} fill={C.white}>CAB V/S</text>
        <text x={960} y={215} fill={C.green} textAnchor="end">{Math.round(ac.attitude.verticalSpeedFpm * 0.12 / 10) * 10} <tspan fill={C.cyan}>FT/MIN</tspan></text>
        <text x={600} y={260} fill={C.white}>CAB ALT</text>
        <text x={960} y={260} fill={C.green} textAnchor="end">{Math.round(cabAlt / 50) * 50} <tspan fill={C.cyan}>FT</tspan></text>
        <text x={600} y={305} fill={C.white}>Δ P</text>
        <text x={960} y={305} fill={C.green} textAnchor="end">{(Math.min(8.3, alt / 4500)).toFixed(1)} <tspan fill={C.cyan}>PSI</tspan></text>

        <text x={60} y={380} fill={C.white} textDecoration="underline">FMS</text>
        <text x={60} y={430} fill={C.white}>FROM</text>
        <text x={200} y={430} fill={C.green}>{meta?.from.icao ?? "----"}</text>
        <text x={330} y={430} fill={C.white}>TO</text>
        <text x={420} y={430} fill={C.green}>{meta?.to.icao ?? "----"}</text>
        <text x={60} y={475} fill={C.white}>DIST</text>
        <text x={200} y={475} fill={C.green}>{meta ? Math.round(meta.distanceNm) : "--"} <tspan fill={C.cyan}>NM</tspan></text>
        <text x={60} y={520} fill={C.white}>CRZ</text>
        <text x={200} y={520} fill={C.green}>FL{meta ? Math.round(meta.cruiseAltFt / 100) : "---"}</text>
        <text x={60} y={565} fill={C.white}>SRC</text>
        <text x={200} y={565} fill={C.green}>{meta?.source ?? "--"}</text>
        <text x={600} y={430} fill={C.white}>PROG</text>
        <rect x={720} y={408} width={240} height={26} fill="none" stroke={C.white} strokeWidth={2} />
        <rect x={722} y={410} width={2.36 * progress} height={22} fill={C.green} />
        <text x={600} y={475} fill={C.white}>PHASE</text>
        <text x={960} y={475} fill={C.green} textAnchor="end">{ac.phase}</text>
        <text x={600} y={520} fill={C.white}>SIM</text>
        <text x={960} y={520} fill={state.simRunning ? C.green : C.amber} textAnchor="end">
          {state.simRunning ? `RUN x${state.simRate}` : "FREEZE"}
        </text>
      </g>
      {/* permanent data band */}
      <line x1={0} y1={640} x2={1000} y2={640} stroke={C.white} strokeWidth={3} />
      {[330, 660].map((x) => (
        <line key={x} x1={x} y1={640} x2={x} y2={760} stroke={C.white} strokeWidth={3} />
      ))}
      <g fontSize={28}>
        <text x={20} y={685} fill={C.white}>TAT</text>
        <text x={230} y={685} fill={C.green} textAnchor="end">{tat >= 0 ? "+" : ""}{Math.round(tat)}</text>
        <text x={240} y={685} fill={C.cyan}>°C</text>
        <text x={20} y={730} fill={C.white}>SAT</text>
        <text x={230} y={730} fill={C.green} textAnchor="end">{sat >= 0 ? "+" : ""}{Math.round(sat)}</text>
        <text x={240} y={730} fill={C.cyan}>°C</text>
        <text x={495} y={720} fill={C.green} fontSize={44} textAnchor="middle">
          {String(now.getUTCHours()).padStart(2, "0")} {String(now.getUTCMinutes()).padStart(2, "0")}
          <tspan fontSize={28}> {String(now.getUTCSeconds()).padStart(2, "0")}</tspan>
        </text>
        <text x={680} y={685} fill={C.white}>GW</text>
        <text x={930} y={685} fill={C.green} textAnchor="end">{Math.round(gw * 1000 / 100) * 100}</text>
        <text x={940} y={685} fill={C.cyan} fontSize={22}>KG</text>
        <text x={680} y={730} fill={C.white}>GWCG</text>
        <text x={930} y={730} fill={C.green} textAnchor="end">28.4</text>
        <text x={940} y={730} fill={C.cyan} fontSize={22}>%</text>
      </g>
    </svg>
  );
}
