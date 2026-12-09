import { useRef, type ReactElement } from "react";
import { useNav } from "../store/navState";
import { iasFromTas, machFromTas } from "../lib/air";
import { C, FONT } from "./colors";

const CX = 500;
const CY = 470;
const PX_DEG = 9; // pitch
const PX_KT = 5.2; // speed tape
const PX_FT = 0.4; // altitude tape
const PX_HDG = 7.5; // heading tape

function norm(h: number) {
  return ((h % 360) + 360) % 360;
}
function hdgDelta(from: number, to: number) {
  let d = norm(to) - norm(from);
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

function useRate(value: number, tau = 1.2) {
  const ref = useRef<{ v: number; t: number; rate: number } | null>(null);
  const now = performance.now() / 1000;
  if (!ref.current) ref.current = { v: value, t: now, rate: 0 };
  const dt = now - ref.current.t;
  if (dt > 0.03) {
    const inst = (value - ref.current.v) / dt;
    const a = Math.min(1, dt / tau);
    ref.current = { v: value, t: now, rate: ref.current.rate + (inst - ref.current.rate) * a };
  }
  return ref.current.rate;
}

/** FMA — Flight Mode Annunciator */
function Fma({ cols }: { cols: [string, string, string][] }) {
  const xs = [100, 300, 500, 700, 900];
  return (
    <g fontFamily={FONT} textAnchor="middle">
      {[200, 400, 600, 800].map((x) => (
        <line key={x} x1={x} y1={8} x2={x} y2={118} stroke={C.grey} strokeWidth={3} />
      ))}
      {cols.map((rows, i) =>
        rows.map((txt, r) =>
          txt ? (
            <text
              key={`${i}-${r}`}
              x={xs[i]}
              y={42 + r * 36}
              fontSize={30}
              fill={i === 4 ? C.white : r === 0 ? C.green : r === 1 ? C.cyan : C.white}
            >
              {txt}
            </text>
          ) : null,
        ),
      )}
    </g>
  );
}

export function PFD() {
  const { state, engine, sys } = useNav();
  const ac = state.aircraft;
  const { pitch, roll, altitudeFt: alt, verticalSpeedFpm: vs } = ac.attitude;
  const ias = iasFromTas(ac.tas, alt);
  const mach = machFromTas(ac.tas, alt);
  const accel = useRate(ias);
  const phase = ac.phase;
  const onGround = phase === "PARKED" || phase === "TAXI";
  const fly = state.phoneLink.engaged;
  const meta = state.routeMeta;
  const refElev =
    meta && (phase === "DESCENT" || phase === "APPROACH" || phase === "LANDING")
      ? meta.to.elevationFt
      : (meta?.from.elevationFt ?? 0);
  const agl = Math.max(0, alt - refElev);

  // ---- FMA ----
  const selAlt = state.apAlt;
  const tgtAlt = selAlt ?? meta?.cruiseAltFt ?? 35000;
  const altDiff = tgtAlt - alt;
  let thr = "",
    vert = "",
    vertArm = "",
    lat = "",
    latArm = "",
    cat = "";
  switch (phase) {
    case "TAKEOFF":
      thr = "MAN TOGA";
      vert = "SRS";
      vertArm = "CLB";
      lat = "RWY";
      latArm = "NAV";
      break;
    case "CLIMB":
      thr = "THR CLB";
      vert = selAlt != null ? "OP CLB" : "CLB";
      vertArm = "ALT";
      break;
    case "CRUISE":
      thr = alt > 25000 ? "MACH" : "SPEED";
      vert = Math.abs(altDiff) < 60 ? (selAlt != null ? "ALT" : "ALT CRZ") : altDiff > 0 ? "OP CLB" : "OP DES";
      if (Math.abs(altDiff) >= 60 && Math.abs(altDiff) < 1200) vert = "ALT*";
      break;
    case "DESCENT":
      thr = "THR IDLE";
      vert = "DES";
      vertArm = "ALT";
      break;
    case "APPROACH":
      thr = "SPEED";
      vert = "G/S";
      lat = "LOC";
      cat = "CAT 3";
      break;
    case "LANDING":
      thr = agl < 40 ? "RETARD" : "SPEED";
      vert = agl < 50 ? "FLARE" : "LAND";
      lat = agl < 50 ? "ROLL OUT" : "LAND";
      cat = "CAT 3";
      break;
  }
  if (!lat && !onGround) lat = state.hdgHold ? "HDG" : "NAV";
  if (onGround) {
    thr = "";
    vert = "";
    lat = "";
  }
  const apCol: [string, string, string] = fly ? ["", "1 FD 2", "A/THR"] : ["AP1", "1 FD 2", "A/THR"];
  const cols: [string, string, string][] = [
    [thr, "", ""],
    [vert, vertArm, ""],
    [lat, latArm, ""],
    [cat, cat ? "DUAL" : "", ""],
    apCol,
  ];

  // ---- ADI ----
  const ladder: ReactElement[] = [];
  for (let p = -90; p <= 90; p += 2.5) {
    if (p === 0) continue;
    const y = CY - p * PX_DEG;
    const major = p % 10 === 0;
    const mid = p % 5 === 0 && !major;
    const w = major ? 120 : mid ? 70 : 30;
    if (Math.abs(p - pitch) > 22) continue;
    ladder.push(
      <g key={p}>
        <line x1={CX - w / 2} y1={y} x2={CX + w / 2} y2={y} stroke={C.white} strokeWidth={3} />
        {major && (
          <>
            <text x={CX - w / 2 - 12} y={y + 10} fill={C.white} fontSize={28} textAnchor="end">
              {Math.abs(p)}
            </text>
            <text x={CX + w / 2 + 12} y={y + 10} fill={C.white} fontSize={28} textAnchor="start">
              {Math.abs(p)}
            </text>
          </>
        )}
      </g>,
    );
  }

  // heading ticks on horizon line
  const horizonHdg: ReactElement[] = [];
  for (let d = -60; d <= 60; d += 10) {
    const h = Math.round(ac.heading / 10) * 10 + d;
    const x = CX + hdgDelta(ac.heading, h) * PX_DEG * 1.3;
    horizonHdg.push(<line key={d} x1={x} y1={CY} x2={x} y2={CY + 12} stroke={C.white} strokeWidth={3} />);
  }

  const bankTicks = [-45, -30, -20, -10, 10, 20, 30, 45].map((b) => {
    const len = Math.abs(b) === 30 ? 28 : Math.abs(b) === 45 ? 0 : 18;
    const r = 225;
    return (
      <g key={b} transform={`rotate(${b} ${CX} ${CY})`}>
        {len > 0 ? (
          <line x1={CX} y1={CY - r} x2={CX} y2={CY - r - len} stroke={C.white} strokeWidth={4} />
        ) : (
          <circle cx={CX} cy={CY - r - 10} r={0} />
        )}
        {Math.abs(b) === 45 && (
          <line x1={CX} y1={CY - r} x2={CX} y2={CY - r - 14} stroke={C.white} strokeWidth={4} />
        )}
      </g>
    );
  });

  // flight director (only when AP flies)
  const fd = !fly && !onGround;

  // ---- Speed tape ----
  const spdTicks: ReactElement[] = [];
  for (let k = Math.floor((ias - 50) / 5) * 5; k <= ias + 50; k += 5) {
    if (k < 30) continue;
    const y = CY - (k - ias) * PX_KT;
    const ten = k % 10 === 0;
    spdTicks.push(
      <g key={k}>
        <line x1={250} y1={y} x2={ten ? 232 : 240} y2={y} stroke={C.white} strokeWidth={3} />
        {k % 20 === 0 && (
          <text x={222} y={y + 11} fill={C.white} fontSize={32} textAnchor="end">
            {String(k).padStart(3, "0")}
          </text>
        )}
      </g>,
    );
  }
  const vmo = Math.min(350, iasFromTas(0.82 * 38.967854 * Math.sqrt(Math.max(216.65, 288.15 - 0.0019812 * alt)), alt));
  const vmaxY = CY - (vmo - ias) * PX_KT;
  const vls = phase === "TAKEOFF" || phase === "APPROACH" || phase === "LANDING" ? 128 : 205;
  const vlsY = CY - (vls - ias) * PX_KT;
  const spdTarget = state.apSpd != null ? iasFromTas(state.apSpd, alt) : iasFromTas(engine.managedTas(), alt);
  const spdTargetY = CY - (spdTarget - ias) * PX_KT;
  const spdColor = state.apSpd != null ? C.cyan : C.magenta;
  const trend = accel * 10;

  // ---- Altitude tape ----
  const altTicks: ReactElement[] = [];
  for (let a = Math.floor((alt - 700) / 100) * 100; a <= alt + 700; a += 100) {
    const y = CY - (a - alt) * PX_FT;
    altTicks.push(
      <g key={a}>
        <line x1={760} y1={y} x2={a % 500 === 0 ? 778 : 770} y2={y} stroke={C.white} strokeWidth={3} />
        {a % 500 === 0 && (
          <text x={790} y={y + 11} fill={C.white} fontSize={30}>
            {String(Math.round(Math.abs(a) / 100)).padStart(3, "0")}
          </text>
        )}
      </g>,
    );
  }
  const altHundreds = Math.floor(Math.max(0, alt) / 100);
  const drumVal = Math.max(0, alt) % 100;
  const drumBase = Math.floor(drumVal / 20) * 20;
  const drumFrac = (drumVal - drumBase) / 20;
  const altTgtY = CY - (tgtAlt - alt) * PX_FT;
  const altColor = selAlt != null ? C.cyan : C.magenta;
  const fmtAlt = (a: number) => (a >= 18000 ? `FL${Math.round(a / 100)}` : String(Math.round(a)));

  // ---- VSI ----
  const vsPx = (v: number) => {
    const a = Math.abs(v);
    const p = a <= 1000 ? (a / 1000) * 90 : a <= 2000 ? 90 + ((a - 1000) / 1000) * 60 : 150 + (Math.min(a, 6000) - 2000) / 4000 * 45;
    return Math.sign(v) * p;
  };
  const vsY = CY - vsPx(vs);

  // ---- Heading tape ----
  const hdgTicks: ReactElement[] = [];
  for (let d = -30; d <= 30; d += 5) {
    const h = Math.round(ac.heading / 5) * 5 + d;
    const x = CX + hdgDelta(ac.heading, h) * PX_HDG;
    if (x < 312 || x > 688) continue;
    const ten = norm(h) % 10 === 0;
    hdgTicks.push(
      <g key={d}>
        <line x1={x} y1={765} x2={x} y2={ten ? 785 : 775} stroke={C.white} strokeWidth={3} />
        {ten && (
          <text x={x} y={820} fill={C.white} fontSize={norm(h) % 30 === 0 ? 34 : 28} textAnchor="middle">
            {String(Math.round(norm(h) / 10) % 36)}
          </text>
        )}
      </g>,
    );
  }
  const selHdg = state.hdgHold ? state.hdgHoldTarget : null;
  const selHdgX = selHdg != null ? CX + Math.max(-26, Math.min(26, hdgDelta(ac.heading, selHdg))) * PX_HDG : null;
  const trkX = CX + Math.max(-26, Math.min(26, hdgDelta(ac.heading, ac.track))) * PX_HDG;

  return (
    <svg viewBox="0 0 1000 1000" className="du-svg" fontFamily={FONT}>
      <defs>
        <clipPath id="adiClip">
          <path d="M 320 250 Q 500 200 680 250 L 680 690 Q 500 740 320 690 Z" />
        </clipPath>
        <clipPath id="ladderClip">
          <rect x={360} y={260} width={280} height={420} />
        </clipPath>
        <clipPath id="spdClip">
          <rect x={130} y={225} width={140} height={490} />
        </clipPath>
        <clipPath id="altClip">
          <rect x={755} y={225} width={110} height={490} />
        </clipPath>
        <clipPath id="hdgClip">
          <rect x={312} y={755} width={376} height={80} />
        </clipPath>
        <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1670c4" />
          <stop offset="1" stopColor={C.sky} />
        </linearGradient>
        <linearGradient id="gndGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={C.ground} />
          <stop offset="1" stopColor="#5a3412" />
        </linearGradient>
      </defs>
      <rect width={1000} height={1000} fill={C.bg} />

      <Fma cols={cols} />
      <line x1={0} y1={128} x2={1000} y2={128} stroke="#222" strokeWidth={2} />

      {/* ADI */}
      <g clipPath="url(#adiClip)">
        <g transform={`rotate(${-roll} ${CX} ${CY}) translate(0 ${pitch * PX_DEG})`}>
          <rect x={-500} y={CY - 3000} width={2000} height={3000} fill="url(#skyGrad)" />
          <rect x={-500} y={CY} width={2000} height={3000} fill="url(#gndGrad)" />
          <line x1={-500} y1={CY} x2={1500} y2={CY} stroke={C.white} strokeWidth={3} />
          {horizonHdg}
          <g clipPath="url(#ladderClip)">{ladder}</g>
        </g>
      </g>
      {/* bank scale (fixed) + roll index */}
      <path d={`M ${CX - 225 * Math.sin(Math.PI / 6)} ${CY - 225 * Math.cos(Math.PI / 6)} A 225 225 0 0 1 ${CX + 225 * Math.sin(Math.PI / 6)} ${CY - 225 * Math.cos(Math.PI / 6)}`} fill="none" stroke={C.white} strokeWidth={3} />
      {bankTicks}
      <path d={`M ${CX} ${CY - 226} l -14 -22 h 28 z`} fill={C.yellow} />
      <g transform={`rotate(${-roll} ${CX} ${CY})`}>
        <path d={`M ${CX} ${CY - 222} l -16 26 h 32 z`} fill="none" stroke={C.yellow} strokeWidth={4} />
        <rect x={CX - 18 + Math.max(-14, Math.min(14, roll * 0.25))} y={CY - 192} width={36} height={9} fill="none" stroke={C.yellow} strokeWidth={4} />
      </g>
      {Math.abs(roll) > 33 && (
        <text x={CX} y={300} fill={C.amber} fontSize={28} textAnchor="middle">BANK</text>
      )}
      {fd && (
        <g stroke={C.green} strokeWidth={5}>
          <line x1={CX - 130} y1={CY + Math.max(-60, Math.min(60, (vs > 0 ? -1 : 1) * 2))} x2={CX + 130} y2={CY + Math.max(-60, Math.min(60, (vs > 0 ? -1 : 1) * 2))} />
          <line x1={CX + Math.max(-60, Math.min(60, -roll * 0.6))} y1={CY - 130} x2={CX + Math.max(-60, Math.min(60, -roll * 0.6))} y2={CY + 130} />
        </g>
      )}
      {/* aircraft symbol */}
      <g fill="#000" stroke={C.yellow} strokeWidth={5}>
        <path d={`M ${CX - 160} ${CY - 6} h 95 v 34 h -14 v -20 h -81 z`} />
        <path d={`M ${CX + 160} ${CY - 6} h -95 v 34 h 14 v -20 h 81 z`} />
        <rect x={CX - 8} y={CY - 8} width={16} height={16} />
      </g>
      {agl < 2500 && !onGround && (
        <text x={CX} y={680} fill={agl < 400 ? C.amber : C.green} fontSize={38} textAnchor="middle">
          {agl < 50 ? Math.round(agl) : agl < 400 ? Math.round(agl / 5) * 5 : Math.round(agl / 10) * 10}
        </text>
      )}

      {/* Speed tape */}
      <rect x={130} y={225} width={120} height={490} fill={C.tape} />
      <g clipPath="url(#spdClip)">
        {spdTicks}
        {vmaxY > 225 && (
          <g>
            <rect x={250} y={225} width={14} height={Math.max(0, vmaxY - 225)} fill={C.red} />
            {Array.from({ length: 40 }, (_, i) => vmaxY - 14 - i * 28).filter((y) => y > 210).map((y) => (
              <rect key={y} x={250} y={y} width={14} height={14} fill="#000" />
            ))}
          </g>
        )}
        {!onGround && vlsY < 715 && (
          <rect x={250} y={vlsY} width={8} height={Math.max(0, 715 - vlsY)} fill={C.amber} opacity={0.9} />
        )}
        {!onGround && (
          <path d={`M 252 ${spdTargetY} l 24 -14 v 28 z`} fill={spdColor} />
        )}
      </g>
      <line x1={130} y1={225} x2={268} y2={225} stroke={C.white} strokeWidth={3} />
      <line x1={130} y1={715} x2={268} y2={715} stroke={C.white} strokeWidth={3} />
      {/* speed reference + trend */}
      <path d={`M 110 ${CY} h 160 M 270 ${CY} l 22 -12 M 270 ${CY} l 22 12`} stroke={C.yellow} strokeWidth={5} fill="none" />
      {Math.abs(trend) > 2 && !onGround && (
        <g stroke={C.yellow} strokeWidth={4} fill="none">
          <line x1={262} y1={CY} x2={262} y2={CY - Math.max(-230, Math.min(230, trend * PX_KT))} />
          <path d={`M 252 ${CY - Math.max(-230, Math.min(230, trend * PX_KT)) + (trend > 0 ? 14 : -14)} L 262 ${CY - Math.max(-230, Math.min(230, trend * PX_KT))} L 272 ${CY - Math.max(-230, Math.min(230, trend * PX_KT)) + (trend > 0 ? 14 : -14)}`} />
        </g>
      )}
      {state.apSpd != null && (spdTargetY < 225 || spdTargetY > 715) && (
        <text x={190} y={spdTargetY < 225 ? 212 : 748} fill={C.cyan} fontSize={30} textAnchor="middle">
          {Math.round(spdTarget)}
        </text>
      )}
      {ias < 30 && (
        <text x={190} y={CY + 12} fill={C.white} fontSize={30} textAnchor="middle" opacity={0.0}>
          -
        </text>
      )}
      {mach > 0.5 && (
        <text x={190} y={770} fill={C.green} fontSize={34} textAnchor="middle">
          {mach.toFixed(3).slice(1, 4)}
        </text>
      )}

      {/* Altitude tape */}
      <rect x={755} y={225} width={100} height={490} fill={C.tape} />
      <g clipPath="url(#altClip)">
        {altTicks}
        {Math.abs(altTgtY - CY) < 260 && (
          <rect x={758} y={altTgtY - 22} width={30} height={44} fill="none" stroke={altColor} strokeWidth={4} />
        )}
      </g>
      <line x1={755} y1={225} x2={860} y2={225} stroke={C.white} strokeWidth={3} />
      <line x1={755} y1={715} x2={860} y2={715} stroke={C.white} strokeWidth={3} />
      <text x={808} y={212} fill={altColor} fontSize={32} textAnchor="middle">
        {fmtAlt(tgtAlt)}
      </text>
      {/* altitude readout window */}
      <g>
        <path d={`M 740 ${CY - 26} h 92 v -22 h 52 v 96 h -52 v -22 h -92 z`} fill="#000" stroke={C.yellow} strokeWidth={4} />
        <text x={828} y={CY + 15} fill={C.green} fontSize={44} textAnchor="end">
          {String(altHundreds).padStart(3, " ")}
        </text>
        <svg x={832} y={CY - 46} width={50} height={92} viewBox="0 0 50 92">
          {[-2, -1, 0, 1, 2].map((i) => {
            const v = (drumBase + 100 - i * 20) % 100;
            const y = 46 + 12 + (i + drumFrac) * 34;
            return (
              <text key={i} x={4} y={y} fill={C.green} fontSize={32} fontFamily={FONT}>
                {String(v).padStart(2, "0")}
              </text>
            );
          })}
        </svg>
      </g>
      <g>
        <rect x={755} y={760} width={110} height={44} fill="none" stroke={C.yellow} strokeWidth={0} />
        <text x={810} y={792} fill={alt >= 18000 ? C.cyan : C.cyan} fontSize={30} textAnchor="middle">
          {alt >= 18000 ? "STD" : "QNH 1013"}
        </text>
        {alt >= 18000 && <rect x={772} y={764} width={76} height={38} fill="none" stroke={C.yellow} strokeWidth={3} />}
      </g>

      {/* VSI */}
      <path d="M 880 255 h 40 l 30 120 v 190 l -30 120 h -40 z" fill={C.tape} />
      {[1000, 2000, 6000, -1000, -2000, -6000].map((v) => (
        <g key={v}>
          <line x1={882} y1={CY - vsPx(v)} x2={898} y2={CY - vsPx(v)} stroke={C.white} strokeWidth={3} />
          <text x={905} y={CY - vsPx(v) + 10} fill={C.white} fontSize={24}>
            {Math.abs(v) / 1000}
          </text>
        </g>
      ))}
      <line x1={882} y1={CY} x2={904} y2={CY} stroke={C.yellow} strokeWidth={5} />
      <line x1={985} y1={CY} x2={900} y2={vsY} stroke={Math.abs(vs) > 6000 ? C.amber : C.green} strokeWidth={5} />
      {Math.abs(vs) >= 200 && (
        <g>
          <rect x={900} y={vsY + (vs > 0 ? -44 : 6)} width={48} height={36} fill="#000" />
          <text x={924} y={vsY + (vs > 0 ? -16 : 34)} fill={C.green} fontSize={28} textAnchor="middle">
            {Math.round(Math.abs(vs) / 100)}
          </text>
        </g>
      )}

      {/* Heading tape */}
      <rect x={312} y={755} width={376} height={80} fill={C.tape} />
      <g clipPath="url(#hdgClip)">
        {hdgTicks}
        {selHdgX != null && <path d={`M ${selHdgX} 778 l -13 -22 h 26 z`} fill={C.cyan} />}
        <path d={`M ${trkX} 790 l 10 16 l -10 16 l -10 -16 z`} fill="none" stroke={C.green} strokeWidth={3} />
      </g>
      <line x1={CX} y1={740} x2={CX} y2={790} stroke={C.yellow} strokeWidth={6} />

      {sys.pfdWarn && (
        <g className="pfd-warn">
          <rect x={CX - 170} y={608} width={340} height={56} fill="#000" stroke={sys.pfdWarn === "TRAFFIC" ? C.amber : C.red} strokeWidth={3} />
          <text x={CX} y={648} fill={sys.pfdWarn === "TRAFFIC" ? C.amber : C.red} fontSize={36} fontWeight={700} textAnchor="middle">
            {sys.pfdWarn}
          </text>
        </g>
      )}

      {!state.simRunning && (
        <text x={CX} y={880} fill={C.amber} fontSize={30} textAnchor="middle">
          SIM FREEZE
        </text>
      )}
    </svg>
  );
}
