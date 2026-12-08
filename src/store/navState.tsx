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

export interface WxState {
  dep?: string;
  arr?: string;
}

interface NavContextValue {
  state: NavState;
  engine: FlightSimEngine;
  wx: WxState;
  loadRoute: (dep: string, arr: string) => Promise<void>;
}

const NavContext = createContext<NavContextValue | null>(null);

export function NavProvider({ children }: { children: ReactNode }) {
  const engineRef = useRef<FlightSimEngine | null>(null);
  if (!engineRef.current) engineRef.current = new FlightSimEngine();
  const engine = engineRef.current;

  const [state, setState] = useState<NavState>(() => createInitialNavState());
  const [wx, setWx] = useState<WxState>({});

  useEffect(() => {
    const unsub = engine.onUpdate(setState);
    engine.start();
    return () => {
      unsub();
      engine.stop();
    };
  }, [engine]);

  const value = useMemo<NavContextValue>(
    () => ({
      state,
      engine,
      wx,
      loadRoute: async (dep: string, arr: string) => {
        engine.setRouteLoading(true, null);
        try {
          const res = await fetchFlightRoute(dep, arr);
          engine.loadRoute(res.route);
          setWx({ dep: res.depMetar, arr: res.arrMetar });
        } catch (e) {
          engine.setRouteLoading(false, e instanceof Error ? e.message : String(e));
        }
      },
    }),
    [state, engine, wx],
  );

  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}

export function useNav(): NavContextValue {
  const ctx = useContext(NavContext);
  if (!ctx) throw new Error("useNav must be used within NavProvider");
  return ctx;
}
