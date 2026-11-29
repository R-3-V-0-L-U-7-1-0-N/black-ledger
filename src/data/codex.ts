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
  | 'gang_roster'
  | 'gang_tiers';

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
            'Net Worth = Dirty + Clean + Checking + Offshore + أصول الودائع + أصول السندات + (قيمة بضاعة الجيب × النقاء) + (55% من رأس مال المصانع + قيمة مخزون المصانع × النقاء) − الدين.',
          textEn:
            'Net Worth = Dirty + Clean + Checking + Offshore + CD Principals + Bond Principals + (Pocket Cargo × Price × Purity) + (55% Invested Asset CapEx + Stored Asset Goods × Base Price × Purity) − Debt.',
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
          'قرض المرابي (Loan Shark): يمنحك +$3,000 كاش قذر فورًا مقابل +$3,450 دين (+15%) و+5% Heat. متاح في Easy وMedium وHard، ومغلق تمامًا في Legendary.',
          'شغلانة الشارع (Street Hustle): تمنحك +$1,000 كاش قذر مقابل +15% Heat مرة واحدة يوميًا فقط بشرط أن يكون إجمالي الكاش أقل من $500 والشنطة فارغة. متاحة في Easy وMedium فقط.',
        ],
        bulletsEn: [
          'Loan Shark: Grants +$3,000 Dirty Cash immediately for +$3,450 Debt (+15%) and +5% Heat. Available on Easy, Medium, and Hard; disabled on Legendary.',
          'Street Hustle: Grants +$1,000 Dirty Cash for +15% Heat once per day, only when (Dirty + Clean) < $500 and inventory is empty. Available on Easy and Medium only.',
        ],
        callout: {
          kind: 'tip',
          titleAr: 'نصيحة اليوم الأول',
          titleEn: 'Day 1 Survival Tip',
          textAr:
            'في الجولات القصيرة (30 يوم) فائدة الدين اليومية تصل إلى 4% على Medium (و6.4% على Legendary!). سداد الدين خلال أول 5–7 أيام يوفر عليك عشرات الآلاف من الدولارات.',
          textEn:
            'In 30-day runs, daily debt interest is 4% on Medium (and 6.4% on Legendary!). Clearing your debt within the first 5–7 days saves tens of thousands.',
        },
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
    subtitleAr: 'المقارنة الكاملة بين Easy وMedium وHard وLegendary وأرضية الحرارة للمليونيرات',
    subtitleEn: 'Full breakdown of all 4 difficulties, 7 durations, and millionaire Heat floors',
    sections: [
      {
        headingAr: '1. كيف تغيّر الصعوبة قواعد اللعبة؟',
        headingEn: '1. How Difficulty Reshapes the Rules',
        bodyAr:
          'اختيار الصعوبة لا يغيّر رصيد البداية فقط؛ بل يضرب مباشرةً في 8 معاملات داخل المحرك: فائدة الدين، سرعة ارتفاع الـ Heat، خطر التفتيش الجمركي، احتمالية المداهمات، القوة النارية لفرق المداهمة، حجم مخزون السوق، وتوفر قروض الطوارئ.',
        bodyEn:
          'Difficulty scales far more than starting cash. It directly modifies 8 core engine multipliers: debt interest, Heat gain, customs interception risk, raid probability, raid squad firepower, available market stock, and emergency bailout access.',
      },
      {
        headingAr: '2. أرضية الحرارة الدائمة للمليونيرات (Heat Floor)',
        headingEn: '2. Millionaire & Tycoon Permanent Heat Floors',
        bodyAr:
          'بمجرد أن يتجاوز صافي ثروتك $1,000,000 تصبح اسمًا معروفًا لدى الأجهزة الفيدرالية ولن تنخفض حرارتك عن حد أدنى دائم (Heat Floor)، ويرتفع هذا الحد مرة أخرى عند $10,000,000:',
        bodyEn:
          'Once your Net Worth crosses $1,000,000, federal agencies permanently keep a file on you—preventing Heat from cooling below a fixed floor that rises again at $10,000,000:',
        bulletsAr: [
          'Easy: أرضية 10% عند $1M، و18% عند $10M.',
          'Medium: أرضية 18% عند $1M، و30% عند $10M.',
          'Hard: أرضية 25% عند $1M، و40% عند $10M.',
          'Legendary: أرضية 32% عند $1M، و50% عند $10M (على بُعد 5% فقط من منطقة المداهمات!).',
        ],
        bulletsEn: [
          'Easy: 10% floor at $1M, 18% floor at $10M.',
          'Medium: 18% floor at $1M, 30% floor at $10M.',
          'Hard: 25% floor at $1M, 40% floor at $10M.',
          'Legendary: 32% floor at $1M, 50% floor at $10M (just 5% below the raid threshold!).',
        ],
      },
      {
        headingAr: '3. إيقاع المدة وزر الإنهاء التلقائي (Auto End Day)',
        headingEn: '3. Run Pacing & Auto End Day Counter',
        bodyAr:
          'المدد الطويلة (1 سنة إلى 10 سنوات أو Endless) تخفّض فائدة الدين اليومية وتفتح لك المجال لبناء إمبراطورية مصانع واستثمارات بنكية طويلة الأجل. يمكنك ضبط عدّاد Auto End Day لعدد أيام محدد (أو 0 للتشغيل المستمر ∞) ويتوقف تلقائيًا فور حدوث مداهمة أو محاكمة أو انتخابات.',
        bodyEn:
          'Longer runs (1y–10y or Endless) lower daily debt interest and reward long-term CDs, Bonds, and Tier 4 production complexes. You can set the Auto End Day counter to an exact number of days (or 0 for ∞); it auto-pauses immediately on any raid, trial, or election.',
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
          'عادي (Normal): سعر طبيعي يتأرجح ضمن معامل التذبذب (Volatility) مع عرض وطلب قياسيين.',
          'فائض (Surplus): السعر ينخفض بحد أقصى إلى 0.82× من المتوسط العالمي، والمخزون يتضاعف 1.85× بينما ينخفض الطلب إلى 0.65× — مثالي للشراء بكميات.',
          'شحّ (Shortage): السعر يقفز +22% على الأقل (ولا يقل عن 1.15× المتوسط العالمي)، المخزون يهبط إلى 35% والطلب يرتفع إلى 145% — ذروة البيع.',
          'حملة أمنية (Crackdown): المخزون يصبح 0 (ممنوع الشراء)، لكن السعر يرتفع +18% ولا يزال بإمكانك بيع ما تملكه في حدود الطلب المتاح.',
        ],
        bulletsEn: [
          'Normal: Standard price swinging within the item’s volatility band with normal stock and demand.',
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
            'يتناقص التشبّع تلقائيًا بمعدل 14% يوميًا (×0.86 كل يوم) حتى يعود السوق لتوازنه. المدن ذات السعة الضخمة (مثل روتردام 400 وأنتويرب 350) تمتص الصفقات الكبيرة بأقل هبوط سعري.',
          textEn:
            'Saturation decays by 14% per day (×0.86 daily) until the market recovers. High-capacity hubs like Rotterdam (400) and Antwerp (350) absorb huge dumps with minimal price crash.',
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
            'التبريد اليومي = 2.0 (أساسي) + مكافأة الواجهة الشرعية (حتى +2.5) + المحامي الفاسد (+1.5) + منصب العرّاب (+1.2) = حد أقصى 7.2% يوميًا (ولا ينزل عن أرضية الحرارة للمليونيرات).',
          textEn:
            'Daily Cooling = 2.0 (base) + Front Bonus (up to +2.5) + Corrupt Lawyer (+1.5) + Godfather Seat (+1.2) = up to 7.2%/day (bounded by millionaire Heat floors).',
        },
      },
      {
        headingAr: '4. علاوة النقاء (Purity Multiplier)',
        headingEn: '4. Product Purity Premium',
        bodyAr:
          'البضاعة المشتراة من الشارع نقاؤها القياسي 1.00×، أما البضاعة المنتَجة من مصانعك المطوّرة فتصل حتى 1.38× (Tier 4). عند البيع يُضرب السعر مباشرةً في معامل النقاء (قبل خصم ضريبة الوسطاء إن وجدت). خلط بضاعة نقية مع بضاعة شارع يحسب متوسطًا مرجّحًا للنقاء.',
        bodyEn:
          'Street-bought stock has 1.00× purity, while upgraded production assets yield up to 1.38× purity (Tier 4). Selling automatically multiplies the market price by your batch purity (before any broker tax). Mixing street stock with pure stock blends them via weighted average.',
      },
    ],
    liveTables: ['heat_tiers'],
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
          'محركات الثروة الوسطى: Cocaine (من ميديلين 0.38× إلى مانهاتن/ميامي/طوكيو)، Ketamine (لندن 1.75×)، Ecstasy (من روتردام 0.42× إلى فيغاس 1.85×)، وMeth (من تيجوانا/براغ إلى طوكيو 2.45×).',
          'ذروة المخاطرة (Fentanyl): أعلى سعر أساسي ($3,400) بوزن ريشة (0.25w)، لكنه يحمل أشرس معامل حرارة (2.2×) وأعلى كشف جمركي (1.5×) — صفقة واحدة كبيرة قد تجلب الـ FBI فورًا.',
        ],
        bulletsEn: [
          'Safe Starters (Cannabis): Weed & Hashish have minimal heat (0.4–0.45×), ideal for your first $25K despite bulky weight. Watch out for Spice’s deceptive 1.15× Heat.',
          'Airport Kings (Ultra-Light Stealth): LSD (0.25w, 0.45× customs), Xanax (0.4w, 0.50× customs), and DMT (0.3w, 0.65× customs) are tailor-made for 1-day airport hops.',
          'Mid-to-Late Powerhouses: Cocaine (Medellin 0.38× → Manhattan/Miami/Tokyo), Ketamine (London 1.75×), Ecstasy (Rotterdam 0.42× → Vegas 1.85×), and Meth (Tijuana/Prague → Tokyo 2.45×).',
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
    subtitleAr: 'الـ 16 وجهة، معادلة التفتيش الجمركي الدقيقة، رشوة الحدود (-55%)، وقواعد العودة',
    subtitleEn: 'All 16 destinations, exact customs risk formula, border bribes (-55%), and return rules',
    sections: [
      {
        headingAr: '1. تصنيف المدن والفتح التدريجي',
        headingEn: '1. City Tiers & Progressive Unlocks',
        bodyAr:
          'تبدأ بـ 6 مدن مفتوحة من اليوم الأول (الأحياء المحلية الثلاثة + ميديلين + الشفشاون + ميامي). مع ارتفاع صافي ثروتك تُفتح باقي الـ 10 مدن تلقائيًا حتى طوكيو ($150,000). كل رحلة تستغرق 1–3 أيام تُحسب خلالها فائدة الدين والمصاريف اليومية ودخل الواجهة وإنتاج المصانع.',
        bodyEn:
          'You begin with 6 unlocked cities (3 Local Districts + Medellin + Chefchaouen + Miami). The remaining 10 global markets unlock automatically as Net Worth rises up to Tokyo ($150,000). Multi-day travel ticks debt interest, upkeep, front income, and asset production for every day in transit.',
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
          'تأثير الرشوة الجمركية: يخفض خطر التفتيش النهائي بنسبة 55% (×0.45)، وتكلفتها بحد أدنى $1,200 وتزيد مع التذكرة ووزن الشحنة وشريحة الحرارة وحرارة المسار.',
        ],
        bulletsEn: [
          'Empty-Cargo International Travel (0w): 0% customs risk and $0 bribe charged (unless Heat ≥ 80% without a Fake Passport, where the bribe bypasses the No-Fly Alert).',
          'Returning Home with Cargo: Returning from any international city to a Local District crosses customs and carries full risk and bribe pricing.',
          'Heavy Airport Penalty: Flying into Schiphol or Hong Kong with >120w cargo adds a +16% customs risk penalty.',
          'Border Bribe Effect: Cuts final interception risk by 55% (×0.45). Minimum cost is $1,200 and scales with ticket cost, cargo weight, Heat tier, and Route Heat.',
        ],
        callout: {
          kind: 'formula',
          titleAr: 'المعادلة الفعلية لخطر الجمارك',
          titleEn: 'Exact Customs Risk Formula',
          textAr:
            'Risk = (BaseCity + WeightPenalty[≤32%] + HeatPenalty + RouteHeat×0.6%[≤40%] + AirportPenalty) × AvgCommodityCustoms × DiffMult × max(0.28, 1 − FrontRed − CargoRed) × (0.45 إذا رَشَوت). محصور بين 3% و95%.',
          textEn:
            'Risk = (BaseCity + WeightPenalty[≤32%] + HeatPenalty + RouteHeat×0.6%[≤40%] + AirportPenalty) × AvgCommodityCustoms × DiffMult × max(0.28, 1 − FrontRed − CargoRed) × (0.45 if bribed). Clamped 3%–95%.',
        },
      },
      {
        headingAr: '3. حرارة المسار (Route Heat) وحظر الطيران (Heat 80%+)',
        headingEn: '3. Route Heat & No-Fly Alert (Heat 80%+)',
        bodyAr:
          'كل رحلة ببضاعة بين مدينتين ترفع حرارة ذلك المسار بمقدار +20 (حتى 100)، مما يزيد خطر التفتيش حتى +40% ويضاعف تكلفة الرشوة حتى 2.5×! تبرد حرارة المسار بمقدار −3 يوميًا، لذا نوّع مساراتك باستمرار. وإذا بلغت حرارتك 80%+ يُمنع السفر الدولي تمامًا ما لم تمتلك جواز سفر مزوّرًا أو تدفع رشوة الجمارك.',
        bodyEn:
          'Every cargo-bearing trip between two cities adds +20 Route Heat (cap 100), adding up to +40% customs risk and up to 2.5× bribe cost! Route Heat cools by −3/day, so rotate your corridors. At 80%+ Heat, cross-border flights are blocked unless you own a Fake Passport or pay the Customs Bribe.',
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
    liveTables: ['cities'],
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
          'التفتيش الضريبي المفاجئ (Suspicion ≥ 65%): هناك فرصة 25% يوميًا لمداهمة تدقيق مالي تفرض غرامة (25% من الكاش النظيف + $2,500) وترفع الـ Heat بمقدار +15% وتعيد الشك إلى 20%.',
        ],
        bulletsEn: [
          'Exceeding Safe Cap: Spikes Audit Suspicion immediately by 8 + (excessRatio × 28)%.',
          'High-Heat Withdrawals: Withdrawing $10,000+ from Checking while Heat ≥ 80% adds +4% Suspicion.',
          'Daily Cooling: Suspicion naturally decays by −3%/day.',
          'Surprise Financial Audit (Suspicion ≥ 65%): 25% daily chance of an audit fining (25% of Clean Cash + $2,500), adding +15% Heat, and resetting Suspicion to 20%.',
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
          'الواجهة الشرعية (Front Lv.0–5): تحدد الحد الأقصى لعدد المصانع (0 ← 6 مصانع)، الحد الأقصى للحراس Enforcers (2 + Level × 2)، تفتح تغطية الشركات الصورية للمصانع عند Lv.3+، وتخفض الجمارك حتى 35% وتبرّد الحرارة وتدر دخلاً نظيفًا يوميًا يصل إلى $18,000.',
          'أسطول الشحن (Cargo Lv.0–5): يرفع السعة من 100w إلى 8,000w، يرفع الحد الأقصى للموزّعين Runners (2 + Level × 2)، يخفض الجمارك حتى 40%، وعند المستوى 3 (حاويات الشحن البحري) يفتح نقل الأسلحة المتوسطة والثقيلة دوليًا!',
        ],
        bulletsEn: [
          'Legal Front (Lv.0–5): Sets your Max Production Assets (0 → 6), sets Max Enforcers (2 + Level × 2), unlocks Shell Corp Cover & Import/Export Contracts at Lv.3+, cuts customs up to 35%, cools Heat, and pays up to $18,000/day clean passive income.',
          'Cargo Fleet (Lv.0–5): Scales base cargo from 100w to 8,000w, sets Max Runners (2 + Level × 2), cuts customs up to 40%, and at Lv.3 (Maritime Containers) unlocks international Medium & Heavy weapon deployment!',
        ],
        callout: {
          kind: 'warning',
          titleAr: 'فخ الترقية المبكرة (Upkeep Bleed)',
          titleEn: 'The Over-Upgrading Trap',
          textAr:
            'الترقيات العليا تفرض مصروفًا يوميًا ثقيلاً ($14,000 للواجهة Lv.5 و$15,000 للغواصات Lv.5). إذا عجز كاشك عن سداد المصروف اليومي يهبط ولاء العصابة −8 يوميًا!',
          textEn:
            'Top-tier upgrades carry heavy daily upkeep ($14,000 for Front Lv.5, $15,000 for Fleet Lv.5). Failing to cover upkeep drains Gang Loyalty by −8 every day!',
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
    titleAr: 'الدليل البنكي، الاستثمارات، ودرع الأوفشور',
    titleEn: 'Banking, Investments & The Offshore Shield',
    subtitleAr: 'الودائع لأجل، السندات الحكومية والشركات، والحدود الدنيا، وحماية الأوفشور',
    subtitleEn: 'Term CDs, Government & Corporate Bonds, exact minimums, and FBI-proof Offshore accounts',
    sections: [
      {
        headingAr: '1. التمويل من (Clean + Checking) والحدود الدنيا',
        headingEn: '1. Investable Pool & Exact Minimums',
        bodyAr:
          'جميع الاستثمارات البنكية (الودائع، السندات، فتح وإيداع الأوفشور) تسحب تلقائيًا من الكاش النظيف أولاً ثم تكمل من الحساب الجاري، وجميع العوائد وأصول الاستحقاق تُودع بأمان مباشرةً في الحساب الجاري (Checking).',
        bodyEn:
          'All bank investments (CDs, Bonds, Offshore unlock/deposits) draw from Clean Cash first and seamlessly top up from Checking. All matured payouts and monthly coupons deposit directly into Checking.',
        bulletsAr: [
          'الودائع لأجل (Term CDs): الحد الأدنى $1,000. عائد مضمون 3% إلى 18% حسب المدة (30 / 90 / 180 / 365 يومًا). الكسر المبكر يلغي الفائدة ويخصم 10% من أصل المبلغ.',
          'السندات (Bonds — مدة 180 يومًا): الحد الأدنى $2,500. تصرف كوبونًا شهريًا كل 30 يومًا ثم ترد الأصل عند الاستحقاق. السندات الحكومية آمنة (1.2% شهريًا)، وسندات الشركات أعلى (2.8% شهريًا) لكنها تحمل خطر تعثر 4% شهريًا (في حال التعثر تسترد 35% فقط من الأصل). البيع المبكر يخصم 12% من الأصل.',
          'حساب الأوفشور (Offshore): يُفتح لمرة واحدة بمقابل $50,000، والحد الأدنى للإيداع $1,000 مع رسوم تحويل 15% عند الإيداع و0% عند السحب، ويدر فائدة شهرية 0.2% كل 30 يومًا.',
        ],
        bulletsEn: [
          'Term CDs: Min $1,000. Guaranteed 3%–18% return over 30 / 90 / 180 / 365 days. Early break forfeits interest and deducts 10% of principal.',
          '180-Day Bonds: Min $2,500. Pays monthly coupons every 30 days and returns principal at maturity. Gov Bonds are risk-free (1.2%/mo); Corp Bonds pay 2.8%/mo with a 4% monthly default chance (35% principal recovery on default). Early sale incurs a 12% principal penalty.',
          'Offshore Account: One-time $50,000 unlock, min $1,000 deposit, 15% deposit fee, 0% withdrawal fee, and 0.2% monthly interest every 30 days.',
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
          'يتحدد الحد الأقصى للأصول بمستوى واجهتك الشرعية (Lv.0 = 0، Lv.1 = 1، Lv.2 = 2، Lv.3 = 3، Lv.4 = 4، Lv.5 = 6). بالإضافة إلى شرط صافي الثروة ومستوى الواجهة لكل منشأة:',
        bodyEn:
          'Your maximum facility count scales with your Legal Front (Lv.0 = 0, Lv.1 = 1, Lv.2 = 2, Lv.3 = 3, Lv.4 = 4, Lv.5 = 6), alongside each blueprint’s Net Worth and Front Level gate:',
        bulletsAr: [
          'المنشآت الزراعية (مزرعة القنب ومجمع الخشخاش): لا تُبنى إلا في مدنها المثالية فقط.',
          'المنشآت غير الزراعية (الفارما، التخليق، الكوكايين، الفينتانيل): يمكن بناؤها في أي مدينة مفتوحة، لكن البناء خارج المدن المثالية يرفع تكلفة مدخلات الدفعة +25% ويُخضع حرارة الموقع لشراسة شرطة المدينة بالكامل.',
          'التخزين والاستلام (Collect): الإنتاج ينزل في مخزن الموقع (Site Storage) وليس في شنطتك مباشرة. لاستلامه يجب أن تكون موجودًا في نفس مدينة المصنع وتضغط Collect في حدود سعة شنطتك. إذا امتلأ المخزن يتوقف الإنتاج بينما يستمر خصم الـ OpEx اليومي!',
          'تبديل السلعة: يتطلب تفريغ مخزن الموقع أولاً ويستغرق يومين تجهيز (Retooling).',
        ],
        bulletsEn: [
          'Agricultural Facilities (Cannabis Estate, Poppy Complex): Must be built in one of their Ideal Cities.',
          'Non-Agricultural Facilities (Pharma, Synthetic Lab, Cocaine Refinery, Fentanyl Lab): Can be built in any unlocked city, but non-ideal sites incur +25% batch input cost and full city police Heat scaling.',
          'Site Storage & Collection: Output lands in Site Storage, not your pocket. Travel to the asset’s city and click Collect (bounded by free cargo). If storage fills up, production halts while daily OpEx keeps draining!',
          'Switching Commodities: Requires empty site storage and takes 2 days of Retooling.',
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
            'إذا سخنت حرارة مصنعك أو تشبّع السوق، استخدم Mothball لإيقاف الإنتاج وخفض المصروف اليومي إلى 25% وتبريد حرارة الموقع بمعدل −3/يوم. أما Liquidate فيبيع المنشأة فورًا ويسترد 55% من إجمالي CapEx المستثمر (ممنوع أثناء التشميع).',
          textEn:
            'If Asset Heat runs hot or markets saturate, Mothball halts production, cuts OpEx to 25%, and cools Asset Heat by −3/day. Liquidate sells the site for 55% of total invested CapEx (blocked while sealed).',
        },
      },
      {
        headingAr: '3. حرارة الموقع (Asset Heat)، الحامية، والتمرد',
        headingEn: '3. Asset Heat, Site Garrison & Crew Mutiny',
        bodyAr:
          'لكل مصنع حرارة مستقلة (0–100) وتبرد طبيعيًا بمعدل −1.5/يوم (أو −2.1/يوم عند Front Lv.3+). حافظ دائمًا على ولاء العصابة فوق 35% لأن انخفاضه يعرّض مخزون مصانعك لتمرد عمالي (12% يوميًا لسرقة 30% من المخزون و+18 حرارة موقع).',
        bodyEn:
          'Each facility tracks its own Asset Heat (0–100), naturally cooling −1.5/day (or −2.1/day at Front Lv.3+). Keep Gang Loyalty ≥ 35%—below that, sites face a 12% daily mutiny chance stealing 30% of stored goods and spiking +18 Asset Heat.',
        callout: {
          kind: 'warning',
          titleAr: 'مداهمات المواقع عند Asset Heat ≥ 65',
          titleEn: 'Site Raids at Asset Heat ≥ 65',
          textAr:
            'عند وصول حرارة المصنع إلى 65+ يتعرض يوميًا لاحتمال مداهمة (10% Easy / 14% Medium / 19% Hard / 25% Legendary). حامية الموقع (Garrison) تدافع بقوة (الحراس × 16 × معامل الترقية)؛ الفوز يحمي المخزون والمصنع، أما الهزيمة فتصادر المخزون وتضيف +12 حرارة عامة وتؤدي إما لتشميع 7 أيام أو تفكيك المصنع نهائيًا (35%–85% حسب الصعوبة)!',
          textEn:
            'At 65+ Asset Heat, a site faces daily raid checks (10% Easy / 14% Medium / 19% Hard / 25% Legendary). Assigned Garrison enforcers defend with (Garrison × 16 × EnforcerTierMult). Losing forfeits all stored stock, adds +12 global Heat, and either seals the site for 7 days or permanently dismantles it (35%–85% chance by difficulty)!',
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
    titleAr: 'العصابة، الترقيات، الترسانة، وقواعد المقر',
    titleEn: 'Gang, Tiers, Arsenal & HQ Rules',
    subtitleAr: 'الحدود القصوى للأفراد والأسلحة، القوة النارية، نقل السلاح الثقيل، وإدارة الولاء',
    subtitleEn: 'Recruitment caps, tier multipliers, firepower formula, weapon transit rules, and loyalty',
    sections: [
      {
        headingAr: '1. الأفراد والمتخصصون وحدود التجنيد',
        headingEn: '1. Crew Roles, Specialists & Caps',
        bodyAr:
          'يتوسّع حجم عصابتك مع بنيتك التحتية: الحد الأقصى للموزّعين (Runners) يساوي (2 + مستوى الشحن × 2) حتى 12 فردًا، والحد الأقصى للحراس (Enforcers) يساوي (2 + مستوى الواجهة × 2) حتى 12 فردًا، والحد الأقصى لكل فئة سلاح يساوي max(2, عدد الحراس).',
        bodyEn:
          'Crew limits scale with your infrastructure: Max Runners = (2 + CargoLv × 2) up to 12, Max Enforcers = (2 + FrontLv × 2) up to 12, and Max Weapons per category = max(2, Enforcers).',
        bulletsAr: [
          'الموزّعون (Runners): +40w سعة شحن لكل فرد مضروبة في معامل ترقيتهم (حتى 2.6× = 104w للفرد!)، وترقيتهم تخفض Heat الصفقات حتى −22%.',
          'الحراس (Enforcers): +14 قوة نارية لكل فرد مضروبة في معامل الترقية (حتى 2.6×)، ويمكن تعيينهم لحراسة مصانعك (Garrison). عند Tier 3+ تقل خسائرك في الاشتباكات بمقدار حارس واحد.',
          'سائق الهروب (Getaway Driver): يرفع فرصة الهروب التكتيكي في المداهمات بمقدار +24% ($600/يوم).',
          'المحامي الفاسد (Corrupt Lawyer): يخفض رشاوى وكفالات وأتعاب المحاكم بنسبة 35%، يبرّد الـ Heat بمقدار −1.5/يوم، يخفض قوة قضية الادعاء −20 نقطة، ويرفع فرص البراءة والدفاع القانوني بشكل كبير ($900/يوم).',
        ],
        bulletsEn: [
          'Runners: +40w cargo each multiplied by Runner Tier (up to 2.6× = 104w each!), and Runner Tiers cut trade Heat up to −22%.',
          'Enforcers: +14 firepower each multiplied by Enforcer Tier (up to 2.6×), and can be assigned to Asset Garrisons. Tier 3+ reduces firefight casualties by 1.',
          'Getaway Driver: Adds +24% to Tactical Escape odds during raids ($600/day).',
          'Corrupt Lawyer: Cuts raid bribes, bail, plea fines, and legal fees by 35%, cools Heat by −1.5/day, weakens Prosecution Case by −20, and boosts acquittal & defense odds ($900/day).',
        ],
      },
      {
        headingAr: '2. معادلة القوة النارية وقواعد المقر الرئيسي (HQ)',
        headingEn: '2. Firepower Formula & HQ Weapon Transit Rules',
        bodyAr:
          'الأسلحة الخفيفة (9mm، قوة 5) تتحرك معك في كل مدن العالم. أما الأسلحة المتوسطة (قوة 14) والثقيلة (قوة 30) فتبقى في مقرّك المحلي ولا تشارك في المداهمات الدولية إلا بعد ترقية اللوجستيات إلى المستوى 3 (حاويات الشحن البحري) أو أعلى!',
        bodyEn:
          'Light Weapons (9mm, 5 power) deploy with you worldwide. Medium (14 power) and Heavy Weapons (30 power) stay locked in your domestic HQ during international trips until you upgrade Logistics to Lv.3 (Maritime Containers) or higher!',
        callout: {
          kind: 'formula',
          titleAr: 'معادلة القوة النارية النشطة',
          titleEn: 'Active Firepower Formula',
          textAr:
            'Active Firepower = (Enforcers×14 + Light×5 + [Med×14 + Heavy×30 محليًا أو Cargo Lv.3+]) × EnforcerTierMultiplier.',
          textEn:
            'Active Firepower = (Enforcers×14 + Light×5 + [Med×14 + Heavy×30 if Local or Cargo Lv.3+]) × EnforcerTierMultiplier.',
        },
      },
      {
        headingAr: '3. معدات النجاة وإدارة الولاء',
        headingEn: '3. Escape Gear & Loyalty Management',
        bodyAr:
          'المخبأ السري (+16% هروب)، جواز السفر المزوّر (+14% هروب + كسر حظر الطيران عند Heat 80%+)، ومركبة الهروب (+14% هروب) استثمارات لمرة واحدة بلا مصروف يومي. وزّع المكافآت (Bonus: +20 ولاء بتكلفة $1,500 لكل فرد) كلما اقترب الولاء من 40%.',
        bodyEn:
          'Safe House (+16% escape), Fake Passport (+14% escape + bypasses Heat 80%+ No-Fly Alert), and Escape Vehicle (+14% escape) are permanent one-time upgrades with $0 upkeep. Pay Bonuses (+20 loyalty at $1,500/member) whenever loyalty dips near 40%.',
      },
    ],
    liveTables: ['gang_roster', 'gang_tiers'],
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
          '1) الهروب التكتيكي (Escape): احتمال أساسي 38% (شرطة) أو 20% (FBI) + سائق (+24%) + مخبأ (+16%) + جواز (+14%) + مركبة (+14%)، ناقص 5% في Hard و10% في Legendary (محصور 10%–90%). النجاح ينقلك إلى البرونكس ويحفظ البنك والأوفشور مقابل خسارة بضاعة الجيب و45% من الكاش القذر و−25% حرارة.',
          '2) الاشتباك المسلح (Firefight): فرصته = (قوتك النارية ÷ القوة المطلوبة) × 65% (محصورة 8%–90%). الفوز يحفظ بضاعتك 100% لكنه يكلفك حراسًا (أقل عند Tier 3+)، يخصم −8 ولاء، ويرفع الحرارة إلى 100%.',
          '3) كبش الفداء + الكفالة (Fall Guy): مضمون 100% إذا امتلكت فرد عصابة واحدًا على الأقل ورصيد الكفالة (كاش أو جاري). يخفض الحرارة −35% مقابل خسارة فرد وانهيار الولاء −30.',
          '4) الرشوة الطارئة (Emergency Bribe): نسبة قبولها 88% لدى الشرطة و60% لدى الـ FBI. القبول يخفض الحرارة −40% ويغلق الملف؛ الرفض يصادر مبلغ الرشوة ويحيلك فورًا للحجز أو المحكمة!',
        ],
        bulletsEn: [
          '1) Tactical Escape: Base 38% (Police) or 20% (FBI) + Driver (+24%) + Safe House (+16%) + Passport (+14%) + Vehicle (+14%), minus 5% on Hard / 10% on Legendary (clamped 10%–90%). Success relocates you to The Bronx, keeps Bank & Offshore safe, forfeits pocket cargo & 45% Dirty Cash, and cools −25% Heat.',
          '2) Armed Firefight: Odds = (Active Firepower ÷ Required Power) × 65% (clamped 8%–90%). Victory keeps 100% of cargo, loses Enforcers (reduced at Tier 3+), drops Loyalty −8, and maxes Heat at 100%.',
          '3) Fall Guy + Bail: 100% guaranteed if you have ≥1 gang member and bail funds (Cash/Checking). Cuts Heat −35% at the cost of 1 member and −30 Loyalty.',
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
          'الدفاع القانوني الكامل (Full Legal Defense): فرصته = 100 − CaseStrength (+12 مع المحامي، محصور 10%–86%). الفوز = براءة كاملة مقابل أتعاب المحاماة وحساباتك سليمة. الخسارة = تجميد الكاش والجاري بالكامل (تنجو بعد 10 أيام سجن فقط إذا كان لديك $10,000+ في الأوفشور، وإلا Game Over!).',
          'صفقة الإقرار بالذنب (Plea Deal): نجاة مضمونة 100%! تدفع غرامة فيدرالية (حتى حدود رصيدك المتاح) وتقضي 5 أيام سجن وتخرج بحساب الأوفشور سليمًا بالكامل.',
          'صفقة الوشاية (Flip / Informant): تختار منافسًا من مجلس العرّاب لتسليمه للـ FBI! تخرج خلال يومين بربع الغرامة فقط وتخسّر المنافس 28% من ثروته، لكن علاقتك به تصبح −100 وتغضب باقي المجلس (−20) وينهار ولاء عصابتك (−35).',
        ],
        bulletsEn: [
          'Full Legal Defense: Odds = 100 − CaseStrength (+12 with Lawyer, clamped 10%–86%). Win = full acquittal for legal fee with all bank accounts intact. Loss = total domestic freeze (survive after 10 days ONLY if Offshore ≥ $10,000; otherwise Game Over!).',
          'Plea Deal: 100% guaranteed survival! Pay a federal fine (capped at available domestic funds) and serve 5 days, keeping Offshore completely safe.',
          'Flip / Informant Deal: Hand a Council Rival to the FBI! Out in 2 days at 25% of the plea fine, slashing the target rival’s Net Worth by 28%, but setting their relation to −100, angering all rivals (−20), and tanking Gang Loyalty (−35).',
        ],
      },
    ],
  },
  {
    id: 'council',
    pageNumber: 11,
    categoryAr: 'السياسة والمنافسون',
    categoryEn: 'Politics & Rivals',
    titleAr: 'مجلس العرّاب والـ 7 منافسين (AI Rivals)',
    titleEn: 'The Godfather Council & 7 AI Rivals',
    subtitleAr: 'الشخصيات السبع، آلية الانتخابات كل 15 يومًا، شراء الأصوات، والمراسيم الأربعة',
    subtitleEn: 'Meet the 7 rival archetypes, 15-day elections, lobbying, and Godfather Decrees',
    sections: [
      {
        headingAr: '1. شخصيات المجلس السبع (The 7 Cartel Rivals)',
        headingEn: '1. The 7 Council Archetypes',
        bodyAr:
          'يتحرك المنافسون السبعة يوميًا عبر المدن ويضغطون على تشبّع الأسواق (إغراقًا أو سحبًا) وتنمو ثرواتهم بمرور الأيام:',
        bodyEn:
          'Seven distinct AI rivals roam the global map every day, shifting city saturation through bulk dumps/buyouts and compounding their own fortunes:',
        bulletsAr: [
          'ماركو الحوت (Marco the Whale): مضارب ضخم يغرق الأسواق بكميات مضاعفة (خصوصًا الميناء المحلي) بأسرع معدل نمو.',
          'فيكتور الشبح (Viktor the Ghost): خبير غسيل حذر يراقب الأسواق بهدوء.',
          'إيلينا الكيميائية (Elena the Chemist): متخصصة السلع الفاخرة في مانهاتن.',
          'سالم المهرّب (Salem the Smuggler): سريع التنقل بين طرق التهريب الدولية.',
          'دون كارلو (Don Carlo): العرّاب الابتدائي صاحب أعلى نفوذ سياسي في المجلس (35).',
          'رايفن الوشّاي (Raven the Snitch): إذا تجاوزت ثروتك $100,000 قد يسرّب عنك بلاغًا للشرطة (+6% Heat) بشكل مفاجئ!',
          'يوكي المقرضة (Yuki the Shark): مموّلة أزمات عالية النفوذ وسريعة النمو.',
        ],
        bulletsEn: [
          'Marco the Whale: Heavy bulk manipulator who shifts saturation twice as hard (especially at Local Docks) with top wealth growth.',
          'Viktor the Ghost: Stealthy laundering specialist operating under the radar.',
          'Elena the Chemist: High-end luxury commodity specialist starting in Manhattan.',
          'Salem the Smuggler: Agile cross-border smuggler with relatively warm starting relations.',
          'Don Carlo: Starting Godfather holding the highest initial political influence (35).',
          'Raven the Snitch: Once your Net Worth exceeds $100,000, Raven can tip off police on you (+6% Heat)!',
          'Yuki the Shark: High-influence financier who profits aggressively from market turbulence.',
        ],
      },
      {
        headingAr: '2. الانتخابات كل 15 يومًا واللوبي السياسي (Lobbying)',
        headingEn: '2. 15-Day Elections & Political Lobbying',
        bodyAr:
          'تُعقد انتخابات مجلس العرّاب كل 15 يومًا (اليوم 15، 30، 45...). لكل لاعب وبوت صوت واحد؛ تصوّت البوتات عضويًا بناءً على معادلة القوة (جذر صافي الثروة + مستوى الواجهة/النفوذ) ومستوى علاقتها بك. التصويت لمنافس معين يرفع علاقته بك +25.',
        bodyEn:
          'Godfather Elections occur every 15 days (Day 15, 30, 45...). Every human and bot casts 1 vote; bots vote organically based on wealth, Front/Influence score, and relation with you. Voting for a rival boosts their relation by +25.',
        callout: {
          kind: 'formula',
          titleAr: 'ضمان الأصوات عبر الرشوة السياسية (Lobby)',
          titleEn: 'Securing Votes via Lobbying',
          textAr:
            'تكلفة شراء صوت منافس = max($3,000، 12% من ثروة المنافس). يرفع علاقته بك +30 ويضمن تصويته لك في الانتخابات القادمة (أي منافس علاقته بك ≥ 45 يصوّت لك تلقائيًا في الوضع الفردي!).',
          textEn:
            'Lobby Cost = max($3,000, 12% of Rival Net Worth). Raises relation by +30 and locks their vote for you in the next election (in Solo, any rival with ≥ 45 relation votes for you automatically!).',
        },
      },
      {
        headingAr: '3. امتيازات العرّاب والمراسيم الأربعة (Cooldown: 3 أيام)',
        headingEn: '3. Godfather Perks & The 4 Decrees (3-Day Cooldown)',
        bodyAr:
          'فوزك بكرسي العرّاب يمنحك تبريد حرارة إضافيًا (−1.2%/يوم) ويفتح لك إصدار أحد المراسيم الأربعة (بفترة انتظار 3 أيام بين كل مرسوم):',
        bodyEn:
          'Holding the Godfather seat grants an extra −1.2%/day Heat decay and unlocks four executive decrees (3-day shared cooldown):',
        bulletsAr: [
          'إتاوة السوق (Market Tax — مجاني): تفرض إتاوة لمدة 5 أيام تدرّ عليك كاش قذر يومي (0.8% من مجموع ثروات المنافسين بحد أقصى $25,000/يوم)، وتغضب كل المنافسين −15.',
          'رشوة قسم الشرطة (Bribe Precinct — $8,000): تخفض حرارتك فورًا بمقدار −25%.',
          'بلاغ FBI ضد منافس (FBI Tip-Off — $10,000): تضرب منافسًا محددًا وتخسّره 18% من ثروته وتلغي رشاواه (علاقته تصبح −100).',
          'الأحكام العرفية (Martial Law — مجاني): تؤجّل الانتخابات القادمة +5 أيام إضافية، مقابل +20% Heat وغضب كل المنافسين −25.',
        ],
        bulletsEn: [
          'Market Tax (Free): Collects 5 days of daily Dirty Cash tribute (0.8% of combined rival wealth, max $25,000/day), lowering all rival relations by −15.',
          'Bribe Precinct ($8,000): Drops your Heat by −25% immediately.',
          'FBI Tip-Off ($10,000): Strikes a chosen rival, wiping 18% of their Net Worth and dropping their relation to −100.',
          'Martial Law (Free): Delays the next election by +5 days at the cost of +20% Heat and −25 relation with all rivals.',
        ],
      },
    ],
  },
  {
    id: 'multiplayer',
    pageNumber: 12,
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
          'إنهاء الدور والسفر: ينتقل الدور فور ضغط جميع اللاعبين النشطين على End Day (Ready) أو حجز السفر. اللاعبون الذين أنهوا جولتهم (Finished / Game Over) لا يعطّلون باقي الغرفة، ويمكنك تفعيل Auto-Ready بعدّاد أيام محدد (0 = ∞).',
          'الانتخابات المشتركة وForce Tally: يمكن للاعبين التصويت لأنفسهم أو لبعضهم أو للبوتات. إذا تنافس لاعبان على رشوة نفس المنافس ينحاز المنافس للأكثر ثروة! وإذا انقطع اتصال لاعب أثناء التصويت يمكن تخطيه عبر Force Tally.',
          'شات الغرفة والاتصال: شات مباشر بآخر 50 رسالة (حتى 200 حرف) مع نغمة تنبيه صوتية تلقائية، ومهلة إعادة اتصال 3 دقائق تحفظ مكانك في الغرفة عند تحديث الصفحة.',
        ],
        bulletsEn: [
          'Mandatory Nickname & Room Difficulty: A nickname is required to create or join. The Host chooses Duration and Difficulty (Easy–Legendary), applied identically to every player.',
          'Turn Sync & Auto-Ready: Turns advance once all active (non-Game Over) players mark Ready or queue Travel. Finished players never block remaining turns, and Auto-Ready supports a custom day count (0 = ∞).',
          'Shared Elections & Force Tally: Humans can vote for themselves, each other, or bots. If two humans lobby the same bot, it backs the wealthier briber. Disconnected voters can be skipped via Force Tally.',
          'Room Chat & Reconnect Grace: Live chat (50-message buffer, 200-char limit) with automatic audio notification beep, plus a 3-minute reconnect grace window if your connection drops.',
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
          'المرحلة الثانية (أيام 10–30 — التوسّع والحماية): رقِّ Cargo إلى Lv.1–2 وFront إلى Lv.1–2، وظّف سائق الهروب والمحامي الفاسد أولاً، وافتح أول مصنع (Cannabis Estate في الشفشاون أو Pharma في مانهاتن) لتبدأ جني هوامش الإنتاج.',
          'المرحلة الثالثة (أيام 30+ — الإمبراطورية): افتح الأوفشور ($50K) وأودع فيه $15K+ فورًا كشبكة أمان ضد المحكمة الفيدرالية، ثم استهدف Front Lv.3 (لتخفيض الجمارك 25% وتفعيل تغطية المصانع) وCargo Lv.3+ (لحمل الأسلحة الثقيلة دوليًا)، وادخل خطوط طوكيو وهونج كونج بمصانع Tier 3–4 بنقاء 1.25×–1.38×!',
        ],
        bulletsEn: [
          'Phase 1 (Days 1–10 — Foundation): Arbitrage Bronx → Manhattan/Local Docks, clear Debt fast, and only fly abroad when you can afford ticket + stock + buffer. Exploit Chefchaouen (Hashish/Weed), then Medellin (Cocaine) → Miami.',
          'Phase 2 (Days 10–30 — Scaling & Defense): Upgrade Cargo & Front to Lv.1–2, hire Getaway Driver + Corrupt Lawyer early, and launch your first production site (Cannabis Estate in Chefchaouen or Pharma in Manhattan).',
          'Phase 3 (Days 30+ — Syndicate Endgame): Unlock Offshore ($50K) and park $15K+ immediately as your Federal Trial shield. Hit Front Lv.3 (−25% customs + Shell Corp Cover) and Cargo Lv.3+ (international Heavy Weapons), then dominate Tokyo & Hong Kong with Tier 3–4 pure batches (1.25×–1.38×)!',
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
  },
];