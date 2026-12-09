/**
 * User-supplied audio files that replace the synthesised defaults.
 *
 * Two sources (both stay on the user's machine, nothing is committed):
 *  1. Files picked in the monitor's SOUNDS panel → stored in this browser's IndexedDB.
 *     Works on the Vercel site too.
 *  2. Files dropped into src/audio/custom/ (git-ignored) → bundled only in local
 *     `npm run dev` / `npm run build` / Tauri builds made on that computer.
 * The file name picks the slot: WINDSHEAR.mp3, PULL_UP.wav, crc.ogg, "dont sink.m4a"…
 * (case, spaces, dashes and underscores are ignored; see ALIASES for extra names).
 */
import { SOUND_IDS, type SoundId } from "../link/protocol";

const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

const ALIASES: Record<string, SoundId> = {
  MASTERWARNING: "CRC",
  MASTERWARN: "CRC",
  CONTINUOUSREPETITIVECHIME: "CRC",
  MASTERCAUTION: "CHIME",
  SINGLECHIME: "CHIME",
  CAUTION: "CHIME",
  CAVALRYCHARGE: "CAVALRY",
  APDISCONNECT: "CAVALRY",
  APOFF: "CAVALRY",
  AUTOPILOTDISCONNECT: "CAVALRY",
  CCHORD: "CCHORD",
  ALTITUDEALERT: "CCHORD",
  ALTALERT: "CCHORD",
  WINDSHEAR: "WINDSHEAR",
  PULLUP: "PULL_UP",
  TERRAINPULLUP: "TERRAIN",
  TERRAINTERRAIN: "TERRAIN",
  SINKRATE: "SINK_RATE",
  DONTSINK: "DONT_SINK",
  TOOLOWGEAR: "TOO_LOW_GEAR",
  TOOLOWFLAPS: "TOO_LOW_FLAPS",
  TOOLOWTERRAIN: "TOO_LOW_TERRAIN",
  STALLSTALL: "STALL",
  STALLWARNING: "STALL",
  SPEEDSPEEDSPEED: "SPEED",
  TRAFFICTRAFFIC: "TRAFFIC",
  CLIMBCLIMB: "CLIMB",
  DESCENDDESCEND: "DESCEND",
  CLEAROFCONFLICT: "CLEAR_OF_CONFLICT",
  HUNDREDABOVE: "HUNDRED_ABOVE",
  "100ABOVE": "HUNDRED_ABOVE",
  MINIMUMS: "MINIMUM",
  TWENTYFIVEHUNDRED: "RA_2500",
  ONETHOUSAND: "RA_1000",
  FIVEHUNDRED: "RA_500",
  FOURHUNDRED: "RA_400",
  THREEHUNDRED: "RA_300",
  TWOHUNDRED: "RA_200",
  ONEHUNDRED: "RA_100",
  FIFTY: "RA_50",
  FORTY: "RA_40",
  THIRTY: "RA_30",
  TWENTY: "RA_20",
  TEN: "RA_10",
};

const BY_NORM = new Map<string, SoundId>(SOUND_IDS.map((id) => [norm(id), id]));

/** Sound slot for a file name, or null if it does not match any. */
export function soundIdForFile(fileName: string): SoundId | null {
  const base = fileName.replace(/^.*[\\/]/, "").replace(/\.[^.]+$/, "");
  const n = norm(base);
  if (BY_NORM.has(n)) return BY_NORM.get(n) ?? null;
  if (ALIASES[n]) return ALIASES[n];
  if (/^\d+$/.test(n) && BY_NORM.has(`RA${n}`)) return BY_NORM.get(`RA${n}`) ?? null; // "2500.mp3"
  return null;
}

/* ------------------------------ IndexedDB ------------------------------ */

const DB = "cockpit-sounds";
const STORE = "files";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => {
      db.close();
      resolve(r ? r.result : undefined);
    };
    t.onerror = () => {
      db.close();
      reject(t.error);
    };
  });
}

export async function saveUserSound(id: SoundId, data: ArrayBuffer) {
  await tx("readwrite", (s) => s.put(data, id));
}

export async function clearUserSounds() {
  await tx("readwrite", (s) => s.clear());
}

async function loadUserSounds(): Promise<Map<SoundId, ArrayBuffer>> {
  const out = new Map<SoundId, ArrayBuffer>();
  try {
    const keys = ((await tx("readonly", (s) => s.getAllKeys())) ?? []) as string[];
    const vals = ((await tx("readonly", (s) => s.getAll())) ?? []) as ArrayBuffer[];
    keys.forEach((k, i) => {
      if ((SOUND_IDS as readonly string[]).includes(k)) out.set(k as SoundId, vals[i]);
    });
  } catch {
    /* private mode / no IndexedDB: ignore */
  }
  return out;
}

/* --------------------------- local folder ------------------------------ */

// Empty unless the user put files in src/audio/custom/ on their own computer.
const bundled = import.meta.glob("./custom/*.{mp3,wav,ogg,m4a,aac,webm,flac}", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

async function loadBundledSounds(): Promise<Map<SoundId, ArrayBuffer>> {
  const out = new Map<SoundId, ArrayBuffer>();
  await Promise.all(
    Object.entries(bundled).map(async ([path, url]) => {
      const id = soundIdForFile(path);
      if (!id) return;
      try {
        const r = await fetch(url);
        if (r.ok) out.set(id, await r.arrayBuffer());
      } catch {
        /* ignore */
      }
    }),
  );
  return out;
}

/** All custom files: folder first, then browser uploads (uploads win). */
export async function loadAllCustomSounds(): Promise<Map<SoundId, ArrayBuffer>> {
  const [a, b] = await Promise.all([loadBundledSounds(), loadUserSounds()]);
  for (const [k, v] of b) a.set(k, v);
  return a;
}
