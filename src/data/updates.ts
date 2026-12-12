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
    version: 'v3.1.0',
    date: '2026-12-12',
    badgeAr: 'أحدث إصدار',
    badgeEn: 'LATEST',
    titleAr: 'المصادقة السحابية عبر Supabase وحجز @Username وحذف الحساب الآمن',
    titleEn: 'Supabase Cloud Auth, Hybrid Sign-In, @Username Vault & Safe Account Deletion',
    summaryAr:
      'ربط سحابي كامل عبر Supabase يدعم وضع Guest مع ترقية فورية، الدخول بـ Google وDiscord، إنشاء الحساب والدخول بـ @Username وكلمة مرور بدون إيميل، فحص وحجز @Username مع خزنة Premium Vault، ونافذة تأكيد حذف الحساب بكتابة delete.',
    summaryEn:
      'Full Supabase cloud sync supporting zero-friction Guest mode with seamless upgrade, Google & Discord OAuth, @Username & Password auth without email, live @Username checker with Premium Vault tiers, and a typed "delete" confirmation modal for permanent account deletion.',
    highlights: [
      {
        kind: 'feature',
        ar: 'دخول سحابي هجين ومزامنة عبر الأجهزة: اربط أو سجل دخولك عبر Google أو Discord أو @Username وكلمة مرور (بدون إيميل ولا SMTP) مع دمج غير مدمّر للإنجازات والسجل المهني وقاعة المشاهير.',
        en: 'Hybrid Cloud Auth & Cross-Device Sync: Link or sign in with Google, Discord, or @Username & Password (no email or SMTP required) with non-destructive merging of career stats, achievements, and Hall of Fame.',
      },
      {
        kind: 'feature',
        ar: 'فحص وحجز @Username مع خزنة Premium Vault: تحقق فوري من توفر المعرّفات غير الحساسة لحالة الأحرف (تهدئة 30 يومًا) وتمييز معرّفات Mythic وLegendary وRare المحجوزة.',
        en: 'Live @Username Checker & Premium Vault: Case-insensitive handle availability & claiming with a 30-day cooldown plus Mythic, Legendary, and Rare vault detection.',
      },
      {
        kind: 'feature',
        ar: 'حذف الحساب النهائي بتأكيد كتابة delete: نافذة تحذير مستقلة تشترط كتابة كلمة delete لتفعيل زر التأكيد قبل مسح الحساب والبيانات نهائيًا.',
        en: 'Safe Permanent Account Deletion: Dedicated warning dialog requiring typed "delete" confirmation before permanently erasing the account and data.',
      },
      {
        kind: 'improvement',
        ar: 'توضيح رسائل الحالة والأخطاء وتحديث تبويب الهوية: تسمية التبويب الرئيسي بوضوح (Identity / الهوية) وإظهار رسائل خطأ واضحة ومباشرة عند فشل الاتصال أو تسجيل الدخول.',
        en: 'Clearer status/error feedback & Identity tab naming: Renamed the primary profile tab to Identity and surfaced explicit error details for auth and handle checks.',
      },
    ],
  },
  {
    version: 'v3.0.0',
    date: '2026-12-12',
    badgeAr: 'أحدث إصدار',
    badgeEn: 'LATEST',
    titleAr: 'القائمة الرئيسية (Main Menu) وبروفايل الزعيم الدائم (Boss Profile) — تأسيس PC وAndroid',
    titleEn: 'Main Menu & Persistent Boss Profile (v3.0.0) — PC & Android Foundation',
    summaryAr:
      'نقلة معمارية شاملة تفصل بين «الجولة» و«ملف الزعيم الدائم»: قائمة رئيسية احترافية بمتابعة فورية ومعالج إمبراطورية جديدة، ملف زعيم قابل للتخصيص بخانة Character Name وفحص @Username الفريد، 12 وسام إنجاز، قاعة مشاهير Top 10، ومعرض صور وألقاب جاهز للـ IAP والمزامنة السحابية.',
    summaryEn:
      'Foundational PC & Android architecture separating campaigns from a persistent Boss Profile: full Main Menu with 1-tap Continue Run & New Empire wizard, customizable Dealer/Drug Lord Character Name, unique @Username validator, 12 platform-ready Achievements, Top-10 Hall of Fame, Pure Ironman certification, and Premium Cosmetics catalog.',
    highlights: [
      {
        kind: 'feature',
        ar: 'القائمة الرئيسية الشاملة (Main Menu): عودة فورية لحملتك بضغطة واحدة (Continue Run / Enter)، معالج إنشاء إمبراطورية جديدة (النمط، الصعوبة، المدة، اسم الشخصية)، خزنة الحفظ، الأونلاين، وأكاديمية التدريب بوسم «موصى به»، مع خيار Auto-Resume وتوافق كامل مع ثيمي Classic وObsidian Neon.',
        en: 'Command Main Menu: One-tap Continue Run (Enter shortcut), inline New Empire wizard (Mode, Difficulty, Duration & Character Name), Save Vault, Online Syndicate, highlighted Command Academy, Auto-Resume toggle, and full Classic & Obsidian Neon styling.',
      },
      {
        kind: 'feature',
        ar: 'ملف الزعيم الدائم (Boss Profile) وخانة Character Name: خصّص اسمك كـ Dealer / Drug Lord بحرية ليظهر في القائمة والأونلاين وبطاقة نهاية الجولة، مع معرض صور (10 بورتريهات)، 10 ألقاب، و6 إطارات مقسّمة بين المجاني والمكتسب بالإنجاز والـ Premium الجاهز للمتجر.',
        en: 'Persistent Boss Profile & Character Name: Customize your Dealer/Drug Lord name freely across Menu, Multiplayer rooms & Run Summary, backed by 10 portraits, 10 titles, and 6 frames across Free, Achievement-Earned, and Store-Ready Premium tiers.',
      },
      {
        kind: 'feature',
        ar: 'السجل المهني، قاعة المشاهير، و12 وسام إنجاز: تتبّع أعلى ثروة وأعلى رتبة وخبرة المسيرة (Career XP) وأفضل 10 جولات نظيفة مع عزل تام لجولات Sandbox، وختم Pure Ironman Certified للجولات النظيفة بدون Rewind.',
        en: 'Lifetime Career, Hall of Fame & 12 Achievements: Track all-time peak Net Worth, highest Rank, Career XP levels, and Top-10 clean runs with strict Sandbox isolation and Pure Ironman Certification (zero Sandbox & zero Rewind).',
      },
      {
        kind: 'improvement',
        ar: 'جاهزية الحسابات وAndroid: وضع Guest فوري بلا جدار تسجيل، مدقّق المعرّف الفريد (@Username) المحمي من انتحال الأسماء، نسخ احتياطي محمول (.blprofile.json)، وزر حذف بيانات الحساب المحلي المطابق لسياسة Google Play.',
        en: 'Account & Android Store Readiness: Zero-wall Guest mode, reserved-name-protected @Username validator ready for Google/Email cloud linking, portable .blprofile backups, Android Back-to-Menu navigation, and Google Play compliant local data deletion.',
      },
    ],
  },
  {
    version: 'v2.8.0',
    date: '2026-12-12',
    badgeAr: 'تحديث 2.8.0',
    badgeEn: 'UPDATE 2.8.0',
    titleAr: 'ختم الجودة الشامل (QA Discovery Seal v2.8.0): إغلاق 15 عيبًا + توحيد الثيم وتجربة الاستخدام',
    titleEn: 'QA Discovery Titanium Seal (v2.8.0): All 15 Verified Defects Closed + UX & Theme Polish',
    summaryAr:
      'إصدار صيانة وتدقيق شامل بناءً على فحص ميداني متواصل لأكثر من 300 يوم لعب: إغلاق جميع العيوب الـ 15 في المداهمات وبورصة الكارتيل والمحاسبة والأكاديمية والـ Rewind والقانون والمراسيم، وتنظيف ازدواجية الثيم.',
    summaryEn:
      'Comprehensive quality seal closing all 15 defects identified in the 4-hour 300-day discovery audit across Raids, Cartel Bulk, Ledger Analytics & Journal reconciliation, Academy Rewind isolation, Council decrees, Law decay, and Desktop HUD.',
    highlights: [
      {
        kind: 'fix',
        ar: 'إصلاحات اللعب والاقتصاد الحرجة (BL-01, BL-02, BL-08, BL-10, BL-15): إظهار خسارة الكاش القذر على زر الهروب التكتيكي، تفصيل الضمان + رسوم القافلة في Cartel Bulk، السماح ببيع المخزون الجديد فورًا في Post Sell Order، حفظ العقود الثابتة حتى انتهاء عدادها الفعلي، وعزل ذاكرة Rewind تمامًا عن الأكاديمية.',
        en: 'Core Economy & Rewind Fixes (BL-01, BL-02, BL-08, BL-10, BL-15): Disclosed Tactical Escape dirty-cash loss, itemized Bulk Escrow + Escort totals, enabled same-day cargo in Open Sell Orders, preserved Fixed Bulk Tenders through their advertised expiry, and isolated Rewind history from Academy practice.',
      },
      {
        kind: 'fix',
        ar: 'محاسبة 100% متطابقة في السجل الأسود (BL-04, BL-06, BL-09, BL-11, BL-12): إدراج تذاكر السفر في شلال المصروفات، فصل عوائد Auto Peak Dump عن Auto-Drip، إدخال مبيعات واستردادات Cartel Bulk في جسر اليوم لإزالة Drift الكاذب، تحديث توصية الـ CD المحذوف، وإغلاق هروب لوحة المفاتيح (Focus Trap) داخل السجل.',
        en: '100% Reconciled Forensic Ledger (BL-04, BL-06, BL-09, BL-11, BL-12): Included Travel Fares in Cash Outflows, separated Auto Peak Dump from Auto-Drip, bridged automated Cartel Bulk sales/refunds to eliminate false Drift, replaced stale CD advice, and added full WAI-ARIA focus trapping to LedgerModal.',
      },
      {
        kind: 'fix',
        ar: 'ضبط القواعد والواجهة (BL-03, BL-05, BL-07, BL-13, BL-14): منع تداخل عداد اليوم وشارة الصعوبة في شريط الكمبيوتر، توحيد مدة Customs Corridor على 5 أيام دقيقة، تحديث جدول مكتب الإقراض في الكوديكس، منع رشوة الشرطة من رفع الحرارة المنخفضة، وتثبيت تبريد Cold-Case على -6 WP/يوم.',
        en: 'Rules & HUD Accuracy (BL-03, BL-05, BL-07, BL-13, BL-14): Prevented desktop TopBar overlap, enforced exact 5-day Customs Corridor duration, synced Codex lending table to $1K–$5B / 1–365d / 1–250%, stopped accepted police bribes from raising <10% Heat, and fixed Cold-Case decay at -6 WP/day (-12 with Lawyer).',
      },
      {
        kind: 'improvement',
        ar: 'تحسينات UX وتوحيد الثيم: حماية الأكاديمية من الإغلاق عند ضغط Escape فوق النوافذ، دقة شارات حالة التقطير (متوقف بالحرارة / عند الاحتياطي)، إظهار الكمية على زر Hoard، وإزالة تعارض ملفات الثيم القديمة.',
        en: 'UX & Theme Cleanup: Escape now closes foreground modals without exiting Academy, Stash badges accurately reflect Heat-Paused & Reserve states, Hoard buttons display exact unit counts, and legacy duplicate ThemeProvider/themes.css imports were removed.',
      },
    ],
  },
  {
    version: 'v2.7.1',
    date: '2026-12-11',
    badgeAr: 'تحديث 2.7.1',
    badgeEn: 'UPDATE 2.7.1',
    titleAr: 'تهدئة وصقل ثيم النيون (Obsidian Crimson & Holo Blue): راحة للعين وأناقة قرمزية',
    titleEn: 'Refined Obsidian Neon (v2.7.1): Eye-Safe Crimson, Brick Red & Holographic Blue',
    summaryAr:
      'إزالة البهرجة المفرطة والوهج المؤذي للعين من ثيم النيون وإعادة ضبطه على توازن راقٍ يجمع خلفية أوبسيديان هادئة مع القرمزي والأحمر الطوبي والأحمر الدموي والأزرق الهولوجرامي وحدود أزرار نظيفة ومريحة للقراءة.',
    summaryEn:
      'Replaces the loud magenta glare with a calm, eye-safe Obsidian Neon palette pairing deep charcoal surfaces with Crimson, Brick Ember, Blood Red, and Holographic Blue—plus clean matte cards and crisp semantic neon-outline pill buttons.',
    highlights: [
      {
        kind: 'improvement',
        ar: 'راحة تامة للعين وإلغاء البهرجة: استبدال الخلفية البنفسجية المتحركة وخطوط المسح والوهج الأبيض الضبابي بخلفية أوبسيديان داكنة هادئة (#09090f) ونصوص واضحة تمامًا بدون تشويش.',
        en: 'Zero Eye-Strain Clarity: Removed animated magenta grids, CRT scanlines, and blurry multi-layer text shadows in favor of a calm #09090f obsidian canvas and razor-sharp off-white typography.',
      },
      {
        kind: 'feature',
        ar: 'حضور واضح للقرمزي والأحمر الطوبي والدموي + الأزرق الهولوجرامي: إعادة ضبط هوية النيون حول القرمزي (#e63946) والأحمر الطوبي الدافئ (#d9432b) والأحمر الدموي (#b91c2e) متوازنةً مع الأزرق الهولوجرامي (#29b6f6) والنعناعي والذهبي الهادئ.',
        en: 'Crimson, Brick Red, Blood Red & Holographic Blue Palette: Re-anchored Neon Mode around Crimson (#e63946), Brick Ember (#d9432b), Blood Red (#b91c2e), and Holographic Ice Blue (#29b6f6), balanced with Mint Teal and Muted Gold.',
      },
      {
        kind: 'improvement',
        ar: 'تصميم بطاقات وأزرار وأشرطة نظيف (Clean UI/UX): بطاقات داكنة مطفية بحدود 1px هادئة، أزرار بإطارات نيون رفيعة وهالة معتدلة حسب الوظيفة، شريط علوي بخط ليزر قرمزي←أزرق، وتنبيهات حمراء بخطوط تحذير مائلة أنيقة.',
        en: 'Refined Cards, Pills & Bars: Matte dark-slate cards with subtle 1px borders, clean semantic neon-outline pill buttons with restrained hover halos, a crimson-to-blue dual hairline header, and diagonal-striped critical alert bars.',
      },
    ],
  },
  {
    version: 'v2.7.0',
    date: '2026-12-11',
    badgeAr: 'تحديث 2.7.0',
    badgeEn: 'UPDATE 2.7.0',
    titleAr: 'الثورة البصرية لثيم النيون (Synthwave Neon Overhaul) بدون المساس بالثيم الكلاسيكي',
    titleEn: 'Radical Synthwave Neon Theme Overhaul (Dual-Theme PC & Mobile)',
    summaryAr:
      'إعادة بناء جذرية كاملة لثيم النيون بروح Synthwave الأصلية: هيمنة الأرجواني والماجنتا والقرمزي الدموي مع سيان رقمي للبيانات، زجاج داكن معتم، خطوط Orbitron/Rajdhani/Share Tech Mono، توهّج نيون حقيقي لكل الحدود والنصوص، وزوايا سيبرانية مقصوصة للنوافذ.',
    summaryEn:
      'Full thematic overhaul for Neon Mode scoped strictly to [data-theme="neon"] while preserving Classic Mafia Noir 100%: Magenta/Purple & Blood Crimson Synthwave palette, Cyber Cyan telemetry accents, animated grid + scanlines, universal dark glassmorphism, multi-layer text/border neon bloom, chamfered modals, and pulsing crimson circuit-node close buttons.',
    highlights: [
      {
        kind: 'feature',
        ar: 'إعادة توازن ألوان Synthwave الأصيلة: الأرجواني الكهربائي (#9d00ff) والماجنتا الساخنة (#ff00e5) والقرمزي الدموي (#ff003c) أصبحت قلب المشهد البصري، بينما يعمل السيان (#00f0ff) كلون تليميتري وبيانات حاد.',
        en: 'True Synthwave Color Rebalance: Electric Purple (#9d00ff), Hot Magenta (#ff00e5), and Blood Crimson (#ff003c) lead the visual identity, with Cyber Cyan (#00f0ff) reserved as a razor-sharp telemetry accent.',
      },
      {
        kind: 'feature',
        ar: 'تحويل شامل لكل عنصر + Glassmorphism وخطوط مستقبلية: شبكة Synthwave متحركة وخلفية #080012 مع مسح ضوئي خفيف، تحميل تلقائي لخطوط Orbitron وRajdhani وShare Tech Mono، وزجاج أرجواني معتم لكل البطاقات والجداول والأشرطة.',
        en: 'Full UI/UX Transformation & Glassmorphism: Animated #080012 Synthwave grid with subtle CRT scanlines, auto-loaded Orbitron / Rajdhani / Share Tech Mono typography, and translucent violet glass across every panel, table, dock, and modal.',
      },
      {
        kind: 'feature',
        ar: 'توهّج نيون حي لكل النصوص والحدود والأزرار + نوافذ سيبرانية مقصوصة: توهّج متعدد الطبقات للعناوين والأرقام، حدود مضيئة كأنابيب نيون، تبويبات بليزر سفلي وجانبي، نوافذ بزوايا مقصوصة (clip-path) وهالة خارجية، وزر إغلاق رقمي ينبض بالقرمزي عند التمرير.',
        en: 'True Neon Bloom & Cyberpunk Components: Multi-layered text/border glow tubes, idle/hover-bloom/click-flash button physics, laser-underlined active navigation tabs, chamfered polygon modals with unclipped halo glow, and pulsing crimson circuit-node close buttons.',
      },
      {
        kind: 'improvement',
        ar: 'مبدّل فوري (كلاسيك ↔ نيون) للكمبيوتر والهاتف مع حفظ تلقائي وعزل 100% للثيم الكلاسيكي.',
        en: 'One-tap Classic ↔ Neon switcher on Desktop & Mobile with automatic persistence and 100% isolation of Classic Mafia Noir.',
      },
    ],
  },
  {
    version: 'v2.6.1',
    date: '2026-12-10',
    badgeAr: 'تحديث 2.6.1',
    badgeEn: 'UPDATE 2.6.1',
    titleAr: 'آلة الزمن (Rewind -1 Day): العودة بالزمن يومًا كاملًا بضغطة واحدة',
    titleEn: 'Time Rewind (-1 Day): Step Back One Exact Day Instantly',
    summaryAr:
      'إضافة زر العودة بالزمن في الشريط العلوي (للهاتف وسطح المكتب مع اختصار Ctrl+Z) للرجوع يومًا كاملًا للوراء بكل تفاصيله من أسعار وكاش وبضاعة وحرارة وأحداث، كأن اليوم التالي لم يحدث أبدًا.',
    summaryEn:
      'Adds a 1-Day Time Rewind button in the Top Bar (desktop, mobile & Ctrl+Z) plus a crisis/Game-Over rescue pill that restores the exact prior day snapshot—cash, prices, cargo, heat, and world state—as if the next day never happened.',
    highlights: [
      {
        kind: 'feature',
        ar: 'عودة كاملة بالزمن يومًا بيوم (حتى 14 يومًا للخلف): يعمل مع +1 يوم، +7 أيام (يحفظ كل يوم على حدة)، السفر، والإنهاء التلقائي، مع حفظ آخر 5 أيام محليًا حتى بعد تحديث المتصفح.',
        en: 'Exact Day-by-Day Rewind (Up to 14 Days Deep): Automatically captures every day across +1 Day, +7 Days (individual day snapshots), Travel, and Auto-End, persisting the last 5 days across browser refreshes.',
      },
      {
        kind: 'feature',
        ar: 'إنقاذ فوري حتى أثناء المداهمة أو المحاكمة أو Game Over: يظهر شريط «العودة بالزمن ليوم X» أعلى الشاشة أثناء الأزمات في اللعب الفردي لإلغاء اليوم الكارثي بالكامل والعودة لما قبله.',
        en: 'Crisis & Game-Over Rescue Pill: Even if a new day hits you with a Raid, Federal Trial, or Game Over in solo mode, a top rescue pill lets you rewind straight back to the previous day cleanly.',
      },
      {
        kind: 'improvement',
        ar: 'عزل كامل عن الأونلاين والأكاديمية: يتعطّل الزر تلقائيًا في الغرف الجماعية ولا تتأثر ذاكرة التراجع بدخول فصول الأكاديمية، كما تُمسح تلقائيًا عند بدء جولة جديدة أو تحميل حفظ.',
        en: 'Clean Isolation: Disabled in Multiplayer, untouched when entering/exiting Academy chapters, and automatically reset on New Game or Load Save.',
      },
    ],
  },
  {
    version: 'v2.6.0',
    date: '2026-12-10',
    badgeAr: 'تحديث 2.6.0',
    badgeEn: 'UPDATE 2.6.0',
    titleAr: 'نظام الإشعارات الحديدي (Notifications 2.0): أولويات 4 ألوان وتوجيه مباشر للحدث',
    titleEn: 'Ironclad Notifications 2.0: 4-Color Priorities, Precision Div Deep-Links & Bulk Go-Dark Shield',
    summaryAr:
      'إعادة بناء مركز الإشعارات بنظام أولويات واضح (عادي • أصفر • برتقالي • أحمر منبثق)، وإصلاح جميع أزرار التوجيه لتنقلك وتُضيء العنصر الدقيق على الشاشة مباشرةً، مع توحيد قاطع حرارة المخازن وتجميد عدّاد عروض الكارتيل أثناء الاختفاء.',
    summaryEn:
      'Upgrades alerts into a strict 4-color priority hierarchy (Normal, Yellow, Orange, Red Popup), fixes every notification button with precision scroll-and-glow div targeting, unifies local/remote Stash Heat Stop presets, and pauses Bulk expiry during Go Dark.',
    highlights: [
      {
        kind: 'feature',
        ar: 'نظام أولويات لوني صارم (عادي / أصفر / برتقالي / أحمر): كل تنبيه أحمر يُطلق رسالة منبثقة (Popup) إجباريًا، مع شريط فلترة سريع للألوان داخل مركز الإشعارات العلوي.',
        en: 'Strict 4-Color Priority Ladder (Normal / Yellow / Orange / Red): Every Red alert enforces an immediate Popup Toast, paired with one-tap priority filters in the Notification Center.',
      },
      {
        kind: 'feature',
        ar: 'توجيه دقيق ومضيء إلى موقع الحدث نفسه (Precision Deep-Link): الضغط على أي إشعار ينقلك للتاب والتبويب الفرعي ويمرّر الشاشة تلقائيًا إلى البطاقة المقصودة مع توهّج ذهبي (مربع تصويت العصابة، بطاقة الجاسوس، مكتب الإقراض المتعثّر، أو صفقة الكارتيل).',
        en: 'Precision Div Scroll & Glow Deep-Links: Clicking any alert switches tab/sub-view, smoothly scrolls straight to the exact target card (Petition vote box, exposed Mole card, defaulted Loan Desk, or Bulk Order), and highlights it.',
      },
      {
        kind: 'fix',
        ar: 'إصلاح أزرار التوجيه المعطّلة وتغطية الأنظمة الجديدة: تصحيح توجيه الجواسيس إلى Agencies بدل Vault، ربط تبويب البنك بـ navIntent، وإضافة تنبيهات تعثّر الإقراض، الحجز البنكي، انتهاء عروض Cartel Bulk، والأحداث الحاسمة خلال تخطي +7 أيام.',
        en: 'Fixed Broken Notification Links & New System Coverage: Routed Mole alerts to Agencies instead of Vault, wired Bank navIntent, and added Loan Default, Bank Lien, Cartel Bulk Expiry, and recent +7d Ledger Event alerts.',
      },
      {
        kind: 'fix',
        ar: 'تجميد صلاحية عروض Cartel Bulk أثناء Go Dark وتوحيد قاطع حرارة المخازن (Off / 55% / 70% / 85%): تتمدد صلاحية عروضك يومًا إضافيًا لكل يوم اختفاء، وتُسجّل عودة البضاعة بالمدينة في الـ Ledger مع توحيد أزرار Heat Stop بين المخزن المحلي والمخازن البعيدة.',
        en: 'Cartel Bulk Go-Dark Expiry Freeze & Unified Heat Stop (Off / 55% / 70% / 85%): Active Cartel Bulk listings pause expiration while Laying Low, log city names on return, and remote/local Stash Heat Stop controls share identical thresholds.',
      },
    ],
  },
  {
    version: 'v2.5.0',
    date: '2026-12-10',
    badgeAr: 'تحديث 2.5.0',
    badgeEn: 'UPDATE 2.5.0',
    titleAr: 'مكتب الإقراض الإمبراطوري (Loan Shark Desk 2.0): تمويل حر، 4 وجهات سداد، وسقف حتى $5B',
    titleEn: 'Empire Loan Shark Desk 2.0: Multi-Account Funding, Custom Repayment Routing & $5B Scale',
    summaryAr:
      'تحرير مكتب الإقراض بالكامل من قيد الكاش القذر والحدود الصغيرة: أقرض من كامل سيولتك أو الأوفشور، اختر حساب عودة أموالك بنفسك (قذر / نظيف / جاري / أوفشور)، وتوسّع بعقود تصل إلى $5 مليار ولمدة حتى سنة كاملة.',
    summaryEn:
      'Removes the Dirty-Cash-only lock and tiny lending caps: fund from Local Liquidity or Offshore, pick your exact repayment destination (Dirty / Clean / Checking / Offshore), and scale loans up to $5B, 365 days, and 250% interest.',
    highlights: [
      {
        kind: 'feature',
        ar: 'اختيار وجهة استرداد الفلوس لكل عقد (Dirty / Clean / Checking / Offshore): قرّر بنفسك أين تنزل أموالك عند السداد أو التحصيل القسري مع عرض شفاف لرسوم التوجيه والشك المالي وصافي الربح قبل الإرسال.',
        en: 'Custom Repayment Routing (Dirty / Clean / Checking / Offshore): Choose which account receives each loan’s payout and collections, with live routing fee, suspicion, and Net Return previews.',
      },
      {
        kind: 'feature',
        ar: 'تمويل من كل السيولة المحلية أو خزنة الأوفشور: لم يعد الإقراض محصورًا على الكاش القذر فقط؛ يسحب التمويل تلقائيًا من (قذر ← نظيف ← جاري) أو مباشرةً من الأوفشور مع أزرار تعبئة سريعة (10% / 25% / 50% / MAX).',
        en: 'Multi-Source Funding (Local Liquidity & Offshore Vault): Eliminates the Dirty-Cash-only restriction—draw seamlessly across Dirty → Clean → Checking or fund mega-loans directly from Offshore with quick-fill chips.',
      },
      {
        kind: 'feature',
        ar: 'توسعة النطاق بالكامل للملايين والمليارات + فئة Mega-Cartel: رفع الحدود إلى $5M للتجار و$50M للسماسرة و$500M للعصابات وإضافة فئة «كارتيل إقليمي» حتى $5B (مع ملف FBI T3 عند مصادرة الضمان)، ومدد من 1 إلى 365 يومًا وفوائد حتى 250% وحتى 12 عقدًا نشطًا.',
        en: 'Empire-Scale Limits & Mega-Cartel Tier: Expanded caps to $5M (Merchant), $50M (Broker), $500M (Crew), and new Mega-Cartel tier up to $5B (T3 FBI Kompromat on Seize), terms 1–365d, rates up to 250%, and up to 12 concurrent contracts.',
      },
      {
        kind: 'fix',
        ar: 'حماية عقود الإقراض النشطة من الإفلاس الكاذب على Legendary وتحديث حفظ العقود الموسّعة والموسوعة (Codex).',
        en: 'Protected active lending contracts from false Legendary bankruptcy, expanded save hydration bounds, and updated Codex documentation.',
      },
    ],
  },
  {
    version: 'v2.4.2',
    date: '2026-12-10',
    badgeAr: 'تحديث 2.4.2',
    badgeEn: 'UPDATE 2.4.2',
    titleAr: 'توازن صنّاع السوق الأحياء (Living Market Makers) وإصلاح اقتصاد الحروب',
    titleEn: 'Living Market Makers & War Spoils Economy Rebalance',
    summaryAr:
      'الحفاظ على دور الدونات كصنّاع سوق حقيقيين مع إخضاعهم للمكسب والخسارة الطبيعية، وإنهاء التضخم الأُسّي لـ $100 مليار، وإغلاق ثغرة غرامة التراجع المفتوحة في حروب الكارتيلات.',
    summaryEn:
      'Preserves Commission Dons as active Market Makers while introducing real trading losses, DEA/customs setbacks, disruption upkeep burn, tapered growth ($250M cap), and balanced war spoils caps.',
    highlights: [
      {
        kind: 'fix',
        ar: 'إغلاق ثغرة غرامة التراجع المفتوحة (Concede Cap): وضع سقف صريح لغرامة تراجع الدون في غارات المصانع ($75,000) لمنع قفزات الثروة الوهمية للمليارات، وإعادة توازن تدرّج غنائم الحرب ($75K تراجع ← $150K استسلام ← $250K الضربة القاضية للمقر).',
        en: 'Closed Uncapped Raid Concede Exploit: Added a hard $75,000 cap on facility-raid Concede payouts (eliminating multi-billion jumps) and rebalanced the war spoils hierarchy ($75K Concede < $150K Capitulation < $250K Final Stronghold Hit).',
      },
      {
        kind: 'fix',
        ar: 'إنهاء التضخم الأُسّي للدونات ($100B → $250M): إضافة منحنى تباطؤ تدريجي (Diminishing Returns) لثروة الدونات بعد $1M و$10M و$50M مع سقف واقعي $250M، ليبقوا منافسين أقوياء دون تحولهم لبنوك بمئات المليارات.',
        en: 'Eliminated $100B Exponential Rival Inflation: Replaced runaway compounding with smooth diminishing-returns tapering above $1M / $10M / $50M and a realistic $250M cartel ceiling.',
      },
      {
        kind: 'feature',
        ar: 'صنّاع سوق أحياء بمكسب وخسارة حقيقية: يحتفظ الدونات بدورهم في تحريك العرض والطلب والعطش، لكنهم يتكبدون الآن خسائر تجارية عند الإغراق في أسواق متشبعة، ومصادرات DEA/جمارك، ونزيف مصاريف تشغيل فعلي عند تعطيل قوافلهم أو تدمير مصانعهم.',
        en: 'Living Market Makers (Real Wins & Losses): Dons continue driving city supply, saturation, and thirst—while now taking real trading losses on oversaturated dumps, DEA/customs busts, and daily operating burn when disrupted or stripped of facilities.',
      },
      {
        kind: 'improvement',
        ar: 'تفعيل مسار إفلاس الدونات المحروقة وتحديث الموسوعة: الدون الذي يفقد كل مصانعه ينزف مصاريف تشغيل حقيقية يوميًا نحو الإفلاس بدل النمو السلبي الوهمي، مع تحديث شروحات Codex.',
        en: 'True Facility-Strip Bankruptcy & Codex Sync: Dons stripped of all active sites now bleed daily operating overhead smoothly toward bankruptcy instead of generating phantom passive income; Codex updated to match.',
      },
    ],
  },
  {
    version: 'v2.4.1',
    date: '2026-12-10',
    badgeAr: 'تحديث 2.4.1',
    badgeEn: 'UPDATE 2.4.1',
    titleAr: 'إصلاحات تدقيق QA الشامل للهاتف وسطح المكتب (v2.4.1)',
    titleEn: 'Desktop & Mobile Exploratory QA Polish Seal (v2.4.1)',
    summaryAr:
      'إغلاق جميع الملاحظات الـ 8 من اختبارات الجودة على أندرويد وسطح المكتب: حبس تركيز لوحة المفاتيح داخل النوافذ، مزامنة نص رئيس المجلس، توحيد مدة الجاسوس (18 يومًا)، دقة صافي الثروة السالب، ومنع تداخل الأكاديمية.',
    summaryEn:
      'Resolves all 8 findings across both Android and Desktop exploratory QA: modal keyboard focus trapping, synchronized Commission chair copy, 18-day mole preview parity, accurate negative Net Worth, and mobile Academy docking.',
    highlights: [
      {
        kind: 'fix',
        ar: 'إصلاح عرض صافي الثروة السالب في تقرير المستشار (BL-04): يعرض ملخص CFO & Strategy الآن القيمة الحقيقية (مثل -$1,000 في اليوم الأول) مطابقة تمامًا للعنوان دون تقريبها إلى $0.',
        en: 'Accurate Negative Net Worth in CFO Brief (BL-04): The Audit Ledger executive summary now displays true signed Net Worth (e.g., -$1,000 on Day 1) matching the modal header instead of clamping to $0.',
      },
      {
        kind: 'fix',
        ar: 'منع تغطية بطاقة الأكاديمية لشريط التبويبات السفلي على الهاتف (BL-02): تنتقل بطاقة التوجيه تلقائيًا لأعلى الشاشة عند الإشارة إلى تبويب سفلي (Assets / Map) في الوضع الطولي والعرضي.',
        en: 'Non-Overlapping Mobile Academy Coachmarks (BL-02): Academy cards automatically dock to the top of compact/landscape screens whenever highlighting bottom navigation tabs like Assets or Map.',
      },
      {
        kind: 'fix',
        ar: 'تطابق شروط أهلية نادية في تدريب Sovereign 2.0 (BL-03): تم تزويد العصابة المرشّحة بكامل الشروط الأربعة ($285K ثروة، 168 FP، مصنع نشط، 31 يوم صمود) لتطابق طلب الانضمام للمجلس.',
        en: 'Consistent Academy Level 5 Petition Eligibility (BL-03): Nadia’s training crew now genuinely meets all four Commission Don thresholds ($285K NW, 168 FP, 1 active site, 31d survival).',
      },
      {
        kind: 'fix',
        ar: 'إزالة تكرار خصم الولاء والـ RP في كبش الفداء (BL-01) وتعريب لقب -1,300 UP (BL-05): عُرض خصم «-20 ولاء • -35 RP» مرة واحدة فقط في Heat Ops، وعُرّبت رتبة -1,300 UP إلى «الأسطورة».',
        en: 'Scapegoat Copy & Arabic Tier Localization (BL-01 & BL-05): Removed duplicate -20 Loyalty / -35 RP text in Heat Ops and localized the -1,300 UP Infamous tile to Arabic («الأسطورة»).',
      },
      {
        kind: 'fix',
        ar: 'حبس تركيز لوحة المفاتيح داخل النوافذ المنبثقة (ModalShell): نقل التركيز تلقائيًا داخل النافذة فور فتحها ومنع هروب زر Tab إلى العناصر الخلفية خلف نافذة Updates وجميع النوافذ الأخرى.',
        en: 'Airtight Modal Keyboard Focus Trap (ModalShell): Automatically moves initial focus inside open dialogs and keeps Tab/Shift+Tab strictly inside Updates and all modal panels.',
      },
      {
        kind: 'fix',
        ar: 'تحديث نص رئيس المجلس وتوحيد مدة الجاسوس (18 يومًا): تحديث ملخص رئاسة مجلس العرّاب فور تنصيبك (عبر المختبر أو الحرب أو التدريب)، وتصحيح زر تجنيد الجاسوس ليعرض 18 يومًا مطابقةً للمحرك.',
        en: 'Council Chair Sync & 18-Day Mole Button Parity: Updates the Commission chair summary whenever you take office (Sandbox, Cartel War, or Academy) and binds the Mole button duration directly to 18d.',
      },
      {
        kind: 'improvement',
        ar: 'تحسين نافذة التحديثات والوضع العرضي للهاتف: إضافة رسالة واضحة عند خلو أي فلتر وتقليص ارتفاع الترويسة والتذييل في الوضع العرضي لإتاحة مساحة قراءة أوسع.',
        en: 'Updates Filter Empty State & Landscape Reading Space: Added an explicit empty-state view for filters with zero matches and compacted modal header/footer chrome on short landscape screens.',
      },
    ],
  },
  {
    version: 'v2.4.0',
    date: '2026-12-09',
    badgeAr: 'تحديث 2.4',
    badgeEn: 'UPDATE 2.4',
    titleAr: 'بورصة الكارتيل الموحّدة (Cartel Bulk 2.0): عروض البيع والشراء والتسعير الحر',
    titleEn: 'Unified Cartel Bulk 2.0: Sell & Buy Order Book with Open Dollar Pricing',
    summaryAr:
      'دمج بورصة الجملة وحاويات الكارتيل في دفتر أوامر واحد نظيف يفتح من Rank 3+، مع إمكانية طرح عروض شراء بضمان مسترد 100%، تسعير مفتوح بالدولار ($)، وإلغاء فوري من واجهة الصفقات.',
    summaryEn:
      'Unifies Local Wholesale and Cartel Bulk into a single Rank 3+ Order Book supporting both Sell Orders and Escrow-backed Buy Orders, open custom dollar ($) pricing, continuous AI demand elasticity, and instant Cancel controls.',
    highlights: [
      {
        kind: 'feature',
        ar: 'عروض الشراء المضمونة (Cartel Buy Orders): اطرح عرض شراء لأي سلعة (25+ وحدة) بالسعر الذي تحدده، فيُحجز الضمان (Escrow) ليبيع لك مورّدو الـ AI أو اللاعبون الأونلاين مباشرةً، ويُسترد الضمان 100% عند الإلغاء أو انتهاء المدة.',
        en: 'Escrow-Backed Buy Orders: Post a 25+ unit Buy Order for any commodity at your target dollar price so AI suppliers or online players can sell straight into your order — with 100% Escrow refund on Cancel or expiry.',
      },
      {
        kind: 'feature',
        ar: 'تسعير مفتوح بالدولار ($) بدل شرائح Undercut: أزيلت شرائح (-10%/0%/+10%) بالكامل لصالح خانة سعر حر بالدولار مع أزرار مساعدة بسعر السوق ومعاينة فورية لاحتمال تنفيذ الـ AI يوميًا (Fill %/d).',
        en: 'Open Custom Dollar ($) Pricing: Replaced rigid Undercut/Market/Premium tiers with a free dollar price input, market-anchor quick buttons, and a live daily AI Fill Chance (%) preview.',
      },
      {
        kind: 'feature',
        ar: 'إلغاء فوري آمن من واجهة الصفقات (Cancel): زر إلغاء مباشر على كل عرض بيع أو شراء — يعيد البضاعة للمخزن أو الشنطة في البيع، ويعيد 100% من الضمان المحجوز في الشراء.',
        en: 'Instant Order Cancellation: Cancel any active Sell or Buy order directly from the Order Book — returning cargo to Stash/Pocket for Sell orders and refunding 100% Escrow for Buy orders.',
      },
      {
        kind: 'improvement',
        ar: 'تنظيف واجهة السوق وحماية صافي الثروة والإفلاس: إزالة تبويب Local Wholesale المكرر، وحماية الصفقات والضمانات النشطة من الإفلاس الكاذب على Legendary، وتحديث الكوديكس والأكاديمية التفاعلية بالكامل.',
        en: 'Streamlined Market UI & Integrity Hardening: Removed duplicate Local Wholesale UI, protected active orders/escrow from false Legendary bankruptcy, prevented custom-price Net Worth inflation, and synced Codex & Academy.',
      },
    ],
  },
  {
    version: 'v2.3.0',
    date: '2026-12-09',
    badgeAr: 'تحديث 2.3',
    badgeEn: 'UPDATE 2.3',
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
