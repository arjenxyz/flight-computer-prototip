/**
 * In-sim flight instructor. Builds a training plan for the loaded route and walks
 * the student through the flight phase by phase: what to set (FCU altitude,
 * flaps, gear), when, and WHY. Watches the live state, gives feedback, records
 * mistakes and grades the flight.
 *
 * It never changes the simulation directly except through the engine/systems
 * public API (training mode, ground hold, cruise level, autoCrew off).
 */
import type { NavState } from "../types/navigation";
import type { FlightSimEngine } from "../simulation/flightSim";
import { routeProgress } from "../simulation/flightSim";
import type { AircraftSystems, SystemsState } from "../systems/aircraftSystems";
import { VFE } from "../systems/aircraftSystems";
import { iasFromTas } from "../lib/air";
import { buildTrainingPlan, fmtAlt, type TrainingPlan } from "./flightPlan";
import { LESSON_TOPICS, type LessonId, type TrainerTelemetry } from "../link/protocol";

const LESSON_IDS: readonly string[] = LESSON_TOPICS.map((l) => l[0]);
export function isLessonId(id: unknown): id is LessonId {
  return typeof id === "string" && LESSON_IDS.includes(id);
}

export type StepGroup = "HAZIRLIK" | "KALKIŞ" | "TIRMANIŞ" | "SEYİR" | "ALÇALMA" | "YAKLAŞMA" | "İNİŞ" | "DEĞERLENDİRME";
export type StepAction = "ACK" | "FCU_ALT" | "FLAPS" | "GEAR" | "WATCH";

export interface Targets {
  alt?: number | null;
  spd?: number | null;
  mach?: number | null;
  flaps?: number | null;
  gear?: boolean | null;
  fcuAlt?: number | null;
}

export interface Ctx {
  nav: NavState;
  sys: SystemsState;
  plan: TrainingPlan;
  alt: number;
  agl: number;
  vs: number;
  ias: number;
  flown: number;
  remaining: number;
  fcu: number | null;
  flaps: number;
  gear: boolean;
  phase: string;
  secondHalf: boolean;
  acked: boolean;
}

interface StepDef {
  id: string;
  group: StepGroup;
  title: string;
  action: StepAction;
  lesson?: string;
  say: (c: Ctx) => string;
  why: (c: Ctx) => string;
  how?: string;
  targets?: (c: Ctx) => Targets;
  /** while it returns a string the step is "coming up" (shown, but not yet active) */
  wait?: (c: Ctx) => string | null;
  done: (c: Ctx) => boolean;
  /**
   * Too late: the instructor does it for the student (and notes a mistake) so
   * the flight can continue. activeSec = sim seconds since the step became active.
   */
  late?: (c: Ctx, activeSec: number) => boolean;
  skip?: (p: TrainingPlan) => boolean;
}

export interface Mistake {
  id: string;
  msg: string;
  pts: number;
  at: number;
}

export interface GateResult {
  ok: boolean;
  items: { label: string; ok: boolean }[];
}

export interface TrainerState {
  on: boolean;
  plan: TrainingPlan | null;
  idx: number;
  steps: { id: string; group: StepGroup; title: string }[];
  /** active step view (null when off) */
  view: {
    id: string;
    group: StepGroup;
    title: string;
    action: StepAction;
    say: string;
    why: string;
    how: string | null;
    wait: string | null;
    lesson: string | null;
    targets: Targets;
  } | null;
  warn: { id: string; msg: string; why: string } | null;
  mistakes: Mistake[];
  score: number;
  gate: GateResult | null;
  debrief: string[] | null;
  lesson: string | null;
  /** last few lines of praise / feedback */
  feed: string[];
}

const FLAP_NAME = ["0", "1", "2", "3", "FULL"];

const HOW_FCU = "Telefon: FCU ekranı → ALT. Klavye: W / S = ±1000 ft (Shift ile ±100).";
const HOW_FLAPS = "Telefon: Kokpit/FCU → FLAPS. Klavye: F = flap aç, V = flap topla.";
const HOW_GEAR = "Telefon: Kokpit → GEAR. Klavye: G.";
const HOW_ACK = "Telefon: Eğitmen → TAMAM. Klavye: Enter.";

function spdTarget(c: Ctx, managedIas: number): Targets {
  const p = c.plan;
  if (c.phase === "PARKED") return { spd: 0 };
  if (c.phase === "TAXI") return { spd: 20 };
  if (c.phase === "TAKEOFF") return { spd: p.v2 + 10 };
  if (c.phase === "APPROACH" || c.phase === "LANDING") return { spd: [210, 185, 170, 155, p.vapp][c.flaps] ?? p.vapp };
  if (c.alt >= 28000 && c.phase === "CRUISE") return { mach: Math.round(c.sys.mach * 100) / 100 };
  // The aircraft flies managed (FMS) speed: 250 kt below FL100, then the climb/cruise/descent schedule.
  return { spd: Math.round(managedIas / 5) * 5 };
}

function profileAlt(c: Ctx): number {
  const p = c.plan;
  const climb = p.depElev + Math.max(0, c.flown - 1) * 350;
  const desc = p.arrElev + Math.max(0, c.remaining - 0.7) * 300;
  const level = p.stepAtNm != null && c.flown >= p.stepAtNm ? p.cruiseFt : p.initialCruiseFt;
  return Math.max(Math.min(p.depElev, p.arrElev), Math.min(level, climb, desc));
}

function buildSteps(): StepDef[] {
  return [
    /* ------------------------------ HAZIRLIK ------------------------------ */
    {
      id: "BRIEF",
      group: "HAZIRLIK",
      title: "Uçuş planını incele",
      action: "ACK",
      lesson: "PLAN",
      say: ({ plan: p }) =>
        `${p.dep} → ${p.arr} · ${p.totalNm} NM · ~${p.estMinutes} dk. Seyir ${fmtAlt(p.cruiseFt)} (rota ${String(p.courseDeg).padStart(3, "0")}° → ${p.eastbound ? "doğu, tek" : "batı, çift"} FL). İlk izin ${fmtAlt(p.sidAltFt)}. Alçalma (TOD) varışa ${p.todNm} NM kala.`,
      why: () =>
        "Pilot kalkmadan önce uçuşun tamamını bilir. Kalkış ve iniş en yoğun anlardır; o anlarda sürpriz olmasın diye her şey önceden planlanır. PLAN sekmesinde her noktanın planlı irtifa ve hızı var.",
      how: HOW_ACK,
      done: (c) => c.acked,
    },
    {
      id: "FCU_SID",
      group: "HAZIRLIK",
      title: "İlk irtifa iznini FCU'ya gir",
      action: "FCU_ALT",
      lesson: "FCU_ALT",
      say: ({ plan: p }) => `ATC: "Kalkış sonrası ${fmtAlt(p.sidAltFt)}'e tırman." → FCU ALT = ${p.sidAltFt}`,
      why: () =>
        "FCU'daki irtifa, otopilotun geçemeyeceği sınırdır. ATC ilk izni verir çünkü üstünde başka trafik olabilir; izinsiz yükselmek (level bust) en ciddi hatalardandır.",
      how: HOW_FCU,
      targets: ({ plan: p }) => ({ fcuAlt: p.sidAltFt }),
      done: (c) => c.fcu != null && Math.abs(c.fcu - c.plan.sidAltFt) <= 100,
    },
    {
      id: "FLAPS_TO",
      group: "HAZIRLIK",
      title: "Kalkış flap'ı: 1+F",
      action: "FLAPS",
      lesson: "FLAPS",
      say: () => "Flap kolunu 1'e al (1+F).",
      why: () =>
        "Biraz flap kanadı büyütür: düşük hızda daha çok kaldırma kuvveti → daha kısa kalkış mesafesi. Fazlası ise tırmanışı yavaşlatan sürtünme yapar; bu yüzden kalkışta az, inişte çok flap kullanılır.",
      how: HOW_FLAPS,
      targets: () => ({ flaps: 1 }),
      done: (c) => c.flaps === 1,
    },
    {
      id: "VSPEEDS",
      group: "HAZIRLIK",
      title: "Kalkış hızlarını öğren",
      action: "ACK",
      lesson: "VSPEEDS",
      say: ({ plan: p }) => `V1 ${p.v1} · VR ${p.vr} · V2 ${p.v2} kt. Hazırsan TAMAM: taksi başlar.`,
      why: () =>
        "V1 karar hızıdır: altında sorun olursa durursun, üstünde pist durmaya yetmeyebilir, o yüzden ne olursa olsun kalkarsın. VR'de burun kalkar. V2, tek motorla bile güvenle tırmanabileceğin hızdır.",
      how: HOW_ACK,
      done: (c) => c.acked,
    },
    /* ------------------------------- KALKIŞ ------------------------------- */
    {
      id: "TAXI",
      group: "KALKIŞ",
      title: "Taksi",
      action: "WATCH",
      say: () => "Piste ilerliyorsun (~20 kt). FCU ve flap'ı bir kez daha kontrol et. Uzun gelirse SIM hızını ×4 yapabilirsin.",
      why: () =>
        "Yerde hız 20 kt civarında tutulur: daha hızlısı dönüşlerde kayma ve fren ısınması demektir. Pilotlar taksi sırasında kalkış ayarlarını son kez kontrol eder.",
      targets: () => ({ spd: 20 }),
      done: (c) => c.phase !== "PARKED" && c.phase !== "TAXI",
    },
    {
      id: "ROLL",
      group: "KALKIŞ",
      title: "Kalkış koşusu",
      action: "WATCH",
      lesson: "VSPEEDS",
      say: ({ plan: p }) => `Motorlar kalkış gücünde. PFD'de hızı izle: ${p.v1} "V1", ${p.vr} "ROTATE".`,
      why: () =>
        "Hız arttıkça kanat kaldırma kuvveti üretir. VR'de burnu ~15° kaldırmak kanadın hücum açısını artırır ve uçak yerden kesilir.",
      targets: ({ plan: p }) => ({ spd: p.v2 }),
      done: (c) => c.agl > 50,
    },
    {
      id: "GEAR_UP",
      group: "KALKIŞ",
      title: "Pozitif tırmanış → GEAR UP",
      action: "GEAR",
      lesson: "GEAR",
      say: () => "Varyometre yukarı ve irtifa artıyor: iniş takımını topla.",
      why: () =>
        "Takım çok sürtünme yapar. Kalkışta bir motor durursa o sürtünme tırmanışı öldürebilir; bu yüzden pozitif tırmanış görülür görülmez toplanır. Pozitif tırmanıştan önce toplamazsın ki uçak tekrar yere değerse tekerlekler orada olsun.",
      how: HOW_GEAR,
      targets: () => ({ gear: false }),
      late: (c) => c.ias > 235,
      done: (c) => !c.gear,
    },
    {
      id: "FLAPS_UP",
      group: "KALKIŞ",
      title: "Hızlan ve flap'ları topla",
      action: "FLAPS",
      lesson: "FLAPS",
      say: () => "Flap kolunu 0'a al (Flaps UP).",
      why: () =>
        "~1500 ft'te (acceleration altitude) burun biraz indirilir, uçak hızlanır, flap'lar toplanır. Flap açıkken hız VFE (Flap 1: 230 kt) ile sınırlı kalır; temiz kanat daha az sürtünme, daha iyi tırmanış ve daha az yakıt demektir.",
      how: HOW_FLAPS,
      targets: () => ({ flaps: 0 }),
      wait: (c) => (c.agl < c.plan.accelAglFt ? `${Math.round(c.plan.accelAglFt - c.agl)} ft sonra (${c.plan.accelAglFt} ft AGL)` : null),
      late: (c) => c.alt > c.plan.depElev + 6000,
      done: (c) => c.flaps === 0,
    },
    /* ------------------------------ TIRMANIŞ ------------------------------ */
    {
      id: "CLB_CLR",
      group: "TIRMANIŞ",
      title: "Seyir irtifasına tırmanış izni",
      action: "FCU_ALT",
      lesson: "CRUISE_LEVEL",
      say: ({ plan: p }) => `ATC: "${fmtAlt(p.initialCruiseFt)}'e tırman." → FCU ALT = ${p.initialCruiseFt}`,
      why: ({ plan: p }) =>
        `SID bitince radar kontrolörü seni yola çıkarır. İzni FCU'ya yazmazsan uçak ${fmtAlt(p.sidAltFt)}'de düz uçmaya devam eder. ${fmtAlt(p.cruiseFt)} seçildi çünkü ${p.totalNm} NM'de tırmanma+alçalma yolun %70'ini geçmemeli ve ${p.eastbound ? "doğuya giden tek" : "batıya giden çift"} FL kullanır.`,
      how: HOW_FCU,
      targets: ({ plan: p }) => ({ fcuAlt: p.initialCruiseFt }),
      wait: (c) => (c.alt < c.plan.sidAltFt - 1500 ? `${fmtAlt(c.plan.sidAltFt)}'e ${Math.round(c.plan.sidAltFt - c.alt)} ft kaldı` : null),
      late: (c, t) => t > 120 && c.alt > c.plan.sidAltFt - 200,
      done: (c) => c.fcu != null && c.fcu >= c.plan.initialCruiseFt - 100,
    },
    {
      id: "FL100_UP",
      group: "TIRMANIŞ",
      title: "FL100: hız sınırı kalkıyor",
      action: "WATCH",
      lesson: "SPD250",
      say: () => "10.000 ft geçiliyor: 250 kt sınırı kalkar, uçak ~290 kt'a hızlanır. Bu civarda altimetre QNH'tan STD'ye (1013) geçer, irtifa artık FL olur.",
      why: () =>
        "Alçakta küçük uçak ve kuş çok olduğu için 250 kt sınırı vardır. Yüksekte herkes aynı basınç ayarını (1013) kullanır ki iki uçağın altimetresi aynı şeyi göstersin.",
      targets: () => ({ spd: 290 }),
      skip: (p) => p.initialCruiseFt <= 11000,
      wait: (c) => (c.alt < 9500 ? `FL100'e ${Math.round(10000 - c.alt)} ft` : null),
      done: (c) => c.alt > 10500,
    },
    {
      id: "CRUISE",
      group: "SEYİR",
      title: "Seyir irtifasına ulaş",
      action: "ACK",
      lesson: "SPEEDS",
      say: ({ plan: p }) =>
        `Seyir ${fmtAlt(p.initialCruiseFt)}, M${p.cruiseMach.toFixed(2)}. Şimdi: yakıtı ve rotayı izle, iniş brifingini düşün. Uzun gelirse SIM ×4/×8. Okuduysan TAMAM.`,
      why: () =>
        "Yüksekte hava incedir: daha az sürtünme ve daha verimli motor → daha az yakıt. Bu irtifada uçak Mach'a (ses hızına oran) göre uçar, çünkü sınır artık ses hızına yaklaşmaktır.",
      how: HOW_ACK,
      targets: ({ plan: p }) => ({ alt: p.initialCruiseFt, mach: p.cruiseMach }),
      wait: (c) => (c.alt < c.plan.initialCruiseFt - 300 ? `seyre ${Math.round(c.plan.initialCruiseFt - c.alt)} ft` : null),
      done: (c) => c.acked || c.remaining < c.plan.todNm + 25 || (c.plan.stepAtNm != null && c.flown > c.plan.stepAtNm),
    },
    {
      id: "STEP",
      group: "SEYİR",
      title: "Kademeli tırmanış (step climb)",
      action: "FCU_ALT",
      lesson: "STEP_CLIMB",
      say: ({ plan: p }) => `ATC: "${fmtAlt(p.cruiseFt)}'e tırman." → FCU ALT = ${p.cruiseFt}`,
      why: () =>
        "Yakıt yandıkça uçak hafifler ve en verimli irtifası yükselir. Uzun uçuşlarda bu yüzden alçakta başlanır, sonra 2000 ft 'step' yapılır.",
      how: HOW_FCU,
      skip: (p) => p.stepAtNm == null,
      targets: ({ plan: p }) => ({ fcuAlt: p.cruiseFt }),
      wait: (c) => (c.plan.stepAtNm != null && c.flown < c.plan.stepAtNm ? `step'e ${Math.round(c.plan.stepAtNm - c.flown)} NM` : null),
      late: (_c, t) => t > 150,
      done: (c) => c.fcu != null && c.fcu >= c.plan.cruiseFt - 100,
    },
    /* ------------------------------ ALÇALMA ------------------------------- */
    {
      id: "DES_CLR",
      group: "ALÇALMA",
      title: "Alçalma izni",
      action: "FCU_ALT",
      lesson: "TOD",
      say: ({ plan: p }) => `ATC: "${fmtAlt(p.descentClrFt)}'e alçal." → FCU ALT = ${p.descentClrFt}. TOD varışa ${p.todNm} NM kala.`,
      why: ({ plan: p }) =>
        `3 kuralı: ${Math.round((p.cruiseFt - p.arrElev) / 1000)} bin ft × 3 ≈ ${Math.round(((p.cruiseFt - p.arrElev) / 1000) * 3)} NM (+ yavaşlama payı). İzni TOD'dan önce FCU'ya girersen uçak tam zamanında alçalmaya başlar. Geç kalırsan 'yüksekte' kalırsın ve yaklaşmayı kaçırabilirsin.`,
      how: HOW_FCU,
      targets: ({ plan: p }) => ({ fcuAlt: p.descentClrFt }),
      wait: (c) => (c.remaining > c.plan.todNm + 15 ? `TOD'a ${Math.round(c.remaining - c.plan.todNm)} NM` : null),
      late: (c) => c.remaining < c.plan.todNm - 5,
      done: (c) => c.fcu != null && c.fcu <= c.plan.descentClrFt + 100,
    },
    {
      id: "TOD",
      group: "ALÇALMA",
      title: "Alçalma başladı (TOD)",
      action: "WATCH",
      lesson: "TOD",
      say: ({ plan: p }) => `Uçak ~${p.descentSpd} kt ile alçalıyor (~-2000 fpm). Hedef yol: her NM'de ~300 ft.`,
      why: () =>
        "~3° alçalma açısı yolcu için rahat, motorlar rölantide (yakıt tasarrufu) ve hızı kontrol etmek kolaydır.",
      targets: (c) => ({ alt: Math.round(profileAlt(c) / 100) * 100 }),
      wait: (c) => (c.remaining > c.plan.todNm ? `TOD'a ${Math.round(c.remaining - c.plan.todNm)} NM` : null),
      done: (c) => c.alt < c.plan.cruiseFt - 2500,
    },
    {
      id: "FL100_DN",
      group: "ALÇALMA",
      title: "FL100 altı: 250 kt",
      action: "WATCH",
      lesson: "SPD250",
      say: () => "10.000 ft'in altına iniyorsun: hız 250 kt'a düşer. Altimetre STD'den QNH'a (yerel basınç) geçer.",
      why: () =>
        "Alçakta trafik ve kuş fazladır; yavaş olmak görmek ve kaçınmak için zaman verir. QNH ise sana pistin gerçek yüksekliğine göre irtifa gösterir.",
      targets: () => ({ spd: 250 }),
      skip: (p) => p.cruiseFt <= 12000,
      wait: (c) => (c.alt > 11000 ? `FL100'e ${Math.round(c.alt - 10000)} ft` : null),
      done: (c) => c.alt < 10100,
    },
    {
      id: "APP_ALT",
      group: "ALÇALMA",
      title: "Yaklaşma irtifası",
      action: "FCU_ALT",
      lesson: "APPROACH",
      say: ({ plan: p }) => `ATC: "${p.appAltFt} ft'e alçal, ILS'e hazırlan." → FCU ALT = ${p.appAltFt}`,
      why: () =>
        "STAR yaklaşma irtifasında biter. Burada düz uçarken ILS süzülüş yolunu ALTTAN yakalarsın; alttan yakalamak her zaman öngörülebilir ve güvenlidir.",
      how: HOW_FCU,
      targets: ({ plan: p }) => ({ fcuAlt: p.appAltFt }),
      wait: (c) => (c.remaining > 35 ? `yaklaşmaya ${Math.round(c.remaining - 35)} NM` : null),
      late: (c) => c.remaining < 22,
      done: (c) => c.fcu != null && c.fcu <= c.plan.appAltFt + 100,
    },
    /* ------------------------------ YAKLAŞMA ------------------------------ */
    {
      id: "FLAPS1",
      group: "YAKLAŞMA",
      title: "Flap 1",
      action: "FLAPS",
      lesson: "FLAPS",
      say: () => "Flap 1 (hız 230 kt'nin altındayken).",
      why: () =>
        "Yavaşlamaya başlıyoruz. Flap'lar adım adım açılır çünkü her adımın bir azami hızı (VFE) var; uçak yavaşladıkça bir sonraki açılır.",
      how: HOW_FLAPS,
      targets: () => ({ flaps: 1, spd: 210 }),
      wait: (c) =>
        c.remaining > 18
          ? `${Math.round(c.remaining - 18)} NM sonra`
          : c.ias > 226 && c.flaps < 1
          ? `hız 230 kt'nin altına inince (şimdi ${Math.round(c.ias)})`
          : null,
      late: (c) => c.remaining < 11,
      done: (c) => c.flaps >= 1,
    },
    {
      id: "FLAPS2",
      group: "YAKLAŞMA",
      title: "Flap 2",
      action: "FLAPS",
      lesson: "FLAPS",
      say: () => "Flap 2 (hız 200 kt'nin altında).",
      why: () => "Flap 2 ile uçak daha da yavaşlayabilir ve süzülüş yoluna hazır olur. VFE 200 kt.",
      how: HOW_FLAPS,
      targets: () => ({ flaps: 2, spd: 185 }),
      wait: (c) =>
        c.remaining > 13
          ? `${Math.round(c.remaining - 13)} NM sonra`
          : c.ias > 196 && c.flaps < 2
          ? `hız 200 kt'nin altına inince (şimdi ${Math.round(c.ias)})`
          : null,
      late: (c) => c.remaining < 9,
      done: (c) => c.flaps >= 2,
    },
    {
      id: "GEAR_DN",
      group: "YAKLAŞMA",
      title: "GEAR DOWN",
      action: "GEAR",
      lesson: "GEAR",
      say: () => "İniş takımını indir.",
      why: () =>
        "Takım genelde Flap 2'den sonra indirilir: sürtünmesi uçağı yavaşlatmaya da yardım eder ve 1000 ft kapısına kadar her şeyin hazır olmasına zaman kalır. Unutmak = gövde üstü iniş.",
      how: HOW_GEAR,
      targets: () => ({ gear: true }),
      wait: (c) => (c.remaining > 11 ? `${Math.round(c.remaining - 11)} NM sonra` : null),
      late: (c) => c.agl < 1400 || c.remaining < 5,
      done: (c) => c.gear,
    },
    {
      id: "FLAPS3",
      group: "YAKLAŞMA",
      title: "Flap 3",
      action: "FLAPS",
      lesson: "FLAPS",
      say: () => "Flap 3 (hız 185 kt'nin altında).",
      why: () => "İniş konfigürasyonuna son adımlar. VFE 185 kt.",
      how: HOW_FLAPS,
      targets: () => ({ flaps: 3, spd: 165 }),
      wait: (c) => (c.ias > 181 && c.flaps < 3 ? `hız 185 kt'nin altına inince (şimdi ${Math.round(c.ias)})` : null),
      late: (c) => c.agl < 1300 || c.remaining < 4.5,
      done: (c) => c.flaps >= 3,
    },
    {
      id: "FLAPS_FULL",
      group: "YAKLAŞMA",
      title: "Flap FULL — iniş konfigürasyonu",
      action: "FLAPS",
      lesson: "FLAPS",
      say: ({ plan: p }) => `Flap FULL (hız 177 kt'nin altında). Hedef hız Vapp ${p.vapp} kt.`,
      why: () =>
        "FULL flap en düşük güvenli hızı verir: daha yavaş teker koyma = daha kısa duruş mesafesi ve daha az fren/lastik aşınması.",
      how: HOW_FLAPS,
      targets: ({ plan: p }) => ({ flaps: 4, spd: p.vapp }),
      wait: (c) => (c.ias > 173 && c.flaps < 4 ? `hız 177 kt'nin altına inince (şimdi ${Math.round(c.ias)})` : null),
      late: (c) => c.agl < 1150 || c.remaining < 4,
      done: (c) => c.flaps >= 4,
    },
    {
      id: "GATE",
      group: "YAKLAŞMA",
      title: "1000 ft: stabil mi?",
      action: "WATCH",
      lesson: "STABLE",
      say: ({ plan: p }) => `1000 ft kapısında olmalı: takım aşağı, flap FULL/3, hız ${p.vapp}–${p.vapp + 15} kt, alçalma < 1000 fpm.`,
      why: () =>
        "Kazaların çoğu aceleyle yapılan stabil olmayan yaklaşmalardan çıkar. Kural basit: 1000 ft'te bir madde bile tutmuyorsa pas geçilir (go-around). Bu hata değil, profesyonelliktir.",
      wait: (c) => (c.agl > 1000 ? `kapıya ${Math.round(c.agl - 1000)} ft` : null),
      done: (c) => c.agl <= 1000,
    },
    /* -------------------------------- İNİŞ -------------------------------- */
    {
      id: "FLARE",
      group: "İNİŞ",
      title: "Flare ve teker koyma",
      action: "WATCH",
      lesson: "FLARE",
      say: () => '50…30 ft: burun hafifçe kalkar (flare). "RETARD" duyunca motorlar rölantiye. Hedef: -60…-200 fpm.',
      why: () =>
        "Flare alçalma hızını keser ki teker yumuşak değsin. Motorları rölantiye çekmek uçağın 'yüzmesini' önler ve pistte kalmasını sağlar.",
      done: (c) => c.phase === "LANDING" && c.agl < 3,
    },
    {
      id: "DEBRIEF",
      group: "DEĞERLENDİRME",
      title: "Uçuş değerlendirmesi",
      action: "ACK",
      say: () => "Aşağıda notun ve hataların var. TAMAM: aynı rotayı baştan uç. Başka rota için ROTA sekmesi.",
      why: () => "Her uçuştan sonra pilotlar 'debrief' yapar: neyi iyi yaptık, neyi daha iyi yapabiliriz? Öğrenmenin en hızlı yolu budur.",
      how: HOW_ACK,
      done: (c) => c.acked,
    },
  ];
}

interface WarnDef {
  id: string;
  pts: number;
  when: (c: Ctx) => boolean;
  msg: (c: Ctx) => string;
  why: string;
}

const WARNINGS: WarnDef[] = [
  {
    id: "GEAR_LOW",
    pts: 25,
    when: (c) => c.secondHalf && c.phase !== "CRUISE" && c.agl < 800 && c.agl > 5 && !c.gear,
    msg: () => "TAKIM YUKARIDA! Hemen GEAR DOWN",
    why: "Takımsız iniş gövdeye ciddi hasar verir. Uçak 'TOO LOW GEAR' diye uyarır.",
  },
  {
    id: "OVSPD",
    pts: 10,
    when: (c) => c.sys.overspeed,
    msg: (c) =>
      c.gear && c.ias > 280 ? "AŞIRI HIZ: takım açıkken 280 kt (VLE) aşıldı" : `AŞIRI HIZ: Flap ${FLAP_NAME[c.flaps]} için VFE ${VFE[c.flaps]} kt aşıldı`,
    why: "Flap ve takımın yapısal hız sınırı vardır. Önce yavaşla, sonra flap aç.",
  },
  {
    id: "FLAP_HIGH",
    pts: 5,
    when: (c) => c.flaps > 0 && c.alt > 15000,
    msg: () => "Flap'lar yüksekte hâlâ açık — Flap 0",
    why: "Açık flap hızı VFE'ye kilitler ve çok yakıt yaktırır.",
  },
  {
    id: "HIGH",
    pts: 5,
    when: (c) =>
      c.secondHalf && (c.phase === "DESCENT" || c.phase === "APPROACH") && c.remaining > 8 && c.alt - profileAlt(c) > 2500,
    msg: (c) => `Profilin ${Math.round((c.alt - profileAlt(c)) / 100) * 100} ft üstündesin — FCU ALT'ı düşürdün mü?`,
    why: "Alçalma izni FCU'ya girilmezse uçak yüksekte kalır; sonra çok dik inmek ya da yaklaşmayı kaçırmak gerekir.",
  },
  {
    id: "FLAP_EARLY",
    pts: 3,
    when: (c) => !c.secondHalf && c.phase === "TAKEOFF" && c.flaps !== 1 && c.agl > 30 && c.agl < 400,
    msg: () => "Kalkışta flap 1+F olmalıydı",
    why: "Yanlış kalkış konfigürasyonu kalkış mesafesini ve tırmanışı bozar.",
  },
];

type Listener = (s: TrainerState) => void;

function emptyState(): TrainerState {
  return {
    on: false,
    plan: null,
    idx: 0,
    steps: [],
    view: null,
    warn: null,
    mistakes: [],
    score: 100,
    gate: null,
    debrief: null,
    lesson: null,
    feed: [],
  };
}

export class Instructor {
  private engine: FlightSimEngine;
  private systems: AircraftSystems;
  private s: TrainerState = emptyState();
  private defs: StepDef[] = [];
  private acked = false;
  private listeners = new Set<Listener>();
  private lastSimSec = 0;
  private warnSeen = new Set<string>();
  private lastEmit = 0;
  private lastReportAt = 0;
  /** sim time when the current step became active (wait → null) */
  private activeSince: number | null = null;
  private startedAt = 0;

  constructor(engine: FlightSimEngine, systems: AircraftSystems) {
    this.engine = engine;
    this.systems = systems;
  }

  get state(): TrainerState {
    return this.s;
  }

  onUpdate(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  private emit() {
    for (const l of this.listeners) l(this.s);
  }

  /** Start a lesson flight on the currently loaded route. */
  start(): void {
    const route = this.engine.getRoute();
    const plan = buildTrainingPlan(route);
    this.engine.setCruiseAlt(plan.cruiseFt);
    this.engine.setTraining(true);
    this.engine.setGroundHold(true);
    this.engine.reset();
    this.engine.setSelectedAltitude(Math.ceil(plan.depElev / 100) * 100);
    this.engine.setSelectedSpeed(null);
    this.engine.setHdgHold(false);
    this.systems.setAutoCrew(false);
    this.systems.setFlaps(0);
    this.defs = buildSteps().filter((d) => !d.skip?.(plan));
    this.acked = false;
    this.warnSeen.clear();
    this.lastSimSec = 0;
    this.startedAt = Date.now();
    this.lastReportAt = this.systems.state.report?.at ?? 0;
    this.s = {
      ...emptyState(),
      on: true,
      plan,
      steps: this.defs.map((d) => ({ id: d.id, group: d.group, title: d.title })),
      lesson: this.s.lesson,
      feed: [`Ders başladı: ${plan.dep} → ${plan.arr}`],
    };
    this.update(this.engine.getState(), this.systems.state, true);
  }

  stop(): void {
    this.engine.setTraining(false);
    this.engine.setGroundHold(false);
    this.engine.setSelectedAltitude(null);
    this.systems.setAutoCrew(true);
    this.s = { ...emptyState(), lesson: null };
    this.emit();
  }

  ack(): void {
    if (!this.s.on) return;
    this.acked = true;
    this.update(this.engine.getState(), this.systems.state, true);
  }

  showLesson(id: string | null): void {
    this.s = { ...this.s, lesson: id };
    this.emit();
  }

  /** FCU altitude nudge from the monitor keyboard. */
  nudgeAlt(delta: number): void {
    const cur = this.engine.getState().apAlt ?? Math.round(this.engine.getState().aircraft.attitude.altitudeFt / 100) * 100;
    // ±1000 snaps to whole thousands (like the FCU's 1000 ft knob mode), ±100 is fine-tuning.
    const big = Math.abs(delta) >= 1000;
    const next = big ? (delta > 0 ? Math.floor(cur / 1000) * 1000 + 1000 : Math.ceil(cur / 1000) * 1000 - 1000) : cur + delta;
    this.engine.setSelectedAltitude(Math.max(0, Math.min(39000, next)));
  }

  private ctx(nav: NavState, sys: SystemsState, plan: TrainingPlan): Ctx {
    const total = Math.max(this.engine.getRoute().distanceNm, 10);
    const prog = routeProgress(nav.aircraft.position, nav.flightPlan, total);
    const flown = prog * total;
    const remaining = Math.max(0, total - flown);
    const phase = nav.aircraft.phase;
    const secondHalf = flown >= total / 2;
    const alt = nav.aircraft.attitude.altitudeFt;
    return {
      nav,
      sys,
      plan,
      alt,
      agl: alt - (secondHalf ? plan.arrElev : plan.depElev),
      vs: nav.aircraft.attitude.verticalSpeedFpm,
      ias: sys.ias,
      flown,
      remaining,
      fcu: nav.apAlt,
      flaps: sys.flapLever,
      gear: sys.gearLever,
      phase,
      secondHalf,
      acked: this.acked,
    };
  }

  private mistake(id: string, msg: string, pts: number) {
    const m: Mistake = { id, msg, pts, at: this.engine.getState().simElapsedSec };
    this.s = {
      ...this.s,
      mistakes: [...this.s.mistakes, m],
      score: Math.max(0, this.s.score - pts),
      feed: [...this.s.feed, `✗ ${msg} (-${pts})`].slice(-6),
    };
  }

  /** Called on every simulation update. */
  update(nav: NavState, sys: SystemsState, force = false): void {
    if (!this.s.on || !this.s.plan) return;
    const plan = this.s.plan;

    // Flight restarted (RESET from the phone, or auto-restart after landing).
    if (nav.simElapsedSec + 0.5 < this.lastSimSec) {
      this.lastSimSec = nav.simElapsedSec;
      const cur = this.defs[this.s.idx];
      if (cur?.id !== "DEBRIEF") {
        this.start();
        return;
      }
      this.engine.setGroundHold(true);
    }
    this.lastSimSec = nav.simElapsedSec;
    // Systems reset (new flight) turns the simulated crew back on: keep it off.
    if (sys.autoCrew) this.systems.setAutoCrew(false);

    const c = this.ctx(nav, sys, plan);

    if (sys.report && sys.report.at !== this.lastReportAt) {
      const first = this.lastReportAt === 0 && sys.report.at < this.startedAt;
      this.lastReportAt = sys.report.at;
      if (!first) this.landed(sys.report.grade, sys.report.vs);
    }

    // Advance through finished steps (several may finish at once).
    let idx = this.s.idx;
    let changed = false;
    for (let guard = 0; guard < 4 && idx < this.defs.length; guard++) {
      const d = this.defs[idx];
      if (d.wait?.(c)) break;
      if (!d.done({ ...c, acked: this.acked })) break;
      this.onStepDone(d, c);
      this.acked = false;
      idx += 1;
      changed = true;
    }
    if (idx >= this.defs.length) idx = this.defs.length - 1;

    // Continuous checks.
    let warn: TrainerState["warn"] = null;
    for (const w of WARNINGS) {
      if (!w.when(c)) continue;
      const msg = w.msg(c);
      if (!warn) warn = { id: w.id, msg, why: w.why };
      if (!this.warnSeen.has(w.id)) {
        this.warnSeen.add(w.id);
        this.mistake(w.id, msg, w.pts);
      }
    }

    const d = this.defs[idx];
    const c2 = { ...c, acked: false };
    if (changed) this.activeSince = null;
    const waiting = d.wait?.(c2) ?? null;
    if (waiting) this.activeSince = null;
    else if (this.activeSince == null) this.activeSince = nav.simElapsedSec;
    if (!waiting && d.late && d.late(c2, nav.simElapsedSec - (this.activeSince ?? nav.simElapsedSec))) {
      this.rescue(d, c2);
    }
    const view: TrainerState["view"] = {
      id: d.id,
      group: d.group,
      title: d.title,
      action: d.action,
      say: d.say(c2),
      why: d.why(c2),
      how: d.how ?? null,
      wait: waiting,
      lesson: d.lesson ?? null,
      targets: { ...spdTarget(c2, iasFromTas(this.engine.managedTas(), c.alt)), ...(d.targets?.(c2) ?? {}) },
    };

    this.s = { ...this.s, idx, view, warn };
    const now = Date.now();
    if (changed || force || now - this.lastEmit > 200) {
      this.lastEmit = now;
      this.emit();
    }
  }

  /** The student ran out of time: the instructor does the action so the flight goes on. */
  private rescue(d: StepDef, c: Ctx) {
    const t = d.targets?.(c) ?? {};
    if (d.action === "FCU_ALT" && t.fcuAlt != null) this.engine.setSelectedAltitude(t.fcuAlt);
    else if (d.action === "FLAPS" && t.flaps != null) this.systems.setFlaps(t.flaps);
    else if (d.action === "GEAR" && t.gear != null) this.systems.setGear(t.gear);
    else return;
    this.mistake(`LATE_${d.id}`, `Geç kalındı, eğitmen yaptı: ${d.title}`, 10);
  }

  private onStepDone(d: StepDef, c: Ctx) {
    const good = (t: string) => (this.s = { ...this.s, feed: [...this.s.feed, `✓ ${t}`].slice(-6) });
    switch (d.id) {
      case "VSPEEDS":
        this.engine.setGroundHold(false);
        good("Brifing tamam, taksiye çıkılıyor");
        break;
      case "GATE": {
        const p = c.plan;
        const items = [
          { label: "Takım aşağıda", ok: c.gear },
          { label: "İniş flap'ı (3/FULL)", ok: c.flaps >= 3 },
          { label: `Hız ${p.vapp}–${p.vapp + 15} kt`, ok: c.ias >= p.vapp - 5 && c.ias <= p.vapp + 20 },
          { label: "Alçalma < 1000 fpm", ok: c.vs > -1100 },
        ];
        const ok = items.every((i) => i.ok);
        this.s = { ...this.s, gate: { ok, items } };
        if (ok) good("1000 ft: STABİL");
        else this.mistake("UNSTABLE", "1000 ft'te stabil değildin (gerçekte: go-around)", 15);
        break;
      }
      case "FLARE": {
        this.engine.setGroundHold(true);
        this.s = { ...this.s, debrief: null };
        break;
      }
      case "DEBRIEF":
        // ack → fly the same route again (deferred to avoid re-entrancy)
        setTimeout(() => this.start(), 0);
        break;
      default:
        good(d.title);
    }
  }

  /** Compact instructor state for the phone (kept small: Supabase broadcast limit). */
  telemetry(): TrainerTelemetry | undefined {
    const s = this.s;
    const v = s.view;
    const p = s.plan;
    if (!s.on || !v || !p) return undefined;
    const cut = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
    return {
      i: s.idx,
      n: s.steps.length,
      id: v.id,
      grp: v.group,
      title: v.title,
      say: cut(v.say, 260),
      why: cut(v.why, 300),
      wait: v.wait,
      act: v.action,
      lesson: isLessonId(v.lesson) ? v.lesson : null,
      tgt: v.targets,
      warn: s.warn?.msg ?? null,
      score: s.score,
      gate: s.gate ? s.gate.ok : null,
      debrief: s.debrief ? s.debrief.slice(0, 8).map((l) => cut(l, 70)) : null,
      plan: {
        dep: p.dep,
        arr: p.arr,
        nm: p.totalNm,
        crz: p.cruiseFt,
        sid: p.sidAltFt,
        tod: p.todNm,
        app: p.appAltFt,
        vapp: p.vapp,
        min: p.estMinutes,
      },
    };
  }

  /** Called when the systems layer publishes a landing report. */
  landed(grade: string, vs: number): void {
    if (!this.s.on || !this.s.plan) return;
    const pen = grade === "GEAR UP" ? 40 : grade === "STRUCTURAL" ? 35 : grade === "HARD" ? 20 : grade === "FIRM" ? 5 : 0;
    if (pen) this.mistake("LANDING", `İniş: ${grade} (${vs} fpm)`, pen);
    const s = this.s;
    const lines = [
      `NOT: ${s.score}/100  ${s.score >= 90 ? "MÜKEMMEL" : s.score >= 75 ? "İYİ" : s.score >= 50 ? "GELİŞTİRİLMELİ" : "TEKRAR"}`,
      `İniş: ${grade}, ${vs} fpm`,
      s.gate ? `1000 ft kapısı: ${s.gate.ok ? "stabil" : "stabil değil"}` : "1000 ft kapısı: —",
      ...(s.mistakes.length ? s.mistakes.map((m) => `✗ ${m.msg} (-${m.pts})`) : ["Hata yok. Harika uçuş!"]),
    ];
    this.s = { ...this.s, debrief: lines };
    this.emit();
  }
}
