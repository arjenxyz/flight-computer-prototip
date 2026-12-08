import { useState } from "react";
import { NavProvider } from "./store/navState";
import { PFD } from "./displays/PFD";
import { ND } from "./displays/ND";
import { EWD, SD } from "./displays/ECAM";
import { Glareshield } from "./displays/Glareshield";
import { LowerPanel } from "./displays/LowerPanel";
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

function Cockpit() {
  const [code] = useState(getPairCode);
  const { status, lastRx, dim } = useRemoteLink(code);
  return (
    <div className="cockpit" style={{ ["--dim" as string]: dim }}>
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
      </main>
      <LowerPanel />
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
