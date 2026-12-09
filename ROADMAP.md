# Flight Deck — A320 Ailesi Yol Haritası ve Görev Listesi

> **Bu dosya tek doğru kaynaktır.** İnsan ya da yapay zeka, kim devam ederse önce `AGENTS.md`'yi, sonra bu dosyayı okusun.
> Bir görevi bitiren, kutucuğu `[x]` yapar, görevin altına kısa bir **Not** (tarih, commit, yapılan sapmalar) ekler ve aynı commit'te push eder.
> Görev kimlikleri (`AUD-03` gibi) kalıcıdır; görev silinmez, iptal edilirse `~~üstü çizilir~~` ve nedeni yazılır.

Son güncelleme: 2026-12-08 · Hedef uçak: **Airbus A320 ailesi** (A319 / A320 / A321, CEO + NEO)

---

## İçindekiler

1. [Proje özeti](#1-proje-özeti)
2. [Mimari ve dosya haritası](#2-mimari-ve-dosya-haritası)
3. [Bağlantı protokolü (v2)](#3-bağlantı-protokolü-v2)
4. [Kurallar ve konvansiyonlar](#4-kurallar-ve-konvansiyonlar)
5. [Çalıştırma, test, yayın](#5-çalıştırma-test-yayın)
6. [Öncelik sırası (önerilen yol)](#6-öncelik-sırası-önerilen-yol)
7. [Görev listesi](#7-görev-listesi)
   - [E0 — Altyapı ve kalite](#e0--altyapı-ve-kalite)
   - [E1 — Ses ve aural uyarı sistemi (FWS sesleri)](#e1--ses-ve-aural-uyarı-sistemi-fws-sesleri)
   - [E2 — ECAM: uyarılar, prosedürler, SD sayfaları](#e2--ecam-uyarılar-prosedürler-sd-sayfaları)
   - [E3 — Uçuş modeli ve otomatik uçuş (FBW, AP, A/THR)](#e3--uçuş-modeli-ve-otomatik-uçuş-fbw-ap-athr)
   - [E4 — MCDU / FMS](#e4--mcdu--fms)
   - [E5 — Overhead panel ve sistemler](#e5--overhead-panel-ve-sistemler)
   - [E6 — Telefon kumandası (ArjenHub Flight Deck)](#e6--telefon-kumandası-arjenhub-flight-deck)
   - [E7 — Gerçek dünya verisi (hava, uçak tipleri, navigasyon)](#e7--gerçek-dünya-verisi-hava-uçak-tipleri-navigasyon)
   - [E8 — Arızalar ve acil durumlar](#e8--arızalar-ve-acil-durumlar)
   - [E9 — ATC, checklist ve kabin sesleri](#e9--atc-checklist-ve-kabin-sesleri)
   - [E10 — Ekran gerçekçiliği (PFD/ND/ECAM detayları)](#e10--ekran-gerçekçiliği-pfdndecam-detayları)
   - [E11 — Sürüm, QA ve dokümantasyon](#e11--sürüm-qa-ve-dokümantasyon)
   - [E12 — Eğitmen (eğitim modu)](#e12--eğitmen-eğitim-modu)
8. [Açık sorular / kararlar](#8-açık-sorular--kararlar)
9. [Sözlük](#9-sözlük)

---

## 1. Proje özeti

İki parçalı bir sistem:

| Parça | Ne | Nerede |
|---|---|---|
| **Monitör** | Sadece gösterim yapan A320 tarzı kokpit ekranı (PFD, ND, E/WD, SD, FCU, alt panel). Simülasyon **burada** çalışır. | GitHub `arjenxyz/flight-computer-prototip` → Vercel `flight-prototip.vercel.app` |
| **Kumanda** | ArjenHub telefon uygulamasının içindeki **Flight Deck** modülü. Komut gönderir, telemetri alır. | Yerel klasör `C:\Users\newli\OneDrive\Desktop\newapp` (Expo / React Native, EAS ile APK) |

Bağlantı: **Supabase Realtime Broadcast**, kanal `fcc:<EŞLEŞME_KODU>`. Monitör 6 haneli kodu ve QR'ı (`arjenhub://flight?code=XXXXXX`) gösterir; telefon kodu girer ya da QR'ı okur.

**Simülasyon ilkesi:** Tek "gerçek" durum monitördeki `FlightSimEngine`'dedir. Telefon asla durum tutmaz; yalnızca komut yollar ve gelen telemetriyi gösterir. Yeni bir özellik eklerken: (1) motor durumuna alan ekle, (2) protokole komut/telemetri alanı ekle, (3) monitörde çiz, (4) telefonda kontrol/gösterge ekle.

**Yasal not:** Bu bir eğlence/eğitim simülasyonudur. Gerçek Airbus ses kayıtları, logolar, FCOM metinleri telifli olabilir: **sesler sentezlenir** (Web Audio), metinler kendi cümlelerimizle yazılır, logo kullanılmaz. "Airbus/A320" adı yalnızca tanımlayıcı olarak geçer.

---

## 2. Mimari ve dosya haritası

### 2.1 Monitör (`flight-computer-prototip`)

Vite + React 19 + TypeScript. Tauri klasörü (`src-tauri/`) eski masaüstü sürümünden kalmadır, web sürümü ona bağlı değildir (bkz. `INF-08`).

```
index.html                  B612 Mono fontu (Google Fonts), başlık
vercel.json                 Vercel build + sw.js no-cache başlığı
public/sw.js                Eski PWA service worker'ını silen "kendini kaldıran" SW
src/
  App.tsx                   Kokpit yerleşimi: Glareshield + 3 DU sütunu + LowerPanel
  App.css                   Tüm kokpit stilleri (bezel, cam yansıması, FCU, alt panel)
  main.tsx                  React girişi
  displays/
    colors.ts               EIS renk paleti (C.green, C.cyan, C.amber…) + FONT
    PFD.tsx                 Primary Flight Display (SVG 1000x1000)
    ND.tsx                  Navigation Display: ROSE NAV / ARC / PLAN (SVG 1000x1000)
    ECAM.tsx                EWD (motor/uyarı, SVG 1000x760) + SD (CRUISE sayfası)
    Glareshield.tsx         Master Warn/Caut, FCU pencereleri, AP lambaları, eşleştirme plakası + QR
    LowerPanel.tsx          Saat/ET, F-PLN plakası, AUTO/BRK, iniş takımı
  link/
    protocol.ts             ⚠ Protokol tipleri — ArjenHub'daki kopyasıyla BİREBİR aynı olmalı
    useRemoteLink.ts        Supabase kanal aboneliği, komut işleyici, 4 Hz telemetri, eşleşme kodu
  lib/air.ts                ISA yardımcıları: IAS↔TAS, Mach, SAT
  services/routeService.ts  Flight Plan Database'den rota (tarayıcıdan, CORS açık) + great-circle yedeği
  simulation/
    flightSim.ts            FlightSimEngine: 25 Hz tick, otopilot, telefon kontrolü, FCU hedefleri, sim hızı
    phaseManager.ts         Mesafe/irtifa tabanlı faz mantığı, profil irtifası, TAS hedefleri
    navMath.ts              Büyük daire mesafe/kerteriz, rüzgâr üçgeni
    filters.ts              Telefon kontrol girişleri için alçak geçiren filtreler
    demoRoute.ts            Açılıştaki DEMO rotası
  store/navState.tsx        React context: state, engine, wx (METAR), loadRoute
  types/navigation.ts       NavState, AircraftState, FlightPlan…
```

### 2.2 Kumanda (`newapp` → ArjenHub)

Expo SDK 58, expo-router, React Native 0.88, Supabase. Modül kayıt sistemi vardır.

```
app/(app)/flight/_layout.tsx      FlightLinkProvider + iç Stack (koyu, header yok)
app/(app)/flight/index.tsx        → FlightHubScreen (durum + alt menü ızgarası)
app/(app)/flight/connect.tsx      → FlightConnectScreen (kod / QR tarama, expo-camera)
app/(app)/flight/route.tsx        → FlightRouteScreen (FMS: DEP/ARR)
app/(app)/flight/fcu.tsx          → FlightFcuScreen (SPD/HDG/ALT push/pull)
app/(app)/flight/efis.tsx         → FlightEfisScreen (ND modu, menzil, parlaklık)
app/(app)/flight/fly.tsx          → FlightFlyScreen (sanal sidestick / jiroskop, expo-sensors)
app/(app)/flight/sim.tsx          → FlightSimScreen (freeze, hız, reset)
src/modules/flight/index.ts       Modül tanımı (id 'flight', route '/flight')
src/modules/flight/protocol.ts    ⚠ Monitördeki src/link/protocol.ts ile BİREBİR aynı
src/modules/flight/link.tsx       FlightLinkProvider / useFlightLink (kanal, presence, tlm)
src/modules/flight/ui.tsx         Koyu kokpit UI kiti: FD paleti, FlightScreen, Panel, Lcd, Key, Readout
src/modules/flight/screens/*.tsx  Ekranlar
Kayıt noktaları:                  src/core/types/module.ts (moduleIds), src/modules/index.ts,
                                  src/components/icons/moduleIcons.ts, src/core/navigation/destinations.ts
                                  (otherMenuIds), app/(app)/_layout.tsx (NESTED_APP_STACKS),
                                  app.config.ts (intent filter host 'flight')
```

### 2.3 Veri akışı

```
Telefon (ArjenHub)                       Supabase Realtime                 Monitör (web)
  Key/Knob/Stick ──cmd/ctl──────────────► kanal fcc:CODE ───────────────► useRemoteLink → FlightSimEngine
  Ekranlar ◄────────────tlm (4 Hz)──────── kanal fcc:CODE ◄──────────────── buildTelemetry(engine.getState())
  presence key "remote"                                                    presence key "monitor"
```

---

## 3. Bağlantı protokolü (v3)

> **v3 eki (2026-12-09):** eğitmen komutları `TRN_START`, `TRN_STOP`, `TRN_ACK`, `TRN_LESSON`; telemetride isteğe bağlı `trn` ve `lesson` (bkz. E12).
>
> **v3 (2026-12-08):** yeni komutlar `FLAPS`, `GEAR`, `SPDBRK`, `AUTO_CREW`, `MASTER`, `ECP`, `ECAM_DO`, `FAIL`, `FAIL_RANDOM`, `FAIL_CLEAR`, `AUDIO`; telemetride isteğe bağlı `sys` alanı (`SysTelemetry`). Tam liste `src/link/protocol.ts` içinde.

Kaynak: `src/link/protocol.ts` (monitör) = `src/modules/flight/protocol.ts` (ArjenHub).

| Olay | Yön | İçerik | Sıklık |
|---|---|---|---|
| `cmd` | telefon → monitör | `FccCommand` (`t` alanıyla ayrılan birleşim tipi) | olay bazlı |
| `ctl` | telefon → monitör | `PhoneControlData` (pitch/roll hedefi, sönümleme, kazanç, hdg_hold) | ~15 Hz, yalnızca FLY etkinken |
| `tlm` | monitör → telefon | `Telemetry` | 4 Hz, yalnızca bir `remote` presence varken + her komuttan hemen sonra |
| presence | iki yön | key `monitor` / `remote` | Supabase yönetir |

Mevcut komutlar: `LOAD_ROUTE, SET_MODE, SET_RANGE, PAUSE, RESET, SIM_RATE, FCU_HDG, FCU_SPD, FCU_ALT, ENGAGE_FLY, DIM, PING`.

**Protokol değişiklik kuralları**
1. Alan eklemek geriye uyumludur → `PROTOCOL_VERSION` aynı kalır. Alan silmek/anlam değiştirmek → sürüm +1 ve iki tarafta da eski sürümü bir süre tolere et.
2. İki dosyayı **aynı gün, aynı içerikle** güncelle. `INF-02` bunu otomatik kontrol eder.
3. Telemetri paketi ~2 KB'ı geçmesin (Supabase broadcast limiti ve kota). Büyük veriler (rota noktaları, ECAM listesi) ayrı, seyrek olaylarla gönderilsin (`tlm_route`, `tlm_ecam` gibi — bkz. `PRO-01`).
4. Telefondan gelen her değer monitörde **doğrulanır ve sınırlanır** (clamp). Telefona güvenme.

---

## 4. Kurallar ve konvansiyonlar

- **Dil:** Kod, değişken, commit mesajı İngilizce. Kullanıcıya görünen metinler: kokpit ekranlarında Airbus'taki gibi İngilizce büyük harf (`MASTER CAUT`, `ENG 1 FIRE`); ArjenHub'da mevcut uygulama İngilizce olduğu için İngilizce. Bu dosya Türkçe.
- **Renk kodu (ECAM/EIS):** kırmızı = uyarı (anında aksiyon), amber = ikaz, yeşil = normal/aktif, cyan = seçilebilir/armed/seçili hedef, beyaz = başlık/mod, magenta = FMS yönetimli hedef, sarı = referans (uçak sembolü). Yeni öğe eklerken bu kurala uy.
- **Çizim:** Ekranlar SVG, `viewBox` sabit (PFD/ND 1000×1000, ECAM 1000×760). Piksel değil viewBox birimi kullan. Canvas'a geçmek ancak performans ölçümüyle (bkz. `INF-05`).
- **Durum:** Simülasyon durumu yalnızca `FlightSimEngine` içinde değişir. React bileşenleri durumu okur, değiştirmez. Yeni durum alanı → `types/navigation.ts` + `createStateFromRoute` varsayılanı + reset/loadRoute'ta korunup korunmayacağı.
- **Zaman:** Motor `DT = 1/25 s` sabit adım. Sim hızı ×N, tick'i N kez çalıştırır, yalnızca sonuncusu yayın yapar (`batching`).
- **ArjenHub:** Flight Deck modülü uygulama temasından bağımsız, her zaman koyu (`FD` paleti). Lint kuralları sıkı (React Compiler: render sırasında ref okuma, effect içinde senkron setState yasak). Her değişiklikten sonra `npx tsc --noEmit` ve `npx eslint src/modules/flight "app/(app)/flight"` temiz olmalı.
- **Yerel klasör uyarısı:** `newapp` klasöründe Arjen'in commit edilmemiş başka işleri olabilir. `git add -A` **yapma**; yalnızca kendi dosyalarını ekle. Yeni native paket (expo-*) eklemek yeni APK gerektirir — görev notuna yaz.
- **Commit:** Küçük, tek amaçlı. Kullanıcı tercihi: monitör reposunda **doğrudan `main`**'e push (2026-12-08).

---

## 5. Çalıştırma, test, yayın

### Monitör
```bash
cp .env.example .env.local          # VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY (ArjenHub ile aynı Supabase projesi)
npm install
npm run dev                         # http://localhost:1420 (vite.config.ts), ?code=ABC234 ile kod sabitlenebilir
npx tsc --noEmit -p .               # tip kontrolü
npm run build                       # üretim derlemesi
```
Vercel: `main`'e push → otomatik production deploy. Ortam değişkenleri Vercel'de tanımlı (2026-12-08).

### Sahte kumanda ile test (telefonsuz)
Node ile kanala `remote` olarak katılıp komut gönderen küçük bir betik yeterli (bkz. `INF-04`, `tools/fake-remote.mjs` olarak repoya eklenecek):
```js
const ch = sb.channel(`fcc:${code}`, { config: { presence: { key: "remote" } } });
ch.on("broadcast", { event: "tlm" }, ({ payload }) => console.log(payload));
ch.subscribe(async s => { if (s === "SUBSCRIBED") { await ch.track({ role: "remote" });
  await ch.send({ type: "broadcast", event: "cmd", payload: { t: "LOAD_ROUTE", dep: "LTFM", arr: "LHBP" } }); } });
```

### Simülasyon zaman çizelgesi testi
`FlightSimEngine` React'tan bağımsızdır; `tsx` ile tick'ler hızlıca çalıştırılıp faz/irtifa zaman çizelgesi yazdırılabilir (bkz. `INF-01`). 2026-12-08 referans sonucu LTFM→LHBP (551 NM, FL370): taxi 3 dk, kalkış ~5.7 dk, cruise ~22 dk'da, descent ~66 dk, approach ~89 dk, toplam ~93 dk.

### ArjenHub
```bash
npx tsc --noEmit
npx eslint src/modules/flight "app/(app)/flight"
npx expo export --platform android --output-dir <geçici-klasör>   # bundle derleniyor mu
npm run build:apk     # EAS preview APK (EXPO_TOKEN .env'de; EAS preview ortamında EXPO_PUBLIC_* tanımlı)
```

---

## 6. Öncelik sırası (önerilen yol)

Bağımlılıklara göre önerilen sıra. Paralel çalışılabilecek bloklar aynı satırda.

1. **Temel:** `INF-01`, `INF-02`, `INF-03`, `INF-04` (testler, protokol kontrolü, CI, sahte kumanda)
2. **Ses motoru + ana uyarılar:** `AUD-01 … AUD-06` ve `FWS-01 … FWS-03` → kokpit "canlanır"
3. **Uçuş modeli v2:** `FM-01 … FM-06` (ağırlık, konfigürasyon, hızlar) ↔ paralel: `RC-01 … RC-04` (telefon kokpit düzeni)
4. **Otomatik uçuş modları:** `FM-07 … FM-12` (gerçek FMA mantığı, ILS yaklaşma, iniş)
5. **ECAM uyarı sistemi + SD sayfaları:** `FWS-04 …`, `SD-01 …`
6. **MCDU:** `MCDU-01 …`
7. **Overhead + sistem simülasyonu:** `OVH-01 …`, `SYS-01 …`
8. **Gerçek dünya:** `WX-01 …`, `AC-01 …`, `NAV-01 …`
9. **Arızalar/acil durumlar:** `FAIL-01 …` (E2 ve E5'e dayanır)
10. **ATC/checklist/kabin:** `ATC-01 …`, `CHK-01 …`
11. **Cila ve sürüm:** `DU-*`, `QA-*`

---

## 7. Görev listesi

**Şablon** (her görev bu alanlara sahip):
- **Hedef** — ne elde edilecek
- **Adımlar** — sıralı, uygulanabilir
- **Dosyalar** — `M:` monitör reposu, `A:` ArjenHub (`newapp`)
- **Kabul** — doğrulanabilir kriterler
- **Bağımlılık** — önce bitmesi gerekenler
- **Boyut** — S (≤2 saat) / M (yarım gün) / L (1–2 gün) / XL (2+ gün)

---

### E0 — Altyapı ve kalite

- [ ] **INF-01 · Simülasyon birim testleri (Vitest)** — Boyut: M
  - **Hedef:** Uçuş modelindeki her değişiklik regresyon testinden geçsin.
  - **Adımlar:** `vitest` ekle (`npm i -D vitest`), `package.json`'a `"test": "vitest run"`. `src/simulation/__tests__/` altında: (1) `routeProgress` doğru kalan mesafeyi verir; (2) LTFM→LHBP sentetik rotasında faz sırası PARKED→TAXI→TAKEOFF→CLIMB→CRUISE→DESCENT→APPROACH→LANDING monoton ilerler, geri dönmez; (3) cruise'da irtifa ±50 ft içinde; (4) FCU_ALT verilince 3 dk içinde hedefe ±100 ft yaklaşır; (5) `simRate=8` ile aynı sim süresi ×1 ile aynı sonuca (±%1) ulaşır. Motoru test etmek için `tick()`'i public `step(n)` yap.
  - **Dosyalar:** `M: package.json, src/simulation/flightSim.ts, src/simulation/__tests__/*.test.ts`
  - **Kabul:** `npm test` yeşil, < 20 sn sürer.
  - **Bağımlılık:** —

- [ ] **INF-02 · Protokol eşitlik kontrolü** — Boyut: S
  - **Hedef:** İki repodaki `protocol.ts` asla ayrışmasın.
  - **Adımlar:** Monitör reposuna `scripts/protocol-hash.mjs`: dosyayı normalize edip (boşluk, tırnak türü, yorum satırları hariç) SHA-256 yazdırır. ArjenHub'daki kopyanın başına `// protocol-hash: <hash>` yorumu eklenir; CI (INF-03) monitördeki dosyanın hash'i ile bu yorumu karşılaştırır. Alternatif (daha iyi, L): protokolü ayrı küçük bir npm paketi/`git subtree` yap.
  - **Dosyalar:** `M: scripts/protocol-hash.mjs, src/link/protocol.ts` · `A: src/modules/flight/protocol.ts`
  - **Kabul:** Protokol bir tarafta değişip diğerinde değişmezse kontrol başarısız olur.
  - **Bağımlılık:** —

- [ ] **INF-03 · GitHub Actions CI (monitör)** — Boyut: S
  - **Adımlar:** `.github/workflows/ci.yml`: Node 22, `npm ci`, `npx tsc --noEmit -p .`, `npm test`, `npm run build`.
  - **Kabul:** `main`'e her push'ta yeşil rozet; README'ye rozet.
  - **Bağımlılık:** INF-01

- [ ] **INF-04 · Sahte kumanda aracı** — Boyut: S
  - **Hedef:** Telefonsuz uçtan uca test.
  - **Adımlar:** `tools/fake-remote.mjs <KOD> '<json komut>' ...` — `.env.local`'dan Supabase bilgisini okur, `remote` presence ile katılır, komutları sırayla yollar, son telemetriyi yazdırır. `--watch` modunda telemetriyi akıtır, `--fly` modunda sinüs dalgası pitch/roll `ctl` gönderir.
  - **Dosyalar:** `M: tools/fake-remote.mjs, README.md`
  - **Kabul:** `node tools/fake-remote.mjs TEST22 '{"t":"SET_MODE","mode":"ARC"}'` canlı monitörde ND'yi ARC yapar ve telemetri basar.

- [ ] **INF-05 · Performans bütçesi** — Boyut: M
  - **Hedef:** 1080p'de 60 fps, düşük güçlü TV/mini PC'de ≥30 fps.
  - **Adımlar:** React Profiler ile ölç. Motor 25 Hz `emit` → tüm ekranlar yeniden render. Gerekirse: (a) ekranları `requestAnimationFrame` ile okuyan dış store (`useSyncExternalStore`) kullan, (b) statik SVG katmanlarını (pusula gülü etiketleri, bant çerçeveleri) `memo` ile ayır, (c) ECAM'i 5 Hz'e düşür. Ölçümleri bu dosyaya not et.
  - **Kabul:** Chrome Performance'ta ortalama frame < 8 ms (masaüstü).

- [ ] **INF-06 · Motor saatinin sekme arka plandayken kayması** — Boyut: S
  - **Hedef:** Tarayıcı sekmesi gizliyken `setInterval` kısıtlanır; dönüşte sim "atlamasın" ya da donmasın.
  - **Adımlar:** Gerçek geçen süreyi (`performance.now()`) ölç, eksik tick'leri en fazla 2 sn'ye kadar telafi et; daha fazlası varsa sim'i otomatik freeze yap ve ECAM'e `SIM FREEZE` yaz. `document.visibilitychange` dinle.
  - **Kabul:** Sekmeyi 1 dk gizle → geri gelince uçak makul konumda, hata yok.

- [ ] **INF-07 · Eşleşme güvenliği** — Boyut: M
  - **Hedef:** Kodu bilen herkes uçağı yönetebiliyor; bunu sınırla.
  - **Adımlar:** (1) Monitörde "kodu yenile" kısayolu (klavye `R`, ya da telefondan `ROTATE_CODE`), (2) ilk bağlanan `remote` presence'ın `presence_ref`'i "sahip" olur; diğer remote'lardan gelen `cmd` yok sayılır, ECAM'e `2ND REMOTE IGNORED` memo'su, (3) opsiyonel: Supabase Realtime **private channel** + RLS (Arjen'in oturum açmış kullanıcısı); monitör için sınırlı süreli anonim token. Kararı §8'e yaz.
  - **Kabul:** İkinci bir sahte kumanda komut gönderdiğinde monitör tepki vermez.

- [ ] **INF-08 · Tauri kalıntıları** — Boyut: S
  - **Hedef:** `src-tauri` artık kullanılmıyor (phone_bridge 8765 portunda gereksiz WS açıyor). Karar: sil ya da masaüstü kiosk sarmalayıcısı olarak sadeleştir (tam ekran, imleç gizli, ekran kapanmasın).
  - **Kabul:** Seçilen yol README'de yazılı; `npm run build` etkilenmez.

- [ ] **INF-09 · Kiosk / tam ekran modu** — Boyut: S
  - **Adımlar:** Monitörde `F` tuşu ve ilk tıklamada Fullscreen API; `navigator.wakeLock.request('screen')`; imleç 3 sn hareketsizlikte gizlenir (şu an hep gizli — tıklama gerektiren özellikler için düzelt).
  - **Kabul:** TV'de tek tıkla tam ekran, ekran kararmıyor.

- [ ] **INF-10 · Durum kalıcılığı** — Boyut: S
  - **Hedef:** Sayfa yenilenince uçuş kaybolmasın.
  - **Adımlar:** Her 10 sn `localStorage`'a `NavState` + rota payload'ı yaz; açılışta "RESUME FLIGHT?" yerine otomatik devam (freeze halinde). `RESET` temizler.

- [ ] **PRO-01 · Protokol v2.1: seyrek büyük olaylar** — Boyut: M
  - **Hedef:** Telefonun rota listesini, ECAM mesajlarını, sistem durumlarını görebilmesi.
  - **Adımlar:** Yeni olaylar: `tlm_route` (rota değişince + istek üzerine: waypoint ident, lat/lon, aktif indeks), `tlm_ecam` (ECAM listesi değişince), `tlm_sys` (1 Hz, sistem özet bitleri). Telefon bağlanınca `{t:"SYNC"}` komutu ile hepsini ister.
  - **Kabul:** Telefon yeni bağlandığında 1 sn içinde tam rota ve ECAM listesi elinde.

---

### E1 — Ses ve aural uyarı sistemi (FWS sesleri)

> Tüm sesler **Web Audio API ile sentezlenir** (osilatör, zarf, filtre) ya da Arjen'in kendi kaydettiği/telifsiz dosyalardır. Gerçek uçak kayıtlarını repoya koyma.
> Tarayıcı otomatik oynatma kuralı: ses, kullanıcı etkileşimi olmadan başlamaz → `AUD-01` çözer.

- [x] **AUD-01 · Ses motoru (AudioBus)** — Boyut: M — ✅ v3 2026-12-08 (`src/audio/audioBus.ts`, ilk tık/tuşla açılır)
  - **Hedef:** Merkezî, öncelikli, kanal bazlı ses sistemi.
  - **Adımlar:**
    1. `src/audio/AudioBus.ts`: tek `AudioContext`, master gain, kanallar: `warning` (sürekli tekrar eden), `caution` (tek seferlik), `callout` (konuşma), `ambient` (motor/kabin uğultusu), `ui` (klik).
    2. Öncelik: aynı anda en yüksek öncelikli aural çalar, diğeri kuyruğa girer ya da bastırılır (Airbus mantığı: STALL > SPEED/OVERSPEED > GPWS > TCAS > master warning > callout).
    3. `unlock()`: ilk tıklama/tuş veya telefondan gelen ilk `cmd` sonrası `AudioContext.resume()`. Kilitliyken glareshield'da amber "AUDIO OFF – CLICK" etiketi.
    4. Ses seviyesi ve sessiz mod: protokole `{t:"AUDIO", volume:0..1, mute:boolean}`.
  - **Dosyalar:** `M: src/audio/AudioBus.ts, src/audio/synth.ts, src/App.tsx, src/link/protocol.ts` · `A: protocol.ts, FlightSimScreen.tsx (ses ayarı)`
  - **Kabul:** Tıklamadan sonra test tonu çalar; telefondan ses kapatılabilir.

- [x] **AUD-02 · Master Warning: Continuous Repetitive Chime (CRC)** — Boyut: S — ✅ v3 2026-12-08 (sentez CRC, MASTER WARN susturur)
  - **Ses tarifi:** Ardışık iki tonlu "ding-ding" tekrar eder (~ 2 Hz civarı tekrar), kırmızı uyarı süresince ve MASTER WARN basılana kadar. Sentez: iki kısa sinüs+kare karışımı (≈ 1000 Hz ve ≈ 800 Hz, 120 ms, hızlı atak/yavaş sönüm) + hafif yankı.
  - **Adımlar:** `synth.crc()`; FWS kırmızı uyarı açınca başlat; MASTER WARN (monitör butonu / telefon) ile sustur, uyarı devam ediyorsa lamba yanıp söner.
  - **Kabul:** `FAIL ENG 1 FIRE` enjekte edilince CRC + kırmızı MASTER WARN lambası yanıp söner; telefondan basınca ses durur, ECAM mesajı kalır.
  - **Bağımlılık:** AUD-01, FWS-01

- [x] **AUD-03 · Master Caution: Single Chime (SC)** — Boyut: S — ✅ v3 2026-12-08
  - **Ses tarifi:** Tek, yumuşak "ding" (~ 1 sn sönüm). Amber ikaz başına bir kez.
  - **Kabul:** Amber ikaz geldiğinde bir kez çalar, MASTER CAUT lambası sabit yanar, basınca söner.

- [x] **AUD-04 · Autopilot disconnect "cavalry charge"** — Boyut: S — ✅ v3 2026-12-08 (telefon FLY devralınca)
  - **Ses tarifi:** Yükselen kısa trompet benzeri arpej (4–6 nota, ~1.5 sn). Kasıtlı AP kapatmada (telefonda "TAKE CONTROL" veya AP kapatma) bir kez; istemsiz kapanmada MASTER WARN basılana kadar tekrar + kırmızı `AP OFF` ECAM.
  - **Kabul:** FLY ekranında TAKE CONTROL → bir kez çalar; FMA'dan AP1 kalkar.

- [x] **AUD-05 · Altitude alert "C-chord"** — Boyut: S — ✅ v3 2026-12-08 (FCU ALT veya CRZ FL ±750 ft)
  - **Mantık (A320):** FCU irtifasına 750 ft kala (yaklaşırken) kısa C-chord + PFD irtifa penceresi sarı yanıp söner; hedeften 250 ft'ten fazla saparsa (yakaladıktan sonra) sürekli C-chord + amber yanıp sönme. Flaplar açıkken ve LAND modunda bastırılır.
  - **Dosyalar:** `M: src/fws/altAlert.ts, src/displays/PFD.tsx`
  - **Kabul:** FCU_ALT 24000 iken 23250 ft geçişinde tek ses; ALT yakalanınca susar.

- [x] **AUD-06 · Otomatik irtifa çağrıları (RA callouts)** — Boyut: M — ✅ v3 2026-12-08 (speechSynthesis; 2500…10 + RETARD, 200 ft "minimum")
  - **Mantık:** Alçalmada radyo altimetre: `2500 ("twenty five hundred")`, `1000`, `500`, `400`, `300`, `200`, `100`, `50`, `40`, `30`, `20`, `10`; 10 ft'te/flare sonunda A/THR açıksa `RETARD` (tekrarlı, thrust idle olana kadar). Opsiyonel `MINIMUMS` (DH/MDA'ya göre, MCDU PERF APPR'den).
  - **Uygulama:** (a) `speechSynthesis` (en-US, hızlı, düz ses, pitch 0.8) ya da (b) Arjen'in kaydettiği kısa WAV'lar `public/audio/callouts/*.wav`. İkisini destekle, (b) varsa onu kullan.
  - **Kabul:** Her inişte çağrılar doğru sırayla ve tek sefer; go-around'da sıfırlanır.
  - **Bağımlılık:** AUD-01, FM-10 (gerçek RA ve iniş)

- [ ] **AUD-07 · GPWS / EGPWS uyarıları** — Boyut: L
  - **Modlar:** Mode 1 `SINK RATE` / `PULL UP` (aşırı alçalma hızı vs RA), Mode 2 `TERRAIN TERRAIN` (arazi yaklaşma — arazi verisi yoksa RA azalma hızıyla), Mode 3 `DON'T SINK` (kalkıştan sonra irtifa kaybı), Mode 4 `TOO LOW GEAR` / `TOO LOW FLAPS` / `TOO LOW TERRAIN`, Mode 5 `GLIDESLOPE` (ILS altında sapma). PULL UP'ta PFD'de kırmızı `PULL UP` yazısı.
  - **Dosyalar:** `M: src/fws/gpws.ts, src/displays/PFD.tsx`
  - **Kabul:** Her mod için birim testi (INF-01 altyapısıyla) zarfın içi/dışı senaryolarla.
  - **Bağımlılık:** AUD-06, FM-10, SYS-06 (gear/flap durumu)

- [ ] **AUD-08 · Hız uyarıları** — Boyut: M
  - `OVERSPEED`: VMO/MMO aşımında sürekli CRC + kırmızı ECAM `OVERSPEED` + PFD'de hız bandı kırmızı. `STALL STALL` + "cricket" sesi (alternate law'da; normal law'da alpha-prot nedeniyle olmaz). `SPEED SPEED SPEED` (low energy, A320'de konfigürasyon 2+ ile yaklaşmada). 
  - **Bağımlılık:** FM-04 (VLS/VMAX hesapları), FM-08 (kontrol kanunları)

- [ ] **AUD-09 · TCAS sesleri** — Boyut: M · `TRAFFIC TRAFFIC`, `CLIMB CLIMB`, `DESCEND DESCEND`, `MONITOR VERTICAL SPEED`, `CLEAR OF CONFLICT`. **Bağımlılık:** NAV-05 (yapay trafik)

- [ ] **AUD-10 · Ambiyans** — Boyut: M · Motor uğultusu (N1'e bağlı filtrelenmiş gürültü + harmonik), kokpit fanı, rüzgâr gürültüsü (IAS'a bağlı), iniş takımı indirme/kaldırma "thunk", flap motoru, sürtünme/tekerlek sesi. Ses seviyesi `ambient` kanalında ayrı kontrol.

- [ ] **AUD-11 · Telefonda dokunsal + sesli geri bildirim** — Boyut: S
  - FCU düğmesi her adımda `Haptics.selectionAsync()` + kısa klik; MASTER WARN/CAUT telefonda da yanıp söner ve titreşir (`Haptics.notificationAsync(Error)`). Ayar: telefonda ses/titreşim aç-kapa.
  - **Dosyalar:** `A: src/modules/flight/ui.tsx, link.tsx` (telemetriye `warn`, `caut` bitleri eklenir → PRO-01)

---

### E2 — ECAM: uyarılar, prosedürler, SD sayfaları

- [x] **FWS-01 · Uçuş uyarı sistemi çekirdeği (FWC)** — Boyut: L — ✅ v3 2026-12-08 (`src/systems/aircraftSystems.ts` (FWC + ECAM))
  - **Hedef:** Koşul → mesaj kural motoru.
  - **Adımlar:** `src/fws/rules.ts`: her kural `{id, level: 3|2|1|0 (warning/caution/advisory/memo), title, condition(state), procedure: string[], inhibitPhases: number[], aural: 'CRC'|'SC'|null}`. `src/fws/fwc.ts`: her tick'te kuralları değerlendir, yeni aktif olanları listeye ekle, kalkanları çıkar, MASTER WARN/CAUT lambalarını yönet.
  - **Uçuş fazları (FWC):** Airbus'taki 10 fazlı yapıya benzer bir eşleme kur (1 elektrik açık … 10 motorlar kapandıktan sonra) ve takeoff/landing inhibit uygula (örn. kalkış koşusunda ve son yaklaşmada çoğu amber ikaz bastırılır → E/WD'de `T.O INHIBIT` / `LDG INHIBIT` magenta memo).
  - **Kabul:** En az 15 kural ile birim testleri; inhibit fazında amber ikaz görünmez, faz bitince görünür.
  - **Bağımlılık:** INF-01

- [x] **FWS-02 · E/WD uyarı alanı** — Boyut: M — ✅ v3 2026-12-08
  - **Hedef:** E/WD alt yarısında gerçekçi yerleşim: solda başlık + prosedür satırları (kırmızı/amber başlık altı çizili, cyan aksiyon satırları "ENG 1 MASTER ....... OFF"), sağda memo/`STS` ve "secondary failures" listesi. Taşan liste için yeşil ↓ ok.
  - **Dosyalar:** `M: src/displays/ECAM.tsx (EWD)`
  - **Kabul:** Aynı anda 1 warning + 2 caution varken öncelik sırası doğru.

- [x] **FWS-03 · ECAM Control Panel (ECP)** — Boyut: M — ✅ v3 2026-12-08 (monitör alt panel + telefon ECAM ekranı)
  - **Hedef:** `CLR`, `RCL`, `STS`, `EMER CANC`, `ALL`, sayfa tuşları (`ENG BLEED PRESS ELEC HYD FUEL APU COND DOOR WHEEL F/CTL`), `T.O CONFIG`.
  - **Adımlar:** Protokol: `{t:"ECP", key:"CLR"|...}`. Monitörde yalnızca gösterim; telefonda ECP ekranı (`A: screens/FlightEcamScreen.tsx`, hub menüsüne `ECAM` kutusu). `CLR` prosedür satırını/mesajı temizler; `RCL` son temizlenenleri geri çağırır; `T.O CONFIG` kalkış konfigürasyonunu test eder (flap, trim, park freni, spoiler) → hatalıysa `CONFIG` kırmızı uyarısı + CRC.
  - **Kabul:** Telefondan ECP ile tüm akış yürütülebilir.
  - **Bağımlılık:** FWS-01, FWS-02

- [x] **FWS-04 · Memo'lar ve T.O / LDG MEMO mantığı** — Boyut: S — ✅ v3 2026-12-08
  - T.O MEMO (iki motor çalışınca, kalkıştan önce): AUTO BRK MAX, SIGNS ON, CABIN CHECK, SPLRS ARM, FLAPS T.O, T.O CONFIG NORMAL — tamamlanan maddeler yeşil, eksikler cyan. LDG MEMO (2000 ft RA altında): LDG GEAR DN, SIGNS ON, CABIN CHECK, SPLRS ARM, FLAPS FULL/CONF3.
  - **Bağımlılık:** SYS-06, OVH-03

- [x] **SD-01 · SD sayfa altyapısı + otomatik sayfa seçimi** — Boyut: M — ✅ v3 2026-12-08 (otomatik sayfa: arıza sayfası > faz)
  - **Hedef:** SD birden çok sayfa gösterir; faza göre otomatik (yerde DOOR/WHEEL, kalkışta ENG, uçuşta CRUISE, alçalmada/yaklaşmada WHEEL), ECP ile manuel, arıza olunca ilgili sayfa otomatik.
  - **Dosyalar:** `M: src/displays/sd/*.tsx (her sayfa ayrı dosya), src/displays/ECAM.tsx`

- [x] **SD-02 · ENG sayfası** (yağ basıncı/sıcaklığı/miktarı, F.USED, VIB N1/N2, start valf, ignition) — M — ✅ v3 2026-12-08 (basit)
- [x] **SD-03 · BLEED sayfası** (APU/ENG bleed valfleri, pack akışı, crossbleed, HP valf, sıcaklıklar) — M · Bağımlılık: SYS-03 — ✅ v3 2026-12-08 (basit)
- [x] **SD-04 · PRESS sayfası** (Δp, cabin V/S, cabin alt, outflow valf, safety valf, LDG ELEV) — M · Bağımlılık: SYS-04 — ✅ v3 2026-12-08 (basit)
- [x] **SD-05 · ELEC sayfası** (BAT1/2 voltaj, GEN1/2, APU GEN, EXT PWR, AC/DC baralar, TR'ler, STATIC INV) — L · Bağımlılık: SYS-01 — ✅ v3 2026-12-08 (basit (GEN1/2, APU, AC1/2))
- [x] **SD-06 · HYD sayfası** (GREEN/BLUE/YELLOW, EDP, elektrik pompası, PTU, RAT, basınçlar) — M · Bağımlılık: SYS-02 — ✅ v3 2026-12-08 (basit)
- [ ] **SD-07 · FUEL sayfası** (kanat iç/dış tankları, center tank, pompalar, crossfeed, FOB, F.USED, yakıt sıcaklığı) — M · Bağımlılık: SYS-05
- [ ] **SD-08 · APU sayfası** (N, EGT, APU GEN yük, bleed, flap kapısı) — S · Bağımlılık: SYS-07
- [ ] **SD-09 · COND sayfası** (kokpit/ön/arka kabin sıcaklıkları, trim air, hot air) — S
- [ ] **SD-10 · DOOR/OXY sayfası** (kapılar, kargo kapıları, slide armed, oksijen basıncı) — S · Bağımlılık: OVH-07
- [ ] **SD-11 · WHEEL sayfası** (takım konumları, fren sıcaklıkları, autobrake, anti-skid, spoiler) — M · Bağımlılık: SYS-06
- [ ] **SD-12 · F/CTL sayfası** (aileron, elevator, rudder, spoiler pozisyonları, ELAC/SEC/FAC durumu, hidrolik kaynakları) — M · Bağımlılık: FM-08
- [x] **SD-13 · STATUS sayfası** (arızalar sonrası limitasyonlar, INOP SYS listesi, iniş kabiliyeti CAT 1/2/3) — M · Bağımlılık: FAIL-01 — ✅ v3 2026-12-08
- [ ] **SD-14 · CRUISE sayfası iyileştirme** (şu anki sayfa sadeleştirilmiş; gerçek düzene yakınlaştır) — S

---

### E3 — Uçuş modeli ve otomatik uçuş (FBW, AP, A/THR)

> Şu an: mesafe tabanlı faz + "profil irtifası takip et" basit modeli (`phaseManager.ts`). Hedef: konfigürasyon, ağırlık, itki ve sürüklemeye dayanan, FMA modlarıyla yönetilen bir model. **Faz artık sonuç olmalı, sebep değil.**

- [ ] **FM-01 · Uçak durum modeli v2** — Boyut: L
  - **Hedef:** `AircraftState`'e şu alanları ekle: `grossWeightKg, fuelKg, cgPct, flapLever (0|1|2|3|FULL), flapsDeg, slatsDeg, gearDown, gearTransit, speedbrake (0..1), spoilersArmed, parkingBrake, autobrake, onGround, thrustLever[2] (IDLE..TOGA, detent), n1[2], aoa, gLoad`.
  - **Adımlar:** Tipleri güncelle; `createStateFromRoute` varsayılanları (gate'te, park freni set, motorlar kapalı → bkz. SYS-07/OVH-01); telemetriye kritik olanları ekle.
  - **Kabul:** Eski davranış bozulmadan (INF-01 testleri) yeni alanlar mevcut.

- [ ] **FM-02 · Basit nokta-kütle dinamiği** — Boyut: XL
  - **Hedef:** `T - D - W·sinγ = m·dV/dt`, kaldırma `L = ½ρV²SC_L`, `C_L` ve `C_D(C_L, config, gear, speedbrake)` tablolarla. ISA atmosfer (`lib/air.ts` genişlet), rüzgâr ve sıcaklık sapması (WX-02).
  - **Adımlar:** `src/simulation/physics/` modülü: `atmosphere.ts`, `aero.ts` (A320 için yaklaşık katsayı tabloları — kaynaklarını not et, telifli dokümandan kopyalama), `engine.ts` (N1 → itki, spool süreleri ~5–8 sn), `integrate.ts`. Pitch/yatış kontrol hedefleri FBW katmanından gelir (FM-08).
  - **Kabul:** Tipik değerler: MTOW'da kalkış rotasyonu VR ~ 140–150 kt; FL350 cruise Mach ~0.78; tırmanma 250 kt altında ~2000–3000 fpm; idle alçalma ~ 3° yakın. Bu değerler test edilir (±%15).
  - **Bağımlılık:** FM-01

- [ ] **FM-03 · Kalkış ve yer fiziği** — Boyut: L
  - Taksi (yer hızı limiti, tiller yok → telefondan "taxi heading"), kalkış koşusu (itki - sürtünme - fren), rotasyon (VR'da pitch ~3°/sn ile ~15°), tekerlek kesilmesi, iniş teması (dikey hız ölçümü ve ECAM'de "LANDING V/S" notu), reverse, autobrake yavaşlama oranları (LO/MED/MAX), spoiler açılması (ground spoilers).
  - **Kabul:** Pist uzunluğu içinde dur/kalk; sert iniş (>600 fpm) ECAM memosu.
  - **Bağımlılık:** FM-02, NAV-02 (pist verisi)

- [ ] **FM-04 · Karakteristik hızlar** — Boyut: M
  - **Hedef:** Ağırlık ve konfigürasyona göre: VS1G, VLS (≈1.23·VS1G; kalkışta 1.13), F hızı, S hızı, Green Dot (temiz konfig en iyi süzülüş), VFE (her flap için), VMO 350 kt / MMO 0.82, VLE/VMO gear 280 kt / M0.67, V1/VR/V2 (MCDU PERF TO'dan veya hesaplanan).
  - **Adımlar:** `src/simulation/speeds.ts`; PFD hız bandında: VLS amber şerit, α-prot/α-max bantları (kehribar/kırmızı), F/S işaretleri, Green Dot (yeşil daire), VFE next (amber "=" işareti), V1 (cyan "1"), V2 hedefi, VR.
  - **Kabul:** Flap değiştirince işaretler doğru değişir; birim testleri.
  - **Bağımlılık:** FM-01

- [x] **FM-05 · Konfigürasyon (flap/slat, gear, speedbrake)** — Boyut: M — ✅ v3 2026-12-08 (VFE/VLE, auto crew modu, managed hız limitleri)
  - Flap kolu 0/1/1+F/2/3/FULL: slat/flap açıları (0/0, 18/0, 18/10, 22/15, 22/20, 27/35 civarı), hareket süreleri (~ kademe başı 6–10 sn), E/WD'de FLAP göstergesi animasyonlu (S ve F çubukları). Gear: 10 sn civarı transit, kapılar, UNLK kırmızı üçgenler (alt panelde var). Speedbrake: kol pozisyonu, flap FULL'da kısıtlama.
  - **Protokol:** `{t:"FLAPS", lever:0..4}`, `{t:"GEAR", down:boolean}`, `{t:"SPDBRK", pos:0..1, armed:boolean}`.
  - **Bağımlılık:** FM-01

- [ ] **FM-06 · Ağırlık ve yakıt** — Boyut: M
  - ZFW + yakıttan GW; yakıt akışı N1 ve irtifaya göre (A320 cruise ~ 2.4–2.6 t/saat toplam); CG yakıtla değişir; LowerPanel/SD'de GW/CG gerçek değerler. MCDU INIT B'den ZFW/ZFWCG/BLOCK girilir (MCDU-04).

- [ ] **FM-07 · FMA mantığının gerçek mod makinesine dönüşmesi** — Boyut: XL
  - **Hedef:** FMA artık fazdan türetilmez; aktif/armed modlar durum makinesinden gelir.
  - **Modlar:** 
    - A/THR: `MAN TOGA, MAN FLX xx, MAN MCT, THR CLB, THR IDLE, THR LVR, SPEED, MACH, A.FLOOR, TOGA LK, LVR CLB (flaşlı), LVR ASYM`
    - Dikey: `SRS, CLB, OP CLB, ALT*, ALT, ALT CST*, ALT CST, ALT CRZ, DES, OP DES, V/S ±xxxx, FPA, EXP CLB/DES, G/S*, G/S, FINAL, LAND, FLARE, ROLL OUT`
    - Yanal: `RWY, RWY TRK, NAV, HDG, TRACK, LOC*, LOC, GA TRK, LAND, ROLL OUT`
    - Kabiliyet: `CAT 1/2/3 SINGLE/DUAL`, `DH/MDA`
    - AP/FD: `AP1, AP2, AP1+2, 1 FD 2, -FD-, A/THR (beyaz aktif / cyan armed)`
  - **Kurallar:** Mod değişiminde 10 sn beyaz kutu; armed modlar cyan ikinci satırda. FCU push/pull mantığı: HDG pull = HDG (selected), push = NAV (managed); ALT pull = OP CLB/OP DES, push = CLB/DES; V/S düğmesi.
  - **Dosyalar:** `M: src/simulation/autoflight/fmgc.ts, src/displays/PFD.tsx (Fma), src/displays/Glareshield.tsx`
  - **Kabul:** Tam bir LTFM→LHBP uçuşunda FMA sırası gerçekçi: `MAN TOGA|SRS|RWY` → `THR CLB|CLB|NAV` → `MACH|ALT CRZ|NAV` → `THR IDLE|DES|NAV` → `SPEED|G/S|LOC` → `RETARD|FLARE` → `ROLL OUT`.
  - **Bağımlılık:** FM-02, FM-04

- [ ] **FM-08 · Fly-by-wire normal law ve korumalar** — Boyut: XL
  - **Hedef:** Telefon sidestick'i "pitch/roll açısı" değil **komut** verir: pitch'te yük faktörü (C*), roll'da yatış hızı (maks 15°/sn). Bırakınca attitude korunur (stick nötr = düz uçuş yolu).
  - **Korumalar:** Yatış 33°'den fazlasında bırakınca 33°'e döner, max 67°; pitch +30°/−15° (konfig'e göre +25°); high AoA (α-prot → α-floor → α-max); high speed protection (VMO+6 üstünde burun yukarı); load factor +2.5g/−1g (temiz). Alternate/direct law (FAIL-xx ile tetiklenir) → PFD'de amber "X" ve `USE MAN PITCH TRIM`.
  - **Bağımlılık:** FM-02

- [ ] **FM-09 · A/THR ve thrust lever detentleri** — Boyut: L
  - Telefonda thrust lever (RC-05) → detent: IDLE, CL, FLX/MCT, TOGA, reverse. A/THR aktif aralık: IDLE..CL. Alpha floor otomatik TOGA. `LVR CLB` flaşı (kalkıştan sonra thrust reduction altitude'da). E/WD'de thrust limit (`CL 89.4%`, `FLX 85.2% +54`).
  - **Bağımlılık:** FM-02, FM-07

- [ ] **FM-10 · ILS yaklaşma, iniş ve go-around** — Boyut: XL
  - **Adımlar:** NAV-02'den pist ve ILS (FPD airport API `runways[].navaids` içinde LOC/GS frekansı, kerteriz, eğim var). LOC yakalama (yanal sapma), G/S yakalama (dikey sapma, 3°). PFD: LS ölçekleri (magenta elmaslar), ILS kimliği/frekansı/DME sol altta. Radyo altimetre (pist elevasyonuna göre) — iniş öncesi gerçek RA. Flare (~ 50–30 ft), touchdown, rollout (LOC ile pist ekseni). Go-around: TOGA kolu → SRS GA, GA TRK, flaplar bir kademe yukarı.
  - **Kabul:** CAT 3 otomatik iniş, merkez çizgisinden < 10 m sapma, dikey hız < 300 fpm.
  - **Bağımlılık:** FM-07, NAV-02

- [ ] **FM-11 · Waypoint geçiş ve dönüş tahmini** — Boyut: M
  - Fly-by dönüş (dönüş yarıçapı = V²/(g·tanφ)), ND'de dönüş yayı çizimi, `TO` waypoint'in erken sıralanması; direct-to (MCDU-06).

- [ ] **FM-12 · Rota tamamlanınca davranış** — Boyut: S
  - Şu an inişten sonra otomatik başa dönüyor. Yeni: inişten sonra taksi → gate → park (motorlar kapanmaz, `PARKED`), telefona "FLIGHT COMPLETE" telemetri bayrağı; yeniden başlatma telefondan `RESET`.

---

### E4 — MCDU / FMS

- [ ] **MCDU-01 · MCDU ekran bileşeni** — Boyut: L
  - **Hedef:** 24 karakter × 14 satır MCDU ekranı: başlık, 6 satır çifti (etiket küçük, veri büyük), scratchpad. Renkler: beyaz etiket, yeşil veri, cyan girilebilir, amber kutular (zorunlu alan `□□□□`), magenta kısıtlar.
  - **Nerede:** (a) Monitörde opsiyonel 4. DU yerleşimi ("pedestal" görünümü, klavye `M` ile aç/kapa) ve (b) **telefonda tam MCDU** (ekran + tuş takımı). Mantık **monitörde** çalışır; telefon tuşlara basar, ekran satırlarını `tlm_mcdu` olayıyla alır.
  - **Protokol:** `{t:"MCDU_KEY", key:"LSK1L"|...|"A".."Z"|"0".."9"|"CLR"|"OVFY"|"/"|"SP"|"F-PLN"|"PERF"|...}`; `tlm_mcdu: {lines: {text, color, size}[14]}` yalnızca değişince.
  - **Dosyalar:** `M: src/fmgc/mcdu/*.ts, src/displays/MCDU.tsx` · `A: screens/FlightMcduScreen.tsx`

- [ ] **MCDU-02 · Tuş takımı (telefon)** — Boyut: M · Gerçek düzen: 6+6 LSK, sayfa tuşları (DIR, PROG, PERF, INIT, DATA, F-PLN, RAD NAV, FUEL PRED, SEC F-PLN, ATC COMM, MCDU MENU, AIRPORT), ok tuşları, harf/rakam, `CLR` (uzun basış = tüm scratchpad), `OVFY`, `/`, `+/-`, `SP`. Dokunuşta haptik.
- [ ] **MCDU-03 · INIT A** — M · FROM/TO (→ LOAD_ROUTE yerine geçer), CO RTE, FLT NBR, COST INDEX, CRZ FL/TEMP, ALIGN IRS (SYS-08 ile).
- [ ] **MCDU-04 · INIT B / FUEL PRED** — M · ZFWCG/ZFW, BLOCK fuel, TRIP/RSV/ALTN/FINAL/EXTRA, TOW/LW tahmini. Bağımlılık: FM-06
- [ ] **MCDU-05 · F-PLN sayfası** — L · Waypoint listesi (ident, zaman/hız/irtifa kısıtları, mesafe), kaydırma, `DISCONTINUITY`, waypoint silme/ekleme, `T/C`, `T/D`, `(DECEL)` sözde noktaları; magenta yıldızlı kısıtlar.
- [ ] **MCDU-06 · DIR TO** — S · Seçilen waypoint'e doğrudan gidiş; ND'de yeni bacak.
- [ ] **MCDU-07 · PERF sayfaları** — L · TAKE OFF (V1/VR/V2, FLEX TO TEMP, THR RED/ACC, flap/THS), CLB, CRZ, DES, APPR (QNH/TEMP/WIND/MDA/DH/LDG CONF), GO AROUND. V hızları PFD'ye yansır.
- [ ] **MCDU-08 · PROG sayfası** — S · CRZ/OPT/REC MAX FL, BRG/DIST TO, GPS PRIMARY, nav doğruluğu.
- [ ] **MCDU-09 · RAD NAV** — M · VOR1/2, ILS frekans/kurs, ADF; ND'de VOR/ADF iğneleri (DU-08). Bağımlılık: NAV-01
- [ ] **MCDU-10 · SID/STAR/APPR seçimi (ARRIVAL/DEPARTURE)** — XL · Açık prosedür verisi bulunursa (§8 karar); yoksa basitleştirilmiş: pist seçimi + ILS + 10 NM final noktası otomatik.

---

### E5 — Overhead panel ve sistemler

> Overhead monitörde ayrı bir "görünüm" olarak (`/overhead` yolu veya klavye `O`; ikinci ekran/tablet için ideal) ve telefonda bölüm bölüm kumanda olarak yapılır. Butonlar Airbus "dark cockpit" felsefesine uyar: normalde ışık yok; beyaz `OFF`, amber `FAULT`, yeşil `ON`/`AVAIL`, mavi `ON` (geçici).

- [ ] **OVH-01 · Overhead görünüm iskeleti** — Boyut: L
  - Gri panel, bölümler (ADIRS, ELEC, FUEL, HYD, AIR COND, ANTI ICE, EXT LT, INT LT, SIGNS, APU, ENG START (pedestal), FIRE, CALLS, OXY, CVR, WIPER, PROBE/WINDOW HEAT, CABIN PRESS). Push-button bileşeni: iki yarım lens (üst `FAULT`/`FIRE`, alt `OFF`/`ON`), basılı/basılmamış görünüm, guard (kapaklı) butonlar.
  - **Dosyalar:** `M: src/overhead/*.tsx, src/overhead/PushButton.tsx`

- [ ] **OVH-02 · Soğuk ve karanlık başlangıç (cold & dark)** — Boyut: L
  - Opsiyonel başlangıç modu: tüm DU'lar kapalı (siyah), BAT 1+2 ON → kısa self-test ("SELF TEST IN PROGRESS (MAX 40 SECONDS)" benzeri DU ekranı) → EXT PWR / APU START → APU bleed → ENG MODE IGN/START → ENG 1/2 MASTER ON → N2 artışı, EGT yükselmesi E/WD'de → AVAIL. Telefondan adım adım yapılabilir.
  - **Bağımlılık:** SYS-01, SYS-07, OVH-01

- [ ] **OVH-03 · SIGNS paneli** — S · SEAT BELTS, NO SMOKING (ON/AUTO/OFF), EMER EXIT LT; memo'lara bağlanır; kabin "ding" sesi (AUD-10).
- [ ] **OVH-04 · Dış ışıklar** — S · STROBE, BEACON, WING, NAV&LOGO, RWY TURN OFF, LAND, NOSE (TAXI/T.O); monitörde kokpit dışı yok ama SD/ECAM memo ve kalkış konfig kontrolü kullanır.
- [ ] **OVH-05 · ANTI ICE / PROBE HEAT** — S · WING/ENG anti-ice (N1 limitine etkisi), buzlanma koşulu WX'ten.
- [ ] **OVH-06 · FIRE paneli** — M · ENG 1/2 FIRE handle (kırmızı ışıklı), AGENT 1/2 (SQUIB/DISCH), TEST butonu (tüm yangın uyarılarını CRC ile test eder). Bağımlılık: FAIL-02
- [ ] **OVH-07 · CALLS / kapılar** — S · Kabin çağrısı, kapı durumları (SD-10).

- [ ] **SYS-01 · Elektrik sistemi** — L · Baralar (AC1/2, AC ESS, DC1/2, DC ESS, DC BAT, HOT BUS), jeneratörler, BAT şarj/deşarj, EXT PWR, APU GEN, bus tie, TR'ler, emergency generator (RAT). Basit akış modeli.
- [ ] **SYS-02 · Hidrolik** — M · GREEN (ENG1 EDP), YELLOW (ENG2 EDP + elektrik pompası), BLUE (elektrik + RAT), PTU (fark >500 psi'de, "köpek havlaması" sesi AUD-10). Uçuş kumandası/fren/gear kaynaklarına etki.
- [ ] **SYS-03 · Pnömatik / bleed** — M · ENG bleed, APU bleed, crossbleed, pack 1/2, pack flow.
- [ ] **SYS-04 · Basınçlandırma** — M · Cabin alt/V/S/Δp modeli, LDG ELEV AUTO; arızada `CAB PR EXCESS CAB ALT` kırmızı uyarı (FAIL-05).
- [ ] **SYS-05 · Yakıt** — M · Tanklar, pompalar, yakıt dengesizliği, center tank önce boşalır, düşük yakıt uyarısı (`FUEL L(R) WING TK LO LVL`).
- [ ] **SYS-06 · İniş takımı ve frenler** — M · Takım mantığı (bacak, kapılar, LGCIU), fren sıcaklıkları (inişte artar, `HOT` amber 300°C üstü), BRK FAN, autobrake DECEL yeşil ışığı.
- [ ] **SYS-07 · Motorlar (start/shutdown) ve APU** — L · Start sırası (N2 → fuel flow → light-off → EGT), APU start (N %, EGT, AVAIL), motor durdurma, windmilling.
- [ ] **SYS-08 · ADIRS hizalama** — S · IR 1/2/3 NAV, hizalama süresi (gerçekte ~7–10 dk; sim'de hızlandırılmış/ayarlı), hizalama bitene kadar PFD/ND'de kırmızı `ATT` / `HDG` bayrakları, ND'de `ALIGN` mesajı.

---

### E6 — Telefon kumandası (ArjenHub Flight Deck)

> Mevcut: hub + 6 alt ekran (LINK/FMS/FCU/EFIS/FLY/SIM). Hedef: gerçek kokpit hissi, tek bakışta kontrol, yatay tek ekran modu.

- [ ] **RC-01 · Yatay "kokpit" düzeni (tek ekran)** — Boyut: L
  - **Hedef:** Telefon yatayken tek ekranda: üstte FCU şeridi (SPD/HDG/ALT/VS pencereleri + düğmeler), solda sidestick, sağda thrust levers, ortada mini PFD/ND telemetri özeti, altta flap/gear/speedbrake/ECP kısayolları. Dikeyken mevcut menü düzeni.
  - **Adımlar:** `expo-screen-orientation` zaten projede; `screens/FlightCockpitScreen.tsx`; hub'a `COCKPIT` kutusu; düzen `useWindowDimensions` ile.
  - **Kabul:** Hiç ekran değiştirmeden kalkıştan inişe uçulabilir.

- [ ] **RC-02 · Gerçek döner düğme (rotary knob) jesti** — Boyut: M
  - FCU düğmelerinde parmakla çevirme (açısal pan jesti) → her 15°'de bir adım + haptik "tık"; hızlı çevirmede ivmelenme (HDG'de 1→10). Düğmeye **kısa dokunuş = PUSH**, **aşağı kaydırma = PULL** (gerçek Airbus düğmesi gibi). Düğme üzerinde basılı/çekili animasyonu.
  - **Dosyalar:** `A: src/modules/flight/components/RotaryKnob.tsx, FlightFcuScreen.tsx`

- [ ] **RC-03 · Sidestick v2** — Boyut: M
  - Takeover push button (kırmızı, basılı tutunca öncelik → `PRIORITY LEFT` sesli çağrı AUD-06 altyapısıyla), nötre yaylı dönüş, ölü bölge ayarı, jiroskop için kalibrasyon akışı (telefonu tut → "CENTER"), yatay tutuş desteği (yaw/roll eksen eşlemesi orientation'a göre). FM-08 sonrası komut anlamı "rate/g" olur.

- [x] **RC-04 · Lamba/uyarı yansıtma** — Boyut: S · Telemetriden MASTER WARN/CAUT, AP/ATHR, FMA özetini telefonda göster; MASTER WARN/CAUT basınca `{t:"MASTER", which:"WARN"|"CAUT"}` gönderir. Bağımlılık: PRO-01, FWS-01 — ✅ v3 2026-12-08 (telefon COCKPIT/ECAM ekranları + haptik)

- [ ] **RC-05 · Thrust levers** — Boyut: M · İki kol (bağlı/ayrı), detent'lerde haptik "çentik", TOGA/FLX-MCT/CL/IDLE/REV etiketleri, A/THR instinctive disconnect butonu (kırmızı). Protokol `{t:"THR", lever:[0..1,0..1]}` (detent değerleri sabitleri `protocol.ts`'de). Bağımlılık: FM-09

- [ ] **RC-06 · Pedestal kumandaları** — Boyut: M · Flap kolu (5 konum, sürükle), gear kolu (kırmızı ok, aşağı/yukarı), speedbrake kolu (ARM/RET/1/2/FULL), park freni, autobrake LO/MED/MAX, ENG MASTER 1/2 + ENG MODE (CRANK/NORM/IGN START). Bağımlılık: FM-05, SYS-07

- [x] **RC-07 · ECP ve MCDU ekranları** — Boyut: M · FWS-03 ve MCDU-02 telefon tarafı. — ✅ v3 2026-12-08 (yalnız ECP kısmı (MCDU yok))

- [ ] **RC-08 · Overhead ekranı (telefon)** — Boyut: L · OVH bölümleri sekmeli; her buton monitör durumunu yansıtır (telemetri `tlm_sys`). Bağımlılık: OVH-01, PRO-01

- [ ] **RC-09 · Bağlantı sağlamlığı** — Boyut: M
  - Uygulama arka plana geçince kanaldan çık, öne gelince yeniden bağlan (`AppState`); telemetri 3 sn gelmezse header'da amber `NO DATA`; otomatik yeniden deneme; ekran açık kalsın (`expo-keep-awake` — yeni native modül değilse kullan, değilse APK notu).
  - **Kabul:** Wi-Fi ↔ mobil veri geçişinde 5 sn içinde kendiliğinden toparlanır.

- [ ] **RC-10 · Kumanda sesleri ve ayarları** — Boyut: S · Buton klikleri (`expo-audio` projede var), titreşim yoğunluğu, sol/sağ el düzeni, ekran parlaklığı kilidi. Ayarlar AsyncStorage'da.

- [ ] **RC-11 · Monitör listesi / çoklu monitör** — Boyut: M · Son kullanılan kodlar listesi (ad verilebilir: "Salon TV"), aynı kodu iki monitörde açma (biri "FO side" olarak sağ taraf PFD/ND gösterir → monitöre `?side=fo` parametresi).

- [ ] **RC-12 · Hub ekranı canlı mini ekranlar** — Boyut: M · Hub'daki durum kartını mini PFD (ufuk + hız/irtifa sayıları) ve mini ND (rota çizgisi) SVG'leri ile değiştir (`react-native-svg` projede var).

---

### E7 — Gerçek dünya verisi (hava, uçak tipleri, navigasyon)

- [ ] **WX-01 · METAR'ı uygula** — Boyut: M
  - FPD airport cevabı zaten `weather.METAR` içeriyor (`routeService.ts` `depMetar/arrMetar` döndürüyor, `navState.wx`'te saklanıyor). METAR ayrıştırıcı yaz (rüzgâr yön/hız/hamle, görüş, bulut, sıcaklık/çiy noktası, QNH). Kalkış/varış meydanında rüzgâr ve QNH'yi sim'e uygula.
  - **Dosyalar:** `M: src/services/metar.ts (+test), src/simulation/flightSim.ts, src/displays/*`
  - **Kabul:** LTFM METAR'ındaki rüzgâr ND'de (yön/hız) ve SD'de SAT olarak görünür.

- [ ] **WX-02 · İrtifaya göre rüzgâr ve sıcaklık** — Boyut: M · Yer rüzgârından yukarı doğru log-profil + cruise'da jet stream yaklaşık modeli (ya da Open-Meteo gibi ücretsiz bir kaynaktan irtifa rüzgârı — CORS ve kota kontrol edilip §8'e not edilsin). ISA sapması → TAT/SAT, performans.

- [ ] **WX-03 · Baro ayarı (QNH/STD)** — Boyut: S · Transition altitude (Türkiye çoğu yerde 10 000 ft; havaalanına göre parametre) ve transition level; PFD'de `QNH 1013` / `STD`; geçişte ayar yapılmazsa amber yanıp sönme. Telefonda EFIS ekranına baro düğmesi (`{t:"BARO", mode:"STD"|"QNH", hpa?:number}`).

- [ ] **WX-04 · Türbülans ve görüş** — Boyut: S · Bulut katmanlarında hafif türbülans (attitude gürültüsü), CAT 3 için görüş kısıtları (FMA kabiliyetini etkiler).

- [ ] **WX-05 · ND hava radarı (WXR)** — Boyut: L · Gerçek radar verisi yoksa METAR/TAF'tan türetilen yapay hücreler (yeşil/sarı/kırmızı/magenta). EFIS'te WXR/TERR seçimi.

- [ ] **AC-01 · Uçak tipi tablosu** — Boyut: M
  - `src/simulation/aircraft/types.ts`: A319, A320, A321 (CEO/NEO): MTOW, MLW, MZFW, OEW, yakıt kapasitesi, motor (CFM56-5B / IAE V2500 / LEAP-1A / PW1100G), max itki, kanat alanı, VMO/MMO, servis tavanı, tipik cruise Mach. Değerleri kamuya açık kaynaklardan al ve kaynağı dosyada yorum olarak belirt.
  - **Protokol:** `{t:"SET_AIRCRAFT", type:"A20N"}`; monitörde E/WD motor tipine göre (NEO'da N1/EGT görünümü farklı), telefonda FMS ekranında seçim.

- [ ] **AC-02 · Tescil ve görünüm detayları** — Boyut: S · Callsign/registration (MCDU INIT A FLT NBR), SD'de gösterim, ATC'de kullanım (ATC-02).

- [ ] **NAV-01 · Navaid veritabanı** — Boyut: M · FPD `nav/search` / `nav/navaid` uçları (CORS ve kota kontrol) ile rota çevresindeki VOR/NDB'leri al; ND'de (cyan/magenta semboller, `CSTR`, `VORD`, `NDB`, `ARPT` EFIS filtreleri) göster.
- [ ] **NAV-02 · Pist ve ILS verisi** — Boyut: M · FPD `nav/airport/{ICAO}` cevabındaki `runways` (eşik koordinatları, kerteriz, uzunluk, ILS frekansı/eğimi) kullanılır; rüzgâra en uygun pist otomatik, MCDU'dan değiştirilebilir. ND'de pist çizimi (PLAN/ARC).
- [ ] **NAV-03 · Arazi (TERR ON ND)** — Boyut: XL · Açık DEM kaynağı (ör. AWS Terrain Tiles / Mapzen formatı — lisans ve CORS kontrol) ile ND'de yeşil/sarı/kırmızı arazi; EGPWS (AUD-07) için gerçek arazi.
- [ ] **NAV-04 · Gerçek konum haritası (opsiyonel)** — Boyut: M · Telefon hub'ında harita üzerinde uçak (react-native-maps yeni native modül → APK).
- [ ] **NAV-05 · Yapay trafik + TCAS** — Boyut: L · Rota çevresinde birkaç yapay uçak; ND'de TCAS sembolleri (beyaz/amber/kırmızı elmas, irtifa farkı); RA durumunda PFD V/S kırmızı/yeşil bölgeler; AUD-09.
- [ ] **NAV-06 · Opsiyonel: gerçek canlı trafik** — Boyut: M · OpenSky Network API (kota/lisans/CORS kontrol edilecek) ile çevredeki gerçek uçakları ND'ye koy.

---

### E8 — Arızalar ve acil durumlar

- [x] **FAIL-01 · Arıza enjeksiyon altyapısı** — Boyut: M — ✅ v3 2026-12-08 (11 arıza + RANDOM modu)
  - `src/failures/catalog.ts`: arıza listesi `{id, name, system, effects(state), ecamRuleIds}`. Protokol: `{t:"FAIL", id, active:boolean}`, `{t:"FAIL_RANDOM", minutes, severity}` (rastgele zaman penceresinde sürpriz arıza). Telefonda `FAILURES` ekranı: kategori listesi, aktif arızalar, "Rastgele arıza" ayarı, `CLEAR ALL`.
  - **Bağımlılık:** FWS-01

- [x] **FAIL-02 · ENG FIRE** — M · `ENG 1(2) FIRE` kırmızı, CRC, FIRE handle ışığı, prosedür (THR LEVER IDLE, ENG MASTER OFF, FIRE P/B PUSH, AGENT 1 DISCH after 10 s, ATC NOTIFY, AGENT 2 after 30 s if fire persists). Yangın sönme olasılığı ayarlanabilir. — ✅ v3 2026-12-08 (prosedür tamamlanınca söner (AGENT 2 yok))
- [ ] **FAIL-03 · Motor arızası / tek motor uçuşu** — L · N1/N2 düşüşü, asimetrik itki → rudder/yaw (beta target — PFD'de mavi slip göstergesi), drift-down irtifası, `ENG 1 SHUT DOWN` prosedürü, tek motorla iniş.
- [x] **FAIL-04 · Hidrolik kayıpları** — M · G, Y, B tek tek ve çiftli (`HYD G+Y SYS LO PR` → alternate law, gear gravity extension, flap kısıtları). — ✅ v3 2026-12-08 (tekli kayıplar, flap/gear yavaşlar)
- [x] **FAIL-05 · Kabin basınç kaybı ve acil alçalma** — M · `CAB PR EXCESS CAB ALT`, oksijen maskeleri memosu, FCU ile acil alçalma (ALT pull, HDG pull, SPD max), ATC 7700. — ✅ v3 2026-12-08 (otomatik FL100 alçalma)
- [ ] **FAIL-06 · Elektrik arızaları** — L · GEN arızası, `ELEC EMER CONFIG` (RAT açılır, birçok ekran kapanır — sadece Kaptan PFD/ND ve E/WD kalır), DU'lar karar/siyah ekran.
- [ ] **FAIL-07 · Gösterge arızaları** — M · ADR arızası (PFD hız/irtifa bantları kırmızı `SPD`/`ALT` bayrakları), IR arızası, `NAV ADR DISAGREE`, unreliable airspeed prosedürü (pitch/thrust tablosu).
- [ ] **FAIL-08 · İniş takımı arızası** — S · `L/G GEAR NOT DOWNLOCKED`, gravity extension.
- [ ] **FAIL-09 · Kuş çarpması / çift motor arızası (çok ileri)** — L · All engine flameout, RAT, ölü süzülüş, Green Dot hızı.
- [ ] **FAIL-10 · Senaryolar** — M · Hazır senaryolar (JSON): "LTFM kalkışında motor yangını", "FL370'te basınç kaybı", "LHBP'de rüzgâr kesmesi" → telefondan seç, monitör uygun konum/durumla başlar.

---

### E9 — ATC, checklist ve kabin sesleri

- [ ] **ATC-01 · ATC ses motoru** — Boyut: M
  - `speechSynthesis` ile iki ses: ATC (farklı pitch/rate) ve pilot readback (opsiyonel). Telsiz efekti: bant geçiren filtre (300–3000 Hz) + hafif cızırtı + "squelch" kuyruğu (Web Audio ile konuşma sesine efekt uygulanamıyorsa yalnız başlangıç/bitiş klikleri).
  - **Kabul:** Telsiz efekti duyulur, ATC metinleri sırayla okunur, aynı anda iki ATC konuşmaz; aural uyarılar ATC'yi keser (öncelik).

- [ ] **ATC-02 · Faz bazlı ATC senaryosu** — Boyut: L
  - Şablonlar (İngilizce ICAO frazeolojisi): Clearance (`cleared to LHBP via …, climb initially FL…, squawk …`), Ground (pushback/taxi to holding point runway …), Tower (line up / cleared for takeoff, wind …), Departure (climb FL…), Center (handoff, direct to …), Approach (descend …, QNH …, cleared ILS runway …), Tower (cleared to land), Ground (taxi to gate). Frekanslar FPD airport `frequencies`'ten. Callsign AC-02'den.
  - **Telefon:** ATC ekranı: son mesajların listesi, "WILCO/ROGER/UNABLE" butonları, isteğe bağlı otomatik kabul (FCU'yu ATC talimatına göre ayarlar).
  - **Bağımlılık:** ATC-01, WX-01

- [ ] **ATC-03 · ATIS** — S · METAR'dan otomatik ATIS metni (information letter, runway in use, wind, visibility, temp, QNH).
- [ ] **ATC-04 · Transponder** — S · Squawk kodu (telefondan), 7500/7600/7700 özel durumları ECAM memo/ATC tepkisi.

- [ ] **CHK-01 · Normal checklist'ler** — Boyut: M
  - Kendi cümlelerimizle yazılmış A320 tarzı checklist'ler: BEFORE START, AFTER START, BEFORE TAKEOFF (to the line / below the line), AFTER TAKEOFF/CLIMB, APPROACH, LANDING, AFTER LANDING, PARKING, SECURING. Telefonda madde madde (`challenge … response`), dokununca işaretle; mümkünse sim durumuyla otomatik doğrulama (ör. "FLAPS … SET" flap kolu doğruysa yeşil tik).
  - **Dosyalar:** `A: src/modules/flight/checklists.ts, screens/FlightChecklistScreen.tsx`
- [ ] **CHK-02 · Sesli checklist (opsiyonel)** — S · Telefon TTS ile challenge okur, kullanıcı dokunarak cevaplar.

- [ ] **CAB-01 · Kabin anonsları** — Boyut: S · Boarding, safety demo, top of descent, landing anonsları (TTS veya kayıt), kabin "ding-dong" (SIGNS ile).
- [ ] **CAB-02 · Kabin hazır bildirimi** — S · Kalkış/iniş öncesi "CABIN READY" (ECAM memo `CABIN READY` yeşil) — rastgele gecikmeyle.

---

### E10 — Ekran gerçekçiliği (PFD/ND/ECAM detayları)

- [ ] **DU-01 · PFD: FPV ("bird") ve FPD** — S · TRK/FPA modunda uçuş yolu vektörü (yeşil kuş), FD'nin FPD'ye dönüşmesi.
- [ ] **DU-02 · PFD: FD çubuklarının gerçek komutları** — S · Şu an statik; FMGC'nin pitch/roll komutu ile hareket etsin. Bağımlılık: FM-07
- [ ] **DU-03 · PFD: hız bandı tamamı** — M · VLS/α-prot/α-max/VMAX barber pole, F/S/Green Dot, V1/VR/V2, speed trend (var), Mach göstergesi (var), hedef hız 'çentik'leri. Bağımlılık: FM-04
- [ ] **DU-04 · PFD: irtifa bandı tamamı** — M · Hedef irtifa kutusu (var), transition yanıp sönmesi (WX-03), metrik irtifa (FCU METRIC ALT), yer referansı (kırmızı şerit) RA<570 ft, `DH`/`MDA` işaretleri.
- [ ] **DU-05 · PFD: LS ölçekleri ve marker** — M · LOC/GS sapma ölçekleri, ILS ident/frekans/DME, OM/MM/IM işaretleri. Bağımlılık: FM-10
- [ ] **DU-06 · PFD: attitude detayları** — S · Ufuk üzerindeki heading ölçeği (var, iyileştir), pitch/yatış koruma işaretleri (yeşil "=" pitch limitleri, 67° işaretleri), bank > 45°'de FD gizlenmesi, `USE MAN PITCH TRIM`.
- [ ] **DU-07 · ND: tüm EFIS filtreleri** — M · CSTR / WPT / VOR.D / NDB / ARPT düğmeleri (telefonda EFIS ekranı); ND'de ilgili semboller.
- [ ] **DU-08 · ND: VOR/ADF iğneleri ve bilgileri** — S · Sol/sağ alt köşelerde VOR1/ADF2 kimlik, mesafe, iğneler (beyaz tek/çift). Bağımlılık: NAV-01
- [ ] **DU-09 · ND: ROSE ILS / ROSE VOR modları** — M · Kurs sapma çubuğu, ILS kursu, G/S ölçeği.
- [ ] **DU-10 · ND: pseudo-waypoint'ler ve kısıtlar** — M · T/C, T/D, DECEL, hız/irtifa kısıt daireleri (magenta/amber), dönüş yayları. Bağımlılık: FM-11, MCDU-05
- [ ] **DU-11 · E/WD motor göstergeleri v2** — M · N1 komutlu (A/THR hedef) ve gerçek ibre, thrust limit "işaretçisi" (cyan çentik), EGT amber/kırmızı limit, `AVAIL` yazısı, start sırasında gri ibreler, NEO farkları. Bağımlılık: SYS-07, FM-09
- [ ] **DU-12 · DU self-test ve güç kesintisi** — S · Güç gelince "SELF TEST IN PROGRESS" ekranı ~ birkaç sn (OVH-02), elektrik kaybında DU siyah, `INVALID DATA` / `INVALID DISPLAY UNIT` amber diyagonal (FAIL-06).
- [ ] **DU-13 · Kaptan/FO tarafı ve DU yeniden konfigürasyonu** — M · `?side=fo` ile sağ taraf düzeni; `PFD/ND XFR`, `ECAM/ND XFR` (EIS DMC switching) telefondan.
- [ ] **DU-14 · Gece/gündüz görünüm** — S · Kokpit paneli integral ışık (gece: yeşilimsi/turuncu panel yazıları), parlaklık telefon `DIM` (var) + otomatik (yerel saat/gün batımı — FPD `times.sunrise/sunset` mevcut).
- [ ] **DU-15 · Glareshield ayrıntıları** — S · CHRONO butonu (alt paneldeki saate bağlı, telefondan start/stop), SIDE STICK PRIORITY oklar (kırmızı/yeşil), AUTOLAND kırmızı lambası, LS ve FD butonları (EFIS CP).

---

### E11 — Sürüm, QA ve dokümantasyon

- [ ] **QA-01 · Uçtan uca test senaryosu listesi** — M · `docs/test-scenarios.md`: her epik sonunda koşulacak manuel senaryolar (ör. "Cold&dark'tan LTFM→LHBP tam uçuş, CAT3 iniş, hiç uyarısız"). Her senaryonun beklenen FMA/ECAM akışı.
- [ ] **QA-02 · Görsel referans ekran görüntüleri** — S · Her epik sonunda `docs/screens/` altına 1920×1080 ekran görüntüleri (Playwright ile otomatik: `?code=TEST22&scenario=cruise` gibi senaryo URL parametreleriyle).
- [ ] **QA-03 · Senaryo URL parametreleri** — S · `?scenario=cruise|approach|takeoff` ile monitör doğrudan o duruma başlar (test ve ekran görüntüsü için).
- [ ] **QA-04 · Sürüm notları** — S · `CHANGELOG.md`, her push'ta kısa satır.
- [ ] **QA-05 · ArjenHub APK sürümleme** — S · Flight Deck değişikliklerinden sonra `app.config` sürümü/`versionCode` artışı ve EAS build notu; yeni native modül gerektiren görevler bu dosyada `(APK)` etiketiyle işaretli olsun.
- [ ] **QA-06 · Kullanıcı kılavuzu** — M · Türkçe kısa kılavuz: monitörü açma, eşleştirme, temel uçuş, FCU, arıza simülasyonu, sorun giderme (NO LINK CFG, AWAITING REMOTE, ses kilidi).

---

### E12 — Eğitmen (eğitim modu)

Amaç: simülatörü acemi biri için gerçek bir eğitim sahasına çevirmek. Eğitmen monitörde (sağ sütun, `T` tuşu / "EĞİTMEN ▸") çalışır; telefonda Flight Deck → **INSTRUCTOR**.

- [x] **TRN-01 · Eğitim planı + adım adım eğitmen + dersler** — L — ✅ 2026-12-09
  - `src/training/flightPlan.ts`: rotadan plan — seyir FL (tırmanma+alçalma ≤ %70 yol, doğu tek / batı çift FL), uzun rotada step climb, SID irtifası, TOD (3 kuralı), alçalma izni, yaklaşma irtifası, V1/VR/V2/Vapp, her nokta için planlı irtifa/hız (SID/ENR/STAR).
  - `src/training/instructor.ts`: 23 adım (HAZIRLIK → KALKIŞ → TIRMANIŞ → SEYİR → ALÇALMA → YAKLAŞMA → İNİŞ → DEĞERLENDİRME). Her adım: ne yapılacak, **neden**, nasıl (telefon/klavye), hedef vs şimdi. Sürekli kontroller (VFE/VLE aşımı, takım unutma, profilin üstünde kalma), 1000 ft stabil yaklaşma kapısı, 100 üzerinden not ve debrief. Öğrenci geç kalırsa eğitmen işi yapar ve hata yazar (uçuş devam eder).
  - `src/training/lessons.ts`: 16 kısa kavram dersi (kendi cümlelerimiz).
  - Motor: eğitim modunda FCU ALT gerçek uçaktaki gibi **sınır**dır (managed tırmanış/alçalma onu geçmez; APPR fazında süzülüş yolu devralır) ve brifing bitene kadar uçak park yerinde bekler (`setTraining`, `setGroundHold`, `setCruiseAlt`). Eğitimde simüle ekip (autoCrew) kapalı: flap/takım öğrencide.
  - Protokol: `TRN_START {dep?,arr?}`, `TRN_STOP`, `TRN_ACK`, `TRN_LESSON {id}`; telemetride `trn` (adım, ne/neden, hedefler, uyarı, not, plan özeti) ve `lesson`. `LESSON_TOPICS` iki tarafta.
  - Klavye (monitör): T panel · Enter TAMAM · W/S FCU ALT ±1000 (Shift ±100) · F/V flap · G takım · Esc dersi kapat.
  - Not: 2026-12-09 · LTFJ→LTAI başsız testinde kusursuz öğrenci 100/100, alçalma iznini ve takımı unutan öğrenci 80/100 (eğitmen devraldı). ArjenHub tarafı yerel klasöre yazıldı (`screens/FlightTrainScreen.tsx`, `app/(app)/flight/train.tsx`), commit kullanıcıda.
- [ ] **TRN-02 · Gerçek SID/STAR ve pist seçimi** — XL · K3 kararına bağlı (MCDU-10, NAV-02). Şimdilik ilk ~30 NM SID, son kısım STAR sayılır.
- [ ] **TRN-03 · Sesli eğitmen** — M · Adım değişince kısa Türkçe sesli talimat (Web Speech API, `tr-TR`), açılıp kapanabilir.
- [ ] **TRN-04 · Senaryo dersleri** — L · Tek konulu kısa dersler: "sadece iniş (10 NM finalden)", "motor arızası V1 sonrası", "go-around", "rüzgârlı iniş". Her biri hazır başlangıç durumu + kendi adım listesi.
- [ ] **TRN-05 · Elle uçuş dersi** — L · FLY (sidestick) ile hedef pitch/yatış takibi; PFD'de flight director çubuklarına göre puan.
- [ ] **TRN-06 · İlerleme kaydı** — M · Uçuş notları Supabase'e (kullanıcı başına), telefonda geçmiş ve en zayıf konu önerisi.

---

## 8. Açık sorular / kararlar

Karar verildikçe tarih ve gerekçesiyle buraya yazın.

| # | Soru | Durum |
|---|---|---|
| K1 | Eşleşme güvenliği: açık kanal + kod mu, private channel + Supabase auth mu? (INF-07) | Açık |
| K2 | MCDU mantığı monitörde mi telefonda mı? Öneri: monitörde (tek gerçek durum). | Öneri |
| K3 | SID/STAR verisi: açık lisanslı kaynak var mı? Yoksa basitleştirilmiş prosedür. (MCDU-10) | Açık |
| K4 | Arazi verisi kaynağı ve lisansı (NAV-03) | Açık |
| K5 | Sesli çağrılar: TTS mi, Arjen'in kayıtları mı? (AUD-06) Öneri: önce TTS, sonra kayıtlarla değiştirilebilir. | Öneri |
| K6 | Tauri: sil mi, kiosk sarmalayıcı mı? (INF-08) | Açık |
| K7 | Uçuş modeli v2 (FM-02) gelince eski `phaseManager` profil modeli "easy mode" olarak kalsın mı? | Açık |
| K8 | Protokolü ortak pakete taşıma (INF-02 alternatifi) | Açık |

Verilmiş kararlar:
- 2026-12-08 — Bağlantı: Supabase Realtime Broadcast (ArjenHub'ın Supabase projesi), kanal `fcc:<kod>`.
- 2026-12-08 — Monitör reposunda doğrudan `main`'e push (kullanıcı tercihi).
- 2026-12-08 — Uçak ailesi: Airbus A320 (Boeing tarzı öğeler eklenmez).
- 2026-12-08 — Sesler sentez/özgün kayıt; gerçek uçak ses kayıtları repoya konmaz.

---

## 9. Sözlük

| Terim | Açıklama |
|---|---|
| PFD | Primary Flight Display — attitude, hız, irtifa, heading, FMA |
| ND | Navigation Display — rota, pusula, menzil halkaları |
| E/WD | Engine/Warning Display — üst ECAM: motor göstergeleri + uyarı/memo |
| SD | System Display — alt ECAM: sistem sayfaları |
| ECAM | Electronic Centralised Aircraft Monitor |
| FWS / FWC | Flight Warning System / Computer — uyarı mantığı ve sesler |
| ECP | ECAM Control Panel — CLR, RCL, STS, sayfa tuşları |
| FCU | Flight Control Unit — glareshield'daki SPD/HDG/ALT/VS düğmeleri |
| FMA | Flight Mode Annunciator — PFD üstündeki 5 sütun mod göstergesi |
| FMGC / FMS | Flight Management (and Guidance) Computer / System |
| MCDU | Multipurpose Control and Display Unit — FMS arayüzü |
| A/THR | Autothrust |
| CRC | Continuous Repetitive Chime — master warning sesi |
| SC | Single Chime — master caution sesi |
| RA | Radio Altitude — yer üstü yükseklik |
| VLS / VMAX / VMO / MMO | En düşük seçilebilir hız / azami hız / azami çalışma hızı / azami Mach |
| Green Dot | Temiz konfigürasyonda en iyi süzülüş hızı |
| QNH / STD | Yerel basınç ayarı / standart 1013 hPa |
| Managed / Selected | FMS yönetimli (magenta, nokta) / pilot seçimli (cyan) hedef |
