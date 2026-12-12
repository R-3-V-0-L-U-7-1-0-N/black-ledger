export type CodexCalloutKind = 'formula' | 'tip' | 'warning';

export type CodexLiveTableId =
  | 'difficulties'
  | 'durations'
  | 'heat_tiers'
  | 'commodities'
  | 'cities'
  | 'fronts'
  | 'cargo'
  | 'cds_and_bank'
  | 'asset_blueprints'
  | 'asset_tiers'
  | 'asset_methods_contracts'
  | 'combat_ranks'
  | 'runner_ranks'
  | 'armory_depots'
  | 'weapon_arsenal'
  | 'gang_roster'
  | 'gang_tiers'
  | 'reputation_ranks'
  | 'heat_countermeasures'
  | 'daily_expenses_breakdown'
  | 'stash_and_cartel'
  | 'global_map_events'
  | 'wanted_escalation'
  | 'underworld_5x5';

export interface CodexCallout {
  kind: CodexCalloutKind;
  titleAr: string;
  titleEn: string;
  textAr: string;
  textEn: string;
}

export interface CodexSection {
  headingAr: string;
  headingEn: string;
  bodyAr: string;
  bodyEn: string;
  bulletsAr?: string[];
  bulletsEn?: string[];
  callout?: CodexCallout;
}

export interface CodexPage {
  id: string;
  pageNumber: number;
  categoryAr: string;
  categoryEn: string;
  titleAr: string;
  titleEn: string;
  subtitleAr: string;
  subtitleEn: string;
  sections: CodexSection[];
  liveTables?: CodexLiveTableId[];
}

export const CODEX_PAGES: CodexPage[] = [
  {
    id: 'overview',
    pageNumber: 1,
    categoryAr: 'الأساسيات',
    categoryEn: 'Fundamentals',
    titleAr: 'فلسفة اللعبة، العملات، وصافي الثروة',
    titleEn: 'Core Philosophy, Currencies & Net Worth',
    subtitleAr: 'كيف يتدفق المال بين الكاش القذر، الكاش النظيف، البنك، الأوفشور، والديون',
    subtitleEn: 'How money flows across Dirty Cash, Clean Cash, Bank, Offshore, and Debt',
    sections: [
      {
        headingAr: '1. نظام المحافظ الأربع (The 4 Financial Layers)',
        headingEn: '1. The Four Financial Layers',
        bodyAr:
          'في Black Ledger ليس كل دولار متساويًا. إدارة التحويل بين المال القذر والمال النظيف هي العمود الفقري للبقاء والنمو:',
        bodyEn:
          'Not every dollar in Black Ledger behaves the same. Managing the pipeline from street cash to protected offshore reserves is the core of survival:',
        bulletsAr: [
          'الكاش القذر (Dirty Cash): ناتج مبيعات السوق مباشرةً وتصفية المصانع. يُستخدم أولاً في الشراء والسفر والمصاريف اليومية، لكنه مرفوض في البنك ويُصادر عند المداهمات (35% لدى الشرطة، 100% لدى الـ FBI).',
          'الكاش النظيف (Clean Cash): ينتج من غسيل الكاش القذر عبر واجهتك الشرعية ومن الدخل السلبي اليومي. يُقبل في البنك والودائع والسندات والأوفشور، ويُستخدم تلقائيًا لتغطية أي عجز في الكاش القذر.',
          'الحساب الجاري بالبنك (Checking): يُموّل من الكاش النظيف، وتنزل فيه تلقائيًا عوائد الودائع والسندات. يمكن للنظام السحب منه تلقائيًا للترقيات والمصانع والسفر والرشوة والكفالات، لكنه قابل للتجميد إذا خسرت محاكمة فيدرالية.',
          'حساب الأوفشور (Offshore): مُحصّن 100% ضد مداهمات الشرطة وتجميد الـ FBI. هو بوليصة التأمين الوحيدة التي تمنع خسارة الجولة إذا أُدنت في المحكمة الفيدرالية.',
        ],
        bulletsEn: [
          'Dirty Cash: Direct revenue from street sales and asset liquidation. Spent first on purchases, travel, and upkeep, but rejected by banks and seized on arrest (35% Police, 100% FBI).',
          'Clean Cash: Produced by laundering Dirty Cash through your Legal Front and from daily passive income. Accepted by the Bank and automatically covers shortfalls if Dirty Cash runs dry.',
          'Bank Checking: Funded from Clean Cash and receives all matured CDs and bond coupons. Can auto-fund upgrades, assets, travel, bribes, and bail, but is frozen if you lose a Federal Trial.',
          'Offshore Account: 100% immune to raids and FBI freezes. Your ultimate survival shield against Federal conviction.',
        ],
      },
      {
        headingAr: '2. أولوية السحب التلقائي وصافي الثروة (Net Worth)',
        headingEn: '2. Automatic Spend Priority & Net Worth Formula',
        bodyAr:
          'عند دفع تكلفة ترقية أو سفر أو رشوة أو بناء مصنع، يسحب المحرك تلقائيًا بالترتيب: الكاش القذر ← الكاش النظيف ← الحساب الجاري (ولا يلمس الأوفشور أبدًا دون سحب يدوي منك). أما شراء البضائع من السوق وسداد الدين فيستخدمان الكاش القذر ثم النظيف فقط.',
        bodyEn:
          'When paying for travel, bribes, upgrades, gang actions, or facilities, the engine automatically draws in order: Dirty Cash → Clean Cash → Bank Checking (Offshore is never touched automatically). Market purchases and Debt payments use Dirty Cash then Clean Cash only.',
        callout: {
          kind: 'formula',
          titleAr: 'معادلة صافي الثروة الفعلية',
          titleEn: 'Exact Net Worth Formula',
          textAr:
            'Net Worth = Dirty + Clean + Checking + Offshore + أصول الودائع + أصول السندات + (بضاعة الجيب × النقاء) + (55% رأس مال المصانع + مخزون المصانع × النقاء) + (55% رأس مال المخازن السرية + مخزون المخازن السرية) + عروض الجملة النشطة + (السلائف × $260) − الدين.',
          textEn:
            'Net Worth = Dirty + Clean + Checking + Offshore + CD Principals + Bond Principals + (Pocket Cargo × Price × Purity) + (55% Invested Asset CapEx + Stored Asset Goods × Base Price × Purity) + (55% Stash House CapEx + Stash Stock) + Active Wholesale Lots + (Precursors × $260) − Debt.',
        },
      },
      {
        headingAr: '3. الدين، الفائدة المركبة، والسيولة الطارئة',
        headingEn: '3. Compounding Debt & Emergency Liquidity',
        bodyAr:
          'الدين يتراكم بفائدة مركبة يومية في نهاية كل يوم، ومعدل الفائدة يعتمد على حاصل ضرب (مدة الجولة × معامل الصعوبة). إذا أفلست تمامًا توجد وسيلتا إنقاذ طارئتان في تبويب البنك حسب مستوى الصعوبة:',
        bodyEn:
          'Debt compounds every single day based on (Duration Base Rate × Difficulty Multiplier). If you hit rock bottom, two emergency lifelines exist in the Bank tab depending on difficulty:',
        bulletsAr: [
          'قرض المرابي المحكوم (Loan Shark): يمنحك +$3,000 كاش قذر للطوارئ فقط (بشرط أن تقل سيولتك عن $6K/$4.5K/$3K حسب الصعوبة)، وبسقف دين صارم ($18K Easy / $14K Medium / $11K Hard)، ومهلة انتظار (4/5/7 أيام)، وعمولة متصاعدة (+15% ← +22% ← +30%) و-25 RP. إذا تأخرت عن السداد بعد مهلة الصعوبة (18/12/8 أيام) يداهمك محصّلو المرابي! ومغلق تمامًا في Legendary.',
          'سداد الدين المخصّص والاستسلام: اضغط «سداد / Pay» بجانب الدين للدفع بمبلغ مخصّص أو نسب سريعة (25% / 50% / 75% / 100%) مع تحذير إفلاس فوري في Legendary. كما يمكنك إنهاء الجولة طوعًا عبر زر «استسلام / Give Up».',
          'شغلانة الشارع (Street Hustle): تمنحك +$1,000 كاش قذر مقابل +15% Heat مرة واحدة يوميًا فقط بشرط أن يكون إجمالي الكاش أقل من $500 والشنطة فارغة. متاحة في Easy وMedium فقط.',
        ],
        bulletsEn: [
          'Governed Loan Shark: Emergency +$3,000 Dirty Cash gated by low liquidity (<$6K/$4.5K/$3K), strict debt ceilings ($18K Easy / $14K Medium / $11K Hard), cooldowns (4/5/7d), escalating fees (+15% → +22% → +30%), and -25 RP. Missing the difficulty-scaled grace period (18/12/8d) triggers Debt Collector strikes! Disabled on Legendary (where Automatic Bankruptcy prevents softlocks).',
          'Custom Debt Repayment & Surrender: Click Pay next to Debt to repay any custom amount or 25% / 50% / 75% / 100% presets with a live Legendary bankruptcy warning. You can also forfeit anytime via Surrender / Give Up.',
          'Street Hustle: Grants +$1,000 Dirty Cash for +15% Heat once per day, only when (Dirty + Clean) < $500 and inventory is empty. Available on Easy and Medium only.',
        ],
        callout: {
          kind: 'tip',
          titleAr: 'نصيحة اليوم الأول',
          titleEn: 'Day 1 Survival Tip',
          textAr:
            'في الجولات القصيرة (30 يوم) فائدة الدين اليومية تصل إلى 3.2% على Medium ومسقوفة عند 3.5%/يوم على Hard/Legendary (مع 4 أيام أولى بنصف الفائدة للتنفس!). سداد الدين خلال أول 5–7 أيام يوفر عليك عشرات الآلاف من الدولارات.',
          textEn:
            'In 30-day runs, daily debt interest is 3.2% on Medium and capped at 3.5%/d on Hard/Legendary (with a 4-day half-interest opening grace!). Clearing your debt within the first 5–7 days saves tens of thousands.',
        },
      },
      {
        headingAr: '4. أكاديمية التدريب التفاعلي، السجل الأسود v3، والاختصارات',
        headingEn: '4. Interactive Command Academy, Audit Ledger v3 & Controls',
        bodyAr:
          'تضم اللعبة ثلاث أدوات مساعدة احترافية تجعل التعلم وإدارة الإمبراطورية سلسين من اليوم الأول حتى مستوى Master:',
        bodyEn:
          'Three built-in command tools make learning and auditing your empire effortless from Day 1 to Endgame Mastery:',
        bulletsAr: [
          'أكاديمية التدريب التفاعلي (Academy / تدريب): منهج عملي من 5 فصول (Beginner ← Operator ← Syndicate ← Master ← Sovereign 2.0) بـ 40 مهمة تفاعلية مضيئة (Spotlight + Coachmarks) ومهام حيّة. تعمل في وضع فردي معزول 100% لا يمس جولتك أو حفظك التلقائي، وتُستعاد جولتك الحقيقية فور الضغط على «خروج».',
          'السجل الأسود v3 (Audit Ledger v3): مستشار مالي واستخباراتي من 4 تبويبات — التشخيص والاستراتيجية (تقييم S–F + 5 ركائز + رادار الخلل والقوة + توزيع رأس المال)، اليوميات السردية (جسر البداية ← النهاية مع مطابقة 100% وقصة كل يوم)، سجل التاريخ المالي (بحث وفلاتر تدفق وزمن + تفسير قصصي لكل عملية)، وتحليل البيانات (Burn Rate & Runway + شلال التدفقات النقدية + تصدير CSV/JSON).',
          'اختصارات الديسكتوب والشريط العائم: اضغط مفاتيح الأرقام 1–7 للتنقل الفوري بين التبويبات السبعة (السوق، السفر، الأصول، البنك، العصابة، المافيا، القانون)، وعند التمرير للأسفل يظهر الشريط العائم الذكي (Floating Smart Dock) للتنقل والعودة للأعلى بضغطة.',
        ],
        bulletsEn: [
          'Interactive Command Academy (Academy / Tutorial Mode): A 5-chapter hands-on curriculum (Beginner → Operator → Syndicate → Master → Sovereign 2.0) with 40 live spotlight & popup missions. Runs in a 100% isolated Solo sandbox that never overwrites your real Auto-Save, restoring your campaign immediately on Exit.',
          'Audit Ledger v3 Forensic CFO Dossier: 4-tab financial intelligence suite — CFO & Strategy (S–F grade, 5 quantitative pillars, automated leak radar & capital allocation), Daily Journal (100% reconciled Opening → Closing narrative bridges), Full History (searchable, flow/time filtered entries with full plain-language narratives), and Data Analytics (Burn Rate/Runway, Cash Flow Waterfall, Commodity/City P&L & CSV/JSON export).',
          'Desktop Shortcuts & Smart Dock: Press keys 1–7 to jump instantly across all 7 tabs (Market, Map, Assets, Bank, Gang, Mafia, Law), and use the Floating Smart Dock that appears on scroll for quick tab switches and scroll-to-top.',
        ],
      },
      {
        headingAr: '5. القائمة الرئيسية (Main Menu) وملف الزعيم الدائم (Boss Profile)',
        headingEn: '5. Main Menu & Persistent Boss Profile (PC & Android Ready)',
        bodyAr:
          'تفصل Black Ledger الآن بين «الجولة الواحدة» و«ملف الزعيم الدائم»؛ فتظل هويتك وإنجازاتك وقاعة المشاهير محفوظة عبر جميع جولاتك:',
        bodyEn:
          'Black Ledger separates individual campaigns from your permanent Boss Profile so your identity, career records, and Hall of Fame endure across every run:',
        bulletsAr: [
          'القائمة الرئيسية (Main Menu): تمنحك عودة فورية لجولتك بضغطة واحدة (Continue Run أو زر Enter)، معالج «إمبراطورية جديدة» لضبط النمط والصعوبة والمدة، خزنة الحفظ، نقابة الأونلاين، وأكاديمية التدريب.',
          'اسم الشخصية الحر مقابل @Username الفريد: يمكنك تخصيص «اسم شخصيتك (Dealer / Drug Lord)» بالعربية أو الإنجليزية بحرية في أي وقت ليظهر في القائمة والأونلاين وبطاقة نهاية الجولة، بينما يُحجز المعرّف الفريد (@Username) للحسابات المربوطة سحابيًا بـ Google أو Email (مع بقاء وضع الضيف Guest متاحًا بالكامل).',
          'الإنجازات، قاعة المشاهير، وختم Pure Ironman: جولات Sandbox معزولة تمامًا ولا تفتح إنجازات؛ بينما تمنحك الجولات النظيفة بدون Sandbox وبدون Rewind ختم «أيرون مان صافي (Pure Ironman Certified)» مع 12 وسام إنجاز وصور وألقاب وإطارات قابلة للتصدير (.blprofile.json).',
        ],
        bulletsEn: [
          'Main Menu Hub: One-tap Continue Run (or Enter on PC), inline New Empire setup wizard (Mode, Difficulty, Duration & Character Name), Save Vault, Online Syndicate, and Command Academy with optional Auto-Resume.',
          'Free Character Name vs. Unique @Username: Customize your Dealer / Drug Lord display name anytime (Arabic or English) across Menu, Multiplayer, and Run Summary, while globally unique @Username handles are reserved for linked Google/Email accounts alongside instant zero-wall Guest play.',
          'Achievements, Hall of Fame & Pure Ironman: Sandbox runs are strictly isolated; clean campaigns unlock 12 platform-ready Achievements, Career XP levels, Top-10 Hall of Fame records, and Pure Ironman Certification (zero Sandbox & zero Rewind), plus portable .blprofile backups.',
        ],
      },
    ],
  },
  {
    id: 'modes',
    pageNumber: 2,
    categoryAr: 'الأساسيات',
    categoryEn: 'Fundamentals',
    titleAr: 'مستويات الصعوبة ومدد الجولات',
    titleEn: 'Difficulties & Run Durations',
    subtitleAr: 'المقارنة الكاملة بين Easy وMedium وHard وLegendary والمنظومة الأمنية الثلاثية الجديدة',
    subtitleEn: 'Full breakdown of all 4 difficulties, 7 durations, and the 3-Pillar Security Architecture',
    sections: [
      {
        headingAr: '1. كيف تغيّر الصعوبة قواعد اللعبة؟',
        headingEn: '1. How Difficulty Reshapes the Rules',
        bodyAr:
          'نظام الصعوبة 2.0 (Difficulty 2.0) يعيد تشكيل المحرك بالكامل عبر 14 معاملًا حقيقيًا: المخزون والطلب معًا (0.72× في Legendary لمنع تضخم الأسعار الوهمي)، عتبة المداهمات الاستباقية (62% في Easy ← 55% Medium ← 48% Hard ← 40% Legendary)، سرعة التبريد (1.25× ← 0.72×)، عتبة التفتيش الضريبي (72% ← 50%) ومضاعف الشك (0.75× ← 1.45×)، سقف الغسيل الآمن (1.20× ← 0.80×)، تكلفة الرشاوى (0.80× ← 1.45×)، سرعة تصاعد المطلوبية WP (0.75× ← 1.50×)، شراسة حروب الكارتيلات والحاويات (0.75× ← 1.55×)، والمصاريف التشغيلية اليومية (0.85× ← 1.22×).',
        bodyEn:
          'Difficulty 2.0 reshapes the entire engine across 14 live multipliers: coupled Stock & Demand (0.72× on Legendary so scarce supply never inflates sell prices artificially), proactive Raid Heat thresholds (62% Easy → 55% Medium → 48% Hard → 40% Legendary), passive Heat cooling (1.25× → 0.72×), Audit Suspicion triggers (72% → 50%) & gain (0.75× → 1.45×), Safe Launder Cap (1.20× → 0.80×), Customs/Raid Bribe costs (0.80× → 1.45×), Wanted WP escalation (0.75× → 1.50×), Cartel War & Bulk aggression (0.75× → 1.55×), and daily fixed Upkeep (0.85× → 1.22×).',
      },
      {
        headingAr: '2. المنظومة الأمنية الثلاثية: Heat (لحظي) + Wanted (نجوم) + Reputation (عالم تحت الأرض)',
        headingEn: '2. The 3-Pillar System: Tactical Heat + Wanted Stars + Underworld Reputation',
        bodyAr:
          'تم إلغاء أرضية حرارة المليونيرات الدائمة نهائيًا! في الظروف الهادئة ينخفض الـ Heat اللحظي حتى 0% بالكامل، بينما تُفصل الملاحقة والصيت إلى 3 محاور واقعية:',
        bodyEn:
          'Permanent millionaire Heat floors have been eliminated! Tactical Heat cools all the way to 0% in calm periods, while security and perception are cleanly split into 3 realistic pillars:',
        bulletsAr: [
          '1) Heat (لحظي 0%–100%): يعتمد على ضوضاء الصفقة وحصتك من سوق المدينة (هادئ ≤15% / متوسط / إغراق >45%). لا توجد أرضية دائمة؛ فقط أرضية مؤقتة تزول فورًا بعد الاشتباكات (2–3 أيام) أو حملة أمنية بالمدينة أو حمل بضاعة ساخنة >60% من الجيب.',
          '2) Wanted Level (0★–5★ مؤسسي طويل المدى): يظل مقفلًا عند 1★ كحد أقصى طالما أنت «شبح» ولم يُقبض عليك فعليًا (الهروب أو الانتصار في اشتباك لا يكشف هويتك). النجوم ترفع حساسية الـ Heat (+12%/نجمة) وتفرض رقابة مطارات عند 3★+، وتنخفض بالتهدئة الطويلة (يضاعفها المحامي) أو طمس الملفات أو كبش الفداء.',
          '3) Underworld Reputation (−1,500 إلى +1,500 UP): سلم تصاعدي متماثل من 5 ألقاب على كل جانب! مسار الرهبة: بارد الدم ← القاسي ← الجزار ← الوباء الأسود ← الأسطورة الدموية (The Infamous). مسار الشرف: رجل كلمة ← رجل شرف ← المستشار الموثوق ← الراعي الكبير ← فوق الشبهات (The Untouchable).',
          'فترة تنفّس عادلة: فائدة الدين اليومية مسقوفة عند 3.5%/يوم كحد أقصى، مع 4 أيام بنصف الفائدة في بدايات Hard/Legendary على 30d و90d.',
        ],
        bulletsEn: [
          '1) Tactical Heat (0%–100%): Driven by deal noise & city market share (Quiet ≤15% / Medium / Flood >45%). Zero eternal floors—only temporary situational floors after firefights (2–3d), active city crackdowns, or carrying >60% pocket hot contraband.',
          '2) Wanted Level (0★–5★ Long-Term): Capped at 1★ while you remain an unidentified Ghost (escapes & firefight wins never identify you—only actual arrests do). Stars amplify Heat sensitivity (+12%/star), trigger 3★+ No-Fly watchlists, and cool via Cold-Case Decay (2× with Lawyer), Burn Dossier, or Scapegoat.',
          '3) Underworld Reputation (−1,500 to +1,500 UP): Symmetric 5-vs-5 escalating ladder! Infamy: Cold-Blooded → The Ruthless → The Butcher → The Scourge → The Infamous. Honor: Stand-Up Guy → Man of Honor → The Consigliere → The Patron → The Untouchable.',
          'Fair Difficulty Scaling: Daily debt interest is capped at 3.5%/d across all durations, with a 4-day half-interest opening grace on 30d/90d Hard & Legendary.',
        ],
      },
      {
        headingAr: '3. أنماط اللعب وأهداف الفوز الاختيارية (Game Modes & Optional Victory Goals)',
        headingEn: '3. Game Modes & Optional Victory Goals',
        bodyAr:
          'المدد الطويلة (1 سنة إلى 10 سنوات أو Endless) تخفّض فائدة الدين اليومية وتفتح لك المجال لبناء إمبراطورية مصانع واستثمارات بنكية طويلة الأجل. كما يمكنك الاختيار من الشريط العلوي بين «النمط الاقتصادي (Tycoon)» و«حروب الكارتيلات (Last Don Standing)»:',
        bodyEn:
          'Longer runs (1y–10y or Endless) lower daily debt interest and reward long-term CDs, Bonds, and Tier 4 production complexes. From the Top Bar, switch between Syndicate Tycoon and Cartel War (Last Don Standing):',
        bulletsAr: [
          'اللعب المفتوح (Open Game — الافتراضي): بدون أي شروط فوز إجبارية؛ استمتع ببناء إمبراطوريتك بحرية حتى نهاية المدة أو للأبد في Endless.',
          'أهداف الفوز القابلة للتخصيص الحر في Tycoon (من زر الكأس 🏆 في الديسكتوب والموبايل): اختر قالبًا سريعًا أو خصّص كل رقم بحرية كاملة (أي صافي ثروة من $0 حتى $1B + تشغيل/إيقاف سباق الدونات، أي رتبة 3–10، أي عدد احتكارات 1–12، قفل بدائل، أوفشور، كرسي العرّاب، وشرط $0 ديون) — مع خيار مواصلة اللعب الحر بعد الفوز!',
          'زر الإنهاء التلقائي (Auto End Day): اضبطه لعدد أيام محدد (أو 0 للتشغيل المستمر ∞) ويتوقف تلقائيًا فور حدوث مداهمة أو محاكمة أو انتخابات.',
        ],
        bulletsEn: [
          'Open Game (Default): Zero mandatory victory conditions — play freely until the run clock finishes or forever in Endless.',
          'Fully Customizable Tycoon Victory Goals (via the 🏆 Trophy button on both Desktop & Mobile): Pick any quick preset or freely customize every target ($0–$1B Net Worth + toggle Rival Race on/off, Rank 3–10, 1–12 Monopolies, Category Locks, Offshore Vault, Godfather Chair & $0 Debt) — with a "Continue Endless" option after winning!',
          'Auto End Day Counter: Set an exact day batch (or 0 for ∞); auto-pauses immediately on any raid, trial, or election.',
        ],
      },
    ],
    liveTables: ['difficulties', 'durations'],
  },
  {
    id: 'market',
    pageNumber: 3,
    categoryAr: 'الاقتصاد والتجارة',
    categoryEn: 'Economy & Trade',
    titleAr: 'السوق الحي، التشبّع، وشرائح الحرارة',
    titleEn: 'Living Market, Saturation & Heat Tiers',
    subtitleAr: 'آليات التسعير الديناميكي، العرض والطلب، ضريبة الوسطاء، وتأثير النقاء',
    subtitleEn: 'Dynamic pricing, stock/demand caps, broker taxes, and purity premiums',
    sections: [
      {
        headingAr: '1. العرض (Stock) والطلب (Demand) والأحداث اليومية',
        headingEn: '1. Stock, Demand & Daily Market States',
        bodyAr:
          'كل سلعة في كل مدينة لها سقف شراء يومي (In / Stock) وسقف بيع يومي (Dem / Demand) يُحسبان من سعة المدينة وميولها السعرية ومستوى الصعوبة. يوميًا قد تتعرض أي سلعة لإحدى الحالات الأربع:',
        bodyEn:
          'Every commodity in every city has a daily buy cap (In / Stock) and sell cap (Dem / Demand) derived from city capacity, price affinity, and difficulty. Each day, items can roll one of four states:',
        bulletsAr: [
          'عادي (Normal): يرتبط السعر مباشرةً بتوازن العرض والطلب (حتى ×1.24 عند العجز و×0.84 عند الفائض). كما تعكس الكميات الفارق الواقعي بين السلع الشعبية كثيفة التداول (Spice، Weed، Hashish، Captagon) والسلع النخبوية والنادرة (Cocaine، DMT، Fentanyl) حسب ديموغرافية المدينة، وتتوسع مع رتبتك (1.00× ← 1.72×) والموزّعين.',
          'فائض (Surplus): السعر ينخفض بحد أقصى إلى 0.82× من المتوسط العالمي، والمخزون يتضاعف 1.85× بينما ينخفض الطلب إلى 0.65× — مثالي للشراء بكميات.',
          'شحّ (Shortage): السعر يقفز +22% على الأقل (ولا يقل عن 1.15× المتوسط العالمي)، المخزون يهبط إلى 35% والطلب يرتفع إلى 145% — ذروة البيع.',
          'حملة أمنية (Crackdown): المخزون يصبح 0 (ممنوع الشراء)، لكن السعر يرتفع +18% ولا يزال بإمكانك بيع ما تملكه في حدود الطلب المتاح.',
        ],
        bulletsEn: [
          'Normal: Price is coupled directly to Supply–Demand Equilibrium (up to 1.24× in deficits, down to 0.84× in oversupply). Daily Stock & Demand reflect realistic street vs. luxury volumes (mass-street Spice/Weed/Hashish vs. rare elite Cocaine/DMT/Fentanyl) and city demographics, expanding with Rank (1.00× → 1.72×) and Runners.',
          'Surplus: Price drops to at most 0.82× global average, stock surges 1.85×, and demand dips to 0.65× — prime buying window.',
          'Shortage: Price jumps +22% (at least 1.15× global average), stock falls to 35%, and demand spikes to 145% — prime selling window.',
          'Crackdown: Stock drops to 0 (cannot buy), but price climbs +18% and you can still offload owned units up to available demand.',
        ],
      },
      {
        headingAr: '2. ذاكرة التشبّع (Saturation Memory)',
        headingEn: '2. Market Saturation Memory',
        bodyAr:
          'كل مدينة تتذكر حجم صفقاتك وصفقات المنافسين (وكل اللاعبين في الأونلاين). بيع كميات ضخمة في مدينة صغيرة مثل البرونكس يرفع التشبّع (حتى +0.65) فيكسر السعر حتى 32% من قيمته ويقلّص الطلب، بينما الشراء الكثيف يخلق تشبّعًا سالبًا (حتى −0.65) فيرفع السعر.',
        bodyEn:
          'Cities remember trade volume from you, AI rivals, and all online room players. Bulk selling in a small district like The Bronx pushes saturation up (max +0.65), crushing prices down to 32% and shrinking demand; heavy buying pushes saturation negative (min −0.65), driving prices up.',
        callout: {
          kind: 'formula',
          titleAr: 'معدل تعافي التشبّع اليومي',
          titleEn: 'Daily Saturation Recovery',
          textAr:
            'يتناقص التشبّع تلقائيًا بمعدل 14% يوميًا (×0.86 كل يوم) حتى يعود السوق لتوازنه. الموانئ والمدن المليونية ذات السعة الضخمة (مثل روتردام 520 وأنتويرب 460 وهونج كونج 390 وطوكيو 340) تمتص الصفقات الكبيرة بأقل هبوط سعري.',
          textEn:
            'Saturation decays by 14% per day (×0.86 daily) until the market recovers. Megacities and major ports like Rotterdam (520), Antwerp (460), Hong Kong (390), and Tokyo (340) absorb huge dumps with minimal price crash.',
        },
      },
      {
        headingAr: '3. شرائح الحرارة (Heat Tiers) وضريبة الوسطاء',
        headingEn: '3. Heat Tiers & Underground Broker Tax',
        bodyAr:
          'كل صفقة شراء أو بيع ترفع الـ Heat حسب الوزن، قيمة الصفقة، معامل حرارة السلعة، شراسة شرطة المدينة، ومستوى الصعوبة (وتنخفض حتى −22% بترقية الموزّعين إلى Tier 4). عندما ترتفع الحرارة إلى 60%+ يفرض الوسطاء ضريبة مخاطرة على أسعار الشراء والبيع، وعند 80%+ تُفعّل قائمة الترقّب الدولية!',
        bodyEn:
          'Every buy and sell generates Heat scaled by cargo weight, deal value, commodity heat factor, city police multiplier, and difficulty (reduced up to −22% by Tier 4 Runners). At 60%+ Heat, brokers charge a risk tax on both buys and sells; at 80%+, an International No-Fly Alert locks cross-border flights.',
        callout: {
          kind: 'formula',
          titleAr: 'معدل تبريد الحرارة اليومي',
          titleEn: 'Daily Heat Cooling Formula',
          textAr:
            'التبريد اليومي للـ Heat = 2.0 (أساسي) + المحامي (+1.5) + العرّاب (+1.2) + مكافأة المدينة (+1.5 مرسيليا / +1.0 خواريز) + Go Dark (+10/يوم) حتى 0% بالكامل! أما الواجهة القانونية فدورها درع -30% ضد المطلوبية (Wanted) وتفكيك الشك المالي، والموزّعون (Runners) يوفرون حتى 55% غطاء تشغيلي لصفقات هادئة.',
          textEn:
            'Daily Heat Cooling = 2.0 (base) + Lawyer (+1.5) + Godfather (+1.2) + City Trait (+1.5 Marseille / +1.0 Juarez) + Go Dark (+10/d), cooling all the way to 0%! Legal Fronts instead shield up to -30% Wanted Points & clear Audit Suspicion, while Runners provide up to 55% Operational Cover.',
        },
      },
      {
        headingAr: '4. علاوة النقاء (Purity Multiplier)',
        headingEn: '4. Product Purity Premium',
        bodyAr:
          'البضاعة المشتراة من الشارع نقاؤها القياسي 1.00×، أما البضاعة المنتَجة من مصانعك المطوّرة فتصل حتى 1.38× (Tier 4). عند البيع يُضرب السعر مباشرةً في معامل النقاء (قبل خصم ضريبة الوسطاء إن وجدت). خلط بضاعة نقية مع بضاعة شارع يحسب متوسطًا مرجّحًا للنقاء. ويمكنك التبديل بين القائمة الكلاسيكية ولوحة الـ 5×4 Matrix وتذكرة التداول من شريط السوق مباشرةً.',
        bodyEn:
          'Street-bought stock has 1.00× purity, while upgraded production assets yield up to 1.38× purity (Tier 4). Selling automatically multiplies the market price by your batch purity (before any broker tax). Mixing street stock with pure stock blends them via weighted average. You can also toggle between the Classic list and the 5×4 Matrix Board + Trade Ticket directly in the Market bar.',
      },
      {
        headingAr: '5. غرفة التمويه وتقليل الـ Heat الفوري (Counter-Surveillance)',
        headingEn: '5. Counter-Surveillance & Active Heat Countermeasures',
        bodyAr:
          'اضغط على شارة الـ Heat/النجوم في الشريط العلوي لفتح «قسم الجهات القانونية» الموحّد: (1) التبريد الميداني التكتيكي (Go Dark / Burn Dossier / Scapegoat)، (2) متابعة ملف المطلوبية (0★–5★) والجهات الأربع (الشرطة، الجمارك/DEA، الـ FBI، الإنتربول) وأدوات النفوذ الثلاث (شبكة التنصّت، الوسيط الإعلامي، وسطوة الترهيب)، و(3) شبكة الجواسيس الحية (Mole Network 2.0) لتجنيد مسؤولين مُخترَقين لمدة 18 يومًا بهوية حية وإنقاذات موثّقة وأوامر ميدانية نشطة وإدارة انكشاف الشؤون الداخلية:',
        bodyEn:
          'Click the Heat/Stars pill in the Top Bar to open the unified Law Enforcement Hub: (1) Tactical Countermeasures (Go Dark / Burn Dossier / Scapegoat), (2) Institutional Wanted Stars (0★–5★), all 4 Agencies (Local PD, Customs/DEA, FBI, Interpol) & 3 Law Perks (Wiretap, Media Fixer, Iron Nerve), and (3) Living Mole Network 2.0 to recruit 18-day compromised officials with live codenames, verified intercept saves, active field favors, and Internal Affairs exposure management:',
        bulletsAr: [
          '1) الاختفاء في المخبأ السري (Go Dark — يتطلب Safe House): تبريد فوري −14% + تبريد يومي إضافي −10%/يوم لمدة 3 أيام + خفض احتمال مداهمة الليل −65%. تعيشها يومًا بيوم (السوق والسفر والمصانع مجمّدة مؤقتًا بتكلفة $600/يوم، مع بقاء البنك والديون والدفتر متاحين)؛ الخروج المبكر بعد ليلة كاملة (≥1 ليلة) يحفظ كل التبريد، أما الإلغاء في نفس اليوم (0 ليالٍ) فيستعيد النزول الفعلي الذي حدث فقط دون رفع الحرارة فوق مستواها الأصلي (Cooldown: 10 أيام).',
          '2) طمس الملفات الفيدرالية (Burn Dossier — يتطلب Lawyer + Front Lv.2+): خفض فوري −20% بدون خسارة أيام، يُدفع حصرًا من الكاش النظيف/الجاري بتكلفة تتناسب مع الثروة والحرارة (وتتضاعف 1.6× عند التكرار خلال 15 يومًا) ويضيف +10% شك مالي (Cooldown: 6 أيام).',
          '3) كبش فداء استباقي (Preemptive Scapegoat): أقوى تبريد فوري (−32% Heat) عبر تسليم 1 قيادي رتبة 3+ (أو 2 عناصر رتبة 2+ — تُرفض الرتبة الأولى!) مع شحنة بضاعة بقيمة $2,000+ من جيبك، مقابل −20 ولاء عصابة و−35 RP (Cooldown: 8 أيام). إذا أدّت تضحية الموزّعين إلى تقليص سعة الشنطة عن الحمولة المتبقية، يُقص الفائض تلقائيًا ضمن المضبوطات ولا يُحسب الموزّعون كقتلى مقاتلين.',
        ],
        bulletsEn: [
          '1) Go Dark in Safe House (requires Safe House): Instant −14% Heat + −10%/day bonus cooling for 3 days + −65% nightly raid risk. Runs day-by-day ($600/d hideout upkeep; pauses Market, Travel & Assets while keeping Bank, Debt & Ledger accessible); breaking cover after ≥1 full night keeps all cooling, while same-day abort (0 nights) reverts only the exact instant Heat drop that occurred so Heat never exceeds its original level (10d cooldown).',
          '2) Burn the Dossier (requires Lawyer + Front Lv.2+): Instant −20% Heat with zero days lost. Paid strictly from Clean Cash / Checking (scales with Net Worth, Heat tier & 1.6× repeat escalation within 15d), adding +10% Audit Suspicion (6d cooldown).',
          '3) Preemptive Scapegoat: Steepest emergency drop (−32% Heat) by sacrificing 1 Senior Officer (R3+) or 2 Mid Operatives (R2+ — Rank 1 rejected!) plus $2,000+ pocket cargo evidence, at the cost of −20 Loyalty and −35 RP (8d cooldown). Sacrificing Runners does not inflate Fighters KIA stats and automatically trims any excess cargo weight to fit your reduced capacity.',
        ],
      },
      {
        headingAr: '6. المخازن السرية، عطش السوق، سياسات الكارتل، ومغناطيس المهربين',
        headingEn: '6. Stash Houses, Drought Thirst, Cartel Policies & Arbitrage Magnet',
        bodyAr:
          'يتجاوز السوق الحي مجرد الشراء والبيع الفوري إلى احتكار العرض عبر المخازن السرية (Stash Houses) وبورصة الجملة (Wholesale Board):',
        bodyEn:
          'Beyond instant street flips, the living economy rewards supply manipulation through city Stash Houses and the Wholesale Consignment Board:',
        bulletsAr: [
          'المخازن السرية (Lv.1–3): تمنحك سعة محلية منفصلة عن شنطتك (350w / 750w / 1,400w) بحراسة يومية ($160 / $380 / $820)، وتُحتسب 55% من تكلفتها داخل صافي الثروة ويمكن تصفية المخزن الفارغ بنفس النسبة (55%). استخدم «تخزين / Hoard» لسحب البضاعة من السوق ورفع عطش المدينة (Thirst) حتى 2.60× للسعر، ثم بع عبر «التقطير اليومي / Auto-Drip» أو «تفريغ الذروة / Peak Dump» — مع أوامر Stash 2.0 الذكية المرتبطة مباشرةً بسعر السوق الحي (أدنى سعر سوق للتقطير، تفريغ ذروة تلقائي فور بلوغ سعر السوق الهدف، احتياطي محجوز، حماية تلف زراعي، وقاطع حرارة تلقائي قابل للتحكم عن بُعد مع تحديث يومي لأسعار المخازن البعيدة).',
          'أوامر المخزن الذكية على سعر السوق (Market-Driven Smart Orders): اضبط حد أدنى لسعر السوق للتقطير اليومي (Drip Min Price) أو هدف تفريغ الذروة التلقائي (Auto Peak Dump Price — له الأولوية ويتجاوز الاحتياطي عند بلوغ سعر السوق الهدف) مع تحديث يومي حي لأسعار المخازن البعيدة.',
          'مغناطيس المهربين (Arbitrage Magnet): عندما يرتفع العطش في أي مدينة إلى 55+ يرصد المنافسون النشطون الفرصة ويضخّون شحنة لكسر الاحتكار (−24 عطش فوري). في غرف الأونلاين يعمل المغناطيس بمعامل محايد (1.0×) للعدالة وتصل تنبيهاته لجميع لاعبي الغرفة.',
          'بورصة الكارتيل الموحّدة (Cartel Bulk 2.0 — تفتح من Rank 3+، حد أدنى 25 وحدة): تم دمج الجملة في دفتر أوامر واحد يدعم «عروض البيع» و«عروض الشراء» بسعر حر مفتوح بالدولار ($) وصفر ضريبة وسطاء! عروض الشراء تحجز الضمان (Escrow) وتسترده 100% فورًا عند الإلغاء أو انتهاء المدة (5 أيام)، بينما عروض البيع تعود للمخزن/الشنطة عند الإلغاء، ويمكن للاعبين الأونلاين الشراء من عروضك أو التوريد مباشرةً داخل عروض شرائك.',
          'الإمداد المادي المرتبط بالمصانع (Asset-Backed Supply): يعتمد معروض السوق على طبقتين — 25% ورش شعبية ثابتة + 75% مصانع العائلات واللاعب الفعلية؛ تعطيل مصانع منافس أو تشميعها يضغط المعروض فعليًا ويرفع الأسعار عالميًا.',
          'الحصة السوقية، الاحتكار، وقفل البدائل (Monopoly & Category Lock): البيع وحرب الأسعار المستقلة لكل مدينة (Undercut بـ 1.75× سرعة) وتخريب المنافسين (−22% للمنافس / +14% لك) تبني حصتك. عند 50%+ تصبح المورّد المهيمن (−20% مخزون منافس)، وعند 75%+ تنال احتكارًا محليًا (👑) يتيح عصر السعر بـ Squeeze (+22%) حتى عند 0% عطش مع إتاوة شارع يومية — واحتكار صنفين من نفس الفئة يفعّل «قفل البدائل (Category Lock)» فيمنع هروب الزبائن للبدائل الأرخص ويرفع العصر إلى +30%! كما يرفع احتكار صنف في مدينة المنبع (Source Bottleneck) سعره +10% عالميًا في الأسواق الفاخرة والمواني.',
        ],
        bulletsEn: [
          'City Stash Houses (Lv.1–3): Add local off-pocket storage (350w / 750w / 1,400w) at $160 / $380 / $820 daily upkeep, contributing 55% CapEx equity to Net Worth (and 55% refund when closing empty). Hoard street stock to drive Drought Thirst up to a 2.60× price multiplier, then monetize via Auto-Drip or Peak Dump—now upgraded with Market-Driven Stash 2.0 Smart Orders (triggers directly on live Market Price for Drip Min Price & Auto Peak Dump, plus Reserve Floor, Agricultural Spoilage Guard, Heat Circuit Breaker, and daily fluctuating remote stash market quotes).',
          'Market-Driven Stash Smart Orders: Set a live Market Price floor for Controlled Auto-Drip (Drip Min Price) or an Auto Peak Dump target (takes priority and bypasses Reserve Floor once Market Price hits target), backed by daily fluctuating market quotes for remote stashes.',
          'Arbitrage Magnet: Once any city’s commodity Thirst hits 55+, active AI rivals can flood supply to break the squeeze (−24 Thirst). In Online MP rooms, the Magnet uses a neutral 1.0× multiplier and mirrors alerts to every player.',
          'Unified Cartel Bulk 2.0 Exchange (Unlocks Rank 3+, min 25u): Replaces Local Wholesale with a unified Sell & Buy Order Book featuring open custom dollar ($) pricing and 0% broker tax! Buy Orders lock Escrow cash that refunds 100% on instant Cancel or 5d expiry; Sell Orders return cargo to Stash/Pocket on Cancel, and online players can buy your Sell orders or sell directly into your Buy orders.',
          'Asset-Backed Physical Supply: Market stock blends a 25% Artisanal Baseline floor with 75% real facilities owned by Dons, Rising Crews, and you; disrupting or sealing rival facilities genuinely tightens supply and lifts global prices.',
          'Market Share, Monopoly & Category Lock: Selling, running per-city Undercut Price Wars (1.75× faster share capture), and sabotaging rivals (−22% victim / +14% attacker) build city Market Share. At 50%+ you become Dominant Supplier (−20% rival stock); at 75%+ you hold a Local Monopoly (👑) enabling +22% Squeeze pricing even at 0% Thirst plus daily Street Skim—and monopolizing 2+ items in the same category activates Category Lock, blocking substitute escape and raising Squeeze to +30%! Monopolizing a commodity in a Source city (Source Bottleneck) lifts its global Luxury/Hub price by +10%.',
        ],
      },
    ],
    liveTables: ['heat_tiers', 'heat_countermeasures', 'stash_and_cartel'],
  },
  {
    id: 'commodities',
    pageNumber: 4,
    categoryAr: 'الاقتصاد والتجارة',
    categoryEn: 'Economy & Trade',
    titleAr: 'موسوعة الـ 20 سلعة بالكامل',
    titleEn: 'The 20-Commodity Encyclopedia',
    subtitleAr: 'تحليل القيمة مقابل الوزن، معامل الكشف الجمركي، والجدول المرجعي المباشر',
    subtitleEn: 'Value-to-weight efficiency, customs stealth factors, and full live specs',
    sections: [
      {
        headingAr: '1. كفاءة الشحن (الربح لكل وحدة وزن)',
        headingEn: '1. Cargo Efficiency (Value per Weight Unit)',
        bodyAr:
          'الوزن هو العدو الخفي في المراحل المبكرة والوسطى؛ سعة 100w تحمل 66 وحدة Weed فقط (بقيمة أساسية ~$2,970)، بينما نفس السعة تحمل 400 وحدة LSD (بقيمة ~$152,000) أو 400 وحدة Fentanyl (بقيمة ~$1,360,000)!',
        bodyEn:
          'Weight is your primary bottleneck early and mid-game. A 100w bag holds only 66 Weed (~$2,970 base value), whereas the exact same space holds 400 LSD (~$152,000) or 400 Fentanyl (~$1,360,000)!',
        bulletsAr: [
          'بداية آمنة (Cannabis): Weed وHashish بحرارة منخفضة جدًا (0.4–0.45×)، مثالية لأول $25,000 رغم ثقل الوزن. تجنّب Spice إذا كنت تخشى الحرارة (1.15×).',
          'ملوك المطارات (Ultra-Light Stealth): LSD (وزن 0.25w، كشف جمركي 0.45×)، Xanax (0.4w، جمارك 0.50×)، DMT (0.3w، جمارك 0.65×) — مصممة للتهريب السريع عبر سخيبول وهونج كونج.',
          'محركات الثروة الوسطى: Cocaine (من ميديلين 0.38× إلى مانهاتن 1.55× وميامي 1.68× ودبي 1.85×)، Ketamine (لندن 1.82×)، Ecstasy (من روتردام 0.42× إلى فيغاس 1.90×)، وMeth (من تيجوانا/براغ إلى سيدني 2.32× وطوكيو 2.42×).',
          'ذروة المخاطرة (Fentanyl): أعلى سعر أساسي ($3,400) بوزن ريشة (0.25w)، لكنه يحمل أشرس معامل حرارة (2.2×) وأعلى كشف جمركي (1.5×) — صفقة واحدة كبيرة قد تجلب الـ FBI فورًا.',
        ],
        bulletsEn: [
          'Safe Starters (Cannabis): Weed & Hashish have minimal heat (0.4–0.45×), ideal for your first $25K despite bulky weight. Watch out for Spice’s deceptive 1.15× Heat.',
          'Airport Kings (Ultra-Light Stealth): LSD (0.25w, 0.45× customs), Xanax (0.4w, 0.50× customs), and DMT (0.3w, 0.65× customs) are tailor-made for 1-day airport hops.',
          'Mid-to-Late Powerhouses: Cocaine (Medellin 0.38× → Manhattan 1.55× / Miami 1.68× / Dubai 1.85×), Ketamine (London 1.82×), Ecstasy (Rotterdam 0.42× → Vegas 1.90×), and Meth (Tijuana/Prague → Sydney 2.32× & Tokyo 2.42×).',
          'Endgame Apex (Fentanyl): Highest base price ($3,400) at feather weight (0.25w), paired with brutal 2.2× Heat and 1.5× Customs detection — never trade without defense and Offshore backup.',
        ],
      },
    ],
    liveTables: ['commodities'],
  },
  {
    id: 'world',
    pageNumber: 5,
    categoryAr: 'العالم والتهريب',
    categoryEn: 'World & Smuggling',
    titleAr: 'الخريطة العالمية، الجمارك، وحرارة المسار',
    titleEn: 'Global Map, Customs & Route Heat',
    subtitleAr: 'الـ 24 وجهة عبر 6 أقسام متوازنة، سمات المدن الحقيقية، والأحداث العالمية الديناميكية',
    subtitleEn: 'All 24 destinations across 6 balanced tiers, mechanical City Traits & Global Map Events',
    sections: [
      {
        headingAr: '1. الخريطة العالمية (24 مدينة × 6 أقسام متوازنة) وسمات المدن',
        headingEn: '1. World Atlas (24 Cities × 6 Balanced Tiers) & City Traits',
        bodyAr:
          'تبدأ بـ 6 مدن مفتوحة من اليوم الأول (الأحياء المحلية الثلاثة + ميديلين + الشفشاون + ميامي)، ومع نمو ثروتك تُفتح 18 وجهة عالمية إضافية عبر 6 أقسام متوازنة لكل منها هوية اقتصادية وميكانيكية مستقلة (بدون تكرار عشوائي للسلع):',
        bodyEn:
          'You begin with 6 unlocked cities (3 Local Districts + Medellin + Chefchaouen + Miami), unlocking 18 more worldwide destinations across 6 balanced strategic tiers — each with distinct commodity niches and live mechanical traits:',
        bulletsAr: [
          'مناطق المنبع (6 مدن): مومباي (منبع الأدوية العالمي وأرخص سلائف $310)، ميديلين (كوكايين)، الشفشاون (حشيش)، تيجوانا (ميث/فينتانيل)، براغ (سبيد/كبتاجون)، وكابول (هيروين/مورفين).',
          'المواني والمطارات (5 مدن): مضيق إسطنبول (سعة 420 ورشاوى حدود أرخص -20% مقابل تسخين مسار +35%)، روتردام (520)، أنتويرب (460)، وسخيبول وهونج كونج.',
          'الأسواق الفاخرة (6 مدن بهويات مستقلة بلا احتكار لمدينة واحدة): ميامي (#1 للكوكايين/أوكسي/كودايين)، لندن (#1 للكيتامين/هيروين/زاناكس +20% شك غسيل)، لاس فيغاس (#1 للإكستاسي/DMT/ماشروم/PCP +35% تذبذب)، دبي (#1 للكبتاجون/حشيش/مورفين + خصم -2% أوفشور)، سيدني (#1 للميث/سبيد/كراك)، وطوكيو (#1 للفينتانيل/LSD) — بينما سلع الشوارع الرخيصة تتفوق في مرسيليا وخواريز!',
          'الملاذات المالية (2 مدينة — Havens): زيورخ (+40% سقف غسيل، تبريد شك 2×، -2% أوفشور مقابل غرامة تدقيق +35%)، وجزر كايمان (رحلة يوم واحد، سحب الأوفشور 0% مجانًا، إيداع أوفشور -2%، وسقف غسيل +25%).',
          'معاقل العالم السفلي (2 مدينة — Underworld): مرسيليا (-15% سلاح/ذخيرة، بيع سلاح 65%، وتبريد +1.5/يوم) وسيوداد خواريز (يوم واحد، -15% سلاح/ذخيرة، -25% صيانة أسلحة، بيع سلاح 60%، وتبريد +1.0/يوم). ملاحظة واقعية: خصم الأسلحة الثقيلة وذخيرتها الثقيلة في الخارج يتطلب حاويات شحن Cargo Lv.4+ ويرفع الـ Heat قليلًا (+1.5% محمول / +3% ثقيل).',
          'الأحداث العالمية ومعاينة ربح الشحنة الصادقة: تظهر 2–3 أحداث عالمية مؤقتة (موسم مهرجانات +45%، إضراب جمارك -45%، فائض شحنات -28%، حملة DEA، أو نافذة تمويل ظل). وعند حمل بضاعة يعرض كل كارت مدينة تقدير بيع يوم الوصول وفق سقف الطلب الفعلي بالمدينة مع تجاهل أي حدث ينتهي قبل يوم وصولك، ولا تُطبّق سمات المدينة الوجهة إلا في يوم الوصول الفعلي (وليس أثناء أيام الطيران).',
        ],
        bulletsEn: [
          'Source Regions (6): Mumbai (Global Pharma origin & cheapest $310 Precursors), Medellin (Cocaine), Chefchaouen (Hashish), Tijuana (Meth/Fentanyl), Prague (Speed/Captagon), Kabul (Heroin/Morphine).',
          'Ports & Airport Hubs (5): Istanbul Strait (420 cap & -20% border bribes vs +35% Route Heat), Rotterdam (520), Antwerp (460), Schiphol & Hong Kong.',
          'Luxury Markets (6 — True World #1 Identities, Zero Monopoly): Miami (#1 Cocaine/Oxy/Codeine), London (#1 Ketamine/Heroin/Xanax, +20% launder suspicion), Las Vegas (#1 Ecstasy/DMT/Shrooms/PCP, +35% swings), Dubai (#1 Captagon/Hashish/Morphine & -2% Offshore wire), Sydney (#1 Meth/Speed/Crack), Tokyo (#1 Fentanyl/LSD) — while mass-street Weed & Spice peak in Marseille & Juarez!',
          'Shadow Finance Havens (2): Zurich (+40% Safe Launder Cap, 2× Suspicion cooling, -2% Offshore wire, +35% audit fine) & Cayman Islands (1d express, 0% Offshore withdrawal, -2% wire in, +25% Safe Launder Cap).',
          'Underworld Black Markets (2): Marseille (-15% Arms/Ammo, 65% resale, +1.5/d cooling) & Ciudad Juarez (1d, -15% Arms/Ammo, -25% Weapon Repair, 60% resale, +1.0/d cooling). Realism guard: both heavy non-portable weapon AND heavy ammo discounts abroad require Cargo Lv.4+ and add minor smuggling Heat (+1.5% portable / +3% heavy).',
          'Global Map Events & Honest Arrival-Day Payout Preview: 2–3 active global events reshape routes (Festival Surge +45%, Customs Strike −45%, Supply Glut −28%, DEA Sweep, or Shadow Finance Window). City cards preview Day-1 unload revenue capped by real demand while excluding events that expire mid-flight, and destination city traits activate strictly upon arrival day.',
        ],
      },
      {
        headingAr: '2. معادلة التفتيش الجمركي والرشوة (-55%)',
        headingEn: '2. Exact Customs Formula & Border Bribe (-55%)',
        bodyAr:
          'التنقل بين الأحياء المحلية الثلاثة مجاني تمامًا (1d • $0) وبلا جمارك حتى لو كانت الشنطة ممتلئة. أما أي رحلة تعبر حدودًا دولية (سواء مغادرةً للخارج أو عودةً من الخارج إلى الأحياء المحلية!) ببضاعة فتخضع لمعادلة التفتيش الجمركي:',
        bodyEn:
          'Moving between the 3 Local Districts is always free (1d • $0) with zero customs regardless of cargo. Any cross-border trip (departing abroad OR returning home from abroad) while carrying cargo triggers a customs check:',
        bulletsAr: [
          'السفر الدولي بدون بضاعة (0w): خطر الجمارك 0% ولا تُخصم أي رشوة (إلا إذا كانت حرارتك 80%+ ولا تملك جواز سفر مزوّرًا، فتُستخدم الرشوة لكسر حظر الطيران).',
          'العودة من الخارج ببضاعة: العودة من مدينة دولية مثل الشفشاون إلى أي حي محلي تعبر الجمارك وتُظهر نسبة الخطر وتكلفة الرشوة بدقة.',
          'عقوبة المطارات الثقيلة: مطار سخيبول ومطار هونج كونج يضيفان +16% خطر جمارك إذا تجاوز وزن بضاعتك 120w.',
          'تأثير الرشوة الجمركية: يخفض خطر التفتيش النهائي بنسبة 55% (×0.45)، وتكلفتها بحد أدنى $1,000 وتزيد مع التذكرة ووزن الشحنة وشريحة الحرارة وحرارة المسار (وتنخفض في مضيق إسطنبول -20% أو أثناء إضراب الجمارك -30%).',
        ],
        bulletsEn: [
          'Empty-Cargo International Travel (0w): 0% customs risk and $0 bribe charged (unless Heat ≥ 80% without a Fake Passport, where the bribe bypasses the No-Fly Alert).',
          'Returning Home with Cargo: Returning from any international city to a Local District crosses customs and carries full risk and bribe pricing.',
          'Heavy Airport Penalty: Flying into Schiphol or Hong Kong with >120w cargo adds a +16% customs risk penalty.',
          'Border Bribe Effect: Cuts final interception risk by 55% (×0.45). Minimum cost is $1,000 and scales with ticket cost, cargo weight, Heat tier, and Route Heat (discounted -20% in Istanbul or -30% during Customs Strikes).',
        ],
        callout: {
          kind: 'formula',
          titleAr: 'المعادلة الفعلية لخطر الجمارك',
          titleEn: 'Exact Customs Risk Formula',
          textAr:
            'Risk = (BaseCity + WeightPenalty[≤32%] + HeatPenalty + WantedBonus + RouteHeat×0.6%[≤40%] + AirportPenalty) × ValueWeightedCustoms × DiffMult × EventMult × (1 − DeaMoleSupp) × (1 − InterpolSupp × 0.45) × (0.65 إذا فُعِّل ممر جاسوس الجمارك) × max(0.20, 1 − FrontRed − CargoRed − SyndicateCover) × (1 − CargoMasking[≤20%]) × (0.45 إذا رَشَوت). محصور بين 3% و95%. التمويه الجمركي يتفعّل بحمل غطاء حقيقي (قنب/أدوية ≥ 40w و≥ 2.5× وزن البضاعة الخطرة).',
          textEn:
            'Risk = (BaseCity + WeightPenalty[≤32%] + HeatPenalty + WantedBonus + RouteHeat×0.6%[≤40%] + AirportPenalty) × ValueWeightedCustoms × DiffMult × EventMult × (1 − DeaMoleSupp) × (1 − InterpolSupp × 0.45) × (0.65 if DEA Mole Backdoor active) × max(0.20, 1 − FrontRed − CargoRed − SyndicateCover) × (1 − CargoMasking[≤20%]) × (0.45 if bribed). Clamped 3%–95%. Cargo Masking activates when carrying serious decoy bulk (mass-street/pharma ≥ 40w & ≥ 2.5× hot cargo weight).',
        },
      },
      {
        headingAr: '3. حرارة المسار (Route Heat) وحظر الطيران (Heat 80%+)',
        headingEn: '3. Route Heat & No-Fly Alert (Heat 80%+)',
        bodyAr:
          'كل رحلة ببضاعة بين مدينتين ترفع حرارة ذلك المسار بمقدار +20 (حتى 100)، مما يزيد خطر التفتيش حتى +40% ويضاعف تكلفة الرشوة حتى 2.5×! تبرد حرارة المسار بمقدار −3 يوميًا، لذا نوّع مساراتك باستمرار. وإذا بلغت حرارتك 80%+ يُمنع السفر الدولي تمامًا ما لم تمتلك جواز سفر مزوّرًا أو تدفع رشوة الجمارك.',
        bodyEn:
          'Every cargo-bearing trip between two cities adds +20 Route Heat (cap 100), adding up to +40% customs risk and up to 2.5× bribe cost! Route Heat cools by −3/day, so rotate your corridors. At 80%+ Heat, cross-border flights are blocked unless you own a Fake Passport or pay the Customs Bribe.',
        bulletsAr: [
          'بيان الشحنة والتخلص التكتيكي (Cargo Manifest & Dump): اضغط على شارة الشحن (Cargo) في الشريط العلوي لمعاينة حمولتك ومعامل كشف الجمارك لكل صنف، أو بيع/إيداع فوري، أو التخلص من كمية مخصّصة (Dump). رمي البضاعة لا يخفض الـ Heat العام، لكنه يخفض الوزن وخطر الجمارك والمضبوطات فورًا!',
        ],
        bulletsEn: [
          'Actionable Cargo Manifest & Custom Dump: Click the Cargo pill in the Top Bar to inspect live pocket value, customs detection factors, remote Stash/Asset stock, or dump a custom quantity. Dumping does NOT lower global Heat, but immediately cuts carried weight, customs risk, bribe cost, and arrest seizure value!',
        ],
        callout: {
          kind: 'warning',
          titleAr: 'الاعتراض الجمركي = مداهمة فورية',
          titleEn: 'Customs Interception = Instant Raid',
          textAr:
            'إذا فشل اختبار الجمارك تُطلق مداهمة فورية عند الحدود: الشرطة المحلية في الحالات المتوسطة، أو الـ FBI مباشرةً إذا تجاوز خطر الجمارك 38% أو كانت حرارتك 70%+.',
          textEn:
            'Failing a customs roll triggers an immediate border raid: Local Police on moderate risk, or FBI directly if customs risk > 38% or your Heat ≥ 70%.',
        },
      },
    ],
    liveTables: ['cities', 'global_map_events'],
  },
  {
    id: 'laundering',
    pageNumber: 6,
    categoryAr: 'البنية التحتية',
    categoryEn: 'Infrastructure',
    titleAr: 'غسيل الأموال، الواجهات، واللوجستيات',
    titleEn: 'Money Laundering, Fronts & Logistics',
    subtitleAr: 'شجرة التطوير ذات الـ 6 مستويات للواجهات الشرعية وأسطول الشحن والتدقيق المالي',
    subtitleEn: '6-tier Legal Fronts, Cargo Fleet upgrades, Audit Suspicion, and Heavy Weapon transit',
    sections: [
      {
        headingAr: '1. السقف اليومي الآمن ومؤشر الشك المالي (Audit Suspicion)',
        headingEn: '1. Safe Daily Cap & Audit Suspicion',
        bodyAr:
          'كل واجهة شرعية تمنحك سقف غسيل يومي آمن (Safe Cap) بعمولة تتدرج من 15% (الكافيه) إلى 6% فقط (الكازينو وبنك الظل). يمكنك استخدام زر Safe Max لغسيل أقصى مبلغ بدون إثارة الشك.',
        bodyEn:
          'Every Legal Front grants a daily Safe Cap with laundering fees dropping from 15% (Night Cafe) down to 6% (Casino & Shadow Bank). Use the Safe Max button to launder up to the exact safe threshold without triggering suspicion.',
        bulletsAr: [
          'تجاوز السقف اليومي: يرفع الشك المالي بمقدار 8 + (نسبة التجاوز × 28)% فورًا.',
          'السحب البنكي المريب: سحب $10,000+ من الحساب الجاري أثناء Heat ≥ 80% يضيف +4% شك مالي.',
          'التبريد اليومي: ينخفض الشك المالي تلقائيًا بمقدار −3% يوميًا.',
          'التفتيش الضريبي المفاجئ (Audit Suspicion 2.0): عند Suspicion ≥ 65% هناك فرصة 25% يوميًا لتفتيش يفرض غرامة (25% من الكاش النظيف + 15% من الحساب الجاري + $2,500) مع +15% Heat و+75 WP؛ وعند 85%–100% تقفز الفرصة إلى 45% يوميًا مع 22% من الحساب الجاري و+18% Heat و+100 WP (دون المساس بالأوفشور أبدًا!) ثم يعود الشك إلى 20%.',
        ],
        bulletsEn: [
          'Exceeding Safe Cap: Spikes Audit Suspicion immediately by 8 + (excessRatio × 28)%.',
          'High-Heat Withdrawals: Withdrawing $10,000+ from Checking while Heat ≥ 80% adds +4% Suspicion.',
          'Daily Cooling: Suspicion naturally decays by −3%/day.',
          'Surprise Financial Audit (Audit Suspicion 2.0): At 65%–84% Suspicion, there is a 25% daily audit chance fining (25% Clean Cash + 15% Checking + $2,500) plus +15% Heat & +75 WP; at 85%–100%, the daily chance jumps to 45% with 22% Checking, +18% Heat & +100 WP (Offshore stays 100% untouched!) before resetting Suspicion to 20%.',
        ],
      },
      {
        headingAr: '2. الفوائد الإستراتيجية للواجهات وأسطول الشحن',
        headingEn: '2. Strategic Unlocks of Fronts & Cargo Fleet',
        bodyAr:
          'الواجهات الشرعية واللوجستيات لا تقتصر على الغسيل والسعة؛ بل تفتح عمودك الفقري الكامل في منتصف اللعبة ونهايتها:',
        bodyEn:
          'Fronts and Logistics unlock far more than laundering and bag space—they gate your entire mid- and late-game empire:',
        bulletsAr: [
          'الواجهة الشرعية (Front Lv.1–6): تحدد الحد الأقصى للمصانع (0 ← 6 مصانع)، والحد الأقصى للمقاتلين (4 إلى 34 مقاتلًا)، وتفتح تغطية الشركات الصورية للمصانع عند Lv.4+، وتخفض الجمارك حتى 35%، وتوفر درعًا ضد تراكم المطلوبية (−6% إلى −30% Wanted) وتنظيفًا أسرع للشك المالي، وتدر دخلاً نظيفًا يصل إلى $18,000/يوم.',
          'أسطول الشحن (Cargo Lv.1–6): يرفع السعة من 100w إلى 8,000w، ويرفع الحد الأقصى للموزّعين (4 إلى 34 موزّعًا)، ويخفض الجمارك حتى 40%، وعند Cargo Lv.4+ (حاويات الشحن البحري) يفتح نقل الأسلحة الثقيلة دوليًا!',
        ],
        bulletsEn: [
          'Legal Front (Lv.1–6): Sets your Max Production Assets (0 → 6), scales Max Fighters (4 → 34), unlocks Shell Corp Cover & Import/Export Contracts at Lv.4+, cuts customs up to 35%, shields −6% to −30% institutional Wanted Points while accelerating Suspicion decay, and pays up to $18,000/day clean passive income.',
          'Cargo Fleet (Lv.1–6): Scales base cargo from 100w to 8,000w, scales Max Runners (4 → 34), cuts customs up to 40%, and at Cargo Lv.4+ (Maritime Containers) unlocks international Heavy Weapon transit!',
        ],
        callout: {
          kind: 'warning',
          titleAr: 'فخ الترقية المبكرة (Upkeep Bleed)',
          titleEn: 'The Over-Upgrading Trap',
          textAr:
            'الترقيات العليا تفرض مصروفًا يوميًا ثقيلاً ($14,000 للواجهة Lv.6 و$15,000 للغواصات Lv.6). إذا عجز كاش جيبك عن السداد يتوقف عند $0 (لا يتحول إلى دين تلقائي!)، لكن يهبط ولاء العصابة −8 يوميًا لعجز التشغيل الأساسي (و−4 إضافية لعجز المخازن/الجملة) ويُسجَّل العجز بوضوح في السجل الأسود.',
          textEn:
            'Top-tier upgrades carry heavy daily upkeep ($14,000 for Front Lv.6, $15,000 for Fleet Lv.6). If pocket cash runs out, it floors at $0 (never auto-converted to Debt), but drains Gang Loyalty −8/day for unpaid core upkeep (and −4 for unpaid Stash/Wholesale fees) with full shortfall tracking in the Ledger.',
        },
      },
    ],
    liveTables: ['fronts', 'cargo'],
  },
  {
    id: 'bank',
    pageNumber: 7,
    categoryAr: 'البنية التحتية',
    categoryEn: 'Infrastructure',
    titleAr: 'الدليل البنكي، الائتمان، مكتب الإقراض، ودرع الأوفشور',
    titleEn: 'Banking, Credit Lines, Loan Shark Desk & Offshore',
    subtitleAr: 'أوضاع الواجهة الشرعية، خط الائتمان البنكي المخصّص، الإقراض السري، وحماية الأوفشور',
    subtitleEn: 'Legal Front modes, Custom Bank Credit Lines, Underworld Lending Desk, and FBI-proof Offshore accounts',
    sections: [
      {
        headingAr: '1. أوضاع الواجهة الشرعية، الائتمان البنكي، ومكتب الإقراض',
        headingEn: '1. Legal Front 2.0, Custom Credit Lines & Your Loan Shark Desk',
        bodyAr:
          'أُلغيت الشهادات والسندات البنكية التقليدية واستُبدلت بثلاث أدوات مالية إجرامية مخصّصة: أوضاع تشغيل الواجهة الشرعية، خط الائتمان البنكي المخصّص للحساب الجاري، ومكتب الإقراض الإمبراطوري الحر (Loan Shark Desk 2.0).',
        bodyEn:
          'Passive bank CDs and Bonds have been replaced by three active underworld finance systems: Legal Front operating modes, Custom Bank Credit Lines into Checking, and your Empire-Scale Loan Shark Desk 2.0.',
        bulletsAr: [
          'أوضاع الواجهة الشرعية (Legal Front 2.0): اختر بين «تغطية شرعية» (-25% سقف غسيل، تبريد شك مالي 1.75×)، أو «دفاتر متوازنة» (قياسي)، أو «تضخيم عدواني» (+35% سقف غسيل، +60% دخل نظيف يومي، لكن +2.5% شك مالي يوميًا).',
          'خط الائتمان البنكي المخصّص (Custom Bank Credit Line): متاح من Front Lv.2+ (Lv.3+ في الأسطوري) عندما يقل الشك المالي عن 45%. حدّد أي مبلغ من $2,000 حتى سقفك الائتماني وأي مدة من 5 إلى 60 يومًا. يُودع في الجاري بفائدة منخفضة، ويمكن سداده جزئيًا أو كليًا مبكرًا. التعثّر يفرض حجزًا بنكيًا (Bank Lien) و+28% شك مالي وبلاغ FBI، ولا يمكن تهريب أموال القرض للأوفشور.',
          'مكتبك للإقراض الإمبراطوري (Loan Shark Desk 2.0): أقرض من كامل سيولتك المحلية (قذر ← نظيف ← جاري) أو مباشرةً من خزنة الأوفشور عبر 4 فئات (تاجر محلي حتى $5M / سمسار حتى $50M / عصابة صاعدة حتى $500M / كارتيل إقليمي حتى $5B)، بمدد من 1 إلى 365 يومًا وفوائد حتى 250% (حتى 12 عقدًا نشطًا)! أنت من يختار وجهة استرداد الفلوس لكل عقد (قذر 0% رسوم / نظيف / جاري / أوفشور). عند التعثّر اختر بين: تحصيل بالقوة، تمديد +20%، أو مصادرة ضمان (45% + ملف Kompromat حتى T3 FBI).',
          'التحويلات المصرفية والأوفشور (Wire Pipeline): تمر الأموال عبر (كاش نضيف ↔ الحساب الجاري ↔ الأوفشور). فتح الأوفشور بـ $50,000، والتحويل إليه من الجاري فقط برسوم هيكلة 8% ← 6% ← 4% وفائدة شهرية 0.2%.',
        ],
        bulletsEn: [
          'Legal Front 2.0 Operating Modes: Switch anytime between Legit Cover (-25% cap, 1.75× Suspicion cooling), Balanced Books (standard), or Aggressive Skim (+35% safe launder cap, +60% clean passive income, +2.5%/d Audit Suspicion).',
          'Custom Bank Credit Line: Unlocks at Front Lv.2+ (Lv.3+ on Legendary) while Audit Suspicion < 45% (25% on Legendary). Customize amount ($2,000 to Credit Limit) and term (5–60 days, bounded by run length). Credits clean Checking funds at low daily rates; partial/full early repayment saves interest. Default triggers a Checking Bank Lien, +28% Suspicion, and FBI Wanted Points; borrowed credit cannot be wired Offshore.',
          'Empire Loan Shark Desk 2.0: Fund loans from full local liquidity (Dirty → Clean → Checking) or directly from Offshore across 4 tiers (Merchant up to $5M / Broker up to $50M / Crew up to $500M / Mega-Cartel up to $5B), custom terms (1–365d), rates up to 250%, and up to 12 active contracts! Choose exact Repayment Destination per loan (Dirty 0% fee / Clean / Checking / Offshore). On default, Enforce, Roll Over (+20%), or Seize Collateral (45% + up to T3 FBI Kompromat).',
          'Wire Pipeline & Offshore: Clean Cash ↔ Checking ↔ Offshore. Checking transfers are 0% fee (cash deposits ≥ $25,000 trigger +4% CTR Suspicion). Offshore unlocks for $50,000 with 8% → 6% → 4% wire fees and 0.2% monthly interest.',
        ],
        callout: {
          kind: 'tip',
          titleAr: 'عتبة الـ $10,000 للنجاة من الـ FBI',
          titleEn: 'The $10,000 Offshore Survival Threshold',
          textAr:
            'إذا خسرت محاكمة فيدرالية وجُمّدت أموالك المحلية بالكامل، وجود $10,000 على الأقل داخل الأوفشور يمنع Game Over ويسمح لك بالخروج بعد 10 أيام سجن وإعادة بناء إمبراطوريتك!',
          textEn:
            'If convicted in a Federal Trial with all domestic funds frozen, holding at least $10,000 in Offshore prevents Game Over—letting you emerge after 10 days to rebuild!',
        },
      },
    ],
    liveTables: ['cds_and_bank'],
  },
  {
    id: 'assets',
    pageNumber: 8,
    categoryAr: 'إمبراطورية الإنتاج',
    categoryEn: 'Production Empire',
    titleAr: 'الأصول الإنتاجية، النقاء، وحماية المواقع',
    titleEn: 'Production Assets, Purity & Site Security',
    subtitleAr: 'التحول من تاجر شنطة إلى مُصنّع كارتيل — الدورات، الترقيات، التجميد، ومداهمات المواقع',
    subtitleEn: 'Transitioning from street trader to cartel manufacturer — cycles, tiers, mothballing & site raids',
    sections: [
      {
        headingAr: '1. البناء، الموقع المثالي، ودورة الإنتاج',
        headingEn: '1. Construction, Ideal Cities & Production Cycles',
        bodyAr:
          'يتحدد الحد الأقصى للأصول بمستوى واجهتك الشرعية (Lv.1 = 0، Lv.2 = 1، Lv.3 = 2، Lv.4 = 3، Lv.5 = 4، Lv.6 = 6). بالإضافة إلى شرط صافي الثروة ومستوى الواجهة لكل منشأة:',
        bodyEn:
          'Your maximum facility count scales with your Legal Front (Lv.1 = 0, Lv.2 = 1, Lv.3 = 2, Lv.4 = 3, Lv.5 = 4, Lv.6 = 6), alongside each blueprint’s Net Worth and Front Level gate:',
        bulletsAr: [
          'المنشآت الزراعية (مزرعة القنب ومجمع الخشخاش): لا تُبنى إلا في مدنها المثالية فقط.',
          'المنشآت غير الزراعية (الفارما، التخليق، الكوكايين، الفينتانيل): يمكن بناؤها في أي مدينة مفتوحة، لكن البناء خارج المدن المثالية يرفع تكلفة مدخلات الدفعة +45%، ويفاقم حرارة الشرطة بأسّيّة مع بصمة حرارية لا يمكن إخفاؤها بالكامل داخل المدن الفاخرة عالية الرقابة (كما تدفع المعامل الكيميائية خارج موانئ السلائف رسوم نقل $120/برميل، تنخفض إلى $60 مع Cargo Lv.4+).',
          'التخزين والاستلام ووضع الاستعداد (Standby 30%): الإنتاج ينزل في مخزن الموقع (Site Storage) ويمكن تصريفه مباشرةً عبر «سوق حاويات الكارتيل (Cartel Bulk Market)»! وعند شبه امتلاء المخزن تُحسب خامات وسلائف الدفعة الجزئية تناسبيًا فقط دون هدر، وعند الامتلاء الكامل يدخل المصنع وضع استعداد (Standby) يخفض مصروفه اليومي إلى 30% ويوقف الشك المالي (0% Suspicion) ويبرّد حرارة الموقع −1/يوم.',
          'التكرار المرن والتآزر الصناعي: لا يوجد حد جامد لتكرار نفس نوع المصنع، لكن كل نسخة مكررة ترفع سعر البناء (1.85× ← 3.2× ← 5.2×) وتضيف +20% تشغيل و+25% حرارة وشك. وفي المقابل، تمنحك شبكة التحويل الدوائي النشطة (Pharma) تآزرًا (+6% إلى +24% سقف غسيل و−4% إلى −16% تكلفة خامات المعامل الكيميائية)، وتمنحك مزرعة القنب النشطة (+1 إلى +2 ولاء يوميًا وتقليل خطر التمرد −50%)!',
          'تبديل السلعة: يتطلب تفريغ مخزن الموقع أولاً ويستغرق يومين تجهيز (Retooling بمصاريف 50% فقط). كما تحافظ المساحيق المكررة (الهيروين والمورفين) على نقائها دون تلف زراعي سريع.',
        ],
        bulletsEn: [
          'Agricultural Facilities (Cannabis Estate, Poppy Complex): Must be built in one of their Ideal Cities.',
          'Non-Agricultural Facilities (Pharma, Synthetic Lab, Cocaine Refinery, Fentanyl Lab): Can be built in any unlocked city, but non-ideal sites incur +45% batch input cost and steep police Heat scaling with an unshieldable residual footprint inside high-security luxury hubs (chemical labs outside Precursor ports also pay $120/drum covert haulage, halved to $60 at Cargo Lv.4+).',
          'Site Storage, Proportional Batches & Standby Relief (30% OpEx): Output lands in Site Storage and can be exported directly via Cartel Bulk Market containers! Near-full batches prorate input costs & precursors proportionally (zero waste), and full sites auto-throttle to 30% Standby OpEx with 0 Audit Suspicion and −1/day Asset Heat cooling.',
          'Flexible Duplicate Scaling & Industrial Synergies: No rigid per-type cap—each duplicate copy of the same blueprint escalates build CapEx (1.85× → 3.2× → 5.2×) and adds +20% OpEx & +25% Site Heat/Suspicion. Conversely, an active Pharma Diversion Network grants +6%–24% Safe Launder Cap & −4%–16% Chemical Lab input costs, while an active Cannabis Estate grants +1–2 daily Gang Loyalty & −50% Mutiny risk!',
          'Switching Commodities: Requires empty site storage and takes 2 days of Retooling (at 50% setup upkeep). Refined Heroin & Morphine stay chemically stable without rapid organic spoilage.',
        ],
      },
      {
        headingAr: '2. الترقيات (Tiers 1–4)، الأساليب، وعقود الإمداد',
        headingEn: '2. Tiers (1–4), Production Methods & Input Contracts',
        bodyAr:
          'ترقية المصنع من Tier 1 إلى Tier 4 تضاعف الإنتاج حتى 4.6× وتضاعف التخزين 4× والأهم ترفع نقاء المنتج حتى 1.38× (أي تبيع أعلى من سعر السوق بـ +38%!). يمكنك أيضًا تخصيص أسلوب التشغيل (بفترة انتظار 3 أيام بين كل تبديل) وعقد الخامات في أي وقت.',
        bodyEn:
          'Upgrading a facility from Tier 1 to Tier 4 multiplies output up to 4.6×, storage up to 4.0×, and boosts product Purity up to 1.38× (+38% above market selling price!). You can also tune Production Methods (3-day switch cooldown) and Input Supply Contracts.',
        callout: {
          kind: 'tip',
          titleAr: 'التجميد (Mothball) مقابل التصفية (Liquidate)',
          titleEn: 'Mothball vs. Liquidate',
          textAr:
            'إذا سخنت حرارة مصنعك أو تشبّع السوق، استخدم Mothball لإيقاف الإنتاج وخفض المصروف اليومي إلى 25% وتبريد حرارة الموقع بمعدل −3/يوم. أما Liquidate فيبيع المنشأة فورًا ويسترد 55% من إجمالي CapEx المستثمر + 50% تصفية طارئة لأي بضاعة مخزّنة بالموقع (ممنوع أثناء التشميع، كما تُقفل التعديلات والاستلام وإرسال الحراس طوال مدة التشميع).',
          textEn:
            'If Asset Heat runs hot or markets saturate, Mothball halts production, cuts OpEx to 25%, and cools Asset Heat by −3/day. Liquidate sells the site for 55% of total invested CapEx plus 50% emergency salvage on any stored goods (blocked while sealed; sealed sites also lock collection, method/contract edits, and new garrison reinforcements).',
        },
      },
      {
        headingAr: '3. حرارة الموقع (Asset Heat)، الحامية، والتمرد',
        headingEn: '3. Asset Heat, Site Garrison & Crew Mutiny',
        bodyAr:
          'لكل مصنع حرارة مستقلة (0–100) وتبرد طبيعيًا بمعدل −1.5/يوم (أو −2.1/يوم عند Front Lv.4+). حافظ دائمًا على ولاء العصابة فوق 35% لأن انخفاضه يعرّض مخزون مصانعك لتمرد عمالي (12% يوميًا لسرقة 30% من المخزون و+18 حرارة موقع).',
        bodyEn:
          'Each facility tracks its own Asset Heat (0–100), naturally cooling −1.5/day (or −2.1/day at Front Lv.4+). Keep Gang Loyalty ≥ 35%—below that, sites face a 12% daily mutiny chance stealing 30% of stored goods and spiking +18 Asset Heat.',
        callout: {
          kind: 'warning',
          titleAr: 'مداهمات المواقع عند Asset Heat ≥ 65',
          titleEn: 'Site Raids at Asset Heat ≥ 65',
          textAr:
            'عند وصول حرارة المصنع إلى 65+ يتعرض يوميًا لاحتمال مداهمة (10% Easy / 14% Medium / 19% Hard / 25% Legendary). تعتمد قوة حامية الموقع الآن على جودة رتب مقاتليك وأسلحتك المذخّرة في الترسانة (تصل نسبة الصدّ حتى 92%)! الفوز يحمي المخزون والمصنع، أما الهزيمة فتصادر المخزون وتضيف +12 حرارة عامة وتؤدي لتشميع 7 أيام أو تفكيك المصنع (35%–85%). كما يمكنك استخدام مقاتليك الأحرار لتأمين قوافل «حاويات الكارتيل (Cartel Bulk Market)» وخفض خطر الكمين حتى −75% (وتُفتح عقود الـ VIP للقب الراعي الكبير (+875 UP) أو Rank 8+!).',
          textEn:
            'At 65+ Asset Heat, sites face daily raid checks (10% Easy / 14% Medium / 19% Hard / 25% Legendary). Garrison defense now scales with real Combat Rank quality & armed Arsenal firepower (up to 92% defend odds!). Unused fighters also escort Cartel Bulk Market container convoys—slashing ambush risk up to −75% (with exclusive VIP export tenders unlocked for The Patron (+875 UP) or Rank 8+!).',
        },
      },
    ],
    liveTables: ['asset_blueprints', 'asset_tiers', 'asset_methods_contracts'],
  },
  {
    id: 'gang',
    pageNumber: 9,
    categoryAr: 'العصابة والأمن',
    categoryEn: 'Crew & Security',
    titleAr: 'العصابة الهرمية، مخزن السلاح والذخيرة، والترسانة',
    titleEn: 'Hierarchical Gang, Armory, Ammo Depot & 7-Class Arsenal',
    subtitleAr: '4 رتب قتالية، 4 رتب توزيع، توزيع الأسلحة من الأعلى للأسفل، الذخيرة وصيانة السلاح',
    subtitleEn: '4 combat ranks, 4 distribution ranks, top-down weapon priority, ammo burn, and maintenance',
    sections: [
      {
        headingAr: '1. الجناحان الهرميان (4 رتب قتالية + 4 رتب توزيع)',
        headingEn: '1. Dual 4-Rank Syndicate Structure',
        bodyAr:
          'تنقسم عصابتك إلى جناحين احترافيين بـ 4 رتب تصاعدية لكل جناح، مع سقف إجمالي يتوسع بترقية الواجهة الشرعية (للقتال: من 4 عند Lv.1 حتى 34 عند Lv.6، بزيادة +6 لكل مستوى) وأسطول الشحن (للتوزيع: من 4 حتى 34 بنفس المعدل):',
        bodyEn:
          'Your syndicate is organized into two 4-rank divisions. Total capacity scales with your Legal Front (Paramilitary cap: 4 at Lv.1 up to 34 at Lv.6, +6 per upgrade) and Logistics Fleet (Distribution cap: 4 up to 34 at the same rate):',
        bulletsAr: [
          'الجناح القتالي (Paramilitary Wing): يبدأ بجنود الشوارع (Soldiers) ثم القتلة المحترفين (Sicarios) ثم الميليشيا المسلحة (Militia) وحتى القوات الخاصة الفاسدة (SpecOps). الرتب الأعلى تملك قوة أساسية أعلى ومضاعف فعالية سلاح يصل إلى 1.95×، كما تمتص الرتب الأدنى الخسائر أولاً في الاشتباكات.',
          'شبكة التوزيع (Distribution Network): تبدأ بـ Street Mules ثم Couriers ثم Lieutenants وحتى Plaza Capos. كل رتبة أعلى تضاعف سعة الشحن وتخفض حرارة الصفقات وخطر الجمارك.',
          'عقائد الجناحين (Division Doctrines — Tier 1 إلى 4): مضاعف شامل لقوة كل الرتب (حتى 2.1× قتال و−45% خسائر/تآكل، وحتى 2.15× سعة توزيع و−22% حرارة صفقات).',
          'المتخصصون: سائق الهروب (+22% فرصة هروب وإلغاء عقوبة الوزن، $250/يوم) والمحامي الفاسد (−35% غرامات وكفالات ورشاوى، −1.5/يوم حرارة، مضاعفة تبريد Cold-Case 2×، ودعم حاسم في المحاكم، $450/يوم).',
        ],
        bulletsEn: [
          'Paramilitary Wing: Street Soldiers → Sicarios → Cartel Militia → Corrupt Special Forces. Higher ranks bring higher base power, up to 1.95× weapon synergy, and lower ranks absorb frontline casualties first.',
          'Distribution Network: Street Mules → Wholesale Couriers → Lieutenants → Plaza Capos. Higher ranks dramatically expand cargo capacity and suppress deal Heat & customs risk.',
          'Division Doctrines (Tier 1–4): Syndicate-wide multipliers up to 2.1× firepower (and −45% casualties/weapon wear) for Combat, and 2.15× cargo (−22% deal Heat) for Distribution.',
          'Key Specialists: Getaway Driver (+22% escape odds & negates cargo weight drag, $250/day) and Corrupt Lawyer (−35% bribes/bail/fines, −1.5/day Heat decay, 2× Cold-Case Wanted decay, and major Trial defense bonuses, $450/day).',
        ],
      },
      {
        headingAr: '2. مخزن السلاح (Armory) مقابل مخزن الذخيرة (Ammo Depot) والترسانة الـ 7',
        headingEn: '2. Armory vs. Ammo Depot & The 7-Class Arsenal',
        bodyAr:
          'تم فصل تخزين الأسلحة عن تخزين الذخائر بواقعية اقتصادية: مخزن السلاح (Armory) يفتح الفئات الأعلى من T1 (مسدسات 9mm) حتى T7 (قاذفات RPG-7) ويمنح خصم صيانة حتى −35%، بينما مخزن الذخيرة (Ammo Depot) أرخص بكثير في البناء والتشغيل (~25%–30% من تكلفة مخزن السلاح) ويمنح خصم تعبئة ذخيرة حتى −28%.',
        bodyEn:
          'Weapon storage and munitions storage are separated: the Armory unlocks tiers T1 (9mm Pistols) through T7 (RPG-7 Launchers) and grants up to −35% repair discounts, while the Ammo Depot costs ~25%–30% as much to build/maintain and grants up to −28% bulk ammo discounts.',
        bulletsAr: [
          'التسليح التلقائي من الأعلى للأسفل بقاعدة 1:1 (Top-Down Priority): يحمل كل مقاتل قطعة سلاح جاهزة واحدة فقط (بذخيرة كافية وحالة > 10%)، ويُطبّق نفس التسليح الحقيقي في الاشتباكات، وحماية المصانع، وتأمين قوافل الحاويات، والتهديد المباشر!',
          'الذخيرة وحالة السلاح (Ammo & Condition): أي سلاح بلا ذخيرة كافية للاشتباك أو بحالة ≤ 10% (معطّل/Jammed) يُستبعد تلقائيًا من القوة النارية الفعلية حتى تعبّئه أو تصونه.',
          'قواعد النقل الدولي (HQ Transit): المسدسات (9mm) ورشاشات (MP5/Uzi) محمولة دوليًا دائمًا. باقي الأسلحة الثقيلة تبقى في المقر المحلي أثناء السفر الخارجي (وكذلك خصم شرائها وذخيرتها في مرسيليا وخواريز) حتى تفتح Cargo Lv.4+ (حاويات الشحن البحري).',
        ],
        bulletsEn: [
          'Strict 1:1 Top-Down Auto-Assignment: Each fighter wields at most one ready weapon (sufficient ammo & Condition > 10%), prioritizing highest ranks first across Firefights, Site Garrisons, Bulk Convoy Escorts, and Direct Threats!',
          'Ammo & Weapon Condition: Unloaded guns or jammed weapons (Condition ≤ 10%) are excluded from Active Firepower until restocked or maintained.',
          'International Transit Rules: 9mm Pistols and Uzi/MP5 SMGs are portable worldwide. Shotguns, Rifles, .50 BMG Snipers, M2 HMGs, and RPG-7s stay at domestic HQ during international flights — and their abroad weapon & heavy ammo discounts require Cargo Lv.4+.',
        ],
        callout: {
          kind: 'formula',
          titleAr: 'معادلة القوة النارية لكل مقاتل مسلّح',
          titleEn: 'Armed Fighter Firepower Formula',
          textAr:
            'Fighter FP = (RankBaseFP + WeaponFP × ConditionMult × RankWeaponSynergy) × EnforcerDoctrineMult — حيث ConditionMult = 1.0 عند حالة ≥ 75% وينخفض تدريجيًا حتى 0.42، ويعطّل السلاح تمامًا عند ≤ 10%.',
          textEn:
            'Fighter FP = (RankBaseFP + WeaponFP × ConditionMult × RankWeaponSynergy) × EnforcerDoctrineMult — ConditionMult is 1.0 at ≥75% condition, drops toward 0.42 below 75%, and jams completely at ≤10%.',
        },
      },
      {
        headingAr: '3. معدات النجاة ومكافأة الولاء المرتبطة بالثروة',
        headingEn: '3. Escape Gear & Wealth-Scaled Loyalty Bonuses',
        bodyAr:
          'المخبأ السري (+15% هروب + يفتح Go Dark)، جواز السفر المزوّر (+13% هروب + كسر حظر الطيران عند Heat 80%+ + رحلة هروب دولية 1d)، ومركبة الهروب (+13% هروب + إلغاء عقوبة الوزن) ترقيات دائمة بلا مصاريف يومية. أما مكافأة الولاء (+20 ولاء) فتتناسب تكلفتها مع رواتب العصابة وصافي ثروتك، وتُقفل تلقائيًا عند 100% لمنع إهدار الكاش.',
        bodyEn:
          'Safe House (+15% escape + unlocks Go Dark), Fake Passport (+13% escape + bypasses Heat 80%+ No-Fly Alert + 1d abroad escape flight), and Escape Rig (+13% escape + negates cargo weight drag) are permanent zero-upkeep upgrades. Loyalty Bonus (+20 loyalty) scales with syndicate payroll & Net Worth and locks cleanly at 100% so you never waste funds.',
      },
    ],
    liveTables: ['combat_ranks', 'runner_ranks', 'armory_depots', 'weapon_arsenal', 'gang_roster', 'gang_tiers'],
  },
  {
    id: 'legal',
    pageNumber: 10,
    categoryAr: 'العصابة والأمن',
    categoryEn: 'Crew & Security',
    titleAr: 'المداهمات، حجز الشرطة، والمحكمة الفيدرالية',
    titleEn: 'Raids, Police Custody & FBI Federal Trial',
    subtitleAr: 'النظام القانوني المزدوج: كيف تنجو من الشرطة المحلية والـ FBI دون خسارة الإمبراطورية',
    subtitleEn: 'The dual legal system: surviving street raids, precinct custody, and federal indictments',
    sections: [
      {
        headingAr: '1. متى تبدأ المداهمات؟ (الشرطة مقابل الـ FBI)',
        headingEn: '1. Raid Triggers (Local Police vs. FBI)',
        bodyAr:
          'عند انتهاء أي يوم بحرارة Heat ≥ 55% يُجري المحرك اختبار مداهمة (احتمال أساسي: 13% عند 55–69%، و22% عند 70–84%، و36% عند 85%+، مضروبًا في معامل الصعوبة بحد أقصى 65%). إذا كانت الحرارة أقل من 76% تكون مداهمة شرطة محلية، وعند 76%+ تكون مداهمة FBI فيدرالية.',
        bodyEn:
          'Ending a day at Heat ≥ 55% rolls a raid check (base probability: 13% at 55–69%, 22% at 70–84%, 36% at 85%+, scaled by difficulty up to 65% cap). Below 76% Heat triggers Local Police; 76%+ triggers an FBI Federal Raid.',
      },
      {
        headingAr: '2. خيارات المداهمة الأربعة (Raid Encounter)',
        headingEn: '2. The Four Raid Survival Options',
        bodyAr:
          'كل مداهمة تمنحك 4 قرارات تكتيكية واضحة الاحتمالات والتكلفة قبل الضغط:',
        bodyEn:
          'Every raid presents four tactical options with transparent odds and costs:',
        bulletsAr: [
          '1) الهروب التكتيكي الديناميكي (Escape — محصور 8%–92%): أساس 40% (شرطة) أو 22% (FBI) + سائق (+22%) + مخبأ (+15%) + جواز (+13%) + مركبة (+13%) + الموزّعون (+8%) + بونص Easy (+8%) أو خصم Hard/Legendary، ويتأثر بالحرارة ووزن الشحنة وشراسة شرطة المدينة! النجاح يحفظ البنك والأوفشور ويخفض الحرارة −30%، وتنخفض خسارة الكاش القذر من 45% إلى 25% مع السائق ومركبة الهروب (ودون تليپورت مجاني من الخارج إلا بجواز مزوّر في رحلة يوم 1).',
          '2) الاشتباك المسلح (Firefight — 0% إذا كنت بلا مقاتلين، و8%–96% للمسلّحين): يتصاعد تدريجيًا حتى 70% عند التكافؤ و96% عند التفوق الناري! الفوز يحفظ بضاعتك 100% ويكسر وضع الاختفاء Go Dark (وبلا خسائر أرواح عند التفوق الكاسح 2× مع عقيدة T3+)، ويرفع حرارة الشرطة +18% فقط (بحد أقصى 82%)، بينما الفوز ضد الـ FBI يرفعها إلى 88–100% مع أرضية مؤقتة تزول خلال 2–3 أيام.',
          '3) كبش الفداء المتناسب + التسوية (Proportional Fall Guy): مضمون 100% بشرط تقديم رتبة تتناسب مع خطورة المداهمة (الشرطة تقبل فردًا من الرتب الدنيا، بينما الـ FBI يتطلب رتبة قيادية مثل Sicario/Courier أو Lieutenant/Militia أو Capo/SpecOps مع تسوية مالية متناسبة). يخفض الحرارة −35% مقابل التضحية بالكوادر والولاء.',
          '4) الرشوة الطارئة (Emergency Bribe): نسبة قبولها 88% لدى الشرطة و60% لدى الـ FBI. القبول يخفض الحرارة −40% ويغلق الملف؛ الرفض يصادر مبلغ الرشوة ويحيلك فورًا للحجز أو المحكمة!',
        ],
        bulletsEn: [
          '1) Dynamic Tactical Escape (8%–92%): Base 40% (Police) / 22% (FBI) + Driver (+22%) + Safe House (+15%) + Passport (+13%) + Rig (+13%) + Runners (+8%) + Easy (+8%) or Hard/Legendary penalty, modified dynamically by Heat, cargo weight, and city police density! Success cools −30% Heat and trims Dirty Cash loss from 45% down to 25% with Driver + Escape Rig (abroad escapes stay in-city unless flying 1d home via Fake Passport).',
          '2) Armed Firefight (0% unarmed; 8%–96% with fighters): Scales smoothly to 70% at parity and up to 96% when outgunning the squad! Decisive victories minimize/eliminate casualties and break Go Dark cover; Police wins add +18% Heat (capped at 82%), while FBI wins raise Heat to 88–100% with a temporary 2–3d Aftermath floor.',
          '3) Proportional Fall Guy + Settlement: 100% guaranteed when sacrificing rank(s) proportional to agency severity (Police accept frontline ranks, while FBI federal raids require higher syndicate ranks such as Sicarios/Couriers, Militia/Lieutenants, or SpecOps/Capos plus scaled settlement funds). Cuts Heat −35% at the cost of personnel and Loyalty.',
          '4) Emergency Bribe: 88% acceptance (Police) / 60% (FBI). Success cuts Heat −40%; rejection forfeits the bribe cash and sends you straight to Custody/Trial!',
        ],
      },
      {
        headingAr: '3. حجز الشرطة المحلية (غير قاتل أبدًا)',
        headingEn: '3. Police Precinct Custody (Non-Lethal)',
        bodyAr:
          'إذا فشلت في الهروب أو الاشتباك أو الرشوة أمام الشرطة، تُصادر بضاعة الجيب و35% من الكاش القذر وتدخل حجز القسم (لا يسبب Game Over أبدًا). خياراتك:',
        bodyEn:
          'Failing against Local Police seizes pocket cargo and 35% of Dirty Cash and places you in Precinct Custody (never causes Game Over):',
        bulletsAr: [
          'كفالة فورية (Post Bail): تخرج في نفس اليوم وتنخفض الحرارة −30%.',
          'طعن بالبراءة (Motion for Acquittal): فرصة 12%–88% (تزيد +24% مع المحامي و+22% إذا لم تُضبط ببضاعة). الفوز يطلقك فورًا بلا غرامة؛ الخسارة = 3 أيام حجز + غرامة تصل إلى $2,500.',
          'حبس قصير 3 أيام (Short Detention): مضمون النجاة، تخرج في البرونكس بعد 3 أيام بحرارة 18% وحساباتك البنكية والأوفشور ودينك سليمة تمامًا.',
        ],
        bulletsEn: [
          'Post Bail: Walk out the same day with −30% Heat.',
          'Motion for Acquittal: 12%–88% odds (+24% Lawyer, +22% if caught with $0 cargo). Win = immediate free release; fail = 3-day detention + up to $2,500 fine.',
          '3-Day Short Detention: Guaranteed survival. Released in The Bronx 3 days later at 18% Heat with Bank, Offshore, and Debt untouched.',
        ],
      },
      {
        headingAr: '4. المحكمة الفيدرالية (FBI Federal Trial)',
        headingEn: '4. FBI Federal Trial (High-Stakes)',
        bodyAr:
          'القبض الفيدرالي يصادر بضاعة الجيب و100% من الكاش القذر ويبني ملف ادعاء (Case Strength 12–95) يعتمد على الحرارة والشك وقيمة المضبوطات مقابل مستوى واجهتك ومحاميك. خياراتك:',
        bodyEn:
          'Federal arrest seizes pocket cargo and 100% of Dirty Cash and builds a Prosecution Case (12–95) driven by Heat, Suspicion, and seized value vs. your Front level and Lawyer:',
        bulletsAr: [
          'الدفاع القانوني الكامل (Full Legal Defense): فرصته = 100 − CaseStrength (+12 مع المحامي، محصور 10%–86%). الفوز = براءة كاملة مقابل أتعاب المحاماة (وأي عجز عن دفعها يُرحّل عليك كدين) وحساباتك سليمة. الخسارة = تجميد ومصادرة الكاش والجاري والشهادات والسندات المحلية بالكامل (الأوفشور وحده هو المحصّن 100% — تنجو بعد 10 أيام سجن فقط إذا كان لديك $10,000+ في الأوفشور، وإلا Game Over!).',
          'صفقة الإقرار بالذنب (Plea Deal): نجاة مضمونة 100% بشرط امتلاك كامل الغرامة الفيدرالية في الكاش/الجاري (تُقفل إذا عجز رصيدك عن دفعها)، وتقضي 5 أيام سجن وتخرج بحساب الأوفشور سليمًا بالكامل.',
          'صفقة الوشاية (Flip / Informant): متاحة دائمًا حتى لو كان رصيدك $0! تختار منافسًا من مجلس العرّاب لتسليمه للـ FBI؛ تخرج خلال يومين بربع الغرامة فقط (وأي عجز يُرحّل للدين) وتخسّر المنافس 28% من ثروته، لكن علاقتك به تصبح −100 وتغضب باقي المجلس (−20) وينهار ولاء عصابتك (−35) وتُوسم كوشّاي 15 يومًا.',
        ],
        bulletsEn: [
          'Full Legal Defense: Odds = 100 − CaseStrength (+12 with Lawyer, clamped 10%–86%). Win = full acquittal for legal fee (any unpaid shortfall is added to Debt) with all bank accounts intact. Loss = total domestic freeze seizing Cash, Checking, CDs & Bonds (ONLY Offshore is FBI-proof — survive after 10 days ONLY if Offshore ≥ $10,000; otherwise Game Over!).',
          'Plea Deal: 100% guaranteed survival when you can cover the full federal settlement fine in Cash/Checking (locked if funds are short), serving 5 days while keeping Offshore completely safe.',
          'Flip / Informant Deal: Always available even at $0 cash! Hand a Council Rival to the FBI — out in 2 days at 25% of the plea fine (unpaid shortfall added to Debt), slashing the target rival’s Net Worth by 28%, setting their relation to −100, angering all rivals (−20), tanking Gang Loyalty (−35), and marking you Snitch for 15 days.',
        ],
      },
    ],
  },
  {
    id: 'law_enforcement',
    pageNumber: 11,
    categoryAr: 'القانون والملاحقة',
    categoryEn: 'Law Enforcement',
    titleAr: 'قسم الجهات القانونية، المطلوبية (0★–5★)، والابتزاز',
    titleEn: 'Law Enforcement Hub, Escalating Wanted (0★–5★) & Blackmail',
    subtitleAr: 'المنحنى التصاعدي للمطلوبية (0–2,500 WP)، بوابة الهوية (Ghost)، الجهات الأربع، ملفات Kompromat والتهديد المباشر',
    subtitleEn: 'Escalating 0–2,500 WP curve, Identification Gate, 4 Law Agencies, Kompromat Blackmail & Direct Threats',
    sections: [
      {
        headingAr: '1. المنحنى التصاعدي للمطلوبية وبوابة الهوية (Identification Gate)',
        headingEn: '1. Escalating Wanted Curve & Identification Gate',
        bodyAr:
          'المطلوبية المؤسسية (Wanted Level) منفصلة تمامًا عن حرارة الشارع اللحظية (Heat). بينما يبرد الـ Heat يوميًا حتى 0%، يظل سجلّك الجنائي (0–2,500 WP) محفوظًا لدى الجهات الأربع بتدرّج تصاعدي غير منتظم يجعل النجوم العليا تتطلب عمليات أثقل فعليًا:',
        bodyEn:
          'Institutional Wanted Level is completely separate from short-term street Heat. While Heat cools to 0% when calm, your criminal dossier (0–2,500 WP) escalates along a non-linear curve where higher stars demand far heavier offenses:',
        bulletsAr: [
          'بوابة الشبح (Ghost Cap — 299 WP): ما دمتَ لم تُقبَض عليك فعليًا (انتصار في الاشتباك أو هروب ناجح)، تبقى هويتك غير موثّقة ويبقى ملفك محصورًا عند نجمة واحدة (1★ / 299 WP حد أقصى) مهما تراكمت الشبهات.',
          'التعرّف الرسمي (Identified): لحظة القبض الفعلي أو الإدانة تفتح ملفك على 2★–5★، وترفع حساسية الـ Heat (+12% لكل نجمة) وتدقيق الجمارك، وعند 3★+ تُدرَج على قائمة منع الطيران الدولي (No-Fly Watchlist) ما لم تمتلك جواز سفر مزوّرًا أو رشوة جمارك.',
          'التبريد الطبيعي للملف (Cold-Case Decay): بعد 7 أيام متتالية من الهدوء (Heat ≤ 20%) تبدأ القضايا بالتجميد تلقائيًا (−6 WP/يوم، وتتضاعف إلى −12 WP/يوم مع المحامي الفاسد).',
        ],
        bulletsEn: [
          'Unidentified Ghost Cap (299 WP): As long as you are never actually arrested (escaping or winning firefights), your dossier cannot exceed 1★ (299 WP).',
          'Official Identification: Your first actual arrest unlocks 2★–5★, amplifying tactical Heat gain (+12% per star) and border scrutiny. At 3★+, the Airport No-Fly Watchlist blocks cross-border flights unless bypassed with a Fake Passport or border bribe.',
          'Cold-Case Decay: After 7 consecutive calm days (Heat ≤ 20%), institutional pressure begins eroding automatically (−6 WP/day, doubled to −12 WP/day with a Corrupt Lawyer).',
        ],
      },
      {
        headingAr: '2. خزنة الابتزاز (Kompromat)، الاختراق المؤسسي، والتهديد المباشر',
        headingEn: '2. Kompromat Blackmail, Institutional Moles & Direct Threats',
        bodyAr:
          'داخل تبويب «القانون (Law)» يمكنك مهاجمة المنظومة القانونية نفسها عبر مسارين استراتيجيين ومجموعة من 3 أدوات نفوذ (Law Perks):',
        bodyEn:
          'Inside the dedicated Law tab, you can counter-attack the legal apparatus through two distinct operational paths supported by 3 Law Enforcement Perks:',
        bulletsAr: [
          'جمع ملفات الضغط (Gather Kompromat): استثمر لجمع ملفات فضائح (Tier 1–3) ضد أي من الجهات الأربع (الشرطة المحلية، الجمارك/DEA، الـ FBI، أو الإنتربول).',
          'الابتزاز وشبكة الجواسيس الحية (Mole Network 2.0): استخدم الملف إما لـ «شطب فوري» (−160 إلى −420 WP و−16% Heat مع قاعدة الاختصاص)، أو «اختراق مسؤول لمدة 18 يومًا (Mole)» بهوية حية وعداد إنقاذات حقيقية وإشعارات فورية كلما أنقذك من مداهمة أو تفتيش، بالإضافة إلى «أمر ميداني نشط» لكل جهة (تجميد دوريات الشرطة، فتح بوابة الجمارك -35%، إتلاف أدلة الـ FBI، أو مسح Route Heat) مقابل ارتفاع عداد الانكشاف (Exposure) الذي يتطلب «تغطية أثر» أو «حرق القناة بأمان» قبل تدخل الشؤون الداخلية!',
          'التهديد المباشر (Direct Threat): يستند إلى قوتك القتالية الحقيقية (1:1) وسمعتك على مسار الرهبة (Infamy) — نجاحه ضد الشرطة المحلية يمنحك حصانة يومين ضد مداهمات الشرطة المحلية فقط (لا يوقف الـ FBI!)، بينما يحمل ارتدادًا عنيفًا (+28% Heat و+180 WP) ضد الـ FBI والإنتربول (مغلق أثناء Go Dark).',
        ],
        bulletsEn: [
          'Gather Kompromat: Invest funds to uncover Tier 1–3 scandal files against Local PD, Customs & DEA, FBI, or Interpol.',
          'Blackmail & Living Mole Network 2.0: Spend a file either to Expunge (−160 to −420 WP & −16% Heat, jurisdiction-scaled), or recruit an 18-day Institutional Mole with a live codename, mathematically verified Intercept Saves feed, and a signature Active Favor per agency (Freeze Local PD patrols, DEA -35% Customs Gate, FBI Evidence Shred, or Interpol Route Heat Scrub) balanced by an Internal Affairs Exposure meter (Cover Tracks or Cut Loose before they burn!).',
          'Direct Threats: Powered by real 1:1 syndicate firepower and Infamy standing — intimidating Local PD grants 2d Local Police raid immunity ONLY (never blocks Federal FBI raids!), while threats against FBI/Interpol risk severe backlash (+28% Heat & +180 WP; locked while Laying Low).',
        ],
      },
    ],
    liveTables: ['wanted_escalation'],
  },
  {
    id: 'council',
    pageNumber: 12,
    categoryAr: 'السياسة والمنافسون',
    categoryEn: 'Politics & Rivals',
    titleAr: 'عالم المافيا، السمعة الثنائية، ومجلس العرّاب',
    titleEn: 'Mafia Hub, Bipolar Reputation & Godfather Council',
    subtitleAr: 'شريط السمعة (Infamous ◄► Untouchable)، العائلات السبع، الغسيل والدبلوماسية، ومجلس العرّاب المدمج',
    subtitleEn: 'Underworld Reputation (Infamous ◄► Untouchable), 7 Families diplomacy, washing, and the integrated Godfather Council',
    sections: [
      {
        headingAr: '1. شخصيات المجلس السبع (The 7 Cartel Rivals)',
        headingEn: '1. The 7 Council Archetypes',
        bodyAr:
          'يتحرك المنافسون السبعة يوميًا عبر المدن ويضغطون على تشبّع الأسواق (إغراقًا أو سحبًا) وتنمو ثرواتهم بمرور الأيام:',
        bodyEn:
          'Seven distinct AI rivals roam the global map every day, shifting city saturation through bulk dumps/buyouts and compounding their own fortunes:',
        bulletsAr: [
          'فيتو كاستيلّانو — «قيصر الأرصفة» (Vito Castellano): بارون حاويات الميناء المحلي؛ مضارب ضخم يضغط تشبّع الأسواق بأسرع معدل نمو.',
          'نقولا ديميتروف — «شبح صوفيا» (Nikolai Dimitrov): صراف ظل حذر يدير خطوط قنب الشفشاون السرية.',
          'فاليريا فورونوفا — «الأرملة البيضاء» (Valeria Voronova): سيدة معامل البراتفا في براغ للمنشطات والمهلوسات الفائقة.',
          'أوكتافيو ميندوزا — «إل باترون» (Octavio Mendoza): بارون كارتيل ميديلين وسيد خطوط الكوكايين السريعة إلى ميامي.',
          'الدون سالفاتوري موريلّي — «العجوز» (Don Salvatore Morelli): بطريرك اللجنة الصقلية في مانهاتن والعرّاب الابتدائي (نفوذ 35).',
          'إيميليو فاسكيز — «القبر المفتوح» (Emilio Vasquez): سمسار معلومات غادر في البرونكس يسرّب بلاغات ضد المتصدرين فوق $100K (+6% Heat)!',
          'كوميكو كوروغاوا — «الأفعى القرمزية» (Kumiko Kurogawa): مموّلة ثالوث هونج كونج وسيدة الأفيونيات الثقيلة في آسيا.',
          'العصابات الصاعدة المتجددة (14 عصابة): كل جولة جديدة تسحب عشوائيًا (بحسب seed الجولة) 3 عصابات صاعدة مختلفة من أصل 14 عصابة مافيا وكارتيل وياكوزا وكامورا وترياد وبراتفا.',
        ],
        bulletsEn: [
          'Vito Castellano ("The Dockmaster"): Ironfisted Local Docks container baron shifting saturation twice as hard with top wealth growth.',
          'Nikolai Dimitrov ("Ghost of Sofia"): Stealthy shadow financier managing silent Chefchaouen–Bronx hashish corridors.',
          'Valeria Voronova ("The White Widow"): Bratva master chemist ruling Prague’s apex synthetics & hallucinogens.',
          'Octavio Mendoza ("El Patrón"): Medellin cartel lord running rapid cocaine corridors into Miami.',
          'Don Salvatore Morelli ("Il Vecchio"): Patriarch of Manhattan’s Old Sicilian Commission and starting Godfather (Influence 35).',
          'Emilio Vasquez ("El Soplón"): Treacherous Bronx intel broker who tips off police once your Net Worth exceeds $100K (+6% Heat)!',
          'Kumiko Kurogawa ("Crimson Viper"): Hong Kong Triad financier ruling Asian heavy opiates and high-risk credit.',
          'Dynamic Rising Crews (14-Crew Noir Roster): Every New Game draws a seeded random trio from 14 global Camorra, Cartel, Yakuza, Triad, Balkan, Corsican & Bratva crews.',
        ],
      },
      {
        headingAr: '2. الانتخابات الشهرية (كل 30 يومًا) واللوبي السياسي (Lobbying)',
        headingEn: '2. Monthly (30-Day) Elections & Political Lobbying',
        bodyAr:
          'تُعقد انتخابات مجلس العرّاب شهريًا كل 30 يومًا (اليوم 30، 60، 90... مع نافذة تصويت 10 ثوانٍ). لكل لاعب وبوت صوت واحد؛ تصوّت البوتات عضويًا بناءً على معادلة القوة (جذر صافي الثروة + مستوى الواجهة/النفوذ) ومستوى علاقتها بك. التصويت لمنافس معين يرفع علاقته بك +25.',
        bodyEn:
          'Godfather Elections occur monthly every 30 days (Day 30, 60, 90... with a 10s voting window). Every human and bot casts 1 vote; bots vote organically based on wealth, Front/Influence score, and relation with you. Voting for a rival boosts their relation by +25.',
        bulletsAr: [
          'تخريب قوافل المنافسين (Supply Sabotage): بتكلفة 8% من ثروة المنافس (بين $6,000 و$25,000) يمكنك تعطيل خطوط إمداده لمدة 4 أيام كاملة، مما يشعل عطش السوق (Thirst) في مدينته فورًا ويلغي عروض الجملة الخاصة به ويمنحك نقاط سمعة (RP)!',
          'التصويت التلقائي الآمن للغياب (Auto-Vote — AFK-Safe): من شريط مجلس العرّاب يمكنك اختيار «يدوي (مهلة 10ث)» أو «تلقائي: لنفسي» أو «تلقائي: عشوائي» لضمان عدم ضياع صوتك في الجولات السريعة أو الأونلاين.',
          'عزل علاقات الأونلاين (Per-Player Relations): في الغرف الجماعية يحتفظ كل لاعب بعلاقته الخاصة مع كل منافس بشكل مستقل، فلا يؤدي تخريب أو شراء صوت لاعب آخر إلى تشويه علاقاتك الشخصية.',
          'الدونات كصنّاع سوق أحياء (Living Market Makers & Rising Crews): يعمل الدونات السبعة كصنّاع سوق حقيقيين يحرّكون العرض والطلب والعطش بمصانع فعلية، ويخضعون لقواعد المكسب والخسارة (خسائر تداول في الأسواق المتشبّعة، ضربات DEA، نزيف تشغيل عند تعطيل القوافل أو فقدان المنشآت، وتباطؤ نمو طبيعي بسقف $250M). ومع نمو حصتك السوقية وتفوقك الناري، يمكنك مزاحمتهم والسيطرة على السوق بنفسك! أما العصابات الصاعدة فلا تترقى تلقائيًا؛ بل يجب أن تحقق الشروط الأربعة ($250K ثروة، 150 FP، منشأة نشطة، و15 يوم صمود) وتفوز بتصويت أغلبية صارمة (>50%) مع حصانة 14 يومًا.',
          'الرعاية والانقلاب المنطقي (Patronage & Calculated Betrayal): يمكنك رعاية عصابة صاعدة مقابل $35,000 لتحصل على إتاوة يومية (5% / 12% / 22%) ودعم في المجلس، لكن الجشع في الإتاوة أو اقتراب قوتها من قوتك يرفع طموحها ويخفض ولاءها — مع تحذير مسبق في مركز التنبيهات قبل انقلابها عليك!',
          'حروب الكارتيلات — نمط الناجي الأخير (Cartel War Mode): فعّله من شريط الأعلى لفتح الغارات المسلحة: «نهب سريع (Smash & Grab)» لسرقة البضاعة المخزّنة، و«نهب وحرق (Loot & Burn)» لنهب المخزون ثم تدمير المصنع (بميزة +35% لقاذفة RPG-7) وكسر العرض العالمي! يتصرف الدونات بعقلانية (ثأر وحرب مفتوحة للأقوياء، حرب غير متماثلة للمتوسطين، أو تراجع وتنازل للضعفاء)، وخرق حصانة 14 يومًا للوافد الجديد يفرض عقوبة −350 رهبة وعقوبة مجلس 15 يومًا، بينما الثأر المشروع (Casus Belli) يمنحك +65 شرفًا! يمكنك تصفية أي عائلة عبر الإفلاس، الاستسلام، أو الضربة القاضية للمقر (مع معاينة حية لنسبة النجاح Win Odds % وقوتك النارية مقابل حراسة المقر وتوثيق النتيجة في السجل الأسود).',
          'توسعة مجلس العرّاب (Godfather Council 2.0): يمتلك العرّاب مراسيم سوق وسياسة نوعية (بحد أقصى مرسومان نشطان معًا): حظر السوق (Embargo: −55% معروض، +22% سعر)، تثبيت سعر الفئة (+15% في الفاخرة والمواني)، توجيه حصص السلائف (−25% براميل و−15% خامات معامل)، فتح ممر جمركي (−30% خطر جمارك و−20% رشوة)، وفي نمط الحروب: هدنة المجلس العليا (Pax Mafiosa — وقف الحروب 10 أيام وخرقها يخصم −300 رهبة) وعقوبة المجلس (رفع الحماية ومنح Casus Belli 10 أيام). لكن انتبه لمؤشر «شرعية العرّاب (Legitimacy)»: المراسيم الاستبدادية تخفض الشرعية، وهبوطها إلى 20% مع عداء 4 دونات يفجّر انقلابًا بانتخابات طارئة فورية!',
        ],
        bulletsEn: [
          'Rival Supply Sabotage: For 8% of a rival’s Net Worth ($6,000–$25,000), disrupt their convoys for 4 days — sparking immediate Drought Thirst in their city, clearing their wholesale listings, and earning Reputation (RP)!',
          'AFK-Safe Auto-Vote: Configure Manual (10s window), Auto: Myself, or Auto: Random in the Council bar so you never miss an election ballot in fast solo runs or online rooms.',
          'Isolated Online Relations: In multiplayer rooms, each player tracks independent personal relations with all 7 AI rivals.',
          'Living Market Maker Dons & Rising Street Crews: The 7 Commission Dons act as active Market Makers driving city stock, saturation, and thirst with real facilities—while facing real gains and losses (oversaturated trade losses, DEA/customs busts, daily upkeep burn when disrupted or stripped of sites, and tapered late-game growth capped at $250M) so you can rise and take over as a Market Maker yourself! Rising Crews never auto-promote—they must meet all 4 Don thresholds ($250K NW, 150 FP, 1+ site, 15d) and win a strict >50% Commission vote (earning 14d Blood Law grace).',
          'Patronage & Calculated Betrayal: Sponsor a Rising Crew ($35,000) for daily tribute (5% / 12% / 22%) and Council backing—but greedy tribute or a surging vassal approaching your strength raises Ambition and erodes Loyalty, triggering an Operational Alert before a logical betrayal!',
          'Cartel War — Last Don Standing Mode: Select Cartel War in the Top Bar to unlock kinetic operations: Smash & Grab (loot stored stock) and Loot & Burn (loot stock then demolish/burn the facility with a +35% RPG-7 bonus, breaking global supply!). Dons react rationally (Vendetta if strong, Asymmetric police leaks if mid, Concede & Retreat if outmatched). Breaking a newcomer’s 14-day Grace Period inflicts −350 Infamy and a 15-day Commission Sanction, while retaliating with valid Casus Belli earns +65 Honor! Eliminate every Don via Bankruptcy, Capitulation, or Final Stronghold Hit (complete with live Win Odds % & Guard FP preview plus full Ledger combat telemetry) to win as Supreme Don.',
          'Godfather Council 2.0 (Expanded Decrees & Coups): Seated Godfathers can run up to 2 concurrent strategic decrees—Market Embargo (−55% stock, +22% price), Cartel Price Floor (+15% in Luxury/Hubs), Precursor Quota Redirect (−25% drum cost & −15% chem lab inputs), Syndicate Customs Corridor (−30% risk & −20% bribe), plus Cartel War decrees Pax Mafiosa (10d ceasefire; breaking costs −300 Infamy) and Commission Sanction (strips protection & grants 10d Casus Belli). Watch Council Legitimacy: tyrannical decrees erode it, and dropping to ≤20% with 4 hostile Dons triggers an Emergency Coup Snap Election!',
        ],
        callout: {
          kind: 'formula',
          titleAr: 'معادلة شراء الأصوات المعدّلة بالسمعة (Lobby Cost)',
          titleEn: 'Reputation-Adjusted Lobbying Formula',
          textAr:
            'تكلفة اللوبي = max($2,000، max($3,000، 12% × ثروة المنافس) × معامل السمعة [خصم حتى −18% للرتب العليا أو +50% للوشّاي]). ترفع العلاقة +30 وتضمن صوته في الانتخابات القادمة (وأي منافس علاقته ≥ 45 يصوّت لك تلقائيًا في الفردي!).',
          textEn:
            'Lobby Cost = max($2,000, max($3,000, 12% × Rival Net Worth) × ReputationMult [up to −18% Rank discount or +50% Snitch penalty]). Grants +30 relation and locks their next vote (in Solo, relation ≥ 45 votes for you automatically!).',
        },
      },
      {
        headingAr: '3. سلم السمعة الثنائي وغسيل السمعة ودبلوماسية العائلات',
        headingEn: '3. Bipolar Reputation, Washing & Family Diplomacy',
        bodyAr:
          'داخل قسم «المافيا» يبدأ شريط السمعة عند الحياد (0) ويمتد بين القطب الأحمر The Infamous (−1,500 UP) والقطب الأخضر The Untouchable (+1,500 UP). يمكنك توجيه سمعتك عبر «توزيعات غسيل السمعة» (+140 نحو الشرف) أو «استعراض قوة دموي» (−150 نحو الرهبة)، والتعامل مباشرةً مع العائلات السبع بالهدايا (+18 علاقة) أو الخاوة القسرية (كاش قذر + رهبة). كما يضاعف لقب فوق الشبهات (The Untouchable) وزنك في انتخابات مجلس العرّاب المدمج (×1.30) وعقود VIP، بينما يمنح The Infamous خصم −16% على تجنيد المقاتلين و+38% قوة تهديد.',
        bodyEn:
          'Inside the unified Mafia Hub, Underworld Reputation spans from The Infamous (−1,500 UP) through Neutral (0) to The Untouchable (+1,500 UP). Steer your standing via Underworld Tribute (+140 Honor) or Blood Statement (−150 Infamy), and interact directly with the 7 Families via Goodwill Gifts (+18 relation) or Extortion (cash & Infamous dread). The Untouchable boosts integrated Council election clout (1.30×) and unlocks VIP Bulk bonuses, while The Infamous grants −16% combat hire discounts and +38% Direct Threat power.',
      },
      {
        headingAr: '4. امتيازات العرّاب والمراسيم الأربعة داخل قسم المافيا (Cooldown: 3 أيام)',
        headingEn: '4. Integrated Godfather Perks & Decrees (3-Day Cooldown)',
        bodyAr:
          'فوزك بكرسي العرّاب يمنحك تبريد حرارة إضافيًا (−1.2%/يوم) ويفتح لك إصدار أحد المراسيم الأربعة (بفترة انتظار 3 أيام بين كل مرسوم):',
        bodyEn:
          'Holding the Godfather seat grants an extra −1.2%/day Heat decay and unlocks four executive decrees (3-day shared cooldown):',
        bulletsAr: [
          'إتاوة السوق (Market Tax — مجاني): تفرض إتاوة لمدة 5 أيام تدرّ عليك كاش قذر يومي (0.8% من مجموع ثروات المنافسين بحد أقصى $25,000/يوم)، وتغضب كل المنافسين −15.',
          'رشوة قسم الشرطة (Bribe Precinct — $8,000): تخفض حرارتك فورًا بمقدار −25%.',
          'بلاغ FBI ضد منافس (FBI Tip-Off — $10,000): تضرب منافسًا محددًا وتخسّره 18% من ثروته وتلغي رشاواه (علاقته تصبح −100).',
          'الأحكام العرفية (Martial Law — مجاني • Cooldown 7 أيام): تؤجّل الانتخابات القادمة +5 أيام إضافية، مقابل +20% Heat وغضب كل المنافسين −25.',
        ],
        bulletsEn: [
          'Market Tax (Free): Collects 5 days of daily Dirty Cash tribute (0.8% of combined rival wealth, max $25,000/day), lowering all rival relations by −15.',
          'Bribe Precinct ($8,000): Drops your Heat by −25% immediately.',
          'FBI Tip-Off ($10,000): Strikes a chosen rival, wiping 18% of their Net Worth and dropping their relation to −100.',
          'Martial Law (Free • 7d Cooldown): Delays the next election by +5 days at the cost of +20% Heat and −25 relation with all rivals.',
        ],
      },
    ],
    liveTables: ['underworld_5x5'],
  },
  {
    id: 'multiplayer',
    pageNumber: 13,
    categoryAr: 'الأونلاين والإستراتيجية',
    categoryEn: 'Online & Strategy',
    titleAr: 'اللعب الجماعي (Online) وخطة الفوز للمحترفين',
    titleEn: 'Online Multiplayer & Pro Strategy Playbook',
    subtitleAr: 'قواعد الغرف المتزامنة WeGo، الشات، الانتخابات المشتركة، وخارطة الطريق من $0 للملايين',
    subtitleEn: 'Simultaneous WeGo rules, shared elections, chat, and the zero-to-millions blueprint',
    sections: [
      {
        headingAr: '1. نظام الغرف المتزامنة (Simultaneous WeGo)',
        headingEn: '1. Simultaneous WeGo Online Rooms',
        bodyAr:
          'في الوضع الجماعي يتنافس اللاعبون داخل اقتصاد حي واحد بتشبّع سوق مشترك ومجلس عرّاب مشترك:',
        bodyEn:
          'In Online Multiplayer, players compete inside one shared living economy with shared market saturation and a unified Godfather Council:',
        bulletsAr: [
          'الاسم المستعار والصعوبة: إدخال Nickname إجباري عند الإنشاء أو الانضمام. يختار الهوست مدة الجولة ومستوى الصعوبة (Easy–Legendary) وتُطبّق نفس القواعد والأرصدة على جميع المنضمين.',
          'إنهاء الدور، السفر المتزامن والاحتجاز: ينتقل الدور فور جاهزية جميع اللاعبين النشطين (ويُخصم سعر التذكرة مقدمًا، ثم تُحسب الرحلات متعددة الأيام وأيام السجن يومًا بيوم بالتوازي ليبقى الجميع على نفس اليوم). اللاعبون الذين أنهوا جولتهم لا يعطّلون الغرفة، ويمكنك تفعيل Auto-Ready بعدّاد أيام محدد (0 = ∞).',
          'الانتخابات المشتركة، عزل العلاقات ومغناطيس المهربين: يمكن للاعبين التصويت لأنفسهم أو لبعضهم أو للبوتات مع علاقات بوتات معزولة لكل لاعب وخيار Auto-Vote. إذا تنافس لاعبان على رشوة نفس البوت ينحاز للأكثر ثروة، ويمكن تخطي المنقطعين عبر Force Tally. كما يعمل مغناطيس المهربين بمعامل متعادل (1.0×) وتصل تنبيهاته لكل لاعبي الغرفة.',
          'شات الغرفة، الأمان والحفظ الدائم: شات مباشر (آخر 50 رسالة) مع تنبيه صوتي، مهلة إعادة اتصال 5 دقائق مع توكن مصادقة آمن لكل لاعب، وحفظ دائم للغرف على Neon PostgreSQL. كما تدعم الغرف وضع Sandbox (Open Lab أو Host GM) وتعمل بسلاسة كاملة على الهاتف عبر شريط التنقل السفلي والـ Pager Sheet.',
        ],
        bulletsEn: [
          'Mandatory Nickname & Room Difficulty: A nickname is required to create or join. The Host chooses Duration and Difficulty (Easy–Legendary), applied identically to every player.',
          'Turn Sync, Transit & Custody: Turns advance once all active players mark Ready or queue Travel (multi-day flights charge upfront and progress 1 day per room turn, and prison/custody sentences tick day-by-day so everyone stays locked on the same Room Day). Finished players never block turns, and Auto-Ready supports custom day counts (0 = ∞).',
          'Shared Elections, Isolated Relations & Neutral Magnet: Humans can vote for themselves, each other, or bots with per-player isolated rival relations and AFK-safe Auto-Vote. Competing lobbies favor the wealthier briber, and disconnected voters can be skipped via Force Tally. The Arbitrage Magnet runs at a neutral 1.0× multiplier with room-wide alerts.',
          'Room Chat, Security & Persistence: Live chat (50-message buffer) with audio ping, 5-minute reconnect grace with per-player authToken security, and Neon PostgreSQL room persistence. Rooms also support Online Sandbox (Open Lab or Host GM) and a dedicated Phone-First Bottom Dock & Pager Sheet.',
        ],
      },
      {
        headingAr: '2. خارطة الطريق للمحترفين (من البرونكس إلى الملايين)',
        headingEn: '2. Pro Strategy Playbook (Bronx to Millions)',
        bodyAr:
          'أفضل مسار متوازن لتعظيم صافي الثروة والبقاء حيًا حتى على Hard وLegendary:',
        bodyEn:
          'The optimal progression blueprint to compound Net Worth safely even on Hard and Legendary:',
        bulletsAr: [
          'المرحلة الأولى (أيام 1–10 — التأسيس): اشترِ من البرونكس وبِع في مانهاتن والميناء المحلي، سدد الدين مبكرًا، ولا تسافر دوليًا إلا ومعك تذكرة الذهاب + رأس مال بضاعة + هامش طوارئ. استغل الشفشاون (Hashish/Weed) ثم ميديلين (Cocaine) وميامي.',
          'المرحلة الثانية (أيام 10–30 — التوسّع والحماية): رقِّ Cargo إلى Lv.2–3 وFront إلى Lv.2–3، وظّف سائق الهروب والمحامي الفاسد أولاً، وافتح أول مصنع (Cannabis Estate في الشفشاون أو Pharma في مانهاتن) لتبدأ جني هوامش الإنتاج.',
          'المرحلة الثالثة (أيام 30+ — الإمبراطورية): افتح الأوفشور ($50K) وأودع فيه $15K+ فورًا كشبكة أمان ضد المحكمة الفيدرالية، ثم استهدف Front Lv.4 (لتخفيض الجمارك 25% وتفعيل تغطية المصانع) وCargo Lv.4+ (لحمل الأسلحة الثقيلة دوليًا)، وادخل خطوط طوكيو وهونج كونج بمصانع Tier 3–4 بنقاء 1.25×–1.38×!',
        ],
        bulletsEn: [
          'Phase 1 (Days 1–10 — Foundation): Arbitrage Bronx → Manhattan/Local Docks, clear Debt fast, and only fly abroad when you can afford ticket + stock + buffer. Exploit Chefchaouen (Hashish/Weed), then Medellin (Cocaine) → Miami.',
          'Phase 2 (Days 10–30 — Scaling & Defense): Upgrade Cargo & Front to Lv.2–3, hire Getaway Driver + Corrupt Lawyer early, and launch your first production site (Cannabis Estate in Chefchaouen or Pharma in Manhattan).',
          'Phase 3 (Days 30+ — Syndicate Endgame): Unlock Offshore ($50K) and park $15K+ immediately as your Federal Trial shield. Hit Front Lv.4 (−25% customs + Shell Corp Cover) and Cargo Lv.4+ (international Heavy Weapons), then dominate Tokyo & Hong Kong with Tier 3–4 pure batches (1.25×–1.38×)!',
        ],
        callout: {
          kind: 'tip',
          titleAr: 'القاعدة الذهبية في Black Ledger',
          titleEn: 'The Golden Rule of Black Ledger',
          textAr:
            'السيولة الميتة تخسرك والجشع يقتلك: حافظ على Heat تحت 55% قبل إنهاء اليوم ما لم تكن مسلّحًا بالكامل، وحافظ على Suspicion تحت 65%، ولا تترك شنطتك فارغة في رحلة العودة من مدن المنبع!',
          textEn:
            'Idle cash loses to rivals and greed triggers raids: keep Heat below 55% before ending days unless heavily armed, keep Suspicion under 65%, and never fly back empty from a source city!',
        },
      },
    ],
  }
  ,
  {
    id: 'reputation',
    pageNumber: 14,
    categoryAr: 'الهيبة والسمعة',
    categoryEn: 'Reputation & Rank',
    titleAr: 'نظام السمعة والرتب (Rank 1 – Rank 10)',
    titleEn: 'Reputation & Cartel Rank System (Rank 1 – Rank 10)',
    subtitleAr: 'من نكرة إلى سيد الظل — كيف تُبنى الهيبة، المزايا التجارية والسياسية، وعقوبة الوشاية',
    subtitleEn: 'From Nobody to Shadow Sovereign — how RP, Empire Gates, perks, and the Snitch mark work',
    sections: [
      {
        headingAr: '1. النموذج الهجين: نقاط السمعة (RP) + شروط القوة الحقيقية',
        headingEn: '1. Hybrid Model: Reputation Points (RP) + Empire Gates',
        bodyAr:
          'نظام السمعة يعكس هيبتك الفعلية داخل عالم الجريمة (منفصل تمامًا عن الـ Heat الحكومي). ترتقي عبر 10 مستويات من Rank 1 (Nobody) حتى Rank 10 (Shadow Sovereign) بتحقيق شرطين معًا للرتب الوسطى والعليا: جمع نقاط السمعة المطلوبة (RP) وامتلاك قوة فعلية على الأرض (صافي ثروة، واجهة شرعية، مقاتلين، مصانع، وأوفشور للقمة).',
        bodyEn:
          'Reputation measures your real standing in the underworld (completely distinct from law-enforcement Heat). You climb 10 ranks from Rank 1 (Nobody) to Rank 10 (Shadow Sovereign) by meeting both Reputation Points (RP) and concrete Empire Gates (Net Worth, Legal Front, Fighters, Facilities, and Offshore for Rank 10).',
        bulletsAr: [
          'مضاعف الصعوبة العادل: اللعب على Hard يمنحك +20% RP، وعلى Legendary يمنحك +45% RP مكافأة للصمود تحت الضغط.',
          'حماية كاملة ضد الاستغلال (Anti-Farming): التداول المربح فقط يمنح RP بمعادلة لوغاريتمية وبسقف يومي 85 RP/يوم (البيع بخسارة أو تدوير الشراء والبيع يمنح 0 RP).',
          'أهم مصادر السمعة: الصفقات المربحة، التهريب الدولي ببضاعة 25w+ (مكافأة أعلى بدون رشوة)، الفوز بالاشتباكات المسلحة (+60 شرطة / +140 FBI)، إنجازات تأسيس وترقية كل نوع مصنع لمرة واحدة (لمنع التفريم)، تفريغ ذروة العطش، تخريب قوافل المنافسين، الفوز بانتخابات العرّاب، وإنجازات المرة الواحدة (سداد الدين، أول مصنع، Tier 4).',
          'ثبات الرتبة (Anti-Jitter): صرف الكاش على البضاعة أو المصانع لا يُنزّلك في الرتبة أبدًا؛ النزول يحدث فقط عند عقوبة سمعة حقيقية تهبط بنقاطك تحت 85% من عتبة رتبتك.',
        ],
        bulletsEn: [
          'Difficulty Scaling: Hard grants 1.2× RP and Legendary grants 1.45× RP for thriving under brutal odds.',
          'Strict Anti-Farming: Only realized positive trade profit earns RP via a logarithmic curve capped at 85 RP/day (loss/churn trades award 0 RP).',
          'Core RP Sources: Profitable sales, cross-border smuggling with 25w+ cargo (higher without bribes), winning firefights (+60 Police / +140 FBI), one-time build/tier milestones per facility type (anti-farming), drought Peak Dumps, rival sabotage, winning Godfather elections, and one-time milestones (Debt-Free, First Asset, Tier 4).',
          'Anti-Jitter Stability: Spending cash on cargo or assets never demotes you; demotion only occurs if a real reputation penalty drops your RP below 85% of your current rank threshold.',
        ],
      },
      {
        headingAr: '2. التأثيرات الواقعية ووصمة «الوشّاي / Snitch»',
        headingEn: '2. Realistic Perks & The Snitch Mark',
        bodyAr:
          'ارتفاع رتبتك لا يصنع عداوة مصطنعة مع باقي زعماء المجلس؛ بل يمنحك احترامًا وثقلاً ملموسًا في السوق والانتخابات، مقابل رقابة فيدرالية أغلى فقط عند التعامل مع الـ FBI في الرتب العليا (Rank 7+):',
        bodyEn:
          'Climbing ranks never creates artificial rival hostility; instead, it earns respect and commercial/political weight, balanced only by higher federal scrutiny on FBI settlements from Rank 7+:',
        bulletsAr: [
          'ثقة سماسرة الجملة: تزيد سرعة تصريف عروضك في بورصة الجملة بمقدار +2% لكل رتبة (حتى +18% عند Rank 10).',
          'الوزن السياسي والخصومات: ترفع قوتك الانتخابية في مجلس العرّاب (حتى +50 نفوذ) وتخفض تكلفة اللوبي ومكافآت ولاء العصابة حتى −18%.',
          'الوشاية الفيدرالية (Flip / Informant): تسليم منافس للـ FBI يضرب سمعتك بخصم −35% RP (بحد أدنى −120) ويضع عليك وسم «وشّاي / Snitch» لمدة 15 يومًا (يخفض ثقة الجملة −15% ونفوذ المجلس −15 ويرفع تكلفة اللوبي +50%).',
          'عقوبات أخرى منطقية: الاقتراض من المرابي (−25 RP)، التضحية بكبش فداء (−20 RP)، تفكيك مصنع في مداهمة (−80 RP)، والإدانة الفيدرالية (−15% RP).',
        ],
        bulletsEn: [
          'Wholesale Broker Trust: Boosts daily wholesale buyer match chance by +2% per rank (up to +18% at Rank 10).',
          'Political Weight & Discounts: Adds up to +50 Godfather Council election weight and discounts Lobbying & Gang Loyalty Bonus costs by up to −18%.',
          'Federal Snitch Penalty (Flip): Flipping on a rival slashes −35% RP (min −120) and marks you as SNITCH for 15 days (−15% wholesale trust, −15 Council influence, +50% Lobbying cost).',
          'Other Realistic Penalties: Loan Shark (−25 RP), Fall Guy (−20 RP), dismantled facility (−80 RP), and Federal conviction (−15% RP).',
        ],
      },
    ],
    liveTables: ['reputation_ranks'],
  },
  {
    id: 'budget_and_tips',
    pageNumber: 15,
    categoryAr: 'الميزانية والأرباح',
    categoryEn: 'Budget & Profit Mastery',
    titleAr: 'الميزانية التشغيلية: المصاريف، الإيرادات، وأسرار تعظيم الأرباح',
    titleEn: 'Operating Budget: Expenses, Revenues & Profit Optimization',
    subtitleAr: 'أين تذهب أموالك كل يوم بالتفصيل؟ وكيف تضغط المصروفات وتضاعف هامش الربح بذكاء',
    subtitleEn: 'Every daily automatic deduction explained — plus actionable tips to slash upkeep and compound profit',
    sections: [
      {
        headingAr: '1. المصاريف اليومية التلقائية — من يخصم أموالك كل دور؟',
        headingEn: '1. Daily Automatic Deductions — Who Charges You Every Turn?',
        bodyAr:
          'في كل مرة تنهي فيها يومًا (+1 Day / End Day)، يخصم المحرك المصاريف التشغيلية الثابتة تلقائيًا من الكاش القذر أولاً ثم النظيف (وإذا عجز الكاش يتوقف عند $0 بدون تحويله لدين، وينخفض ولاء العصابة −8 لعجز التشغيل الأساسي و−4 لعجز المخازن/الجملة). يمكنك تشريح كل دولار وكل درجة Heat داخل السجل الأسود (Ledger v2 ← التقرير اليومي Daily Dossier أو تحليلات الإمبراطورية Analytics):',
        bodyEn:
          'Every time a day advances, the engine deducts fixed operating expenses from Dirty Cash first then Clean Cash (if cash runs dry it floors at $0 with no automatic debt, draining Gang Loyalty −8 for core upkeep and −4 for Stash/Wholesale shortfalls). Audit every dollar and every Heat tick inside Black Ledger v2 (Daily Dossier, Operations & Empire Analytics):',
        bulletsAr: [
          '1) إيجار الواجهة الشرعية (من اليوم الأول!): تبدأ اللعبة تلقائيًا بالكافيه الليلي (Lv.1) بمصروف تشغيل $100/يوم ودخل $0 — هذا هو سبب خصم $100 كل يوم منذ اليوم الأول! عند Front Lv.2+ يبدأ الدخل النظيف اليومي، ومن Lv.3 فأعلى يصبح صافي الواجهة موجبًا ومربحًا (+$200 حتى +$4,000/يوم صافي).',
          '2) أسطول الشحن (Cargo Fleet): مجاني في Lv.1 ($0)، ثم يرتفع من $120/يوم حتى $15,000/يوم في الغواصات Lv.6.',
          '3) رواتب العصابة ومخازن التسليح: رواتب المقاتلين ($75–$1,400/فرد) + الموزّعين ($50–$1,050/فرد) + السائق ($250) + المحامي ($450) + تشغيل مخزن السلاح Armory ($90–$3,200/يوم) + مخزن الذخيرة Ammo Depot ($25–$900/يوم).',
          '4) المصانع والمخازن السرية وبورصة الجملة: مصاريف المصانع اليومية (OpEx) + خامات كل دفعة إنتاج، وحراسة المخازن السرية ($160/$380/$820 لكل مدينة)، ورسوم عرض الجملة المفتوح ($20 + 0.5% من قيمة العرض يوميًا)، و$600/يوم أثناء الاختفاء في المخبأ (Go Dark).',
          '5) فائدة الدين اليومية: لا تُخصم من كاشك مباشرةً، بل تُضاف يوميًا فوق رصيد الـ Debt وتتضاعف مركّبًا حتى تسدده.',
        ],
        bulletsEn: [
          '1) Legal Front Upkeep (Active from Day 1!): You start with Night Cafe (Lv.1) costing $100/day upkeep ($0 income) — that is the $100 deducted every single turn from Day 1! From Front Lv.2+ clean passive income begins, turning net cash-positive from Lv.3 onward (+$200 up to +$4,000/day net).',
          '2) Cargo Fleet Upkeep: Free at Lv.1 ($0), scaling from $120/day up to $15,000/day at Submarines Lv.6.',
          '3) Crew Payroll & Arsenal Storage: Fighters ($75–$1,400/unit) + Runners ($50–$1,050/unit) + Driver ($250) + Lawyer ($450) + Armory upkeep ($90–$3,200/day) + Ammo Depot upkeep ($25–$900/day).',
          '4) Facilities, Stash Houses & Wholesale: Asset daily OpEx + batch input costs, Stash House guards ($160/$380/$820 per city), open Wholesale listing carry fees ($20 + 0.5% of lot value daily), and $600/day while Laying Low (Go Dark).',
          '5) Compounding Debt Interest: Never deducted from cash directly — it compounds onto your Debt balance daily until repaid.',
        ],
      },
      {
        headingAr: '2. خريطة الإيرادات (كيف تتدفق الأموال لصالحك؟)',
        headingEn: '2. Revenue Streams — How Money Compounds',
        bodyAr:
          'إمبراطورية ناجحة لا تعتمد على التداول اليدوي وحده؛ بل تجمع 5 مصادر دخل متكاملة:',
        bodyEn:
          'A resilient empire combines five synergistic revenue streams rather than relying on manual flips alone:',
        bulletsAr: [
          'أرباح المراجحة والتداول (Street Arbitrage): الشراء من مدن المنبع عند Surplus أو السعر المنخفض والبيع في الأسواق الفاخرة عند Shortage أو Thirst 50%+.',
          'علاوة النقاء الإنتاجية (Asset Purity): تصنيع السلع بتكلفة منخفضة وبيعها بنقاء 1.25×–1.38× (+38% فوق سعر السوق).',
          'التقطير الذكي وبورصة الجملة (Auto-Drip & Wholesale): مبيعات يومية تلقائية من مخازنك السرية وعروضك (ترتفع فرصة تصريفها +2% لكل Rank!).',
          'الدخل النظيف والعوائد البنكية: صافي دخل الواجهات الشرعية (Lv.3–6) + أرباح الشهادات (3%–18%) + كوبونات السندات الشهرية + فوائد الأوفشور.',
          'إتاوة العرّاب (Godfather Market Tax): دخل يومي يصل إلى $25,000/يوم لمدة 5 أيام مجانًا من ثروات المنافسين.',
        ],
        bulletsEn: [
          'Street Arbitrage: Buy low in Source hubs (or Surplus events) and sell high in Luxury hubs (Shortage or 50%+ Drought Thirst).',
          'Manufacturing Purity Premium: Produce at low unit cost and sell at 1.25×–1.38× purity (+38% above market price).',
          'Controlled Drip & Wholesale Board: Passive daily sales from Stash Houses and Wholesale lots (buyer match chance grows +2% per Rank!).',
          'Clean Passive & Bank Yield: Net-positive Legal Front income (Lv.3–6) + Term CDs (3%–18%) + monthly Bond coupons + Offshore interest.',
          'Godfather Market Tax: Up to $25,000/day tribute for 5 days collected directly from rival syndicates.',
        ],
      },
      {
        headingAr: '3. أسرار كمش المصروفات ومضاعفة الأرباح (Pro Tips & Tricks)',
        headingEn: '3. Pro Tips & Tricks: Cutting Costs & Maximizing Margins',
        bodyAr:
          'القواعد العملية التي تصنع الفارق بين الإفلاس والمليارات على Hard وLegendary:',
        bodyEn:
          'Practical rules that separate bankruptcy from billionaire empires on Hard and Legendary:',
        bulletsAr: [
          'اقضِ على الدين أولاً (أيام 1–7): فائدة الدين المركبة في جولات 30–90 يوم تلتهم أرباحك أسرع من أي مصروف آخر. استخدم نافذة السداد المخصّص لسداد أقصى مبلغ مع إبقاء رأس مال للتداول.',
          'تجنّب «فخ الترقية المبكرة» و«فراغ السلطة»: لا ترقِّ Cargo أو Armory أو Front للمستويات العليا قبل أن يغطي تدفقك اليومي مصروفها (مخزن سلاح Lv.6 يكلف $3,200/يوم وأسطول الغواصات $15,000/يوم!) — وفي المقابل لا تترك إمبراطورية فوق $2M بلا ردع قتالي (≥120 FP) وإلا ستفرض العصابات إتاوات حماية عليك!',
          'استخدم Mothball للمصانع عند امتلاء المخزن أو تشبّع السوق: يخفض المصروف اليومي إلى 25% فورًا ويبرد حرارة الموقع −3/يوم بدل أن يحرق كاشك بدون إنتاج.',
          'صفِّ وخفّض الأصول الزائدة فورًا (Sell / Downgrade / Dismiss): يمكنك بيع أو تخفيض الواجهة الشرعية (55% نضيف)، أسطول الشحن (55%)، مخازن السلاح والذخيرة (55%)، المخازن السرية الفارغة (55%)، الأسلحة (55% × حالتها)، الذخيرة (45%)، السلائف (55%)، المخبأ ومركبة الهروب (55%)، وتسريح الأفراد والمتخصصين أو خفض العقائد لوقف نزيف الرواتب فورًا!',
          'اشترِ السلائف الكيميائية (Precursors) لمصانع الكيمياء: توفر 25% من تكلفة خامات كل دفعة وتمنع غرامة النقص (+35% تكلفة و+6 حرارة)!',
          'استغل الوزن الذكي والـ 5×4 Matrix: ركّز على السلع خفيفة الوزن عالية السعر (LSD / Xanax / DMT / Cocaine / Meth) لرفع الربح لكل وحدة وزن، وافحص صافي أرباحك ومصروفاتك بانتظام من نافذة الدفتر الأسود (Ledger).',
        ],
        bulletsEn: [
          'Kill Debt First (Days 1–7): Compounding debt interest in 30d–90d runs outpaces almost every expense. Use Custom Debt Repayment to slash principal while keeping trading capital.',
          'Avoid the Over-Upgrading Trap & Power Vacuum: Never rush Cargo, Armory, or Front to top tiers before daily cashflow covers upkeep (an empty Lv.6 Armory bleeds $3,200/day and Narco-Subs bleed $15,000/day!) — conversely, never leave a $2M+ empire undefended (<120 FP) or rival syndicates will extort protection tribute!',
          'Mothball Idle or Hot Facilities: If storage is full or local prices crashed, Mothball cuts daily OpEx to 25% and cools Asset Heat −3/day instead of burning cash.',
          'Liquidate & Downsize Overhead (Sell / Downgrade / Dismiss): You can liquidate or step down Legal Fronts (55% Clean), Cargo Fleet (55%), Armory & Ammo Depot (55%), empty Stash Houses (55%), Weapons (55% × Condition), Ammo (45%), Precursors (55%), Safe House & Escape Rig (55%), or dismiss crew/specialists & step down doctrines to halt payroll bleed immediately!',
          'Stock Precursors for Chemical Labs: Buying Precursor drums in port hubs cuts chemical batch input costs by −25% and avoids the +35% shortage surcharge & +6 Heat penalty.',
          'Optimize Profit-per-Weight & Audit via Ledger: Prioritize high-margin lightweight goods (LSD, Xanax, DMT, Cocaine, Meth), switch to the 5×4 Matrix view for instant market scanning, and audit every cashflow leak inside the Black Ledger (Ledger button).',
        ],
        callout: {
          kind: 'tip',
          titleAr: 'رادار النزيف (Burn Rate) والمستشار المالي في Ledger v3',
          titleEn: 'Audit Ledger v3 CFO Radar & Save Hygiene',
          textAr:
            'افتح «السجل / Ledger ← تحليلات الإمبراطورية (Analytics)» أسبوعيًا لفحص رادار النزيف اليومي وكفاية السيولة (Pocket & Total Runway)، ورسم مسار الثروة والـ Heat، وجدول أربح وأخسر السلع والمدن — واستخدم التقرير اليومي (Daily Dossier) لمطابقة رصيد بداية ونهاية كل يوم، وزر «الأزمات فقط» لمراجعة الغرامات والمداهمات. ولا تنسَ 5 خانات الحفظ اليدوية وتصدير .blsave!',
          textEn:
            'Open Ledger → Analytics weekly to monitor your Daily Burn Rate & Liquidity Runway (Pocket vs Total), Net Worth/Heat trajectory chart, and Commodity/City P&L leaderboards — use Daily Dossier to reconcile every day’s Opening → Closing bridge and Crises Only to review raids/fines. Back up long runs with the 5 Manual Save Slots & .blsave exports!',
        },
      },
    ],
    liveTables: ['daily_expenses_breakdown'],
  },
  {
    id: 'faqs',
    pageNumber: 16,
    categoryAr: 'الأسئلة الشائعة',
    categoryEn: 'FAQs',
    titleAr: 'الأسئلة الشائعة (FAQs) — إجابات سريعة لكل ما يهمك',
    titleEn: 'Frequently Asked Questions (FAQs)',
    subtitleAr: 'حلول فورية لأكثر الأسئلة والمواقف شيوعًا أثناء اللعب الفردي والأونلاين',
    subtitleEn: 'Quick answers to the most common mechanics, survival, and multiplayer questions',
    sections: [
      {
        headingAr: '1. الاقتصاد، الديون، والإفلاس',
        headingEn: '1. Economy, Debt & Bankruptcy',
        bodyAr: 'أهم الأسئلة حول السيولة، السداد المخصّص، والنجاة المالية:',
        bodyEn: 'Key answers about liquidity, custom debt repayment, and financial survival:',
        bulletsAr: [
          'س: لماذا يُخصم مني $100 كل يوم منذ اليوم الأول حتى بدون شراء أي شيء؟ — ج: لأنك تبدأ اللعبة بواجهة غسيل الأموال الابتدائية «الكافيه الليلي (Night Cafe)» ومصروف تشغيلها اليومي $100. افتح «السجل / Ledger → التقرير اليومي (Daily Dossier)» أو «تحليلات الإمبراطورية (Analytics)» لرؤية تفصيل كل دولار ومؤشر النزيف اليومي.',
          'س: كيف أتعلّم كل أنظمة اللعبة خطوة بخطوة بدون ما أخرب حفظي الحقيقي؟ — ج: اضغط زر «تدريب / Academy» في الشريط العلوي (أو قائمة ☰ على الهاتف) لفتح أكاديمية Black Ledger (5 فصول من مبتدئ حتى Sovereign 2.0 بـ 40 مهمة تفاعلية). تعمل في وضع فردي معزول 100% وتحفظ جولتك الحقيقية وتعيدها فور الضغط على «خروج».',
          'س: كيف أستفيد من السجل الأسود v3 (Audit Ledger v3)؟ — ج: يضم 4 تبويبات احترافية: (1) التشخيص والاستراتيجية بتقييم S–F ورادار الخلل المالي، (2) اليوميات السردية بمطابقة 100% وقصة كل يوم، (3) سجل التاريخ المالي بفلاتر الداخل/الخارج والزمن وتفسير كامل لكل عملية، (4) تحليل البيانات بشلال التدفقات النقدية وتصدير CSV/JSON.',
          'س: كيف أخفّض الـ Heat إذا وصل 90%–100% قبل مداهمة الـ FBI؟ — ج: اضغط على شارة الـ Heat في الشريط العلوي لفتح «غرفة التمويه (Heat Ops)» واختر بين: الاختفاء في المخبأ السري يومًا بيوم (Go Dark: −14% فوري و−10%/يوم و−65% خطر مداهمة مع إمكانية الخروج المبكر)، أو طمس الملفات (Burn Dossier: −20% بالكاش النظيف)، أو كبش الفداء الاستباقي (−32%).',
          'س: هل رمي البضاعة (Dump) من نافذة Cargo يخفض الـ Heat؟ — ج: لا، رمي البضاعة لا يخفض الـ Heat العام (لمنع الاستغلال)، لكنه يخفض فورًا وزن الشحنة وخطر التفتيش الجمركي وتكلفة الرشوة وحجم المضبوطات لو قُبض عليك.',
          'س: لماذا انتهت جولتي فجأة بإعلان «إفلاس تام» في Legendary؟ — ج: لأن مستوى Legendary لا يحتوي على Loan Shark ولا Street Hustle؛ فعندما تصل سيولتك إلى $0 (أو مبلغ أقل من أرخص سلعة ومصاريف اليوم) بدون أي بضاعة أو مخزن سري أو عروض جملة أو ودائع/سندات أو مصانع، تنهي اللعبة الجولة تلقائيًا بدل حبسك في Softlock.',
          'س: كيف أسدد جزءًا محددًا من الدين دون أن أصفّر الكاش؟ — ج: اضغط على زر «سداد / Pay» بجانب الدين في الشريط العلوي (أو شريط الهاتف)، وستفتح نافذة السداد المخصّص بنسب سريعة (25% / 50% / 75% / 100%) أو رقم تكتبه بنفسك مع تحذير أحمر لو كان المبلغ سيفلسك في Legendary.',
          'س: ما الفرق بين الكاش القذر والكاش النظيف؟ — ج: الكاش القذر يأتي من التداول والبيع ويُصادَر جزئيًا في المداهمات؛ الكاش النظيف ينتج من غسيل الأموال عبر الواجهة الشرعية (Front) ويلزم للإيداع في البنك وشراء الشهادات والسندات وفتح الأوفشور.',
          'س: كيف أستفيد من المخزن السري (Stash House) والعطش (Thirst) ولماذا يضخ المنافسون بضاعة فجأة؟ — ج: افتح مخزنًا سريًا واستخدم «تخزين / Hoard» لشفط السوق ورفع العطش حتى 2.6× ثم اختر سياسة الكارتل (Undercut / Balanced / Squeeze) وفعّل التقطير أو تفريغ الذروة. عند وصول العطش إلى 55+ يتفعّل «مغناطيس المهربين (Arbitrage Magnet)» فيضخ المنافسون النشطون شحنة (−24 عطش) لكسر احتكارك — ويمكنك تعطيلهم مسبقًا عبر «تخريب القوافل» في مجلس العرّاب!',
        ],
        bulletsEn: [
          'Q: Why is $100 deducted every turn starting on Day 1 even if I buy nothing? — A: You start with the Lv.1 Legal Front (Night Cafe), which carries $100/day operating upkeep. Open Black Ledger v2 (Ledger → Daily Dossier or Analytics) anytime to inspect every daily deduction, Heat driver, and your Burn Rate.',
          'Q: How can I learn all game systems interactively without risking my real save? — A: Click Academy / تدريب in the Top Bar (or ☰ Menu on phones) to launch the 5-chapter Interactive Command Academy (Beginner → Sovereign 2.0, 40 live guided objectives). It runs in a 100% isolated Solo sandbox and restores your real campaign the instant you click Exit.',
          'Q: What is inside Audit Ledger v3? — A: Four views: (1) CFO & Strategy Advisor with an S–F grade and live diagnostic radar, (2) Daily Journal with 100% reconciled Opening → Closing narrative bridges, (3) Full History with flow/time filters and plain-language explanations, and (4) Data Analytics with Cash Flow Waterfall, Burn Rate/Runway, P&L tables, and CSV/JSON export.',
          'Q: How do I survive 90%–100% Heat before repeated FBI raids wipe me out? — A: Click the Heat pill in the Top Bar to open Counter-Surveillance (Heat Ops): Go Dark in your Safe House day-by-day (−14% instant, −10%/day, −65% raid chance, with Break Cover Early), Burn the Federal Dossier (−20% using Clean Cash/Checking), or execute a Preemptive Scapegoat (−32%).',
          'Q: Does dumping cargo from the Cargo Manifest reduce global Heat? — A: No — dumping does not reduce global Heat (anti-exploit), but it immediately lowers carried weight, cross-border customs risk, border bribe cost, and arrest seizure value.',
          'Q: Why did my Legendary run end with Automatic Bankruptcy? — A: Legendary disables Loan Shark and Street Hustle. If your liquid cash hits $0 (or hopeless dust cash below the cheapest commodity & upkeep) with zero recoverable cargo, stash, wholesale lots, CDs, bonds, or facilities, the engine ends the run cleanly instead of softlocking you.',
          'Q: How do I pay only part of my debt? — A: Click Pay next to your Debt in the top HUD to open the Custom Debt Repayment modal with 25% / 50% / 75% / 100% quick buttons or any custom amount, plus a live Legendary bankruptcy warning.',
          'Q: What is the difference between Dirty Cash and Clean Cash? — A: Dirty Cash comes from street/wholesale sales and can be seized during raids; Clean Cash comes from laundering through your Legal Front and is required for Checking deposits, CDs, Bonds, and Offshore accounts.',
          'Q: How do Stash Houses, Market-Driven Smart Orders, and the Arbitrage Magnet work? — A: Open a city Stash House, Hoard supply to push Drought Thirst up to 2.6×, and arm Market-Price Smart Orders (Drip Min Price for steady daily sales above your Reserve Floor, or Auto Peak Dump Price to liquidate spikes immediately). Once Thirst reaches 55+, active rivals can trigger the Arbitrage Magnet (−24 Thirst) to break your squeeze — counter them via Rival Sabotage in the Council!',
        ],
      },
      {
        headingAr: '2. المصانع، النقاء، والعصابة والترسانة',
        headingEn: '2. Facilities, Purity, Gang & Arsenal',
        bodyAr: 'توضيحات سريعة حول المصانع والأسلحة والمداهمات:',
        bodyEn: 'Quick clarifications on production facilities, weapons, and combat:',
        bulletsAr: [
          'س: لماذا لا تظهر أسلحتي الثقيلة أو لا تدخل في القوة النارية أثناء السفر؟ — ج: لثلاثة أسباب محتملة: (1) أنت في مدينة دولية ولم ترقِّ الشحن إلى Cargo Lv.4+ (فالأسلحة غير المحمولة تبقى في HQ)، أو (2) نفدت ذخيرة السلاح، أو (3) حالة السلاح وصلت ≤ 10% (معطّل ويحتاج صيانة).',
          'س: هل أحتاج لتخصيص كل سلاح لكل جندي يدويًا؟ — ج: لا! المحرك يسلّح تلقائيًا من الأعلى للأسفل (Top-Down): أقوى سلاح جاهز بالذخيرة يُعطى أولاً لـ SpecOps ثم Militia ثم Sicarios ثم Soldiers لتحقيق أعلى قوة نارية ممكنة.',
          'س: لماذا لا أستطيع استخدام كبش فداء (Fall Guy) من الرتبة الأولى ضد مداهمة FBI؟ — ج: نظام كبش الفداء متناسب مع خطورة الجهة: الشرطة المحلية تقبل موزع شارع أو جنديًا بسيطًا، أما مداهمات الـ FBI الفيدرالية فتتطلب التضحية برتبة قيادية أعلى (Sicarios/Couriers فأعلى) مع تسوية مالية مناسبة.',
          'س: ما فائدة السلائف الكيميائية (Precursors)؟ — ج: تُشترى من الموانئ والمحاور الصناعية (أرخصها مومباي $310، ثم تيجوانا، روتردام، أنتويرب، إسطنبول، الميناء المحلي، سخيبول، هونج كونج، براغ، مرسيليا، وخواريز) وتُخفض تكلفة تشغيل دفعات المصانع الكيميائية (Meth/LSD/Fentanyl) بنسبة 25% وتمنع غرامة النقص (+35% تكلفة و+6 حرارة).',
          'س: كيف أحمي نفسي من الخسارة الفورية (Game Over) في محكمة الـ FBI؟ — ج: طريقتان مضمونتان: (1) أودِع $10,000 على الأقل في حساب الأوفشور (يحول خسارة المحاكمة إلى 10 أيام سجن بدل Game Over)، أو (2) اختر صفقة الإقرار بالذنب (Plea Deal) أو الوشاية (Flip) داخل المحكمة.',
        ],
        bulletsEn: [
          'Q: Why are my heavy weapons not counting toward Active Firepower? — A: Three possible reasons: (1) You are abroad without Cargo Lv.4+ (non-portable guns stay at domestic HQ), (2) the weapon lacks enough ammo for a firefight, or (3) its Condition dropped to ≤10% (jammed — needs Maintain).',
          'Q: Do I manually assign guns to each soldier? — A: No. The engine runs automatic Top-Down Assignment: your strongest loaded, non-jammed weapons go to SpecOps first, then Militia, Sicarios, and Street Soldiers to maximize weapon synergy.',
          'Q: Why is Fall Guy locked during an FBI raid even though I have Street Mules? — A: Fall Guy is proportional to agency severity: local Police accept low-tier crew, whereas FBI federal raids require higher syndicate ranks (Sicarios/Couriers or higher) plus a scaled settlement.',
          'Q: Where do I buy Precursor Drums and why do they matter? — A: Buy Precursors in port/industrial hubs (cheapest in Mumbai $310, plus Tijuana, Rotterdam, Antwerp, Istanbul, Local Docks, Schiphol, Hong Kong, Prague, Marseille, and Juarez). Chemical labs consume them per batch for a −25% batch input cost discount and avoid the +35% cost / +6 Heat shortage penalty.',
          'Q: How do I prevent instant Game Over in an FBI Federal Trial? — A: Keep at least $10,000 inside your Offshore Account (converts a Legal Defense loss into 10 days prison instead of Game Over), or take a Plea Deal / Flip on a rival for guaranteed survival.',
        ],
      },
      {
        headingAr: '3. اللعب الأونلاين، المختبر (Sandbox)، واللعب على الهاتف',
        headingEn: '3. Online Multiplayer, Sandbox Lab & Phone Controls',
        bodyAr: 'كل ما يخص السيرفر الجماعي، وضع المختبر، وتجربة الموبايل:',
        bodyEn: 'Everything about multiplayer rooms, Sandbox testing, and playing on mobile:',
        bulletsAr: [
          'س: لماذا يستغرق فتح غرفة أونلاين 20–50 ثانية أحيانًا عند أول محاولة؟ — ج: السيرفر المستضاف على Render يدخل وضع السكون بعد فترة خمول، وتقوم نافذة الأونلاين الآن بإيقاظه تلقائيًا وإظهار شارة الحالة الحية («جاري إيقاظ السيرفر...» ← «السيرفر جاهز 🟢»). بمجرد استيقاظه يصبح الاتصال فوريًا.',
          'س: هل تضيع غرفتي الأونلاين لو أُعيد تشغيل السيرفر أو حدّثت الصفحة؟ — ج: لا! الغرف محفوظة تلقائيًا في قاعدة بيانات Neon PostgreSQL، ولكل لاعب Auth Token خاص ومهلة إعادة اتصال 5 دقائق تحفظ مقعده وحالته.',
          'س: كيف أفتح لوحة مختبر Sandbox؟ — ج: على الكمبيوتر اضغط «مختبر / Sandbox» في الشريط العلوي فيتحول فورًا إلى «لوحة المختبر / Lab Console | ×». وعلى الهاتف فعّله من قائمة «☰» وسيظهر زر «المختبر / Lab» مباشرة في الشريط السفلي جنب البيجر.',
          'س: أين أجد الشات، ترتيب اللاعبين، وزر إنهاء اليوم على الهاتف؟ — ج: في الشريط السفلي الثابت (Bottom Dock) في متناول الإبهام دائمًا: زر «اليوم التالي / End Day» على اليمين، وزر «البيجر / Comms» يفتح لوحة سفلية منظّمة بـ 3 تبويبات للأحداث والشات واللاعبين.',
          'س: كيف أستسلم أو أبدأ جولة جديدة في أي وقت؟ — ج: على الكمبيوتر استخدم زر «استسلام / Give Up» أو «إعادة الجولة» في الشريط العلوي؛ وعلى الهاتف افتح قائمة «☰» في أعلى الزاوية وستجد كل الإعدادات واللغة والصعوبة والاستسلام.',
        ],
        bulletsEn: [
          'Q: Why does Online Multiplayer sometimes take 20–50s on the very first room? — A: The free Render backend sleeps after idle periods. Opening the Online modal automatically wakes it up and shows a live status indicator ("Waking up server..." → "Server online & ready"). Once awake, turns are instant.',
          'Q: Do online rooms survive disconnects or server restarts? — A: Yes. Active rooms are persisted to Neon PostgreSQL, and each player receives a secure authToken with a 5-minute reconnect grace window.',
          'Q: Where is the Sandbox Lab Console button? — A: On PC, click Sandbox in the top bar — it transforms cleanly into a "Lab Console | ×" pill. On phones, enable Sandbox from the ☰ Menu and a dedicated "Lab" button docks into the bottom action bar.',
          'Q: Where are Chat, Leaderboard, and End Day on phones? — A: Right at your thumb in the Fixed Bottom Dock: End Day / +1 Day sits directly above the 7 bottom tabs, and the Pager / Comms button opens a clean bottom sheet with Log, Chat, and Players sub-tabs.',
          'Q: How do I surrender or restart a run? — A: On PC, click Give Up or Restart in the top toolbar; on phones, tap ☰ in the top corner for full financial stats, Difficulty, Duration, Codex, Language, Restart, and Give Up.',
        ],
        callout: {
          kind: 'tip',
          titleAr: 'نصيحة سريعة للاعب الجديد',
          titleEn: 'Quick Tip for New Players',
          textAr:
            'تستطيع استخدام شريط البحث في أعلى هذه الموسوعة للوصول الفوري لأي مصطلح (مثل: FBI، نقاء، أوفشور، عطش، RPG، جمارك) خلال ثانية واحدة!',
          textEn:
            'Use the search bar at the top of this Codex to jump straight to any formula or topic (e.g., FBI, purity, offshore, thirst, RPG, customs) in one second!',
        },
      },
    ],
  },
];
