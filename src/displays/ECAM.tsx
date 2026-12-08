import { useEffect, useState, type ReactElement } from "react";
import { useNav } from "../store/navState";
import { satC } from "../lib/air";
import { flapText } from "../systems/aircraftSystems";
import type { SystemsState } from "../systems/aircraftSystems";
import type { NavState } from "../types/navigation";
import { C, FONT } from "./colors";

function Dial({ x, y, value, max, decimals, red, failed }: { x: number; y: number; value: number; max: number; decimals: number; red: number; failed?: boolean }) {
  const r = 84;
  const start = -210;
  const sweep = 210;
  const ang = (start + (Math.max(0, Math.min(max, value)) / max) * sweep) * (Math.PI / 180);
  const toXY = (deg: number, rr: number) => [x + Math.sin((deg * Math.PI) / 180) * rr, y - Math.cos((deg * Math.PI) / 180) * rr];
  const [sx, sy] = toXY(start, r);
  const [ex, ey] = toXY(start + sweep, r);
  const redDeg = start + (red / max) * sweep;
  const [rx, ry] = toXY(redDeg, r);
  const over = value >= red;
  const ticks = [0, 0.2, 0.4, 0.6, 0.8, 1].map((f) => {
    const d = start + f * sweep;
    const [a, b] = toXY(d, r);
    const [c, e] = toXY(d, r - 14);
    return <line key={f} x1={a} y1={b} x2={c} y2={e} stroke={C.white} strokeWidth={3} />;
  });
  const col = failed ? C.amber : over ? C.red : C.green;
  return (
    <g>
      <path d={`M ${sx} ${sy} A ${r} ${r} 0 1 1 ${rx} ${ry}`} fill="none" stroke={C.white} strokeWidth={3} />
      <path d={`M ${rx} ${ry} A ${r} ${r} 0 0 1 ${ex} ${ey}`} fill="none" stroke={C.red} strokeWidth={6} />
      {ticks}
      <line x1={x} y1={y} x2={x + Math.sin(ang) * (r - 6)} y2={y - Math.cos(ang) * (r - 6)} stroke={col} strokeWidth={6} />
      <rect x={x - 6} y={y + 12} width={104} height={46} fill="#000" stroke={C.grey} strokeWidth={2} />
      <text x={x + 92} y={y + 47} fill={col} fontSize={36} textAnchor="end">
        {failed && value < 6 ? "XX" : value.toFixed(decimals)}
      </text>
    </g>
  );
}

interface Line {
  t: string;
  c: string;
  u?: boolean;
}

function ewdLines(state: NavState, sys: SystemsState): { left: Line[]; right: Line[] } {
  const left: Line[] = [];
  const right: Line[] = [];
  const vis = sys.alerts.filter((a) => !a.cleared).sort((a, b) => b.lvl - a.lvl || a.since - b.since);
  for (const a of vis) {
    const col = a.lvl === 3 ? C.red : C.amber;
    left.push({ t: a.title, c: col, u: true });
    a.actions.forEach((t, i) => {
      if (!a.done[i]) left.push({ t: `-${t}`, c: C.cyan });
    });
  }
  const phase = state.aircraft.phase;
  const fl = sys.flapLever;
  if (!vis.length) {
    if (phase === "PARKED" || phase === "TAXI" || phase === "TAKEOFF") {
      left.push({ t: "T.O", c: C.white, u: true });
      left.push({ t: "AUTO BRK MAX", c: C.green });
      left.push({ t: "SIGNS ON", c: C.green });
      left.push({ t: "CABIN CHECK", c: C.green });
      left.push({ t: "SPLRS ARM", c: C.green });
      left.push({ t: fl >= 1 && fl <= 3 ? "FLAPS T.O" : "FLAPS.........T.O", c: fl >= 1 && fl <= 3 ? C.green : C.cyan });
      left.push({ t: "T.O CONFIG....TEST", c: C.cyan });
    } else if ((phase === "APPROACH" || phase === "LANDING") && (sys.ra ?? 9999) < 2000) {
      left.push({ t: "LDG", c: C.white, u: true });
      left.push({ t: sys.gearPos > 0.99 ? "LDG GEAR DN" : "LDG GEAR........DN", c: sys.gearPos > 0.99 ? C.green : C.cyan });
      left.push({ t: "SIGNS ON", c: C.green });
      left.push({ t: "CABIN READY", c: C.green });
      left.push({ t: "SPLRS ARM", c: C.green });
      left.push({ t: fl === 4 ? "FLAPS FULL" : "FLAPS.........FULL", c: fl === 4 ? C.green : C.cyan });
    }
  }
  if (sys.status.length) right.push({ t: "STS", c: C.white });
  if (!state.simRunning) right.push({ t: "SIM FREEZE", c: C.amber });
  if (sys.spdbrk > 0.05) right.push({ t: "SPEED BRK", c: state.aircraft.phase === "LANDING" ? C.green : C.amber });
  if (state.phoneLink.engaged) right.push({ t: "MAN FLT", c: C.green });
  if (state.hdgHold) right.push({ t: "HDG SEL", c: C.cyan });
  if (!sys.autoCrew) right.push({ t: "MAN CONFIG", c: C.green });
  if (sys.randomFails) right.push({ t: "FAIL TRAINING", c: C.magenta });
  if (sys.fails.includes("CAB_PR") || sys.cabAlt > 9550) right.push({ t: "CREW OXY", c: C.green });
  if (state.routeLoad.error) right.push({ t: "FMS ROUTE ERR", c: C.amber });
  return { left, right };
}

/** Upper ECAM: Engine / Warning display */
export function EWD() {
  const { state, sys } = useNav();
  const [n1a, n1b] = sys.n1;
  const out1 = sys.fails.includes("ENG1_FAIL") || sys.secured.includes("ENG1_FIRE");
  const out2 = sys.fails.includes("ENG2_FAIL") || sys.secured.includes("ENG2_FIRE");
  const n2 = (n: number) => (n < 1 ? 0 : n < 6 ? 12 : 58 + n * 0.4);
  const fob = Math.max(0, 14600 - state.simElapsedSec * 1.1);
  const phase = state.aircraft.phase;
  const thrMode = phase === "TAKEOFF" ? "TOGA" : phase === "PARKED" ? "" : phase === "LANDING" && (sys.ra ?? 99) < 3 ? "REV" : "CL";
  const thrLim = phase === "TAKEOFF" ? 93.6 : 89.4;
  const { left, right } = ewdLines(state, sys);
  const [blink, setBlink] = useState(true);
  useEffect(() => {
    const id = setInterval(() => setBlink((b) => !b), 500);
    return () => clearInterval(id);
  }, []);
  const flapTxt = flapText(sys.flapLever, sys.flapPos, phase);
  const moving = Math.abs(sys.flapPos - sys.flapLever) > 0.02;
  const fire1 = sys.fails.includes("ENG1_FIRE") && !sys.secured.includes("ENG1_FIRE");
  const fire2 = sys.fails.includes("ENG2_FIRE") && !sys.secured.includes("ENG2_FIRE");

  return (
    <svg viewBox="0 0 1000 760" className="du-svg" fontFamily={FONT}>
      <rect width={1000} height={760} fill={C.bg} />
      <text x={500} y={40} fill={C.cyan} fontSize={28} textAnchor="middle">
        {thrMode} <tspan fill={C.green}>{thrLim.toFixed(1)}</tspan>%
      </text>
      <Dial x={260} y={160} value={n1a} max={110} decimals={1} red={104} failed={out1} />
      <Dial x={640} y={160} value={n1b} max={110} decimals={1} red={104} failed={out2} />
      <text x={450} y={168} fill={C.white} fontSize={28} textAnchor="middle">N1</text>
      <text x={450} y={198} fill={C.cyan} fontSize={20} textAnchor="middle">%</text>
      <Dial x={260} y={360} value={sys.egt[0]} max={1100} decimals={0} red={1060} failed={out1} />
      <Dial x={640} y={360} value={sys.egt[1]} max={1100} decimals={0} red={1060} failed={out2} />
      <text x={450} y={368} fill={C.white} fontSize={28} textAnchor="middle">EGT</text>
      <text x={450} y={398} fill={C.cyan} fontSize={20} textAnchor="middle">°C</text>
      {fire1 && <text x={260} y={300} fill={C.red} fontSize={30} textAnchor="middle" opacity={blink ? 1 : 0.25}>FIRE</text>}
      {fire2 && <text x={640} y={300} fill={C.red} fontSize={30} textAnchor="middle" opacity={blink ? 1 : 0.25}>FIRE</text>}
      <g fontSize={32}>
        <text x={330} y={478} fill={out1 ? C.amber : C.green} textAnchor="end">{n2(n1a).toFixed(1)}</text>
        <text x={450} y={478} fill={C.white} textAnchor="middle">N2</text>
        <text x={710} y={478} fill={out2 ? C.amber : C.green} textAnchor="end">{(n2(n1b) * 1.002).toFixed(1)}</text>
        <text x={330} y={518} fill={C.green} textAnchor="end">{sys.ff[0]}</text>
        <text x={450} y={518} fill={C.white} textAnchor="middle">FF</text>
        <text x={710} y={518} fill={C.green} textAnchor="end">{sys.ff[1]}</text>
      </g>
      <text x={780} y={478} fill={C.white} fontSize={26}>FOB:</text>
      <text x={990} y={478} fill={C.green} fontSize={32} textAnchor="end">{Math.round(fob / 10) * 10}</text>
      <text x={990} y={508} fill={C.cyan} fontSize={20} textAnchor="end">KG</text>
      {/* slat / flap indicator */}
      <g>
        <text x={800} y={250} fill={C.white} fontSize={24}>FLAP</text>
        <text x={800} y={300} fill={C.white} fontSize={24}>S</text>
        <text x={970} y={300} fill={C.white} fontSize={24}>F</text>
        {[0, 1, 2, 3, 4].map((i) => (
          <rect key={i} x={842 + i * 24} y={286 + i * 7} width={6} height={6} fill={C.white} opacity={0.6} />
        ))}
        <rect x={836 + sys.flapPos * 24} y={282 + sys.flapPos * 7} width={16} height={12} fill={moving ? C.cyan : C.green} />
        <text x={900} y={360} fill={moving ? C.cyan : C.green} fontSize={32} textAnchor="middle">
          {sys.flapPos < 0.05 && !moving ? "" : flapTxt}
        </text>
      </g>
      <line x1={20} y1={545} x2={980} y2={545} stroke={C.white} strokeWidth={3} />
      <line x1={640} y1={555} x2={640} y2={750} stroke={C.white} strokeWidth={3} />
      <g fontSize={25}>
        {left.slice(0, 7).map((m, i) => (
          <text key={`${m.t}${i}`} x={30} y={580 + i * 28} fill={m.c} textDecoration={m.u ? "underline" : undefined}>
            {m.t}
          </text>
        ))}
        {left.length > 7 && (
          <text x={610} y={750} fill={C.green} fontSize={30} textAnchor="end">↓</text>
        )}
        {right.slice(0, 7).map((m) => (
          <text key={m.t} x={660} y={580 + right.indexOf(m) * 28} fill={m.c}>
            {m.t}
          </text>
        ))}
      </g>
    </svg>
  );
}

/* ---------------------------------------------------------------------- */
/* System display pages                                                     */
/* ---------------------------------------------------------------------- */

interface PageProps {
  state: NavState;
  sys: SystemsState;
}

function Title({ t }: { t: string }) {
  return (
    <text x={500} y={46} fill={C.white} fontSize={34} textAnchor="middle" textDecoration="underline">
      {t}
    </text>
  );
}

function CruisePage({ state, sys }: PageProps) {
  const ac = state.aircraft;
  const meta = state.routeMeta;
  const progress = meta ? Math.min(100, Math.round((state.flightPlan.activeIndex / Math.max(1, state.flightPlan.waypoints.length - 1)) * 100)) : 0;
  return (
    <g fontSize={28}>
      <Title t="CRUISE" />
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
      <text x={960} y={215} fill={C.green} textAnchor="end">{Math.round((ac.attitude.verticalSpeedFpm * 0.12) / 10) * 10} <tspan fill={C.cyan}>FT/MIN</tspan></text>
      <text x={600} y={260} fill={C.white}>CAB ALT</text>
      <text x={960} y={260} fill={sys.cabAlt > 9550 ? C.red : C.green} textAnchor="end">{Math.round(sys.cabAlt / 50) * 50} <tspan fill={C.cyan}>FT</tspan></text>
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
      <text x={600} y={565} fill={C.white}>SCORE</text>
      <text x={960} y={565} fill={C.magenta} textAnchor="end">{Math.round(sys.score)}</text>
    </g>
  );
}

function EngPage({ sys, state }: PageProps) {
  const used = (i: number) => Math.round(state.simElapsedSec * (0.55 + i * 0.01));
  const oilP = (n: number) => (n < 6 ? 0 : Math.round(30 + n * 0.45));
  const rows: { l: string; a: string; b: string; ca?: string; cb?: string }[] = [
    { l: "F.USED", a: String(used(0)), b: String(used(1)) },
    { l: "OIL QT", a: "15.5", b: "15.0" },
    { l: "OIL PSI", a: String(oilP(sys.n1[0])), b: String(oilP(sys.n1[1])), ca: oilP(sys.n1[0]) < 13 ? C.red : C.green, cb: oilP(sys.n1[1]) < 13 ? C.red : C.green },
    { l: "OIL °C", a: String(Math.round(40 + sys.n1[0] * 0.6)), b: String(Math.round(40 + sys.n1[1] * 0.6)) },
    { l: "VIB N1", a: (sys.n1[0] * 0.01).toFixed(1), b: (sys.n1[1] * 0.011).toFixed(1) },
    { l: "VIB N2", a: (sys.n1[0] * 0.012).toFixed(1), b: (sys.n1[1] * 0.012).toFixed(1) },
  ];
  return (
    <g fontSize={30}>
      <Title t="ENGINE" />
      {rows.map((r, i) => (
        <g key={r.l}>
          <text x={500} y={150 + i * 66} fill={C.white} textAnchor="middle">{r.l}</text>
          <text x={300} y={150 + i * 66} fill={r.ca ?? C.green} textAnchor="end">{r.a}</text>
          <text x={780} y={150 + i * 66} fill={r.cb ?? C.green} textAnchor="end">{r.b}</text>
        </g>
      ))}
      {sys.fails.some((f) => f.startsWith("ENG")) && (
        <text x={500} y={590} fill={C.green} fontSize={26} textAnchor="middle">IGN A B</text>
      )}
    </g>
  );
}

function HydPage({ sys }: PageProps) {
  const names = ["GREEN", "BLUE", "YELLOW"];
  return (
    <g fontSize={30}>
      <Title t="HYD" />
      {names.map((n, i) => {
        const x = 200 + i * 300;
        const psi = Math.round(sys.hydPsi[i] / 50) * 50;
        const lo = psi < 1450;
        const col = lo ? C.amber : C.green;
        return (
          <g key={n}>
            <text x={x} y={130} fill={col} textAnchor="middle">{n}</text>
            <text x={x} y={180} fill={col} fontSize={36} textAnchor="middle">{psi}</text>
            <path d={`M ${x} 200 L ${x} 420`} stroke={col} strokeWidth={4} />
            <path d={`M ${x - 14} 212 L ${x} 196 L ${x + 14} 212 Z`} fill={col} />
            <rect x={x - 50} y={430} width={100} height={60} fill="none" stroke={col} strokeWidth={3} />
            <text x={x} y={470} fill={col} fontSize={24} textAnchor="middle">{i === 1 ? "ELEC" : i === 0 ? "ENG 1" : "ENG 2"}</text>
            <text x={x} y={540} fill={lo ? C.amber : C.white} fontSize={24} textAnchor="middle">{lo ? "LO PR" : "PUMP"}</text>
          </g>
        );
      })}
      <text x={350} y={330} fill={C.green} fontSize={24} textAnchor="middle">◀ PTU ▶</text>
    </g>
  );
}

function ElecPage({ sys, state }: PageProps) {
  const gen = (i: 0 | 1) => {
    const failed = sys.fails.includes(i === 0 ? "GEN1" : "GEN2");
    const engOff = sys.n1[i] < 10;
    return { failed, off: failed || engOff };
  };
  const g1 = gen(0);
  const g2 = gen(1);
  const box = (x: number, label: string, g: { failed: boolean; off: boolean }) => (
    <g>
      <rect x={x - 90} y={420} width={180} height={150} fill="none" stroke={g.off ? C.amber : C.white} strokeWidth={3} />
      <text x={x} y={455} fill={g.off ? C.amber : C.white} textAnchor="middle">{label}</text>
      {!g.off && (
        <>
          <text x={x - 70} y={495} fill={C.green}>29<tspan fill={C.cyan} fontSize={22}> %</tspan></text>
          <text x={x - 70} y={528} fill={C.green}>115<tspan fill={C.cyan} fontSize={22}> V</tspan></text>
          <text x={x - 70} y={560} fill={C.green}>400<tspan fill={C.cyan} fontSize={22}> HZ</tspan></text>
        </>
      )}
    </g>
  );
  const apuOn = state.aircraft.phase === "PARKED";
  const dead = g1.off && g2.off && !apuOn;
  return (
    <g fontSize={28}>
      <Title t="ELEC" />
      <rect x={60} y={110} width={330} height={60} fill="none" stroke={C.white} strokeWidth={2} />
      <text x={225} y={150} fill={dead ? C.amber : C.green} textAnchor="middle">AC 1</text>
      <rect x={610} y={110} width={330} height={60} fill="none" stroke={C.white} strokeWidth={2} />
      <text x={775} y={150} fill={dead ? C.amber : C.green} textAnchor="middle">AC 2</text>
      <path d="M 225 170 L 225 420" stroke={g1.off ? C.grey : C.green} strokeWidth={4} />
      <path d="M 775 170 L 775 420" stroke={g2.off ? C.grey : C.green} strokeWidth={4} />
      {g1.off !== g2.off && <path d="M 225 300 L 775 300" stroke={C.green} strokeWidth={4} />}
      {box(225, "GEN 1", g1)}
      {box(775, "GEN 2", g2)}
      <rect x={410} y={430} width={180} height={110} fill="none" stroke={apuOn ? C.white : C.grey} strokeWidth={3} />
      <text x={500} y={470} fill={apuOn ? C.white : C.grey} textAnchor="middle">APU GEN</text>
      {g1.failed && <text x={225} y={610} fill={C.amber} textAnchor="middle">FAULT</text>}
      {g2.failed && <text x={775} y={610} fill={C.amber} textAnchor="middle">FAULT</text>}
    </g>
  );
}

function PressPage({ sys, state }: PageProps) {
  const cab = Math.round(sys.cabAlt / 50) * 50;
  const hi = cab > 9550;
  const dp = Math.max(0, Math.min(8.6, (state.aircraft.attitude.altitudeFt - sys.cabAlt) / 4200));
  const fault = sys.fails.includes("CAB_PR");
  const cabVs = Math.round((state.aircraft.attitude.verticalSpeedFpm * (fault ? 0.7 : 0.12)) / 50) * 50;
  return (
    <g fontSize={30}>
      <Title t="CAB PRESS" />
      <text x={170} y={150} fill={C.white} textAnchor="middle">ΔP</text>
      <text x={170} y={220} fill={C.green} fontSize={44} textAnchor="middle">{dp.toFixed(1)}</text>
      <text x={170} y={260} fill={C.cyan} fontSize={22} textAnchor="middle">PSI</text>
      <text x={500} y={150} fill={C.white} textAnchor="middle">V/S</text>
      <text x={500} y={220} fill={Math.abs(cabVs) > 1800 ? C.amber : C.green} fontSize={44} textAnchor="middle">{cabVs}</text>
      <text x={500} y={260} fill={C.cyan} fontSize={22} textAnchor="middle">FT/MIN</text>
      <text x={830} y={150} fill={C.white} textAnchor="middle">CAB ALT</text>
      <text x={830} y={220} fill={hi ? C.red : C.green} fontSize={44} textAnchor="middle">{cab}</text>
      <text x={830} y={260} fill={C.cyan} fontSize={22} textAnchor="middle">FT</text>
      <text x={500} y={380} fill={C.white} textAnchor="middle">
        LDG ELEV AUTO <tspan fill={C.green}>{Math.round(state.routeMeta?.to.elevationFt ?? 0)}</tspan>
      </text>
      <rect x={330} y={430} width={340} height={120} fill="none" stroke={C.white} strokeWidth={2} />
      <text x={500} y={475} fill={C.white} textAnchor="middle">SYS 1</text>
      <text x={500} y={520} fill={fault ? C.amber : C.green} textAnchor="middle">{fault ? "FAULT" : "AUTO"}</text>
      <text x={160} y={520} fill={C.white} textAnchor="middle">PACK 1</text>
      <text x={840} y={520} fill={C.white} textAnchor="middle">PACK 2</text>
    </g>
  );
}

function BleedPage({ sys }: PageProps) {
  const f1 = sys.fails.includes("BLEED1");
  return (
    <g fontSize={28}>
      <Title t="BLEED" />
      <text x={500} y={130} fill={C.white} textAnchor="middle">X BLEED</text>
      <path d="M 120 160 L 880 160" stroke={C.green} strokeWidth={4} />
      {[0, 1].map((i) => {
        const x = 260 + i * 480;
        const fault = i === 0 && f1;
        const col = fault ? C.amber : C.green;
        return (
          <g key={i}>
            <path d={`M ${x} 160 L ${x} 480`} stroke={col} strokeWidth={4} strokeDasharray={fault ? "10 10" : undefined} />
            <circle cx={x} cy={330} r={26} fill="none" stroke={col} strokeWidth={3} />
            <path d={fault ? `M ${x - 24} 330 L ${x + 24} 330` : `M ${x} 306 L ${x} 354`} stroke={col} strokeWidth={4} />
            <text x={x} y={520} fill={col} textAnchor="middle">{`ENG ${i + 1}`}</text>
            <text x={x} y={560} fill={col} textAnchor="middle">
              {fault ? "--" : Math.round(sys.n1[i] * 0.4 + 10)}
              <tspan fill={C.cyan} fontSize={22}> PSI</tspan>
            </text>
            <text x={x} y={600} fill={col} textAnchor="middle">
              {fault ? "--" : Math.round(150 + sys.n1[i])}
              <tspan fill={C.cyan} fontSize={22}> °C</tspan>
            </text>
          </g>
        );
      })}
    </g>
  );
}

function WheelPage({ sys, state }: PageProps) {
  const g = sys.gearPos;
  const col = g > 0.99 ? C.green : C.red;
  const tri = (x: number, y: number) =>
    g < 0.01 ? (
      <path key={x} d={`M ${x - 36} ${y} L ${x + 36} ${y} L ${x} ${y + 48} Z`} fill="none" stroke={C.grey} strokeWidth={2} strokeDasharray="6 6" />
    ) : (
      <g key={x}>
        <path d={`M ${x - 36} ${y} L ${x + 36} ${y} L ${x} ${y + 48} Z`} fill={g > 0.99 ? C.green : "none"} stroke={col} strokeWidth={4} />
        {g <= 0.99 && (
          <text x={x} y={y + 80} fill={C.red} fontSize={22} textAnchor="middle">
            UNLK
          </text>
        )}
      </g>
    );
  const temp = (i: number) => Math.round(40 + (state.aircraft.phase === "LANDING" ? 120 : 0) + i * 5);
  return (
    <g fontSize={28}>
      <Title t="WHEEL" />
      {tri(500, 130)}
      {tri(250, 330)}
      {tri(750, 330)}
      <text x={500} y={270} fill={C.white} textAnchor="middle">L/G CTL</text>
      <text x={500} y={310} fill={sys.gearLever ? C.green : C.white} textAnchor="middle">{sys.gearLever ? "DN" : "UP"}</text>
      <text x={60} y={480} fill={C.white} fontSize={22}>°C</text>
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <rect x={120 + i * 200} y={500} width={140} height={90} fill="none" stroke={C.white} strokeWidth={2} />
          <text x={190 + i * 200} y={540} fill={C.green} textAnchor="middle">{temp(i)}</text>
          <text x={190 + i * 200} y={575} fill={C.white} fontSize={22} textAnchor="middle">{i + 1}</text>
        </g>
      ))}
      <text x={500} y={630} fill={sys.spdbrk > 0.05 ? C.green : C.white} textAnchor="middle">
        SPD BRK {sys.spdbrk > 0.05 ? `${Math.round(sys.spdbrk * 100)}%` : "RET"}
      </text>
    </g>
  );
}

function StsPage({ sys }: PageProps) {
  return (
    <g fontSize={28}>
      <Title t="STATUS" />
      {sys.status.length === 0 ? (
        <text x={500} y={300} fill={C.green} textAnchor="middle">NORMAL</text>
      ) : (
        sys.status.map((s, i) => (
          <text key={s} x={80} y={130 + i * 44} fill={s.startsWith("INOP") ? C.amber : C.cyan}>
            {s}
          </text>
        ))
      )}
      {sys.secured.some((f) => f.startsWith("ENG")) && (
        <text x={80} y={560} fill={C.cyan}>LDG DIST PROC.......APPLY</text>
      )}
    </g>
  );
}

const PAGES: Record<string, (p: PageProps) => ReactElement> = {
  CRUISE: CruisePage,
  ENG: EngPage,
  HYD: HydPage,
  ELEC: ElecPage,
  PRESS: PressPage,
  BLEED: BleedPage,
  WHEEL: WheelPage,
  STS: StsPage,
};

/** Lower ECAM: System display + permanent data */
export function SD() {
  const { state, sys } = useNav();
  const ac = state.aircraft;
  const alt = ac.attitude.altitudeFt;
  const sat = satC(alt);
  const tat = sat + (ac.tas / 100) ** 2 * 0.5;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const gw = 64.2 - state.simElapsedSec * 0.0011;
  const Page = PAGES[sys.sdPage] ?? CruisePage;

  return (
    <svg viewBox="0 0 1000 760" className="du-svg" fontFamily={FONT}>
      <rect width={1000} height={760} fill={C.bg} />
      <Page state={state} sys={sys} />
      {sys.sdManual && (
        <text x={980} y={40} fill={C.cyan} fontSize={20} textAnchor="end">
          MAN
        </text>
      )}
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
        <text x={930} y={685} fill={C.green} textAnchor="end">{Math.round((gw * 1000) / 100) * 100}</text>
        <text x={940} y={685} fill={C.cyan} fontSize={22}>KG</text>
        <text x={680} y={730} fill={C.white}>GWCG</text>
        <text x={930} y={730} fill={C.green} textAnchor="end">28.4</text>
        <text x={940} y={730} fill={C.cyan} fontSize={22}>%</text>
      </g>
    </svg>
  );
}
