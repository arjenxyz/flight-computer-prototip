import { useEffect, useState } from "react";
import { useNav } from "../store/navState";
import { audioBus } from "../audio/audioBus";
import type { EcpKey } from "../link/protocol";

const ECP_KEYS: EcpKey[] = ["ENG", "BLEED", "PRESS", "ELEC", "HYD", "WHEEL", "CRUISE", "STS"];

function pad(n: number) {
  return String(Math.floor(n)).padStart(2, "0");
}

/** Lower main panel: chrono, landing gear, autobrake, route plate. */
export function LowerPanel() {
  const { state, sys, systems } = useNav();
  const ac = state.aircraft;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 500);
    return () => clearInterval(id);
  }, []);
  const p = ac.phase;
  const gearDown = sys.gearPos > 0.99;
  const transit = !gearDown && sys.gearPos > 0.01;
  const et = state.simElapsedSec;
  const ab = p === "PARKED" || p === "TAXI" || p === "TAKEOFF" ? "MAX" : p === "APPROACH" || p === "LANDING" ? "MED" : "";
  const meta = state.routeMeta;

  return (
    <section className="lower">
      <div className="plate chrono">
        <div className="plate-title">CLOCK</div>
        <div className="seg big">{pad(now.getUTCHours())}:{pad(now.getUTCMinutes())}<small>{pad(now.getUTCSeconds())}</small></div>
        <div className="seg small">ET {pad(et / 3600)}:{pad((et / 60) % 60)}</div>
      </div>

      <div className="plate route">
        <div className="plate-title">FLT PLN</div>
        <div className="route-line">
          <span className="apt">{meta?.from.icao ?? "----"}</span>
          <span className="arrow">▸</span>
          <span className="apt">{meta?.to.icao ?? "----"}</span>
        </div>
        <div className="route-sub">
          {meta ? `${Math.round(meta.distanceNm)} NM · FL${Math.round(meta.cruiseAltFt / 100)} · ${meta.source}` : "NO ROUTE"}
        </div>
      </div>

      <div className="plate autobrk">
        <div className="plate-title">AUTO/BRK</div>
        <div className="ab-row">
          {["LO", "MED", "MAX"].map((m) => (
            <div key={m} className="ab-btn">
              <span>{m}</span>
              <i className={ab === m ? "lamp green" : "lamp"} />
            </div>
          ))}
        </div>
      </div>

      <div className="plate ecp">
        <div className="plate-title">ECAM CONTROL</div>
        <div className="ecp-row">
          {ECP_KEYS.map((k) => (
            <button key={k} type="button" className={`ecp-btn ${sys.sdPage === k ? "on" : ""}`} onClick={() => systems.ecp(k)}>
              {k === "CRUISE" ? "CRZ" : k}
            </button>
          ))}
        </div>
        <div className="ecp-row">
          <button type="button" className={`ecp-btn clr ${sys.alerts.some((a) => !a.cleared) ? "on" : ""}`} onClick={() => systems.ecp("CLR")}>
            CLR
          </button>
          <button type="button" className="ecp-btn" onClick={() => systems.ecp("RCL")}>
            RCL
          </button>
          <button type="button" className="ecp-btn" onClick={() => systems.ecp("ALL")}>
            ALL
          </button>
          <button
            type="button"
            className={`ecp-btn audio ${sys.audio.unlocked && !sys.audio.muted ? "on" : "off"}`}
            onClick={() => {
              if (!sys.audio.unlocked) void audioBus.unlock().then((ok) => systems.setAudio({ unlocked: ok, muted: false }));
              else systems.setAudio({ muted: !sys.audio.muted });
            }}
          >
            {sys.audio.unlocked ? (sys.audio.muted ? "AUDIO OFF" : "AUDIO ON") : "AUDIO ▶"}
          </button>
        </div>
      </div>

      <div className="plate gear">
        <div className="plate-title">LDG GEAR</div>
        <div className="gear-tri">
          {[0, 1, 2].map((i) => (
            <div key={i} className={`tri ${gearDown ? "dn" : transit ? "unlk" : ""}`}>
              {gearDown ? "▼" : transit ? "UNLK" : ""}
            </div>
          ))}
        </div>
        <div className={`gear-lever ${sys.gearLever ? "down" : "up"}`} onClick={() => systems.setGear(!sys.gearLever)}>
          <span className="lever-knob" />
        </div>
      </div>
    </section>
  );
}
