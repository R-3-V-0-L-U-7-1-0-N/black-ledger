export type UpdateChangeKind = 'feature' | 'improvement' | 'fix';

export interface GameUpdateChange {
  kind: UpdateChangeKind;
  ar: string;
  en: string;
}

export interface GameUpdateRelease {
  version: string;
  date: string;
  badgeAr: string;
  badgeEn: string;
  titleAr: string;
  titleEn: string;
  summaryAr: string;
  summaryEn: string;
  highlights: GameUpdateChange[];
}

export const GAME_UPDATES: readonly GameUpdateRelease[] = [
  {
    version: 'v2.3.0',
    date: '2026-12-09',
    badgeAr: 'أحدث إصدار',
    badgeEn: 'LATEST',
    titleAr: 'شبكة الجواسيس الحية (Mole Network 2.0) وشفافية الضربة القاضية للمقر',
    titleEn: 'Living Mole Network 2.0 & Stronghold Strike Combat Telemetry',
    summaryAr:
      'تحويل الجواسيس المؤسسيين من حماية صامتة إلى نظام تجسس حي بأوامر ميدانية وعدّاد انكشاف، مع إظهار نسبة النجاح الحقيقية قبل تنفيذ الضربة القاضية للمقر وإضافة مركز التحديثات.',
    summaryEn:
      'Transforms institutional moles from passive buffs into living operatives with field favors and Internal Affairs exposure, adds live Win Odds previews before Final Stronghold Hits, and introduces the in-game Updates Changelog.',
    highlights: [
      {
        kind: 'feature',
        ar: 'هوية حية وعداد إنقاذات وانكشاف لكل جاسوس (18 يومًا): اسم رمزي ورتبة، عداد إنقاذات فعلية (Saves)، وشريط انكشاف للشؤون الداخلية (0%–100%) في لوحة قيادة أعلى تبويب القانون.',
        en: 'Living Mole Dossiers (18d): Each recruited mole receives a codename, institutional role, verified Intercept Saves counter, and an Internal Affairs Exposure meter (0%–100%) right at the top of Law Enforcement.',
      },
      {
        kind: 'feature',
        ar: 'إنقاذات صادقة رياضيًا 100%: كل مرة يمنع فيها جاسوسك مداهمة ليلية أو تفتيش جمارك أو يُضعف قضية في المحكمة، يظهر إشعار فوري في الـ Pager والـ Ledger ويزيد عداد إنقاذاته.',
        en: 'Mathematically Verified Intercepts: Whenever a mole blocks a nightly raid, clears a customs inspection, or weakens a trial case, an instant intercept report fires in the Pager & Ledger.',
      },
      {
        kind: 'feature',
        ar: 'أوامر ميدانية نشطة لكل جهة (Call in a Favor): تجميد دوريات الشرطة المحلية (يومين)، فتح بوابة الجمارك (-35% خطر لمدة 3 أيام)، إتلاف أدلة الـ FBI (-120 WP)، أو مسح حرارة المسارات (Route Heat) عالميًا.',
        en: 'Agency-Specific Active Favors: Freeze Local PD patrols (2d), open a DEA Customs Backdoor (-35% risk for 3d), shred FBI evidence (-120 WP), or scrub global Route Heat via Interpol.',
      },
      {
        kind: 'feature',
        ar: 'إدارة أزمة الانكشاف: عند ارتفاع الانكشاف إلى 75%+ يصلك تنبيه حرج، ويمكنك دفع تكلفة «تغطية الأثر (-42%)» أو «حرق القناة بأمان» قبل تدخل الشؤون الداخلية.',
        en: 'Exposure Crisis Management: At 75%+ Exposure a critical alert fires — pay to Cover Tracks (-42% Exposure) or Cut Loose safely before Internal Affairs burns your asset.',
      },
      {
        kind: 'improvement',
        ar: 'شفافية الضربة القاضية للمقر (Final Stronghold Hit): عرض شريط نسبة النجاح (Win Odds %) وقوتك النارية مقابل حراسة المقر قبل الهجوم، مع تسجيل نتيجة الفشل وبانر قتال حي في مجلس العرّاب.',
        en: 'Stronghold Strike Transparency: Displays exact Win Odds % and Player FP vs Guard FP before striking, logs failed strikes in the Ledger, and shows live combat outcome banners in the Council.',
      },
      {
        kind: 'improvement',
        ar: 'تحديث الموسوعة (Codex) والأكاديمية التفاعلية وزر Updates في القائمة: مزامنة الشروحات التفاعلية وإضافة نافذة سجل التحديثات داخل زر Menu.',
        en: 'Codex, Academy & Menu Updates Hub: Synchronized all Academy walkthroughs and Codex formulas, and added this dedicated Updates changelog inside the Menu drawer.',
      },
    ],
  },
  {
    version: 'v2.2.0',
    date: '2026-12-08',
    badgeAr: 'تحديث السوق',
    badgeEn: 'MARKET 2.2',
    titleAr: 'ربط أوامر المخزن الذكية (Smart Orders) بسعر السوق الفعلي وتبسيط واجهة السوق',
    titleEn: 'Market-Price-Driven Stash 2.0 Smart Orders & Streamlined Market UI',
    summaryAr:
      'ربط أوامر التقطير وتفريغ الذروة التلقائي بسعر السوق الحي مباشرةً مع تسعير يومي متذبذب للمخازن البعيدة وإزالة القوائم المتداخلة.',
    summaryEn:
      'Binds Auto-Drip and Auto Peak Dump triggers directly to live Street Market prices, adds daily fluctuating quotes for remote stashes, and declutters the Market interface.',
    highlights: [
      {
        kind: 'feature',
        ar: 'تفعيل الأوامر على سعر السوق الحي: أوامر Drip Min Price وAuto Peak Dump تقارن مباشرةً بسعر السوق الفعلي (1:1 مع بورصة الشارع) مع عرض سعر السوق بجانب صافي القبض المتوقع.',
        en: 'Live Market Price Triggers: Drip Min Price and Auto Peak Dump trigger directly off live Street Market prices, displaying both Market trigger price and Net Payout.',
      },
      {
        kind: 'improvement',
        ar: 'أسعار يومية متذبذبة للمخازن البعيدة وأزرار تعبئة ذكية: المخازن في المدن البعيدة تتفاعل مع تقلبات السوق اليومية، وأزرار التعبئة السريعة تعتمد على سعر السوق (+15% / +35% / ×2).',
        en: 'Daily Remote Stash Quotes & Smart Presets: Remote city stashes now fluctuate daily with market conditions, and quick-fill buttons anchor to Market Price.',
      },
      {
        kind: 'improvement',
        ar: 'تبسيط واجهة السوق والمخزن: إزالة قائمة سياسة الكارتيل من شاشة المخزن لمنع التداخل والتركيز على العرض والعطش والأوامر الذكية.',
        en: 'Cleaner Stash Workspace: Removed the overlapping Cartel Policy panel from Market/Stash so players control pricing directly through Smart Orders.',
      },
    ],
  },
  {
    version: 'v2.1.0',
    date: '2026-12-06',
    badgeAr: 'توسعة 2.1',
    badgeEn: 'EXPANSION',
    titleAr: 'حروب الكارتيلات، مجلس العرّاب 2.0، ومحرك الأمان ثلاثي الأعمدة',
    titleEn: 'Cartel Warfare, Godfather Council 2.0 & 3-Pillar Security Engine',
    summaryAr:
      'إطلاق نمط حروب الكارتيلات (Last Don Standing)، ومراسيم العرّاب الموسعة، وفصل الحرارة الميدانية عن سمعة العالم السفلي والمطلوبية المؤسسية.',
    summaryEn:
      'Introduced Cartel War elimination mode, expanded Godfather decrees & legitimacy coups, and separated Tactical Heat, Underworld Standing, and Wanted Stars.',
    highlights: [
      {
        kind: 'feature',
        ar: 'حروب الكارتيلات (Cartel War Mode): غارات Smash & Grab وLoot & Burn (مع بونص RPG-7)، وحصانة 14 يومًا للعصابات الصاعدة، و3 مسارات لتصفية العائلات المنافسة.',
        en: 'Cartel War Mode: Smash & Grab and Loot & Burn facility raids (with RPG-7 demolition bonus), 14-day newcomer grace, and 3 Don elimination paths.',
      },
      {
        kind: 'feature',
        ar: 'مجلس العرّاب 2.0 والشرعية: 6 مراسيم استراتيجية، رعاية العصابات الصاعدة، وتصويت الأغلبية الصارمة (>50%) مع خطر الانقلاب عند هبوط الشرعية.',
        en: 'Godfather Council 2.0: 6 strategic decrees, Rising Crew patronage, strict majority (>50%) admissions, and snap Coup elections if Legitimacy collapses.',
      },
      {
        kind: 'improvement',
        ar: 'إلغاء أرضيات الحرارة الدائمة (0% Heat Floor): الحرارة تبرد حتى 0% بالكامل عند الهدوء، مع فصل سمعة المافيا (−1,500 إلى +1,500 UP) عن نجوم المطلوبية (0★–5★).',
        en: 'Zero Permanent Heat Floors: Heat cools cleanly all the way to 0%, decoupled from symmetric Underworld Standing (−1,500..+1,500 UP) and Wanted Stars (0★–5★).',
      },
    ],
  },
  {
    version: 'v2.0.0',
    date: '2026-12-01',
    badgeAr: 'الإطلاق الكبير',
    badgeEn: 'MAJOR RELEASE',
    titleAr: 'الاقتصاد الشامل 3.0، اللعب الجماعي أونلاين، والأكاديمية التفاعلية',
    titleEn: 'Grand Economy 3.0, Authoritative Multiplayer & Command Academy',
    summaryAr:
      'بناء العالم الكامل عبر 24 مدينة و20 سلعة، ومصانع ثلاثية الفيزياء، ونظام البنوك والأوفشور، وغرف أونلاين متزامنة مع PostgreSQL.',
    summaryEn:
      'Full world simulation across 24 cities and 20 commodities, 3-physics production facilities, Banking & Offshore overhaul, and real-time Multiplayer rooms.',
    highlights: [
      {
        kind: 'feature',
        ar: '24 مدينة و20 سلعة وعرض مادي مرتبط بالمصانع: إمداد عالمي يجمع بين 25% ورش مستقلة و75% مصانع فعلية للعائلات واللاعب.',
        en: '24 Cities, 20 Commodities & Asset-Backed Supply: Global stock blends a 25% artisanal floor with 75% real facilities owned by Dons and players.',
      },
      {
        kind: 'feature',
        ar: 'أونلاين متعدد اللاعبين (Socket.IO + Neon PostgreSQL): غرف محمية بكلمة مرور، مزامنة أدوار WeGo، تجارة جملة P2P، ومختبر Sandbox.',
        en: 'Authoritative Online Multiplayer: Password-protected rooms, synchronized WeGo turns, P2P Wholesale trading, and 3-Pillar Sandbox Lab.',
      },
      {
        kind: 'feature',
        ar: 'الأكاديمية التفاعلية (5 فصول / 40 مهمة) والموسوعة الشاملة (16 فصلاً): تدريب عملي خطوة بخطوة ومرجع كامل باللغتين العربية والإنجليزية.',
        en: '5-Chapter Interactive Academy (40 Steps) & 16-Chapter Codex: Step-by-step guided missions and bilingual reference tables.',
      },
    ],
  },
];

export const LATEST_GAME_UPDATE: GameUpdateRelease = GAME_UPDATES[0];
