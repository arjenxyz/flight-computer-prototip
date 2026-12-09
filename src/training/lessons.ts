/**
 * Short concept lessons shown by the instructor. Written in our own words
 * (no FCOM text). Turkish for the student, with the English cockpit term.
 */
export interface Lesson {
  id: string;
  title: string;
  body: string[];
}

export const LESSONS: Lesson[] = [
  {
    id: "PLAN",
    title: "Uçuş planı nedir? (Flight plan)",
    body: [
      "Kalkıştan önce pilot tüm uçuşu kafasında uçar: hangi pistten, hangi rotadan, hangi irtifada, ne zaman alçalacağını bilir.",
      "Plan 4 parçadır: SID (kalkış prosedürü) → seyir (en-route) → STAR (varış prosedürü) → yaklaşma (approach) ve iniş.",
      "Neden: sürprizler en çok iş yükünün yüksek olduğu anlarda (kalkış, iniş) tehlikelidir. Önceden bilinen her şey o anda kafanı boşaltır.",
    ],
  },
  {
    id: "SID_STAR",
    title: "SID ve STAR",
    body: [
      "SID (Standard Instrument Departure): pistten çıkıp ana yola (airway) kadar izlenen hazır kalkış yolu. Genelde bir irtifa sınırı vardır, örn. '5000 ft'e tırman ve bekle'.",
      "STAR (Standard Arrival): ana yoldan havalimanı çevresine kadar izlenen hazır varış yolu. Hız ve irtifa kısıtlamaları içerir (örn. 'FL100, 250 kt').",
      "Neden: yoğun havalimanlarında yüzlerce uçak aynı havayı paylaşır. Hazır yollar sayesinde kalkan ve inen uçaklar birbirinden ayrı tutulur ve telsiz konuşması kısalır.",
      "Bu simülatörde gerçek SID/STAR çizimleri yok; rotanın ilk ~30 NM'si SID, son kısmı STAR gibi davranır.",
    ],
  },
  {
    id: "FCU_ALT",
    title: "FCU irtifa penceresi (ALT)",
    body: [
      "Glareshield'deki FCU'nun ALT penceresine yazdığın sayı, otopilotun gidebileceği SINIRDIR. Uçak tırmanırken bu sayıyı geçmez, alçalırken altına inmez.",
      "Pilot bu pencereye sadece ATC'nin (hava trafik kontrol) verdiği izni yazar.",
      "Neden: senin üstünde ya da altında başka uçaklar olabilir. İzin verilmeyen irtifaya geçmek (level bust) havacılıktaki en ciddi hatalardan biridir.",
    ],
  },
  {
    id: "FL",
    title: "Feet mi, Flight Level mi? (FL)",
    body: [
      "Alçakta irtifa 'feet' ile, yerel hava basıncına (QNH) göre söylenir: 5000 ft.",
      "Belli bir irtifanın (transition altitude, ülkeye göre ~5000–18000 ft) üstünde herkes standart basınca (1013 hPa / STD) geçer ve irtifa 'Flight Level' olur: FL350 = 35.000 ft.",
      "Neden: yüksekte herkesin aynı ayarı kullanması, iki uçağın altimetresinin aynı şeyi göstermesini sağlar; çarpışma riskini azaltır.",
    ],
  },
  {
    id: "CRUISE_LEVEL",
    title: "Seyir irtifası nasıl seçilir?",
    body: [
      "Jet motorları ince (yüksek) havada daha az yakıt yakar; bu yüzden mümkün olduğunca yükseğe çıkılır. A320'nin tavanı ~FL390.",
      "Ama kısa uçuşta çok yükseğe çıkmanın anlamı yok: tırmanma + alçalma yolun büyük kısmını yer. Kural: tırmanma ve alçalma yolun ~%70'ini geçmesin.",
      "Yön kuralı (semicircular): doğuya (rota 000–179°) giden tek FL (FL330, 350, 370), batıya (180–359°) giden çift FL (FL340, 360) kullanır. Neden: karşı yönden gelen uçaklar arasında her zaman 1000 ft fark olur.",
    ],
  },
  {
    id: "STEP_CLIMB",
    title: "Kademeli tırmanış (Step climb)",
    body: [
      "Uzun uçuşta uçak başta yakıtla çok ağırdır ve en verimli irtifası daha alçaktır. Yakıt yandıkça uçak hafifler, en iyi irtifa yükselir.",
      "Bu yüzden ör. FL350'de başlanır, birkaç saat sonra FL370'e 'step' yapılır.",
    ],
  },
  {
    id: "SPEEDS",
    title: "IAS, TAS, GS ve Mach",
    body: [
      "IAS (gösterge hızı): kanadın 'hissettiği' hava hızı. Uçak IAS'a göre uçar: tutunma (stall), flap limitleri hep IAS'tır. PFD'nin solundaki şerit IAS'tır.",
      "TAS (gerçek hava hızı): yükseldikçe hava inceldiği için aynı IAS'ta TAS artar. FL350'de 270 kt IAS ≈ 460 kt TAS.",
      "GS (yer hızı): TAS + rüzgâr etkisi. Varış saatini GS belirler. ND'nin sol üstünde yazar.",
      "Mach: ses hızına oran. Yüksekte uçak Mach'a göre uçar (A320 seyir ~M0.78), çünkü sınır artık sesin hızına yaklaşmaktır.",
    ],
  },
  {
    id: "SPD250",
    title: "10.000 ft altında 250 knot kuralı",
    body: [
      "Çoğu ülkede 10.000 ft (FL100) altında 250 kt'ı geçmek yasaktır.",
      "Neden: alçakta küçük uçaklar ve kuşlar çoktur; yavaş olmak görmek ve kaçınmak için zaman kazandırır. Ayrıca kuş çarpmasının hasarı hızla katlanarak artar.",
    ],
  },
  {
    id: "VSPEEDS",
    title: "V1, VR, V2 (kalkış hızları)",
    body: [
      "V1: karar hızı. Bunun altında bir sorun olursa kalkış durdurulur; üstünde ise ne olursa olsun kalkılır (çünkü artık pist durmaya yetmeyebilir).",
      "VR: burnun kaldırıldığı (rotate) hız.",
      "V2: bir motor dursa bile güvenle tırmanabileceğin en düşük hız.",
      "A320 için yaklaşık: V1 140, VR 145, V2 150 kt (ağırlığa göre değişir).",
    ],
  },
  {
    id: "FLAPS",
    title: "Flap ve slat'lar",
    body: [
      "Flap'lar kanadı büyütür ve kavislendirir: düşük hızda daha çok kaldırma kuvveti üretir, ama sürtünmeyi (drag) de artırır.",
      "Kalkışta az flap (1+F): kısa kalkış ama tırmanırken fazla sürtünme yok. İnişte çok flap (FULL): yavaş ve dik iniş, kısa duruş.",
      "Her flap konumunun azami hızı vardır (VFE): 1 → 230 kt, 2 → 200, 3 → 185, FULL → 177. Bu hızın üstünde flap açmak yapıya zarar verir.",
    ],
  },
  {
    id: "GEAR",
    title: "İniş takımı (Landing gear)",
    body: [
      "Kalkıştan sonra 'pozitif tırmanış' (varyometre yukarı, irtifa artıyor) görülünce takım toplanır. Neden: takım çok sürtünme yapar; motor arızası olursa o sürtünme tırmanışı öldürür.",
      "İnişte takım genelde Flap 2 ile ya da ~2000 ft'te indirilir. Azami takım hızı VLE 280 kt.",
      "Takımı unutmak = gövde üstü iniş. Bu yüzden 1000 ft'te mutlaka kontrol edilir.",
    ],
  },
  {
    id: "TOD",
    title: "Alçalma noktası (TOD) ve '3 kuralı'",
    body: [
      "Normal alçalma açısı ~3°'dir: her 1 NM'de ~300 ft.",
      "Pratik kural: alçalmak istediğin bin feet × 3 = kaç NM önce başlaman gerektiği. FL350'den deniz seviyesine: 35 × 3 = 105 NM (+ yavaşlamak için ~10 NM).",
      "Neden: geç başlarsan 'yüksekte' kalırsın; ya çok dik inersin (yolcu rahatsız, hız artar) ya da yaklaşmayı kaçırırsın.",
    ],
  },
  {
    id: "APPROACH",
    title: "Yaklaşma ve ILS süzülüş yolu",
    body: [
      "Pistten ~10–15 NM önce, pist yönünde 'final'e girilir. ILS iki radyo ışınıdır: localizer (sağ-sol), glideslope (yukarı-aşağı, 3°).",
      "Süzülüş yolu genelde alttan yakalanır: yaklaşma irtifasında (ör. 3000 ft) düz uçarken ışın gelip uçağı 'yakalar' ve alçalma başlar.",
      "Neden alttan: yukarıdan yakalamaya çalışmak zor ve hatalıdır, alttan yakalamak her zaman öngörülebilirdir.",
    ],
  },
  {
    id: "STABLE",
    title: "Stabilize yaklaşma (1000 ft kapısı)",
    body: [
      "1000 ft'te (pistten yükseklik) şunlar tamam olmalı: takım aşağıda, iniş flap'ı (3 veya FULL), hız Vapp ile Vapp+10 arası, alçalma 1000 fpm'den az, doğru yolda.",
      "Biri bile tutmuyorsa kural: pas geç (go-around) ve tekrar dene.",
      "Neden: kazaların büyük kısmı aceleyle, stabil olmayan yaklaşmalardan çıkar. Pas geçmek hata değil, profesyonelliktir.",
    ],
  },
  {
    id: "FLARE",
    title: "Flare ve teker koyma (Touchdown)",
    body: [
      "~30 ft'te burun hafifçe kaldırılır (flare), motorlar rölantiye çekilir ('RETARD' çağrısı). Amaç alçalmayı -100..-200 fpm'e düşürmek.",
      "-60 fpm'den yumuşak = harika; -400 fpm üstü sert iniş; -600 üstü yapısal kontrol gerektirir.",
    ],
  },
  {
    id: "ECAM",
    title: "Renkler ne anlatır?",
    body: [
      "Yeşil: normal/çalışıyor. Cyan (açık mavi): senin seçtiğin değer ya da 'armed'. Magenta: bilgisayarın (FMS) yönettiği hedef.",
      "Amber: dikkat, yakında bir şey yapman gerekebilir. Kırmızı: hemen aksiyon.",
    ],
  },
];

export function lessonById(id: string | null | undefined): Lesson | null {
  return LESSONS.find((l) => l.id === id) ?? null;
}
