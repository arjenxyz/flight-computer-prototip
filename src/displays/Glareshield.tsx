import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { useNav } from "../store/navState";
import { iasFromTas, machFromTas } from "../lib/air";
import type { LinkStatus } from "../link/useRemoteLink";

function Window({ label, value, managed, sub }: { label: string; value: string; managed: boolean; sub?: string }) {
  return (
    <div className="fcu-win">
      <div className="fcu-label">{label}</div>
      <div className="fcu-lcd">
        <span className="fcu-digits">{value}</span>
        <span className={`fcu-dot ${managed ? "on" : ""}`} />
      </div>
      {sub && <div className="fcu-sub">{sub}</div>}
    </div>
  );
}

function Lamp({ label, on, tone = "green" }: { label: string; on: boolean; tone?: "green" | "amber" | "red" }) {
  return (
    <div className="fcu-btn">
      <span>{label}</span>
      <i className={on ? `lamp ${tone}` : "lamp"} />
    </div>
  );
}

const STATUS_TXT: Record<LinkStatus, string> = {
  NO_CONFIG: "NO LINK CFG",
  CONNECTING: "CONNECTING",
  WAITING: "AWAITING REMOTE",
  LINKED: "REMOTE LINKED",
  ERROR: "LINK FAULT",
};

export function Glareshield({ code, status, lastRx }: { code: string; status: LinkStatus; lastRx: number | null }) {
  const { state, sys, systems } = useNav();
  const ac = state.aircraft;
  const alt = ac.attitude.altitudeFt;
  const mach = alt > 25000;
  const fly = state.phoneLink.engaged;
  const spd = state.apSpd != null
    ? mach
      ? machFromTas(state.apSpd, alt).toFixed(2).slice(1)
      : String(Math.round(iasFromTas(state.apSpd, alt))).padStart(3, "0")
    : "---";
  const hdg = state.hdgHold && state.hdgHoldTarget != null ? String(Math.round(state.hdgHoldTarget) % 360).padStart(3, "0") : "---";
  const altSel = String(state.apAlt ?? state.routeMeta?.cruiseAltFt ?? 35000).padStart(5, "0");
  const vs = Math.round(ac.attitude.verticalSpeedFpm / 100);
  const vsTxt = state.apAlt != null && Math.abs(state.apAlt - alt) > 200 ? `${vs >= 0 ? "+" : "-"}${String(Math.abs(vs)).padStart(2, "0")}oo` : "-----";
  const [blink, setBlink] = useState(false);
  useEffect(() => {
    if (!lastRx) return;
    setBlink(true);
    const t = setTimeout(() => setBlink(false), 180);
    return () => clearTimeout(t);
  }, [lastRx]);

  return (
    <header className="glareshield">
      <div className="gs-masters">
        <button type="button" className={`master warn ${sys.mwLit ? "lit" : ""}`} onClick={() => systems.master("WARN")}>
          MASTER<br />WARN
        </button>
        <button type="button" className={`master caut ${sys.mcLit ? "lit" : ""}`} onClick={() => systems.master("CAUT")}>
          MASTER<br />CAUT
        </button>
      </div>
      <div className="fcu">
        <Window label={mach ? "SPD  MACH" : "SPD  MACH"} value={spd} managed={state.apSpd == null} />
        <Window label="HDG   TRK" value={hdg} managed={!state.hdgHold} sub="LAT" />
        <div className="fcu-mid">
          <Lamp label="LOC" on={ac.phase === "APPROACH" || ac.phase === "LANDING"} />
          <Lamp label="AP1" on={!fly && ac.phase !== "PARKED" && ac.phase !== "TAXI"} />
          <Lamp label="AP2" on={false} />
          <Lamp label="A/THR" on={ac.phase !== "PARKED" && ac.phase !== "TAXI"} />
          <Lamp label="EXPED" on={false} />
          <Lamp label="APPR" on={ac.phase === "APPROACH" || ac.phase === "LANDING"} />
        </div>
        <Window label="ALT   LVL/CH" value={altSel} managed={state.apAlt == null} />
        <Window label="V/S   FPA" value={vsTxt} managed={false} />
      </div>
      <PairPlate code={code} status={status} rx={blink} />
    </header>
  );
}

function PairPlate({ code, status, rx }: { code: string; status: LinkStatus; rx: boolean }) {
  const [qr, setQr] = useState<string>("");
  useEffect(() => {
    QRCode.toDataURL(`arjenhub://flight?code=${code}`, {
      margin: 1,
      width: 132,
      color: { dark: "#e8e8e8", light: "#00000000" },
    }).then(setQr, () => setQr(""));
  }, [code]);
  return (
    <div className={`pair ${status === "LINKED" ? "linked" : ""}`}>
      {qr && <img src={qr} alt="" className="pair-qr" />}
      <div className="pair-info">
        <div className="pair-title">ARJENHUB REMOTE</div>
        <div className="pair-code">{code.slice(0, 3)} {code.slice(3)}</div>
        <div className="pair-status">
          <i className={`lamp ${status === "LINKED" ? "green" : status === "ERROR" || status === "NO_CONFIG" ? "amber" : ""} ${rx ? "rx" : ""}`} />
          {STATUS_TXT[status]}
        </div>
      </div>
    </div>
  );
}
