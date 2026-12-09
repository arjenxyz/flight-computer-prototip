# Kendi ses dosyaların / Your own sound files

Bu klasöre koyduğun ses dosyaları **git'e girmez** (`.gitignore`), sadece kendi
bilgisayarında `npm run dev`, `npm run build` veya Tauri ile çalıştırınca kullanılır.
Vercel sitesinde kullanmak için monitördeki **SOUNDS → LOAD FILES** butonunu kullan.

Dosya adı = ses yuvası (büyük/küçük harf, boşluk, tire önemsiz):

| Yuva | Ne zaman çalar |
|---|---|
| CRC | Kırmızı uyarı (master warning), sürekli tekrar |
| CHIME | Amber ikaz (master caution) |
| CCHORD | İrtifa uyarısı |
| CAVALRY | Otopilot ayrılması |
| CRICKET | Stall cırcır sesi |
| CLICK | Düğme sesi |
| WINDSHEAR, PULL_UP, TERRAIN, SINK_RATE, DONT_SINK | GPWS / windshear |
| TOO_LOW_GEAR, TOO_LOW_FLAPS, TOO_LOW_TERRAIN | GPWS mod 4 |
| STALL, SPEED | Stall, düşük enerji |
| TRAFFIC, CLIMB, DESCEND, CLEAR_OF_CONFLICT | TCAS |
| RA_2500, RA_1000, RA_500, RA_400, RA_300, RA_200, RA_100, RA_50, RA_40, RA_30, RA_20, RA_10 | Radyo altimetre callout'ları |
| HUNDRED_ABOVE, MINIMUM, RETARD | Karar irtifası ve flare |

Desteklenen türler: mp3, wav, ogg, m4a, aac, webm, flac.
