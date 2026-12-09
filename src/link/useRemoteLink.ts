import { useEffect, useRef, useState } from "react";
import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { useNav } from "../store/navState";
import { iasFromTas, machFromTas } from "../lib/air";
import type { NavState, RangeNm } from "../types/navigation";
import type { AircraftSystems } from "../systems/aircraftSystems";
import { isLessonId, type Instructor } from "../training/instructor";
import { audioBus } from "../audio/audioBus";
import {
  PAIR_ALPHABET,
  PROTOCOL_VERSION,
  SOUND_IDS,
  channelName,
  isValidCode,
  type FccCommand,
  type LessonId,
  type PhoneControlData,
  type Telemetry,
} from "./protocol";

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

let client: SupabaseClient | null = null;
function supabase(): SupabaseClient | null {
  if (!URL || !KEY) return null;
  client ??= createClient(URL, KEY, { auth: { persistSession: false } });
  return client;
}

function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => PAIR_ALPHABET[b % PAIR_ALPHABET.length]).join("");
}

export function getPairCode(): string {
  const fromUrl = new URLSearchParams(location.search).get("code")?.toUpperCase();
  if (fromUrl && isValidCode(fromUrl)) {
    localStorage.setItem("fcc.pair", fromUrl);
    return fromUrl;
  }
  const saved = localStorage.getItem("fcc.pair");
  if (saved && isValidCode(saved)) return saved;
  const c = newCode();
  localStorage.setItem("fcc.pair", c);
  return c;
}

export function rotatePairCode(): string {
  const c = newCode();
  localStorage.setItem("fcc.pair", c);
  return c;
}

export function buildTelemetry(s: NavState, sys?: AircraftSystems, trn?: Instructor): Telemetry {
  const ac = s.aircraft;
  const alt = ac.attitude.altitudeFt;
  return {
    v: PROTOCOL_VERSION,
    ts: Date.now(),
    alt: Math.round(alt),
    vs: Math.round(ac.attitude.verticalSpeedFpm),
    ias: Math.round(iasFromTas(ac.tas, alt)),
    gs: Math.round(ac.groundSpeed),
    tas: Math.round(ac.tas),
    mach: Math.round(machFromTas(ac.tas, alt) * 1000) / 1000,
    hdg: Math.round(ac.heading),
    trk: Math.round(ac.track),
    pitch: Math.round(ac.attitude.pitch * 10) / 10,
    roll: Math.round(ac.attitude.roll * 10) / 10,
    phase: ac.phase,
    lat: ac.position.lat,
    lon: ac.position.lon,
    toWpt: s.toWaypoint?.ident ?? null,
    toDist: s.toWaypoint ? Math.round(s.toWaypoint.distanceNm * 10) / 10 : null,
    toEteSec: s.toWaypoint && Number.isFinite(s.toWaypoint.eteSeconds) ? Math.round(s.toWaypoint.eteSeconds) : null,
    windDir: Math.round(ac.wind.direction),
    windSpd: Math.round(ac.wind.speed),
    mode: s.displayMode,
    rangeNm: s.rangeNm,
    paused: !s.simRunning,
    simRate: s.simRate,
    fcu: { hdg: s.hdgHold ? s.hdgHoldTarget : null, spd: s.apSpd, alt: s.apAlt },
    fly: s.phoneLink.engaged,
    route: s.routeMeta
      ? {
          dep: s.routeMeta.from.icao,
          arr: s.routeMeta.to.icao,
          distNm: Math.round(s.routeMeta.distanceNm),
          source: s.routeMeta.source,
          wpts: s.flightPlan.waypoints.length,
          active: s.flightPlan.activeIndex,
        }
      : null,
    routeLoading: s.routeLoad.loading,
    routeError: s.routeLoad.error,
    sys: sys?.telemetry(),
    trn: trn?.telemetry(),
    lesson: trn ? ((trn.state.lesson as LessonId | null) ?? null) : undefined,
  };
}

export type LinkStatus = "NO_CONFIG" | "CONNECTING" | "WAITING" | "LINKED" | "ERROR";

export function useRemoteLink(code: string) {
  const { engine, systems, trainer, loadRoute, startTraining } = useNav();
  const [status, setStatus] = useState<LinkStatus>(supabase() ? "CONNECTING" : "NO_CONFIG");
  const [lastRx, setLastRx] = useState<number | null>(null);
  const [dim, setDim] = useState(1);
  const linkedRef = useRef(false);
  const loadRef = useRef(loadRoute);
  loadRef.current = loadRoute;
  const trnStartRef = useRef(startTraining);
  trnStartRef.current = startTraining;

  useEffect(() => {
    const sb = supabase();
    if (!sb) return;
    let ch: RealtimeChannel | null = sb.channel(channelName(code), {
      config: { broadcast: { self: false, ack: false }, presence: { key: "monitor" } },
    });

    const onCmd = (cmd: FccCommand) => {
      setLastRx(Date.now());
      switch (cmd.t) {
        case "LOAD_ROUTE":
          void loadRef.current(cmd.dep, cmd.arr);
          break;
        case "SET_MODE":
          engine.setDisplayMode(cmd.mode);
          break;
        case "SET_RANGE":
          if ([10, 20, 40, 80, 160, 320].includes(cmd.rangeNm)) engine.setRange(cmd.rangeNm as RangeNm);
          break;
        case "PAUSE":
          engine.setPausedState(cmd.paused);
          break;
        case "RESET":
          engine.reset();
          break;
        case "SIM_RATE":
          engine.setSimRate(cmd.rate);
          break;
        case "FCU_HDG":
          engine.setHdgHold(cmd.hdg != null, cmd.hdg);
          break;
        case "FCU_SPD":
          engine.setSelectedSpeed(cmd.spd);
          break;
        case "FCU_ALT":
          engine.setSelectedAltitude(cmd.alt);
          break;
        case "ENGAGE_FLY":
          engine.setPhoneEnabled(true);
          engine.setPhoneConnected(true);
          engine.setPhoneEngaged(cmd.enabled);
          break;
        case "DIM":
          setDim(Math.max(0.2, Math.min(1, cmd.level)));
          break;
        case "PING":
          break;
        case "FLAPS":
          systems.setFlaps(cmd.pos);
          break;
        case "GEAR":
          systems.setGear(cmd.down);
          break;
        case "SPDBRK":
          systems.setSpeedbrake(cmd.pos);
          break;
        case "AUTO_CREW":
          systems.setAutoCrew(cmd.enabled);
          break;
        case "MASTER":
          systems.master(cmd.which);
          break;
        case "ECP":
          systems.ecp(cmd.key);
          break;
        case "ECAM_DO":
          systems.ecamDo(cmd.id, cmd.idx);
          break;
        case "FAIL":
          systems.setFailure(cmd.id, cmd.active);
          break;
        case "FAIL_RANDOM":
          systems.setRandomFailures(cmd.enabled);
          break;
        case "FAIL_CLEAR":
          systems.clearFailures();
          break;
        case "AUDIO":
          systems.setAudio({ volume: cmd.volume, muted: cmd.muted });
          void audioBus.unlock().then((ok) => systems.setAudio({ unlocked: ok }));
          break;
        case "SOUND_TEST":
          if (SOUND_IDS.includes(cmd.id)) systems.soundTest(cmd.id);
          break;
        case "TRN_START": {
          const ok = (x: unknown) => typeof x === "string" && /^[A-Z0-9]{3,4}$/i.test(x);
          if (ok(cmd.dep) && ok(cmd.arr)) void trnStartRef.current(cmd.dep, cmd.arr);
          else void trnStartRef.current();
          break;
        }
        case "TRN_STOP":
          trainer.stop();
          break;
        case "TRN_ACK":
          trainer.ack();
          break;
        case "TRN_LESSON":
          trainer.showLesson(isLessonId(cmd.id) ? cmd.id : null);
          break;
      }
      void ch?.send({ type: "broadcast", event: "tlm", payload: buildTelemetry(engine.getState(), systems, trainer) });
    };

    ch.on("broadcast", { event: "cmd" }, ({ payload }) => onCmd(payload as FccCommand))
      .on("broadcast", { event: "ctl" }, ({ payload }) => {
        setLastRx(Date.now());
        engine.applyPhoneControl(payload as PhoneControlData);
      })
      .on("presence", { event: "sync" }, () => {
        const remotes = ch?.presenceState()["remote"] ?? [];
        const linked = remotes.length > 0;
        linkedRef.current = linked;
        setStatus(linked ? "LINKED" : "WAITING");
        engine.setPhoneConnected(linked);
        if (!linked) engine.setPhoneEngaged(false);
      })
      .subscribe((s) => {
        if (s === "SUBSCRIBED") {
          setStatus("WAITING");
          void ch?.track({ role: "monitor", at: Date.now() });
        } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") {
          setStatus("ERROR");
        }
      });

    const tlm = setInterval(() => {
      if (!linkedRef.current) return;
      void ch?.send({ type: "broadcast", event: "tlm", payload: buildTelemetry(engine.getState(), systems, trainer) });
    }, 250);

    return () => {
      clearInterval(tlm);
      const c = ch;
      ch = null;
      if (c) void sb.removeChannel(c);
    };
  }, [code, engine, systems, trainer]);

  return { status, lastRx, dim };
}
