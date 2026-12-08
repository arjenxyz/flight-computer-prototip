import type { AirportInfo, LoadedRoutePayload, Waypoint } from "../types/navigation";
import { bearingDeg, destinationPoint, distanceNm } from "../simulation/navMath";

/**
 * Browser-side route loader (no Tauri needed).
 * 1) Flight Plan Database: most popular shared plan DEP→ARR
 * 2) Great-circle fallback with generated fixes
 */
const FPD = "https://api.flightplandatabase.com";

const FALLBACK: Record<string, [string, number, number, number]> = {
  LTFM: ["Istanbul Airport", 41.275278, 28.751944, 325],
  LTBA: ["Istanbul Ataturk", 40.976111, 28.814167, 163],
  LTFJ: ["Istanbul Sabiha Gokcen", 40.898553, 29.309219, 312],
  LTAC: ["Ankara Esenboga", 40.128082, 32.995083, 3125],
  LTAI: ["Antalya", 36.898731, 30.800461, 177],
  LTBJ: ["Izmir Adnan Menderes", 38.289167, 27.156944, 412],
  LTFE: ["Milas Bodrum", 37.250617, 27.664317, 21],
  LHBP: ["Budapest Ferenc Liszt", 47.436944, 19.255556, 495],
  EDDF: ["Frankfurt Main", 50.026421, 8.543125, 364],
  EDDM: ["Munich", 48.353783, 11.786086, 1487],
  EGLL: ["London Heathrow", 51.470556, -0.461941, 83],
  LFPG: ["Paris Charles de Gaulle", 49.009722, 2.547778, 392],
  LEMD: ["Madrid Barajas", 40.493556, -3.566764, 2000],
  LIRF: ["Rome Fiumicino", 41.800278, 12.238889, 15],
  LOWW: ["Vienna", 48.110278, 16.569722, 600],
  LSZH: ["Zurich", 47.464722, 8.549167, 1416],
  EHAM: ["Amsterdam Schiphol", 52.308613, 4.763889, -11],
  LGAV: ["Athens", 37.936389, 23.944444, 308],
  OMDB: ["Dubai Intl", 25.252778, 55.364444, 62],
  OTHH: ["Doha Hamad", 25.273056, 51.608056, 13],
  KJFK: ["New York JFK", 40.639801, -73.7789, 13],
  KLAX: ["Los Angeles Intl", 33.942536, -118.408075, 125],
};

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  try {
    const res = await fetch(url, { signal, headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

interface FpdAirport {
  ICAO: string;
  name: string;
  lat: number;
  lon: number;
  elevation: number;
  weather?: { METAR?: string };
}

export interface AirportWithWx extends AirportInfo {
  metar?: string;
}

export async function resolveAirport(icao: string, signal?: AbortSignal): Promise<AirportWithWx> {
  const code = icao.trim().toUpperCase();
  const a = await getJson<FpdAirport>(`${FPD}/nav/airport/${code}`, signal);
  if (a && Number.isFinite(a.lat)) {
    return {
      icao: a.ICAO ?? code,
      name: a.name,
      lat: a.lat,
      lon: a.lon,
      elevationFt: a.elevation ?? 0,
      metar: a.weather?.METAR,
    };
  }
  const f = FALLBACK[code];
  if (!f) throw new Error(`UNKNOWN AIRPORT ${code}`);
  return { icao: code, name: f[0], lat: f[1], lon: f[2], elevationFt: f[3] };
}

interface FpdSearchPlan {
  id: number;
  popularity: number;
  downloads: number;
}
interface FpdPlan {
  distance: number;
  maxAltitude: number;
  notes?: string;
  route?: { nodes: { ident: string; lat: number; lon: number }[] };
}

function greatCircle(from: AirportInfo, to: AirportInfo): LoadedRoutePayload {
  const total = distanceNm(from, to);
  const segments = Math.min(24, Math.max(4, Math.ceil(total / 40)));
  const brg = bearingDeg(from, to);
  const waypoints: Waypoint[] = [];
  for (let i = 0; i <= segments; i++) {
    const pos = destinationPoint(from, (total * i) / segments, brg);
    const ident =
      i === 0 ? from.icao : i === segments ? to.icao : `GC${String(i).padStart(3, "0")}`;
    waypoints.push({ ident, position: pos });
  }
  const cruise = total > 300 ? 37000 : total > 150 ? 35000 : total > 50 ? 28000 : 18000;
  return {
    from,
    to,
    waypoints,
    distanceNm: total,
    cruiseAltFt: cruise,
    routeNotes: "Great-circle fallback",
    source: "GC",
  };
}

export async function fetchFlightRoute(dep: string, arr: string): Promise<{
  route: LoadedRoutePayload;
  depMetar?: string;
  arrMetar?: string;
}> {
  const d = dep.trim().toUpperCase();
  const a = arr.trim().toUpperCase();
  if (!/^[A-Z0-9]{3,4}$/.test(d) || !/^[A-Z0-9]{3,4}$/.test(a)) {
    throw new Error("INVALID ICAO");
  }
  if (d === a) throw new Error("DEP = ARR");

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const [from, to] = await Promise.all([
      resolveAirport(d, ctrl.signal),
      resolveAirport(a, ctrl.signal),
    ]);
    const strip = ({ metar: _m, ...rest }: AirportWithWx): AirportInfo => rest;

    const plans = await getJson<FpdSearchPlan[]>(
      `${FPD}/search/plans?fromICAO=${d}&toICAO=${a}&sort=popularity&limit=5`,
      ctrl.signal,
    );
    const best = plans?.sort((x, y) => y.popularity - x.popularity || y.downloads - x.downloads)[0];
    if (best) {
      const plan = await getJson<FpdPlan>(`${FPD}/plan/${best.id}`, ctrl.signal);
      const nodes = plan?.route?.nodes ?? [];
      if (plan && nodes.length >= 2) {
        return {
          route: {
            from: strip(from),
            to: strip(to),
            waypoints: nodes.map((n) => ({ ident: n.ident, position: { lat: n.lat, lon: n.lon } })),
            distanceNm: plan.distance,
            cruiseAltFt: plan.maxAltitude > 1000 ? plan.maxAltitude : 35000,
            routeNotes: plan.notes ?? "",
            source: "FPD",
          },
          depMetar: from.metar,
          arrMetar: to.metar,
        };
      }
    }
    return { route: greatCircle(strip(from), strip(to)), depMetar: from.metar, arrMetar: to.metar };
  } finally {
    clearTimeout(timer);
  }
}
