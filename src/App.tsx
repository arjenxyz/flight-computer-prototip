import { useCallback, useEffect, useState } from "react";
import { NavProvider, useNav } from "./store/navState";
import { audioBus } from "./audio/audioBus";
import { PFD } from "./displays/PFD";
import { ND } from "./displays/ND";
import { EWD, SD } from "./displays/ECAM";
import { Glareshield } from "./displays/Glareshield";
import { LowerPanel } from "./displays/LowerPanel";
import { SoundsPanel } from "./displays/SoundsPanel";
import { InstructorPanel, useInstructorKeys } from "./displays/InstructorPanel";
import { getPairCode, useRemoteLink } from "./link/useRemoteLink";
import "./App.css";

function DisplayUnit({ name, children, className = "" }: { name: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`du ${className}`}>
      <div className="du-bezel">
        <span className="screw tl" />
        <span className="screw tr" />
        <span className="screw bl" />
        <span className="screw br" />
        <div className="du-glass">{children}</div>
        <div className="du-foot">
          <span className="du-name">{name}</span>
          <span className="du-knob" />
        </div>
      </div>
    </div>
  );
}

/** Drives the aural warning system from the systems layer (direct subscription, no React lag). */
function useCockpitAudio() {
  const { systems } = useNav();
  useEffect(() => {
    const unsub = systems.onUpdate((s) => {
      audioBus.setVolume(s.audio.volume, s.audio.muted);
      audioBus.consume(s.events);
      audioBus.setCrc(s.crc && s.audio.unlocked && !s.audio.muted);
      audioBus.setEngines(s.n1[0], s.n1[1]);
    });
    audioBus.onCustomChange((ids) => systems.setCustomSounds(ids));
    void audioBus.loadCustom();
    // First click anywhere on the monitor enables sound.
    const unlock = () => void audioBus.unlock().then((ok) => ok && systems.setAudio({ unlocked: true }));
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      unsub();
      audioBus.setCrc(false);
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [systems]);
}

function FlightReport() {
  const { sys } = useNav();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const r = sys.report;
  if (!r || now - r.at > 30000) return null;
  const tone = r.grade === "BUTTER" || r.grade === "SMOOTH" ? "good" : r.grade === "FIRM" ? "ok" : "bad";
  return (
    <div className={`report ${tone}`}>
      <div className="report-title">FLIGHT REPORT</div>
      <div className="report-grade">{r.grade}</div>
      {r.lines.map((l) => (
        <div key={l} className="report-line">{l}</div>
      ))}
    </div>
  );
}

function AudioHint() {
  const { sys } = useNav();
  if (sys.audio.unlocked) return null;
  return <div className="audio-hint">SES İÇİN EKRANA BİR KEZ TIKLA · CLICK TO ENABLE AUDIO</div>;
}

function Cockpit() {
  useCockpitAudio();
  const [code] = useState(getPairCode);
  const { status, lastRx, dim } = useRemoteLink(code);
  const { trn } = useNav();
  const [trnOpen, setTrnOpen] = useState(false);
  const toggleTrn = useCallback(() => setTrnOpen((o) => !o), []);
  useInstructorKeys(toggleTrn);
  // A lesson started from the phone opens the panel on the monitor.
  useEffect(() => {
    if (trn.on || trn.lesson) setTrnOpen(true);
  }, [trn.on, trn.lesson]);
  return (
    <div className={`cockpit ${trnOpen ? "with-trn" : ""}`} style={{ ["--dim" as string]: dim }}>
      <Glareshield code={code} status={status} lastRx={lastRx} />
      <main className="panel">
        <DisplayUnit name="PFD">
          <PFD />
        </DisplayUnit>
        <DisplayUnit name="ND">
          <ND />
        </DisplayUnit>
        <div className="ecam-col">
          <DisplayUnit name="E/WD" className="ecam">
            <EWD />
          </DisplayUnit>
          <DisplayUnit name="SD" className="ecam">
            <SD />
          </DisplayUnit>
        </div>
        <InstructorPanel open={trnOpen} onClose={() => setTrnOpen(false)} />
      </main>
      {!trnOpen && (
        <button className="trn-fab" onClick={toggleTrn}>
          EĞİTMEN ▸
        </button>
      )}
      <LowerPanel />
      <FlightReport />
      <AudioHint />
      <SoundsPanel />
    </div>
  );
}

export default function App() {
  return (
    <NavProvider>
      <Cockpit />
    </NavProvider>
  );
}
