# AGENTS.md — Bu repoda çalışacak yapay zekalar (ve insanlar) için

**Önce `ROADMAP.md`'yi oku.** Mimari, dosya haritası, protokol, kurallar ve tüm görevler orada.

## Hızlı başlangıç
1. `ROADMAP.md` → §6 "Öncelik sırası"ndan, bağımlılıkları bitmiş ilk `[ ]` görevi seç.
2. Görevin **Adımlar / Dosyalar / Kabul** alanlarını uygula. Kapsamı genişletme; yeni fikirleri yeni görev olarak ekle.
3. Kontroller: `npx tsc --noEmit -p .` · `npm test` (INF-01 sonrası) · `npm run build`.
4. Görevi `[x]` yap, altına `Not: YYYY-AA-GG · commit · sapmalar` ekle, aynı commit'te push et.

## Değişmez kurallar
- Simülasyon durumu yalnızca `src/simulation/flightSim.ts` (`FlightSimEngine`) içinde değişir.
- `src/link/protocol.ts` değişirse ArjenHub'daki `src/modules/flight/protocol.ts` de **aynı içerikle** güncellenmeli (yerel klasör `C:\Users\newli\OneDrive\Desktop\newapp`). Erişimin yoksa görev notuna "ArjenHub tarafı bekliyor" yaz.
- Telefondan gelen her değeri monitörde doğrula/sınırla.
- Renkler ECAM konvansiyonuna uyar (kırmızı uyarı, amber ikaz, yeşil normal, cyan seçili/armed, magenta yönetimli, beyaz başlık).
- Uçak ailesi Airbus A320. Sesler sentezlenir; gerçek uçak ses kayıtları, logolar ve FCOM metinleri repoya konmaz.
- Gizli bilgileri commit'leme: `.env.local` git dışında; Supabase değerleri Vercel'de.
- Kullanıcı tercihi: bu repoda doğrudan `main`'e push.

## ArjenHub tarafı (telefon)
- Modül: `src/modules/flight/*`, rotalar: `app/(app)/flight/*`.
- O klasörde kullanıcının commit edilmemiş başka işleri olabilir: `git add -A` yapma, yalnızca kendi dosyalarını ekle.
- Yeni native paket = yeni APK (`npm run build:apk`). Görevi `(APK)` diye işaretle.
- Kontroller: `npx tsc --noEmit`, `npx eslint src/modules/flight "app/(app)/flight"`.
