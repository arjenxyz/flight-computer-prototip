import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { NavState } from "../types/navigation";
import { FlightSimEngine, createInitialNavState } from "../simulation/flightSim";
import { fetchFlightRoute } from "../services/routeService";
import { AircraftSystems, type SystemsState } from "../systems/aircraftSystems";
import { Instructor, type TrainerState } from "../training/instructor";

export interface WxState {
  dep?: string;
  arr?: string;
}

interface NavContextValue {
  state: NavState;
  engine: FlightSimEngine;
  systems: AircraftSystems;
  sys: SystemsState;
  trainer: Instructor;
  trn: TrainerState;
  wx: WxState;
  loadRoute: (dep: string, arr: string) => Promise<void>;
  /** Start an instructor lesson; with dep/arr the route is loaded first. */
  startTraining: (dep?: string, arr?: string) => Promise<void>;
}

const NavContext = createContext<NavContextValue | null>(null);

export function NavProvider({ children }: { children: ReactNode }) {
  const engineRef = useRef<FlightSimEngine | null>(null);
  if (!engineRef.current) engineRef.current = new FlightSimEngine();
  const engine = engineRef.current;
  const sysRef = useRef<AircraftSystems | null>(null);
  if (!sysRef.current) sysRef.current = new AircraftSystems(engine);
  const systems = sysRef.current;
  const [sys, setSys] = useState<SystemsState>(() => systems.state);
  const trnRef = useRef<Instructor | null>(null);
  if (!trnRef.current) trnRef.current = new Instructor(engine, systems);
  const trainer = trnRef.current;
  const [trn, setTrn] = useState<TrainerState>(() => trainer.state);

  const [state, setState] = useState<NavState>(() => createInitialNavState());
  const [wx, setWx] = useState<WxState>({});

  useEffect(() => {
    const unsub = engine.onUpdate((s) => {
      systems.update(s);
      trainer.update(s, systems.state);
      setState(s);
    });
    const unsubTrn = trainer.onUpdate(setTrn);
    // React only needs systems at ~10 Hz (audio subscribes directly).
    const id = setInterval(() => setSys(systems.state), 100);
    engine.start();
    return () => {
      unsub();
      unsubTrn();
      clearInterval(id);
      engine.stop();
    };
  }, [engine, systems, trainer]);

  const value = useMemo<NavContextValue>(() => {
    const loadRoute = async (dep: string, arr: string) => {
      engine.setRouteLoading(true, null);
      try {
        const res = await fetchFlightRoute(dep, arr);
        engine.loadRoute(res.route);
        setWx({ dep: res.depMetar, arr: res.arrMetar });
      } catch (e) {
        engine.setRouteLoading(false, e instanceof Error ? e.message : String(e));
      }
    };
    return {
      state,
      engine,
      systems,
      sys,
      trainer,
      trn,
      wx,
      loadRoute,
      startTraining: async (dep?: string, arr?: string) => {
        if (dep && arr) {
          await loadRoute(dep, arr);
          if (engine.getState().routeLoad.error) return;
        }
        trainer.start();
      },
    };
  },
    [state, engine, systems, sys, trainer, trn, wx],
  );

  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}

export function useNav(): NavContextValue {
  const ctx = useContext(NavContext);
  if (!ctx) throw new Error("useNav must be used within NavProvider");
  return ctx;
}
