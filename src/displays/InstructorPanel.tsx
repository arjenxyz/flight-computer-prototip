import { useEffect, useMemo, useState, type ReactElement } from "react";
import { useNav } from "../store/navState";
import { LESSONS, lessonById } from "../training/lessons";
import { fmtAlt } from "../training/flightPlan";
import type { Targets } from "../training/instructor";

type Tab = "STEP" | "PLAN" | "LESSONS" | "ROUTE";

const PRESETS: { dep: string; arr: string; note: string }[] = [
  { dep: "LTFJ", arr: "LTAI", note: "kısa, kolay (~250 NM)" },
  { dep: "LTBA", arr: "LTAC", note: "kısa iç hat, Ankara yüksek (3125 ft)" },
  { dep: "LTFM", arr: "LTBJ", note: "kısa iç hat" },
  { dep: "LTFM", arr: "LHBP", note: "orta, yurt dışı (~550 NM)" },
  { dep: "EDDF", arr: "EGLL", note: "batıya: çift FL" },
  { dep: "LTFM", arr: "OMDB", note: "uzun: step climb" },
];

const FLAPS = ["0", "1", "2", "3", "FULL"];

function Row({ label, target, now, ok }: { label: string; target: string; now: string; ok: boolean | null }) {
  return (
    <div className="trn-row">
      <span className="trn-row-l">{label}</span>
      <span className="trn-row-t">{target}</span>
      <span className={`trn-row-n ${ok == null ? "" : ok ? "ok" : "off"}`}>{now}</span>
    </div>
  );
}

function TargetsTable({ t }: { t: Targets }) {
  const { state, sys } = useNav();
  const ac = state.aircraft;
  const alt = ac.attitude.altitudeFt;
  const rows: ReactElement[] = [];
  if (t.fcuAlt != null) {
    const ok = state.apAlt != null && Math.abs(state.apAlt - t.fcuAlt) <= 100;
    rows.push(<Row key="fcu" label="FCU ALT" target={String(t.fcuAlt)} now={state.apAlt == null ? "MANAGED" : String(state.apAlt)} ok={ok} />);
  }
  if (t.alt != null) rows.push(<Row key="alt" label="İRTİFA" target={fmtAlt(t.alt)} now={fmtAlt(alt)} ok={Math.abs(alt - t.alt) < 1000} />);
  if (t.mach != null) {
    const m = sys.mach;
    rows.push(<Row key="m" label="MACH" target={`M${t.mach.toFixed(2)}`} now={`M${m.toFixed(2)}`} ok={Math.abs(m - t.mach) < 0.03} />);
  } else if (t.spd != null) {
    rows.push(<Row key="s" label="HIZ (IAS)" target={`${t.spd} kt`} now={`${Math.round(sys.ias)} kt`} ok={t.spd === 0 ? sys.ias < 3 : Math.abs(sys.ias - t.spd) < 20} />);
  }
  if (t.flaps != null) rows.push(<Row key="f" label="FLAP" target={FLAPS[t.flaps]} now={FLAPS[sys.flapLever]} ok={sys.flapLever === t.flaps} />);
  if (t.gear != null) rows.push(<Row key="g" label="TAKIM" target={t.gear ? "DOWN" : "UP"} now={sys.gearLever ? "DOWN" : "UP"} ok={sys.gearLever === t.gear} />);
  rows.push(
    <Row
      key="vs"
      label="DİKEY HIZ"
      target="—"
      now={`${ac.attitude.verticalSpeedFpm > 0 ? "+" : ""}${Math.round(ac.attitude.verticalSpeedFpm / 10) * 10} fpm`}
      ok={null}
    />,
  );
  if (state.toWaypoint) {
    rows.push(
      <Row
        key="nav"
        label="NAV"
        target={`${state.toWaypoint.ident}`}
        now={`${String(Math.round(state.toWaypoint.bearing)).padStart(3, "0")}° ${state.toWaypoint.distanceNm.toFixed(0)} NM`}
        ok={null}
      />,
    );
  }
  return (
    <div className="trn-targets">
      <div className="trn-row head">
        <span className="trn-row-l" />
        <span className="trn-row-t">HEDEF</span>
        <span className="trn-row-n">ŞİMDİ</span>
      </div>
      {rows}
    </div>
  );
}

function StepTab({ openLesson }: { openLesson: (id: string) => void }) {
  const { trn, trainer } = useNav();
  const v = trn.view;
  if (!trn.on || !v) return null;
  const groups = Array.from(new Set(trn.steps.map((s) => s.group)));
  return (
    <div className="trn-step">
      <div className="trn-progress">
        {groups.map((g) => {
          const idxs = trn.steps.map((s, i) => (s.group === g ? i : -1)).filter((i) => i >= 0);
          const state = trn.idx > idxs[idxs.length - 1] ? "done" : trn.idx >= idxs[0] ? "now" : "";
          return (
            <span key={g} className={`trn-pg ${state}`}>
              {g}
            </span>
          );
        })}
      </div>
      <div className="trn-count">
        ADIM {trn.idx + 1}/{trn.steps.length} · NOT {trn.score}
      </div>
      <div className="trn-title">{v.title}</div>
      {v.wait && <div className="trn-wait">SIRADA · {v.wait}</div>}
      <div className="trn-say">
        <b>{v.wait ? "HAZIRLAN:" : "YAP:"}</b> {v.say}
      </div>
      {trn.warn && (
        <div className="trn-warn">
          <b>⚠ {trn.warn.msg}</b>
          <div>{trn.warn.why}</div>
        </div>
      )}
      <div className="trn-why">
        <b>NEDEN?</b> {v.why}
      </div>
      {v.how && <div className="trn-how">{v.how}</div>}
      {trn.debrief && (
        <div className="trn-debrief">
          {trn.debrief.map((l) => (
            <div key={l} className={l.startsWith("✗") ? "bad" : ""}>
              {l}
            </div>
          ))}
        </div>
      )}
      {trn.gate && (
        <div className="trn-gate">
          {trn.gate.items.map((i) => (
            <span key={i.label} className={i.ok ? "ok" : "off"}>
              {i.ok ? "✓" : "✗"} {i.label}
            </span>
          ))}
        </div>
      )}
      <TargetsTable t={v.targets} />
      <div className="trn-buttons">
        {v.action === "ACK" && !v.wait && (
          <button className="trn-btn primary" onClick={() => trainer.ack()}>
            TAMAM ⏎
          </button>
        )}
        {v.lesson && (
          <button className="trn-btn" onClick={() => openLesson(v.lesson as string)}>
            DERS: {lessonById(v.lesson)?.title.split(" (")[0] ?? v.lesson}
          </button>
        )}
      </div>
      <div className="trn-feed">
        {trn.feed.slice(-4).map((f, i) => (
          <div key={`${i}-${f}`} className={f.startsWith("✗") ? "bad" : "good"}>
            {f}
          </div>
        ))}
      </div>
    </div>
  );
}

function PlanTab() {
  const { trn, state } = useNav();
  const p = trn.plan;
  if (!p) return <div className="trn-empty">Önce bir ders başlat (ROTA sekmesi).</div>;
  const active = state.toWaypoint?.ident;
  return (
    <div className="trn-plan">
      <div className="trn-kv">
        <span>ROTA</span>
        <b>
          {p.dep} → {p.arr} · {p.totalNm} NM · ~{p.estMinutes} dk
        </b>
        <span>KURS</span>
        <b>
          {String(p.courseDeg).padStart(3, "0")}° ({p.eastbound ? "doğu → tek FL" : "batı → çift FL"})
        </b>
        <span>SEYİR</span>
        <b>
          {fmtAlt(p.initialCruiseFt)}
          {p.stepAtNm != null ? ` → ${fmtAlt(p.cruiseFt)} (${p.stepAtNm} NM)` : ""} · M{p.cruiseMach.toFixed(2)}
        </b>
        <span>SID</span>
        <b>{fmtAlt(p.sidAltFt)}, 250 kt</b>
        <span>TOD</span>
        <b>varışa {p.todNm} NM</b>
        <span>STAR</span>
        <b>
          {fmtAlt(p.descentClrFt)} → {p.appAltFt} ft
        </b>
        <span>HIZLAR</span>
        <b>
          V1 {p.v1} · VR {p.vr} · V2 {p.v2} · Vapp {p.vapp}
        </b>
      </div>
      <div className="trn-fixes">
        <div className="trn-fix head">
          <span>NOKTA</span>
          <span>NM</span>
          <span>İRTİFA</span>
          <span>HIZ</span>
        </div>
        {p.fixes.map((f, i) => (
          <div key={`${f.ident}-${i}`} className={`trn-fix ${f.segment} ${f.ident === active ? "active" : ""}`}>
            <span>
              <i>{f.segment}</i> {f.ident}
            </span>
            <span>{f.cumNm}</span>
            <span>{fmtAlt(f.alt)}</span>
            <span>{f.mach != null ? `M${f.mach.toFixed(2)}` : f.spd ? `${f.spd}` : "—"}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function LessonsTab({ openLesson }: { openLesson: (id: string) => void }) {
  return (
    <div className="trn-lessons">
      {LESSONS.map((l) => (
        <button key={l.id} className="trn-lesson-item" onClick={() => openLesson(l.id)}>
          {l.title}
        </button>
      ))}
    </div>
  );
}

function RouteTab({ onStarted }: { onStarted: () => void }) {
  const { state, trn, trainer, startTraining } = useNav();
  const meta = state.routeMeta;
  const [dep, setDep] = useState(meta?.from.icao !== "DEMO" ? meta?.from.icao ?? "" : "");
  const [arr, setArr] = useState(meta?.to.icao !== "DEMO" ? meta?.to.icao ?? "" : "");
  const [busy, setBusy] = useState(false);
  const go = async (d?: string, a?: string) => {
    setBusy(true);
    await startTraining(d, a);
    setBusy(false);
    onStarted();
  };
  return (
    <div className="trn-route">
      <div className="trn-sub">Nereden nereye uçmak istiyorsun? (ICAO kodu)</div>
      <div className="trn-route-in">
        <input value={dep} maxLength={4} placeholder="LTFM" onChange={(e) => setDep(e.target.value.toUpperCase())} />
        <span>→</span>
        <input value={arr} maxLength={4} placeholder="LTAI" onChange={(e) => setArr(e.target.value.toUpperCase())} />
        <button className="trn-btn primary" disabled={busy || dep.length < 3 || arr.length < 3} onClick={() => void go(dep, arr)}>
          {busy ? "YÜKLENİYOR…" : "DERSİ BAŞLAT"}
        </button>
      </div>
      {state.routeLoad.error && <div className="trn-warn">ROTA YÜKLENEMEDİ: {state.routeLoad.error}</div>}
      <div className="trn-sub">Hazır eğitim rotaları</div>
      <div className="trn-presets">
        {PRESETS.map((p) => (
          <button key={`${p.dep}${p.arr}`} className="trn-preset" disabled={busy} onClick={() => void go(p.dep, p.arr)}>
            <b>
              {p.dep} → {p.arr}
            </b>
            <span>{p.note}</span>
          </button>
        ))}
      </div>
      {meta && meta.from.icao !== "DEMO" && (
        <button className="trn-btn" disabled={busy} onClick={() => void go()}>
          Yüklü rotayla başla: {meta.from.icao} → {meta.to.icao}
        </button>
      )}
      {trn.on && (
        <button className="trn-btn danger" onClick={() => trainer.stop()}>
          DERSİ BİTİR (otomatik uçuşa dön)
        </button>
      )}
      <div className="trn-how">
        Telefondan da başlatabilirsin: Flight Deck → Instructor. Klavye: T panel · Enter TAMAM · W/S FCU ALT · F/V flap · G takım
      </div>
    </div>
  );
}

function LessonOverlay() {
  const { trn, trainer } = useNav();
  const l = lessonById(trn.lesson);
  if (!l) return null;
  return (
    <div className="trn-lesson">
      <div className="trn-lesson-head">
        <span>DERS</span>
        <button className="trn-x" onClick={() => trainer.showLesson(null)}>
          ✕
        </button>
      </div>
      <div className="trn-title">{l.title}</div>
      {l.body.map((b) => (
        <p key={b}>{b}</p>
      ))}
    </div>
  );
}

/** Right-hand instructor column. */
export function InstructorPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { trn, trainer } = useNav();
  const [tab, setTab] = useState<Tab>(trn.on ? "STEP" : "ROUTE");
  const effTab: Tab = !trn.on && (tab === "STEP" || tab === "PLAN") ? "ROUTE" : tab;
  const openLesson = (id: string) => trainer.showLesson(id);
  const tabs = useMemo<{ id: Tab; label: string }[]>(
    () => [
      { id: "STEP", label: "ADIM" },
      { id: "PLAN", label: "PLAN" },
      { id: "LESSONS", label: "DERSLER" },
      { id: "ROUTE", label: "ROTA" },
    ],
    [],
  );
  useEffect(() => {
    if (trn.on) setTab("STEP");
  }, [trn.on]);
  if (!open) return null;
  return (
    <aside className="trn-panel">
      <div className="trn-head">
        <span className="trn-name">EĞİTMEN</span>
        <div className="trn-tabs">
          {tabs.map((t) => (
            <button
              key={t.id}
              className={`trn-tab ${effTab === t.id ? "on" : ""}`}
              disabled={!trn.on && (t.id === "STEP" || t.id === "PLAN")}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button className="trn-x" onClick={onClose} title="T">
          ✕
        </button>
      </div>
      <div className="trn-body">
        {effTab === "STEP" && <StepTab openLesson={openLesson} />}
        {effTab === "PLAN" && <PlanTab />}
        {effTab === "LESSONS" && <LessonsTab openLesson={openLesson} />}
        {effTab === "ROUTE" && <RouteTab onStarted={() => setTab("STEP")} />}
        <LessonOverlay />
      </div>
    </aside>
  );
}

/** Monitor keyboard shortcuts while the instructor is available. */
export function useInstructorKeys(toggle: () => void) {
  const { trainer, systems, sys } = useNav();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      const k = e.key.toLowerCase();
      if (k === "t") toggle();
      else if (!trainer.state.on) return;
      else if (e.key === "Enter") trainer.ack();
      else if (k === "w") trainer.nudgeAlt(e.shiftKey ? 100 : 1000);
      else if (k === "s") trainer.nudgeAlt(e.shiftKey ? -100 : -1000);
      else if (k === "f") systems.setFlaps(Math.min(4, sys.flapLever + 1));
      else if (k === "v") systems.setFlaps(Math.max(0, sys.flapLever - 1));
      else if (k === "g") systems.setGear(!sys.gearLever);
      else if (e.key === "Escape") trainer.showLesson(null);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, trainer, systems, sys.flapLever, sys.gearLever]);
}
