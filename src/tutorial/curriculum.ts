import {
  BANK_CONSTANTS,
  FRONT_UPGRADES,
  getTotalArsenalAmmo,
  getTotalArsenalWeapons,
  normalizeGangState,
} from '../data/upgrades';
import { HEAT_OPS_CONFIG, isLayingLow } from '../engine/heatOps';
import { createRaidEncounter } from '../engine/combat';
import {
  createBeginnerPreset,
  createMasterPreset,
  createOperatorPreset,
  createSovereignV2Preset,
  createSyndicatePreset,
} from './presets';
import { TutorialChapter, TutorialChapterId } from './types';

function totalInventoryQty(inv: Record<string, { qty: number }> | undefined): number {
  return Object.values(inv || {}).reduce((sum, item) => sum + (item?.qty || 0), 0);
}

const FRONT_LV2_COST = FRONT_UPGRADES[1]?.cost ?? 25_000;
const CTR_THRESHOLD = BANK_CONSTANTS.ctrDepositThreshold;

export const TUTORIAL_CHAPTERS: TutorialChapter[] = [
  {
    id: 'beginner',
    level: 1,
    badgeAr: 'المستوى 1 • مبتدئ',
    badgeEn: 'Lv.1 • Beginner',
    titleAr: 'أساسيات الشارع والربح الأول',
    titleEn: 'Street Basics & First Profit',
    subtitleAr: 'اقرأ الأرقام، اشترِ رخيصًا، سافر، بِع بربح، وافهم السجل الأسود.',
    subtitleEn: 'Read telemetry, buy low, travel, sell high, and audit your first day in the Ledger.',
    briefingAr:
      'مرحبًا بك في أكاديمية Black Ledger! في هذا الفصل ستتعلّم الدورة الأساسية لبناء ثروتك الأولى داخل المدينة بدون أي مخاطرة على حفظك الحقيقي.',
    briefingEn:
      'Welcome to the Black Ledger Command Academy! In this chapter you will master the core buy-travel-sell-audit loop safely without touching your real campaign save.',
    masteryTakeawaysAr: [
      'اشترِ دائمًا من الأحياء الرخيصة (البرونكس) وبِع في الأحياء الفاخرة (مانهاتن)، لكن راقب ارتفاع الـ Heat في مانهاتن.',
      'راقب وزن الشنطة (Cargo) والتشبّع (Saturation)؛ بيع كميات ضخمة من نفس السلعة يكسر سعرها مؤقتًا.',
      'افتح السجل الأسود (Ledger) بانتظام لتعرف بالضبط لماذا تغيّر رصيدك وحرارتك في كل يوم.',
      'يمكنك العودة للقائمة الرئيسية أو تخصيص اسم شخصيتك وصورتك ولقبك وإنجازاتك الدائمة في أي وقت من «ملف الزعيم (Boss Profile)» (كما يُمنح وسام خريج الأكاديمية عند إتمام 5/5 فصول).',
    ],
    masteryTakeawaysEn: [
      'Buy cheap in The Bronx and flip in Manhattan—but watch Manhattan’s aggressive police Heat multiplier.',
      'Watch Cargo weight and market Saturation; dumping huge volumes crashes local prices temporarily.',
      'Open the Black Ledger regularly to see the exact Opening → Closing bridge for both Cash and Heat.',
      'Return to the Main Menu or customize your Dealer Name, Portrait, Title & Achievements anytime inside Boss Profile (completing all 5 Academy chapters unlocks the Academy Graduate achievement).',
    ],
    accentColor: 'emerald',
    createPreset: createBeginnerPreset,
    steps: [
      {
        id: 'beg-1-telemetry',
        chapterId: 'beginner',
        mode: 'info',
        target: 'topbar-telemetry',
        requiredTab: 'market',
        titleAr: '1. لوحة القيادة المالية والخطر',
        titleEn: '1. Financial & Risk Telemetry Bar',
        bodyAr:
          'هذا الشريط هو بوصلتك الدائمة: «الكاش القذر» للشارع، «الكاش النظيف» للبنك والواجهات، «الثروة (Net Worth)» لقياس قوتك الإجمالية، وشارات المنظومة الأمنية الثلاثية: الحرارة اللحظية (Heat) + نجوم المطلوبية (Wanted ★) + سمعة المافيا (Infamous ◄► Untouchable).',
        bodyEn:
          'This bar is your live radar: Dirty Cash fuels street deals, Clean Cash unlocks banking & fronts, Net Worth tracks empire equity, alongside the 3-Pillar pills: Tactical Heat + Wanted Stars (★) + Mafia Standing (Infamous ◄► Untouchable).',
        proTipAr:
          'تجنب إنهاء اليوم وحرارتك 55% فأعلى بدون حماية — عند 55% تبدأ مداهمات الشرطة، وعند 76% يتدخل الـ FBI!',
        proTipEn:
          'Avoid ending days at 55%+ Heat without defense—Police raids begin at 55%, and FBI raids escalate at 76%+!',
      },
      {
        id: 'beg-2-buy-cheap',
        chapterId: 'beginner',
        mode: 'action',
        target: 'market-street-panel',
        requiredTab: 'market',
        titleAr: '2. اشترِ أول شحنة رخيصة في البرونكس',
        titleEn: '2. Buy Your First Discount Lot in The Bronx',
        bodyAr:
          'أنت الآن في حي «البرونكس» — أرخص سوق محلي للشراء. اختر أي سلعة رخيصة (مثل القنب Weed أو السبايس Spice) واشترِ منها كمية مناسبة لتبدأ أول صفقة — وتذكّر أن لكل سلعة حجم سوق خاص بها يحكم الحرارة والتشبّع والعطش!',
        bodyEn:
          'You are currently in The Bronx—the cheapest local buying hub. Pick any affordable commodity (like Weed or Spice) and buy a starter lot—each item has its own market scale governing Heat, Saturation & Thirst!',
        actionPromptAr: 'اشترِ وحدة واحدة على الأقل من أي سلعة في السوق.',
        actionPromptEn: 'Buy at least 1 unit of any commodity in the Street Market.',
        isCompleted: (state, baseline) =>
          totalInventoryQty(state.inventory) > totalInventoryQty(baseline.inventory),
      },
      {
        id: 'beg-3-inspect-cargo',
        chapterId: 'beginner',
        mode: 'action',
        target: 'topbar-cargo',
        titleAr: '3. افحص بيان الشحنة (Cargo Manifest)',
        titleEn: '3. Inspect Your Cargo Manifest',
        bodyAr:
          'بضاعتك الآن داخل شنطتك! اضغط على شارة «الشحن (Cargo)» في الشريط العلوي لترى متوسط تكلفة الشراء (Avg Cost) والربح غير المحقّق، ولتتعلم لاحقًا كيف تفرّغ بضاعة للطوارئ.',
        bodyEn:
          'Your goods are now in your pocket! Click the Cargo pill in the Top Bar to inspect average purchase cost, live unrealized P&L, and emergency dump controls.',
        actionPromptAr: 'اضغط على زر الشحن (Cargo) في الشريط العلوي.',
        actionPromptEn: 'Click the Cargo pill in the Top Bar to open Cargo Manifest.',
        isCompleted: (_state, _baseline, ui) => ui.openModal === 'cargo',
      },
      {
        id: 'beg-4-go-travel',
        chapterId: 'beginner',
        mode: 'action',
        target: 'nav-travel',
        titleAr: '4. افتح خريطة السفر (24 مدينة)',
        titleEn: '4. Open the Travel Map (24 Cities)',
        bodyAr:
          'الشراء الرخيص نصف اللعبة فقط — النصف الثاني هو السفر إلى سوق يدفع أعلى سعر! أغلق نافذة الشحن وانتقل إلى تبويب «السفر (Map)».',
        bodyEn:
          'Buying low is half the game—flipping in a high-paying district is how empires scale! Close Cargo and open the Map / Travel tab.',
        actionPromptAr: 'افتح تبويب السفر (Map).',
        actionPromptEn: 'Switch to the Travel / Map tab.',
        isCompleted: (_state, _baseline, ui) => ui.activeTab === 'travel',
      },
      {
        id: 'beg-5-fly-manhattan',
        chapterId: 'beginner',
        mode: 'action',
        target: 'travel-city-manhattan',
        requiredTab: 'travel',
        titleAr: '5. انتقل إلى مانهاتن (سفر محلي مجاني)',
        titleEn: '5. Move to Manhattan (Free Local Transit)',
        bodyAr:
          'السفر بين الأحياء المحلية (البرونكس، مانهاتن، الميناء المحلي) مجاني ($0) وبدون جمارك! اضغط على «مانهاتن» للاستفادة من أسعارها الفاخرة (تأخذ يومًا واحدًا).',
        bodyEn:
          'Moving between local districts (Bronx, Manhattan, Local Docks) costs $0 with 0% customs! Click Manhattan to flip your cargo at luxury prices (takes 1 day).',
        proTipAr:
          'لاحظ بطاقة معاينة الأرباح تحت كل مدينة قبل السفر — تحسب لك الربح المتوقع بدقة حسب طلب المدينة الفعلي.',
        proTipEn:
          'Check the cargo payout preview on each city card before departing—it factors in real local demand caps.',
        actionPromptAr: 'سافر إلى مانهاتن (Manhattan).',
        actionPromptEn: 'Travel to Manhattan.',
        isCompleted: (state) => state.cityId === 'manhattan',
      },
      {
        id: 'beg-6-sell-profit',
        chapterId: 'beginner',
        mode: 'action',
        target: 'market-street-panel',
        requiredTab: 'market',
        titleAr: '6. بِع شحنتك وحقّق أول ربح!',
        titleEn: '6. Sell Your Cargo for Profit!',
        bodyAr:
          'وصلت مانهاتن! ارجع لتبويب «السوق» وبِع البضاعة التي اشتريتها. لاحظ ارتفاع الـ Heat قليلاً — كل صفقة تترك أثرًا أمنيًا ومانهاتن شرطتها أشد (1.65×).',
        bodyEn:
          'Welcome to Manhattan! Switch back to Market and sell your inventory. Notice your Heat rising—every trade leaves a footprint, especially under Manhattan’s 1.65× police multiplier.',
        actionPromptAr: 'بِع أي كمية من بضاعتك داخل مانهاتن.',
        actionPromptEn: 'Sell at least 1 unit of your cargo in Manhattan.',
        isCompleted: (state, baseline) =>
          (state.ledger?.stats?.totalTradeRevenue ?? 0) >
          (baseline.ledger?.stats?.totalTradeRevenue ?? 0),
      },
      {
        id: 'beg-7-advance-day',
        chapterId: 'beginner',
        mode: 'action',
        target: 'pager-advance-day',
        titleAr: '7. أنهِ اليوم وتابع التبريد والمصاريف',
        titleEn: '7. End the Day & Watch Cooling + Upkeep',
        bodyAr:
          'اضغط «+1 يوم» من لوحة البيجر (أو الشريط السفلي على الموبايل). في نهاية كل يوم تُسحب مصاريف التشغيل الثابتة، وتبرد حرارتك تلقائيًا، وتتحدث أسعار السوق والأحداث العالمية.',
        bodyEn:
          'Press "+1 Day" in the Pager panel (or bottom dock on mobile). Each night settles fixed upkeep, cools your Heat, refreshes prices, and ticks global events.',
        actionPromptAr: 'أنهِ يومًا واحدًا (+1 Day).',
        actionPromptEn: 'Advance 1 day (+1 Day).',
        isCompleted: (state, baseline) => state.day > baseline.day,
      },
      {
        id: 'beg-8-open-ledger',
        chapterId: 'beginner',
        mode: 'action',
        target: 'topbar-ledger',
        titleAr: '8. افتح السجل الأسود (Audit Ledger v3)',
        titleEn: '8. Audit Your Day in the Black Ledger',
        bodyAr:
          'آخر خطوة للمبتدئ: اضغط «السجل (Ledger)» في الشريط العلوي. هنا ترى «التقرير اليومي» وجسر الرصيد (البداية ← النهاية) وأسباب تغيّر كل دولار وكل درجة Heat!',
        bodyEn:
          'Final Beginner step: open the Ledger button in the Top Bar. Inspect your Daily Dossier to see the exact Opening → Closing bridge for every dollar and every point of Heat!',
        actionPromptAr: 'افتح نافذة السجل (Ledger).',
        actionPromptEn: 'Open the Black Ledger modal.',
        isCompleted: (_state, _baseline, ui) => ui.openModal === 'ledger',
      },
    ],
  },

  {
    id: 'operator',
    level: 2,
    badgeAr: 'المستوى 2 • مشغّل محترف',
    badgeEn: 'Lv.2 • Operator',
    titleAr: 'المال النظيف، البنك، وإدارة الخطر',
    titleEn: 'Clean Money, Banking & Heat Control',
    subtitleAr: 'رقِّ واجهتك الشرعية، اغسل الكاش بذكاء، استثمر، ونجُ من مداهمة الشرطة.',
    subtitleEn: 'Upgrade your Legal Front, launder cleanly, earn bank yield, use Heat Ops, and survive a raid.',
    briefingAr:
      'الكاش القذر سهل المصادرة ولا يُقبل في البنوك أو صفقات التمويه الفيدرالية. في هذا الفصل ستبني غطاءك القانوني، وتتحكم في الـ Heat والشك المالي (Suspicion)، وتواجه أول كبسة شرطة بأمان.',
    briefingEn:
      'Dirty cash gets seized on arrest and cannot fund bank yields or federal fixers. Here you will scale your Legal Front, manage Heat & Suspicion, and survive your first Police Raid.',
    masteryTakeawaysAr: [
      `تجاوز السقف اليومي للغسيل أو إيداع $${CTR_THRESHOLD.toLocaleString()}+ نقدًا في البنوك يرفع الشك المالي (Suspicion) — أبقِه تحت 65% لتفادي التفتيش الضريبي.`,
      `وضع الاختفاء (Go Dark) يبرّد فورًا -${HEAT_OPS_CONFIG.goDarkImmediateCool}% ثم -${HEAT_OPS_CONFIG.goDarkDailyCool}%/يوم ويخفض خطر المداهمة -65%، لكنه يكلف $${HEAT_OPS_CONFIG.goDarkDailyUpkeep}/يوم.`,
      'تذكّر دائمًا: أموال البنك والأوفشور محمية من الهروب ومن احتجاز الشرطة القصير.',
    ],
    masteryTakeawaysEn: [
      `Exceeding your daily Front cap or depositing $${CTR_THRESHOLD.toLocaleString()}+ triggers CTR Suspicion—keep Suspicion under 65% to dodge Tax Audits.`,
      `Go Dark cools -${HEAT_OPS_CONFIG.goDarkImmediateCool}% instantly plus -${HEAT_OPS_CONFIG.goDarkDailyCool}%/d extra cooling and -65% raid risk at $${HEAT_OPS_CONFIG.goDarkDailyUpkeep}/d upkeep.`,
      'Bank Checking and Offshore funds survive Tactical Escapes and Police custody.',
    ],
    accentColor: 'sky',
    createPreset: createOperatorPreset,
    steps: [
      {
        id: 'op-1-open-bank',
        chapterId: 'operator',
        mode: 'action',
        target: 'nav-bank',
        titleAr: '1. افتح تبويب البنك والواجهة الشرعية',
        titleEn: '1. Open the Bank & Legal Front Tab',
        bodyAr:
          'في هذا السيناريو معك $48,000 كاش قذر، $18,000 كاش نظيف، وحرارتك 62% (نطاق خطر الشرطة!). افتح تبويب «البنك (Bank)» أولًا لبناء غطائك القانوني.',
        bodyEn:
          'You start with $48k Dirty Cash, $18k Clean Cash, and 62% Heat (Police raid territory!). Open the Bank tab first to build legal cover.',
        actionPromptAr: 'انتقل إلى تبويب البنك (Bank).',
        actionPromptEn: 'Switch to the Bank tab.',
        isCompleted: (_state, _baseline, ui) => ui.activeTab === 'bank',
      },
      {
        id: 'op-2-upgrade-front',
        chapterId: 'operator',
        mode: 'action',
        target: 'bank-upgrade-front',
        requiredTab: 'bank',
        titleAr: '2. رقِّ الواجهة الشرعية إلى Lv.2',
        titleEn: '2. Upgrade Your Legal Front to Lv.2',
        bodyAr:
          `الواجهة الشرعية ترفع سقف الغسيل الآمن وتقلل عمولته، وتمنحك دخلاً سلبيًا يوميًا نظيفًا، وتفتح لاحقًا خيار «حرق الملف الفيدرالي». رقِّ الواجهة الآن ($${FRONT_LV2_COST.toLocaleString()}).`,
        bodyEn:
          `A stronger Legal Front raises your safe laundering cap, lowers laundering fees, generates daily Clean passive income, and unlocks Burn the Dossier. Upgrade it now ($${FRONT_LV2_COST.toLocaleString()}).`,
        actionPromptAr: 'اضغط زر ترقية الواجهة الشرعية.',
        actionPromptEn: 'Click the Upgrade Legal Front button.',
        isCompleted: (state, baseline) => state.frontLevel > baseline.frontLevel,
      },
      {
        id: 'op-3-launder-cash',
        chapterId: 'operator',
        mode: 'action',
        target: 'bank-front-card',
        requiredTab: 'bank',
        titleAr: '3. اغسل جزءًا من الكاش القذر بأمان',
        titleEn: '3. Launder Dirty Cash Safely',
        bodyAr:
          'استخدم صندوق «غسيل الأموال» لتحويل جزء من الكاش القذر إلى «كاش نظيف». الالتزام بسقف الغسيل اليومي الآمن يبقي الشك المالي (Suspicion) منخفضًا.',
        bodyEn:
          'Use the Money Laundering panel to convert Dirty Cash into Clean Cash. Staying within your daily Safe Cap prevents Suspicion spikes.',
        proTipAr:
          `إيداع $${CTR_THRESHOLD.toLocaleString()}+ نقدًا في الحساب الجاري دفعة واحدة يطلق تقرير CTR (+4% شك مالي) — وزّع إيداعاتك تحت هذا الحد!`,
        proTipEn:
          `Depositing $${CTR_THRESHOLD.toLocaleString()}+ cash at once triggers a CTR audit flag (+4% Suspicion)—structure deposits below that threshold!`,
        actionPromptAr: 'قم بعملية غسيل أموال واحدة على الأقل.',
        actionPromptEn: 'Execute at least one Money Laundering transaction.',
        isCompleted: (state, baseline) => state.launderedToday > baseline.launderedToday,
      },
      {
        id: 'op-4-open-cd',
        chapterId: 'operator',
        mode: 'action',
        target: 'bank-credit-card',
        requiredTab: 'bank',
        titleAr: '4. استخدم الائتمان البنكي المخصّص',
        titleEn: '4. Draw a Custom Bank Credit Line',
        bodyAr:
          'بمجرد ترقية واجهتك الشرعية إلى Lv.2+، يفتح لك البنك خط ائتمان رسمي بمدة ومبلغ تختارهما بنفسك بفائدة أقل بكثير من المرابي! اسحب قرضًا بنكيًا مخصّصًا للحساب الجاري.',
        bodyEn:
          'Once your Legal Front reaches Lv.2+, the bank unlocks Custom Bank Credit Lines with your chosen amount and repayment term at far lower rates than street loan sharks. Draw a Bank Credit Line into Checking.',
        actionPromptAr: 'اسحب قرضًا بنكيًا مخصّصًا (Draw Bank Credit).',
        actionPromptEn: 'Draw a Custom Bank Credit Line.',
        isCompleted: (state, baseline) =>
          (state.bank?.creditLoans?.length ?? 0) > (baseline.bank?.creditLoans?.length ?? 0) ||
          (state.bank?.lendingContracts?.length ?? 0) > (baseline.bank?.lendingContracts?.length ?? 0) ||
          (state.frontMode ?? 'balanced') !== (baseline.frontMode ?? 'balanced'),
      },
      {
        id: 'op-5-open-heat-ops',
        chapterId: 'operator',
        mode: 'action',
        target: 'topbar-heat',
        titleAr: '5. افتح غرفة التمويه (Heat Ops)',
        titleEn: '5. Open Counter-Surveillance (Heat Ops)',
        bodyAr:
          'حرارتك حاليًا فوق 55% — يعني أي ليلة ممكن تجيلك مداهمة! اضغط على شارة «Heat» الملتهبة في الشريط العلوي لفتح غرفة التمويه والتبريد التكتيكي.',
        bodyEn:
          'Your Heat is above 55%—meaning nightly raids can strike! Click the glowing Heat pill in the Top Bar to open Counter-Surveillance (Heat Ops).',
        actionPromptAr: 'اضغط على شارة Heat في الشريط العلوي.',
        actionPromptEn: 'Click the Heat pill in the Top Bar.',
        isCompleted: (_state, _baseline, ui) => ui.openModal === 'heat',
      },
      {
        id: 'op-6-use-heat-op',
        chapterId: 'operator',
        mode: 'action',
        target: 'heat-godark-btn',
        requiredModal: 'heat',
        titleAr: '6. نفّذ عملية تبريد (Go Dark أو Burn Dossier)',
        titleEn: '6. Trigger Cooling (Go Dark or Burn Dossier)',
        bodyAr:
          'لديك خياران قويان: «الاختفاء (Go Dark)» يبرّد فورًا -14% ثم -10%/يوم لـ 3 أيام حتى 0% ويجمّد نشاط الشارع، أو «طمس الملف الفيدرالي (Burn Dossier)» يبرّد -20% Heat ويشطب -220 نقطة مطلوبية فورًا بالكاش النظيف دون توقف!',
        bodyEn:
          'You have two strong tools: Go Dark cools -14% instantly + -10%/d for 3 days all the way to 0% (pausing street ops), while Burn the Dossier cuts -20% Heat & -220 Wanted Points immediately using Clean Cash with zero downtime!',
        actionPromptAr: 'فعّل Go Dark أو احرق الملف الفيدرالي (Burn Dossier).',
        actionPromptEn: 'Activate Go Dark or execute Burn the Dossier.',
        isCompleted: (state, baseline) =>
          isLayingLow(state) || state.heat < baseline.heat - 10,
      },
      {
        id: 'op-7-survive-raid',
        chapterId: 'operator',
        mode: 'action',
        target: 'raid-options',
        titleAr: '7. تدريب حي: النجاة من كبسة شرطة!',
        titleEn: '7. Live Drill: Survive a Police Raid!',
        bodyAr:
          'إنذار أحمر! فعّلنا لك الآن مداهمة شرطة تدريبية. لديك 4 حلول: الهروب التكتيكي، الاشتباك المسلح (يحتاج مقاتلين)، كبش فداء، أو الرشوة الطارئة (نسبة قبول عالية مع الشرطة: 88%!). اختر خطتك للنجاة.',
        bodyEn:
          'RED ALERT! We triggered a safe training Police Raid. Compare your 4 survival options: Tactical Escape, Firefight (needs fighters), Fall Guy, or Emergency Bribe (high 88% Police odds!). Resolve the raid now.',
        onEnterState: (state) => {
          if (state.activeRaid || state.activeTrial) return state;
          const boosted = { ...state, dirtyCash: Math.max(state.dirtyCash, 25_000) };
          return {
            ...boosted,
            activeRaid: createRaidEncounter(
              boosted,
              'police',
              'تدريب حي: فرقة مكافحة المخدرات طوّقت الحي!',
              'Training Drill: Local narcotics squad surrounded your block!',
              'player'
            ),
          };
        },
        actionPromptAr: 'احسم المداهمة (والمحاكمة إن حدثت) لتعود بأمان.',
        actionPromptEn: 'Resolve the active Raid (and Trial if arrested) to continue.',
        isCompleted: (state, baseline) =>
          !state.activeRaid &&
          !state.activeTrial &&
          (state.ledger?.seq ?? 0) > (baseline.ledger?.seq ?? 0),
      },
      {
        id: 'op-8-operator-review',
        chapterId: 'operator',
        mode: 'info',
        target: 'topbar-ledger',
        titleAr: '8. ممتاز! أتقنت إدارة الخطر والمال النظيف',
        titleEn: '8. Well Done! Risk & Clean Money Mastered',
        bodyAr:
          'كل خطوة نفّذتها (الترقية، الغسيل، خط الائتمان البنكي، وحل المداهمة) سُجّلت فورًا في السجل الأسود. وتذكّر: لإدارة نجوم المطلوبية (0★–5★)، وجمع ملفات Kompromat وتجنيد جواسيس أحياء لمدة 18 يومًا (Mole Network 2.0 بأوامر ميدانية نشطة وإنقاذات حقيقية وإدارة انكشاف الشؤون الداخلية)، افتح قسم «القانون (Law)» في التبويب السابع!',
        bodyEn:
          'Every move you just made—Front upgrade, laundering, Bank Credit Line, and raid outcome—is audited in your Black Ledger. Remember: to manage Wanted Stars (0★–5★), gather Kompromat, and recruit 18-day living Moles (Mole Network 2.0 with active field favors, verified intercept saves & Internal Affairs exposure control), open the 7th tab: Law Enforcement!',
      },
    ],
  },

  {
    id: 'syndicate',
    level: 3,
    badgeAr: 'المستوى 3 • زعيم كارتل',
    badgeEn: 'Lv.3 • Syndicate',
    titleAr: 'العصابة، المخازن، المصانع والتهريب الدولي',
    titleEn: 'Crew, Arsenal, Stash Houses & Facilities',
    subtitleAr: 'ابنِ جيشك المسلح، احتكر السوق بالمخازن السرية، أنشئ أول مصنع، وهرّب دوليًا.',
    subtitleEn: 'Recruit & arm fighters, open a Stash House, build a production facility, and run cross-border cargo.',
    briefingAr:
      'الربح الكبير يبدأ عندما تتحول من «بائع فردي» إلى «منظمة». في هذا الفصل ستبني جناحك القتالي، وتفتتح مخزنًا سريًا لتعطيش السوق، وتبني أول منشأة إنتاجية، وتخترق الحدود الدولية.',
    briefingEn:
      'True wealth begins when you shift from solo hustler to organized syndicate. Recruit armed enforcers, open a Stash House, construct your first production facility, and cross international customs.',
    masteryTakeawaysAr: [
      'السلاح بدون ذخيرة أو بدون مقاتلين لا يضيف قوة نارية — اربط دائمًا بين المقاتلين + الأسلحة + الذخيرة والصيانة.',
      'المخازن السرية (Stash Houses) تسحب البضاعة من السوق وتبني «عطش السوق (Thirst)» الذي يرفع الأسعار حتى 2.6×.',
      'المصانع الإنتاجية تمنحك بضاعة بنقاء فائق (حتى 1.38× سعر!) وتنقسم لـ 3 فيزيائيات: زراعية، كيميائية (تستفيد من السلائف)، ودوائية.',
    ],
    masteryTakeawaysEn: [
      'Unloaded guns or unarmed fighters give minimal combat power—balance Fighters + Weapons + Ammo + Maintenance.',
      'Stash Houses pull supply off the street to build Drought Thirst—driving local prices up to 2.6×.',
      'Facilities produce high-purity goods (up to 1.38× price!) across 3 physics models: Agricultural, Chemical (Precursors), and Pharma.',
    ],
    accentColor: 'amber',
    createPreset: createSyndicatePreset,
    steps: [
      {
        id: 'syn-1-open-gang',
        chapterId: 'syndicate',
        mode: 'action',
        target: 'nav-gang',
        titleAr: '1. افتح غرفة عمليات العصابة (Gang)',
        titleEn: '1. Open the Gang & Syndicate War Room',
        bodyAr:
          'للوقوف في وجه مداهمات الشرطة والـ FBI وحماية مصانعك، تحتاج إلى مقاتلين وتسليح حقيقي. افتح تبويب «العصابة (Gang)».',
        bodyEn:
          'To repel raids and guard your production facilities, you need armed fighters. Open the Gang tab.',
        actionPromptAr: 'افتح تبويب العصابة (Gang).',
        actionPromptEn: 'Switch to the Gang tab.',
        isCompleted: (_state, _baseline, ui) => ui.activeTab === 'gang',
      },
      {
        id: 'syn-2-hire-fighter',
        chapterId: 'syndicate',
        mode: 'action',
        target: 'gang-hire-soldiers',
        requiredTab: 'gang',
        titleAr: '2. جنّد أول مقاتل في الجناح القتالي',
        titleEn: '2. Recruit Your First Combat Fighter',
        bodyAr:
          'المقاتلون (4 رتب متدرجة من Street Soldiers حتى SpecOps) هم خط دفاعك الأول في الاشتباكات وحماية المصانع، بينما الموزّعون (Runners) يضاعفون سعة الشنطة ويقللون Heat الصفقات.',
        bodyEn:
          'Combat Fighters (4 ranks from Street Soldiers to SpecOps) win firefights and garrison factories, while Runners expand Cargo capacity and reduce trade Heat.',
        actionPromptAr: 'جنّد مقاتلاً واحدًا على الأقل (مثل Street Soldiers).',
        actionPromptEn: 'Hire at least 1 Combat Fighter.',
        isCompleted: (state, baseline) =>
          normalizeGangState(state.gang).enforcers >
          normalizeGangState(baseline.gang).enforcers,
      },
      {
        id: 'syn-3-arm-arsenal',
        chapterId: 'syndicate',
        mode: 'action',
        target: 'gang-subtab-arsenal',
        requiredTab: 'gang',
        titleAr: '3. سلّح رجالك بالعتاد والذخيرة',
        titleEn: '3. Buy Weapons & Ammo in the Arsenal',
        bodyAr:
          'انتقل للتبويب الفرعي «الترسانة والذخيرة (Arsenal & Ammo)»، اشترِ سلاحًا واحدًا (مثل 9mm Pistol أو Tactical Shotgun) ثم زوّده بالذخيرة. يعمل التسليح بقاعدة 1:1 (سلاح واحد جاهز بذخيرة وحالة > 10% لكل مقاتل)!',
        bodyEn:
          'Open the "Arsenal & Ammo" sub-tab, buy at least 1 weapon (e.g., 9mm Pistol or Shotgun), and restock ammo. Weapons equip strictly 1:1 per fighter (requiring sufficient ammo & Condition > 10%)!',
        actionPromptAr: 'اشترِ سلاحًا واحدًا على الأقل مع ذخيرته.',
        actionPromptEn: 'Buy at least 1 weapon and restock ammo for it.',
        isCompleted: (state) => {
          const g = normalizeGangState(state.gang);
          return (
            getTotalArsenalWeapons(g.arsenal) > 0 && getTotalArsenalAmmo(g.arsenal) > 0
          );
        },
      },
      {
        id: 'syn-4-open-stash',
        chapterId: 'syndicate',
        mode: 'action',
        target: 'market-subtab-stash',
        requiredTab: 'market',
        titleAr: '4. افتح مخزنًا سريًا (Stash House)',
        titleEn: '4. Open a City Stash House',
        bodyAr:
          'انتقل إلى تبويب «السوق» ← التبويب الفرعي «المخزن (Stash)» واضغط «فتح مخزن». المخزن السري يحفظ بضاعتك محليًا بأمان، يفعّل البيع التدريجي (Auto-Drip)، ويشعل «عطش السوق» لمضاعفة الأسعار!',
        bodyEn:
          'Go to Market → "Stash" sub-tab and click Open Stash. Stash Houses hold bulk inventory off-market, run daily Auto-Drip sales, and build Drought Thirst for huge price spikes!',
        actionPromptAr: 'افتح مخزنًا سريًا في مدينتك الحالية.',
        actionPromptEn: 'Open a Stash House in your current city.',
        isCompleted: (state, baseline) =>
          Object.keys(state.stashHouses || {}).length >
          Object.keys(baseline.stashHouses || {}).length,
      },
      {
        id: 'syn-5-open-assets',
        chapterId: 'syndicate',
        mode: 'action',
        target: 'nav-assets',
        titleAr: '5. افتح تبويب الأصول والمصانع (Assets)',
        titleEn: '5. Open Production Assets Tab',
        bodyAr:
          'الآن خطوة الانتقال للمستوى الصناعي: بدل الشراء من السوق فقط، اصنع بضاعتك بنقاء عالٍ وتكلفة أقل! افتح تبويب «الأصول (Assets)».',
        bodyEn:
          'Time to go industrial: instead of buying street stock, manufacture high-purity product at lower cost! Switch to the Assets tab.',
        actionPromptAr: 'افتح تبويب الأصول (Assets).',
        actionPromptEn: 'Switch to the Assets tab.',
        isCompleted: (_state, _baseline, ui) => ui.activeTab === 'assets',
      },
      {
        id: 'syn-6-build-asset',
        chapterId: 'syndicate',
        mode: 'action',
        target: 'assets-blueprints',
        requiredTab: 'assets',
        titleAr: '6. ابنِ أول منشأة إنتاجية!',
        titleEn: '6. Build Your First Production Facility!',
        bodyAr:
          'اختر أي مخطط منشأة متاح في الكتالوج أدناه (مثل مزرعة القنب أو معمل صناعي) واضغط بناء. تُحسب الدفعات الجزئية تناسبيًا دون هدر، وعند امتلاء المخزن تدخل تلقائيًا وضع Standby (30% مصاريف و0% شك مالي) ويمكنك تصدير إنتاجها مباشرةً عبر «حاويات الكارتيل»!',
        bodyEn:
          'Choose any available blueprint below (e.g., Cannabis Estate or Synthetic Lab) and build it. Partial batches prorate costs proportionally with zero waste, full storage auto-throttles to 30% Standby OpEx with 0% Audit Suspicion, and you can export output directly via Cartel Bulk contracts!',
        proTipAr:
          'للمعامل الكيميائية: اشترِ براميل «السلائف الكيميائية (Precursors)» من الموانئ لتخفيض تكلفة الدفعة -25% ومنع ارتفاع حرارة الموقع!',
        proTipEn:
          'For Chemical labs: stock up on Precursor Drums at port hubs to slash batch cost by -25% and avoid Site Heat spikes!',
        actionPromptAr: 'ابنِ منشأة إنتاجية واحدة على الأقل.',
        actionPromptEn: 'Construct at least 1 production facility.',
        isCompleted: (state, baseline) =>
          (state.assets?.length ?? 0) > (baseline.assets?.length ?? 0),
      },
      {
        id: 'syn-7-intl-smuggle',
        chapterId: 'syndicate',
        mode: 'action',
        target: 'travel-bribe-toggle',
        requiredTab: 'travel',
        titleAr: '7. نفّذ عملية تهريب دولي عبر الجمارك',
        titleEn: '7. Execute an International Smuggling Flight',
        bodyAr:
          'معك الآن 12 وحدة كوكايين في جيبك وجواز سفر مزور! افتح تبويب «السفر»، جرّب تفعيل خيار «رشوة الجمارك (-55% خطر)» إن أردت، ثم سافر لأي مدينة دولية (مثل ميامي أو مرسيليا أو زيورخ).',
        bodyEn:
          'You have 12x Cocaine in pocket and a Fake Passport! Open Travel, optionally toggle Customs Bribe (-55% risk), and fly to any international city (e.g. Miami, Marseille, or Zurich).',
        proTipAr:
          'انتبه: مطار سخيبول وهونج كونج يفرضان غرامة جمارك +16% إذا تجاوز وزن شنطتك 120w، وتكرار نفس المسار يرفع Route Heat!',
        proTipEn:
          'Watch out: Schiphol & Hong Kong add +16% customs risk above 120w cargo, and repeating one route builds Route Heat!',
        actionPromptAr: 'سافر إلى أي مدينة دولية.',
        actionPromptEn: 'Fly to any international city.',
        isCompleted: (state) =>
          state.cityId !== 'bronx' &&
          state.cityId !== 'manhattan' &&
          state.cityId !== 'local_docks',
      },
      {
        id: 'syn-8-syndicate-review',
        chapterId: 'syndicate',
        mode: 'info',
        target: 'topbar-telemetry',
        titleAr: '8. رائع! أصبحت تدير كارتلًا متكاملًا',
        titleEn: '8. Excellent! You Now Command a Full Syndicate',
        bodyAr:
          'لقد جمعت بين القوة النارية، المخازن السرية، الإنتاج الصناعي، والتهريب الدولي. في الفصل الرابع والأخير (Master) ستتعلّم الأوفشور، بورصة الجملة، مجلس العرّاب، وقراءة تحليلات الإمبراطورية!',
        bodyEn:
          'You now combine firepower, Stash Houses, industrial production, and global smuggling. In Chapter 4 (Master) you will master Offshore shielding, Wholesale Board, Godfather Council, and Empire Analytics!',
      },
    ],
  },

  {
    id: 'master',
    level: 4,
    badgeAr: 'المستوى 4 • ماستر',
    badgeEn: 'Lv.4 • Master',
    titleAr: 'الأوفشور، الجملة، مجلس العرّاب والتحليلات',
    titleEn: 'Offshore, Wholesale, Council & Analytics',
    subtitleAr: 'احمِ ثروتك في زيورخ، تداول بالجملة، سيطر على المجلس، وحلّل إمبراطوريتك كخبير.',
    subtitleEn: 'Shield wealth Offshore in Zurich, trade Wholesale lots, dominate the Council, and master Analytics.',
    briefingAr:
      'مرحبًا بك في مستوى النخبة! في المنظومة الثلاثية الجديدة، يبرد الـ Heat اللحظي حتى 0% عند الهدوء، بينما يصبح ملف المطلوبية (Wanted Stars) وسمعة العالم السفلي (Infamous ◄► Untouchable) هما التحدي الحقيقي أمام إمبراطوريتك.',
    briefingEn:
      'Welcome to Endgame Mastery! Under the 3-Pillar Architecture, tactical Heat cools all the way to 0% when calm, while Institutional Wanted Stars and Underworld Reputation (Infamous ◄► Untouchable) define true endgame survival.',
    masteryTakeawaysAr: [
      'الـ Heat اللحظي يبرد حتى 0% بلا أرضية ثروة أبدية؛ لكن القبض الفعلي يفتح سجل الـ Wanted Stars الذي يرفع حساسية الملاحقة ويحظر الطيران عند 3★+ بدون جواز مزوّر.',
      'حساب الأوفشور (Offshore) هو شبكة الأمان الوحيدة ضد تجميد الـ FBI ($10k+ ينقذك من Game Over)، مع مراعاة سقف السحب الآمن لعدم إثارة الشك المالي.',
      'راقب «رادار النزيف اليومي (Burn Rate)» في تحليلات السجل الأسود وتابع منافسيك في مجلس المافيا بالتخريب وشراء الأصوات.',
    ],
    masteryTakeawaysEn: [
      'Tactical Heat cools all the way to 0% with no eternal wealth floor—only actual arrests unlock high Wanted Stars (amplifying sensitivity & triggering 3★+ No-Fly watchlists).',
      'Offshore accounts are your sole FBI-freeze lifeline ($10k+ prevents Game Over), while respecting Front-backed repatriation caps to avoid Audit Suspicion.',
      'Monitor your Burn Rate & Runway radar in Ledger Analytics and outmaneuver rivals via Mafia Council lobbying & sabotage.',
    ],
    accentColor: 'fuchsia',
    createPreset: createMasterPreset,
    steps: [
      {
        id: 'mas-1-global-haven',
        chapterId: 'master',
        mode: 'info',
        target: 'topbar-telemetry',
        titleAr: '1. ميزات الملاذات المالية والأحداث العالمية',
        titleEn: '1. Financial Havens & Global Events',
        bodyAr:
          'أنت الآن في «زيورخ» أثناء حدث عالمي «نافذة تمويل ظل»! الجمع بين ميزة زيورخ (-2% رسوم أوفشور + 2× تلاشي الشك + +40% سقف غسيل) والحدث العالمي يوفّر عشرات الآلاف على التحويلات الكبيرة.',
        bodyEn:
          'You are in Zurich during a live Shadow Finance Window event! Stacking Zurich’s traits (-2% Offshore fee, 2× Suspicion decay, +40% launder cap) with the event saves tens of thousands.',
        proTipAr:
          'عند سحب أموال الأوفشور لاحقًا، سافر إلى جزر كايمان (Cayman Islands) لسحبها برسوم 0% مجانًا!',
        proTipEn:
          'When repatriating Offshore cash later, fly to Cayman Islands for a 0% withdrawal fee!',
      },
      {
        id: 'mas-2-wire-offshore',
        chapterId: 'master',
        mode: 'action',
        target: 'bank-offshore-card',
        requiredTab: 'bank',
        titleAr: '2. حوّل أموالًا إلى الأوفشور المحصّن ضد الـ FBI',
        titleEn: '2. Wire Funds to FBI-Proof Offshore',
        bodyAr:
          'افتح تبويب «البنك» ← اضغط زر التحويل من «الحساب الجاري» وحوّل مبلغًا إلى «الأوفشور السري». أي رصيد فوق $10,000 في الأوفشور ينقذك من Game Over لو خسرت محاكمة فيدرالية!',
        bodyEn:
          'Open Bank → transfer funds from Checking to Offshore. Keeping $10,000+ Offshore rescues your empire from Game Over if a Federal Trial freezes all domestic assets!',
        actionPromptAr: 'قم بحوالة جديدة إلى حساب الأوفشور (Offshore).',
        actionPromptEn: 'Wire funds from Checking into your Offshore account.',
        isCompleted: (state, baseline) =>
          (state.bank?.offshore ?? 0) > (baseline.bank?.offshore ?? 0),
      },
      {
        id: 'mas-3-wholesale-board',
        chapterId: 'master',
        mode: 'action',
        target: 'market-subtab-wholesale',
        requiredTab: 'market',
        titleAr: '3. بورصة الكارتيل الموحّدة: أوامر البيع والشراء (Cartel Bulk 2.0)',
        titleEn: '3. Cartel Bulk 2.0: Open-Price Sell & Buy Orders',
        bodyAr:
          'انتقل إلى تبويب «السوق» ← «حاويات الكارتيل (Cartel Bulk)» (تفتح من Rank 3+ بحد أدنى 25 وحدة). يمكنك الآن طرح عرض بيع أو عرض شراء بسعرك الحر بالدولار ($) مع صفر ضريبة وسطاء وإمكانية إلغاء الصفقة واسترداد الضمان بالكامل! اطرح أمر بيع أو شراء (25+ وحدة) الآن.',
        bodyEn:
          'Open Market → Cartel Bulk (unlocks at Rank 3+, min 25u). Post either a Sell Order or Escrow-backed Buy Order at your own custom dollar price ($) with 0% broker tax and instant Cancel! Post one 25+ unit Sell or Buy order now.',
        actionPromptAr: 'اطرح عرض بيع أو عرض شراء (25+ وحدة) في بورصة حاويات الكارتيل.',
        actionPromptEn: 'Post a 25+ unit Sell or Buy Order on the Cartel Bulk Exchange.',
        isCompleted: (state, baseline) =>
          (state.bulkMarket?.globalListings || []).filter((l) => l.isHuman).length >
            (baseline.bulkMarket?.globalListings || []).filter((l) => l.isHuman).length ||
          (state.wholesaleListings || []).filter((l) => l.isHuman).length >
            (baseline.wholesaleListings || []).filter((l) => l.isHuman).length,
      },
      {
        id: 'mas-4-open-council',
        chapterId: 'master',
        mode: 'action',
        target: 'nav-council',
        titleAr: '4. ادخل قسم المافيا ومجلس العرّاب (Mafia Hub)',
        titleEn: '4. Enter the Mafia Hub & Godfather Council',
        bodyAr:
          'يجمع قسم «المافيا» شريط السمعة الثنائي (Infamous ◄► Untouchable)، وعائلات المافيا السبع (هدايا، خاوة، تخريب، وشراء أصوات)، ومجلس العرّاب المدمج بداخله. افتح تبويب «المافيا (Mafia)».',
        bodyEn:
          'The unified Mafia Hub combines your bipolar Underworld Reputation (Infamous ◄► Untouchable), 7 Mafia Families diplomacy, and the integrated Godfather Council. Switch to the Mafia tab.',
        actionPromptAr: 'افتح تبويب المافيا والمجلس (Mafia).',
        actionPromptEn: 'Switch to the Mafia tab.',
        isCompleted: (_state, _baseline, ui) => ui.activeTab === 'council',
      },
      {
        id: 'mas-5-council-power',
        chapterId: 'master',
        mode: 'action',
        target: 'council-rivals',
        requiredTab: 'council',
        titleAr: '5. نفّذ مناورة سياسية: شراء صوت أو تخريب قوافل',
        titleEn: '5. Execute a Council Move: Lobby or Sabotage',
        bodyAr:
          'جرّب الضغط على «شراء صوت (Lobby)» لضمان صوت منافس في الانتخابات القادمة، أو «تخريب (Sabotage)» لتعطيل إمداده 4 أيام وإشعال عطش السوق في مدينته فورًا!',
        bodyEn:
          'Click "Lobby" to lock a rival’s vote before Election Day, or "Sabotage" to halt their supply convoys for 4 days and trigger an instant drought in their city!',
        actionPromptAr: 'اشترِ صوت منافس (Lobby) أو خرّب قوافله (Sabotage).',
        actionPromptEn: 'Lobby or Sabotage any Council Rival.',
        isCompleted: (state, baseline) => {
          const prevBribed = baseline.rivals.filter((r) => r.bribedForElection).length;
          const nowBribed = state.rivals.filter((r) => r.bribedForElection).length;
          const prevDis = baseline.rivals.filter((r) => (r.disruptedDaysLeft ?? 0) > 0).length;
          const nowDis = state.rivals.filter((r) => (r.disruptedDaysLeft ?? 0) > 0).length;
          return nowBribed > prevBribed || nowDis > prevDis;
        },
      },
      {
        id: 'mas-6-council-autovote',
        chapterId: 'master',
        mode: 'info',
        target: 'council-autovote',
        requiredTab: 'council',
        titleAr: '6. التصويت التلقائي ومراسيم العرّاب',
        titleEn: '6. Auto-Vote & Godfather Decrees',
        bodyAr:
          'عند الفوز بمنصب العرّاب تحصل على تبريد إضافي (-1.2% Heat/يوم) و4 مراسيم قوية: ضريبة السوق (إتاوة يومية)، رشوة القسم، قانون الطوارئ، أو بلاغ الـ FBI ضد منافس! في الأونلاين استخدم «التصويت التلقائي» لحماية صوتك.',
        bodyEn:
          'Winning Godfather grants -1.2%/d extra Heat cooling plus 4 Decrees: Market Tax tribute, Bribe Precinct, Martial Law, and FBI Tip-Off! In Online rooms, set Auto-Vote so you never miss a tally.',
      },
      {
        id: 'mas-7-ledger-analytics',
        chapterId: 'master',
        mode: 'action',
        target: 'topbar-ledger',
        titleAr: '7. افتح السجل الأسود وراجع تحليلات الإمبراطورية',
        titleEn: '7. Inspect Empire Analytics in Audit Ledger v3',
        bodyAr:
          'اللاعب المحترف يراقب أرقامه قبل أن يتوسع: افتح «السجل (Ledger)» وانتقل لتبويب «تحليلات الإمبراطورية (Analytics)» لترى رادار النزيف اليومي (Burn Rate)، كفاية السيولة (Runway)، وأربح السلع والمدن.',
        bodyEn:
          'Masters audit before scaling: open the Black Ledger and check the "Analytics" tab to inspect your Daily Burn Rate, Pocket & Total Runway, Trajectory Chart, and Commodity/City P&L.',
        actionPromptAr: 'افتح نافذة السجل (Ledger) لمراجعة التحليلات.',
        actionPromptEn: 'Open the Black Ledger modal to inspect Analytics.',
        isCompleted: (_state, _baseline, ui) => ui.openModal === 'ledger',
      },
      {
        id: 'mas-8-graduation',
        chapterId: 'master',
        mode: 'info',
        target: 'ledger-tab-analytics',
        requiredModal: 'ledger',
        titleAr: '8. تخرّجت برتبة Master! الطريق إلى الـ $2,000,000+',
        titleEn: '8. Master Graduated! Ready for Legendary Runs',
        bodyAr:
          'أنهيت منهج الأساسيات والمتقدم بنجاح! انتقل الآن إلى الفصل الخامس «سيادة 2.0» لإتقان الاحتكار، العصابات الصاعدة، حروب الكارتيلات ومراسيم العرّاب الجديدة.',
        bodyEn:
          'You completed the Master curriculum! Continue to Chapter 5 (Sovereign 2.0) to master Monopoly Wars, Rising Crews, Cartel Warfare, and Godfather Council 2.0.',
      },
    ],
  },

  // ============================================================================
  // CHAPTER 5: BLACK LEDGER 2.0 — MONOPOLY, CARTEL WAR & COUNCIL 2.0
  // ============================================================================
  {
    id: 'sovereign',
    level: 5,
    badgeAr: 'المستوى 5 • سيادة 2.0',
    badgeEn: 'LEVEL 5 • SOVEREIGN 2.0',
    titleAr: 'الاحتكار، حروب الكارتيلات، ومجلس العرّاب 2.0',
    titleEn: 'Black Ledger 2.0: Monopoly, Cartel War & Council 2.0',
    subtitleAr: 'التمويه الجمركي، قفل البدائل، العصابات الصاعدة، غارات Loot & Burn ومراسيم العرّاب العليا',
    subtitleEn: 'Cargo Masking, Monopoly & Category Lock, Rising Crews, Loot & Burn Raids, and Council 2.0 Decrees',
    briefingAr:
      'في هذا التدريب المتقدم على أنظمة Black Ledger 2.0: تقف على قمة العالم السفلي كعرّاب في نمط حروب الكارتيلات. ستجرب عمليًا سياسات المدن والاحتكار، التصويت على العصابات الصاعدة، شن غارة مسلحة، وإصدار مراسيم السوق والحرب.',
    briefingEn:
      'Welcome to Black Ledger 2.0 Mastery! You enter as a seated Godfather in Cartel War mode. You will hands-on test Per-City Policies, Commission admission votes, kinetic facility raids, and Council 2.0 Decrees.',
    masteryTakeawaysAr: [
      'فهم نمطي اللعب (Tycoon بأهداف فوز اختيارية vs Cartel War الناجي الأخير) ومركز التنبيهات',
      'التآزر الصناعي (Pharma & Cannabis) والتكرار المرن والتمويه الجمركي الصريح',
      'بناء الاحتكار المحلي (75%+) وقفل البدائل عبر سياسات التسعير لكل مدينة',
      'إدارة العصابات الصاعدة، غارات Smash & Grab / Loot & Burn، ومراسيم العرّاب 2.0 وشرعية المجلس',
    ],
    masteryTakeawaysEn: [
      'Master both Game Modes (Tycoon + optional Victory Goals vs Cartel War) & Operational Alerts',
      'Leverage Industrial Synergies (Pharma & Cannabis), Duplicate Scaling & Cargo Masking',
      'Capture 75%+ Local Monopolies & Category Locks using per-city Cartel Policies',
      'Vote on Rising Crews, launch Loot & Burn raids, and govern with Council 2.0 Decrees & Legitimacy',
    ],
    accentColor: 'rose',
    createPreset: createSovereignV2Preset,
    steps: [
      {
        id: 'sov-1-modes-alerts',
        chapterId: 'sovereign',
        mode: 'info',
        target: 'topbar-mode-selector',
        titleAr: '1. أنماط اللعب، أهداف الفوز الاختيارية، ومركز التنبيهات',
        titleEn: '1. Game Modes, Optional Victory Goals & Alert Center',
        bodyAr:
          'من الشريط العلوي اختر بين «النمط الاقتصادي (Tycoon)» — الذي يبدأ كلعب مفتوح مع خيار تحديد هدف فوز مخصص لكل مدة (سباق الثروة، قمة الرتب، إمبراطور الاحتكار، أو هيمنة العرّاب) — أو نمط «حروب الكارتيلات» للقضاء على كل الدونات! كما يراقب جرس التنبيهات كل الأخطار والفرص مجانًا.',
        bodyEn:
          'Switch in the Top Bar between Syndicate Tycoon (Open Play by default, plus optional duration-scaled Victory Goals like Net Worth Race, Apex Rank, Monopoly King, or Godfather Hegemony) and Cartel War (Last Don Standing). The free Alert Bell tracks every critical risk.',
      },
      {
        id: 'sov-2-synergies-dups',
        chapterId: 'sovereign',
        mode: 'info',
        target: 'assets-blueprints',
        requiredTab: 'assets',
        titleAr: '2. التآزر الصناعي والتكرار المرن للمصانع',
        titleEn: '2. Industrial Synergies & Flexible Duplicate Scaling',
        bodyAr:
          'يمكنك بناء أكثر من مصنع من نفس النوع بتكلفة متصاعدة (1.85× ← 3.2×) مع ضغط تشغيل وحرارة (+20% / +25%). وبالمقابل، تمنحك شبكة الفارما النشطة (+6% إلى +24% سقف غسيل وخصم خامات كيمياء) ومزرعة القنب النشطة (+1 إلى +2 ولاء يومي و−50% تمرد)!',
        bodyEn:
          'No rigid per-blueprint hard cap: duplicate facilities scale CapEx (1.85× → 3.2×) with +20% OpEx & +25% Heat/Suspicion drag. Meanwhile, active Pharma Diversion boosts Safe Launder Cap (+6%–24%) & cuts Chem inputs, and active Cannabis Estate grants +1–2 daily Loyalty & −50% Mutiny risk!',
      },
      {
        id: 'sov-3-cargo-masking',
        chapterId: 'sovereign',
        mode: 'info',
        target: 'travel-bribe-toggle',
        requiredTab: 'travel',
        titleAr: '3. التمويه الجمركي الصريح (Cargo Masking)',
        titleEn: '3. Explicit Cargo Masking at Customs',
        bodyAr:
          'أصبح خطر الجمارك مرجّحًا بالقيمة (60%) وأخطر صنف (25%)، ومع ذلك يمكنك تفعيل «تمويه جمركي» رسمي (−12% إلى −20% خطر) بحمل غطاء حقيقي من القنب أو الأدوية بوزن ≥ 40w و≥ 2.5× وزن الشحنة الخطرة — لاحظ شارة التمويه النشطة في أطلس السفر الآن!',
        bodyEn:
          'Customs risk is now value-weighted, but carrying serious decoy bulk (mass-street/pharma ≥ 40w & ≥ 2.5× hot cargo weight) activates official Cargo Masking (−12% to −20% risk & lower bribes) — shown live on the Travel Atlas!',
      },
      {
        id: 'sov-4-city-policy',
        chapterId: 'sovereign',
        mode: 'action',
        target: 'market-subtab-stash',
        requiredTab: 'market',
        titleAr: '4. أوامر المخزن الذكية على سعر السوق (Smart Orders)',
        titleEn: '4. Market-Driven Stash Smart Orders & Heat Breaker',
        bodyAr:
          'افتح «المخزن السري (Stash)» داخل السوق واضبط أمر بيع ذكي على سعر السوق (أدنى سعر للتقطير أو تفريغ الذروة التلقائي أو قاطع الحرارة) لبيع مخزونك تلقائيًا فور وصول السوق لهدفك!',
        bodyEn:
          'Open the Stash sub-tab in Market and configure a market-price Smart Order (Drip Min Price, Auto Peak Dump, Auto-Drip, or Heat Circuit Breaker) to liquidate automatically when Market Price hits your target!',
        actionPromptAr: 'افتح المخزن السري (Stash) واضبط أمر سعر ذكي أو فعّل التقطير / قاطع الحرارة.',
        actionPromptEn: 'Open Stash sub-tab and set a Smart Order, toggle Auto-Drip, or set a Heat Breaker.',
        isCompleted: (state, baseline) => {
          const prevHouse = baseline.stashHouses?.[baseline.cityId];
          const nowHouse = state.stashHouses?.[state.cityId];
          if (nowHouse?.maxHeatPause !== prevHouse?.maxHeatPause) return true;
          const prevItems = prevHouse?.items || {};
          const nowItems = nowHouse?.items || {};
          for (const [cid, item] of Object.entries(nowItems)) {
            const p = prevItems[cid];
            if (
              item.dripEnabled !== p?.dripEnabled ||
              item.dripMinPrice !== p?.dripMinPrice ||
              item.autoPeakDumpPrice !== p?.autoPeakDumpPrice ||
              item.reserveQty !== p?.reserveQty ||
              Boolean(item.spoilageGuard) !== Boolean(p?.spoilageGuard)
            ) {
              return true;
            }
          }
          const prevPol = baseline.cityCartelPolicies?.[baseline.cityId] || baseline.cartelPolicy;
          const nowPol = state.cityCartelPolicies?.[state.cityId] || state.cartelPolicy;
          return nowPol !== prevPol;
        },
      },
      {
        id: 'sov-5-rising-vote',
        chapterId: 'sovereign',
        mode: 'action',
        target: 'council-subtab-rising',
        requiredTab: 'council',
        titleAr: '5. العصابات الصاعدة وتصويت الأغلبية الصارمة (>50%)',
        titleEn: '5. Rising Street Crews & Strict Majority (>50%) Vote',
        bodyAr:
          'لا تترقى أي عصابة صاعدة إلى Don تلقائيًا؛ بل بعد استيفاء 4 شروط ثم تصويت أغلبية صارمة في المجلس (مع حصانة 14 يومًا للمقبول). افتح تبويب «العصابات الصاعدة» وصوّت على الطلب المعلّق أو ارعَ عصابة!',
        bodyEn:
          'No Rising Crew auto-promotes—they must meet 4 Don requirements and win a >50% Commission vote (earning 14d Blood Law grace). Open "Rising Crews" and vote on the pending petition or sponsor a crew!',
        actionPromptAr: 'صوّت بالموافقة أو الرفض على طلب الانضمام للمجلس (أو ارعَ عصابة صاعدة).',
        actionPromptEn: 'Approve or Reject the pending Commission petition (or Sponsor a crew).',
        isCompleted: (state, baseline) => {
          const hadPet = Boolean(baseline.syndicateWorld?.pendingPetition);
          const hasPet = Boolean(state.syndicateWorld?.pendingPetition);
          const prevSp = Object.values(baseline.syndicateWorld?.risingCrews || {}).filter((c) => c.sponsorId === 'player').length;
          const nowSp = Object.values(state.syndicateWorld?.risingCrews || {}).filter((c) => c.sponsorId === 'player').length;
          return (hadPet && !hasPet) || nowSp > prevSp;
        },
      },
      {
        id: 'sov-6-cartel-raid',
        chapterId: 'sovereign',
        mode: 'action',
        target: 'council-rivals',
        requiredTab: 'council',
        titleAr: '6. حروب الكارتيلات: الغارات والضربة القاضية للمقر',
        titleEn: '6. Cartel War Raids & Final Stronghold Strike',
        bodyAr:
          'في نمط حروب الكارتيلات يمكنك نهب مخزون مصنع منافس (Smash & Grab) أو حرقه لتدمير العرض العالمي (Loot & Burn بميزة +35% لـ RPG-7) — وعند تصفية كل مصانع الدون يظهر زر «الضربة القاضية للمقر» مع معاينة حية لنسبة النجاح (Win Odds %) وقوتك النارية مقابل حراسة المقر. نفّذ غارة على منشأة «فيتو كاستيلّانو» الآن!',
        bodyEn:
          'In Cartel War mode you can loot stored goods (Smash & Grab) or loot and burn rival facilities (Loot & Burn with +35% RPG-7 bonus) — and once a Don has 0 active sites, Final Stronghold Hit unlocks with a live Win Odds % & Guard FP preview. Launch a raid on Vito Castellano’s local facility now!',
        actionPromptAr: 'نفّذ عملية Smash & Grab أو Loot & Burn ضد منشأة منافس في مدينتك.',
        actionPromptEn: 'Execute a Smash & Grab or Loot & Burn raid on a local rival site.',
        isCompleted: (state, baseline) =>
          (state.warfare?.raidCooldownUntil ?? 1) > (baseline.warfare?.raidCooldownUntil ?? 1),
      },
      {
        id: 'sov-7-council-v2',
        chapterId: 'sovereign',
        mode: 'action',
        target: 'council-v2-decrees',
        requiredTab: 'council',
        titleAr: '7. مراسيم العرّاب العليا وشرعية المجلس (Council 2.0)',
        titleEn: '7. Godfather Council 2.0 Decrees & Legitimacy',
        bodyAr:
          'كعرّاب حالي، يمكنك تشغيل مرسومين استراتيجيين معًا (حظر سوق، تثبيت سعر فئة، توجيه السلائف، ممر جمركي، هدنة Pax Mafiosa، أو عقوبة مجلس) — لكن احذر انهيار الشرعية إلى 20% وإلا انقلب عليك المجلس! أصدر أي مرسوم Council 2.0 الآن.',
        bodyEn:
          'As Godfather, run up to 2 concurrent strategic decrees (Embargo, Price Floor, Precursor Quota, Customs Corridor, Pax Mafiosa, or Commission Sanction) — while protecting Legitimacy from a snap Coup! Enact any Council 2.0 Decree now.',
        actionPromptAr: 'أصدر أي مرسوم من قسم «مراسيم السوق والسياسة العليا (Council 2.0)».',
        actionPromptEn: 'Issue any strategic decree in the Council 2.0 panel.',
        isCompleted: (state, baseline) =>
          (state.council.activeDecrees?.length ?? 0) > (baseline.council.activeDecrees?.length ?? 0),
      },
      {
        id: 'sov-8-sovereign-grad',
        chapterId: 'sovereign',
        mode: 'info',
        target: 'topbar-telemetry',
        titleAr: '8. تخرّجت برتبة السيادة المطلقة (Sovereign 2.0)!',
        titleEn: '8. Sovereign 2.0 Graduated — The World Is Yours!',
        bodyAr:
          'أتقنت كل منظومة Black Ledger 2.0 من التجارة والاحتكار إلى حروب الكارتيلات وإدارة مجلس العرّاب! أغلق التوتوريال الآن للعودة لحفظك الحقيقي واختيار نمطك وهدف الفوز الخاص بك.',
        bodyEn:
          'You have mastered the entire Black Ledger 2.0 simulation—from monopolies and industrial synergies to cartel warfare and Council 2.0 governance! Exit Tutorial Mode to return straight to your real save.',
      },
    ],
  },
];

export const TUTORIAL_CHAPTER_MAP: Record<TutorialChapterId, TutorialChapter> =
  Object.fromEntries(TUTORIAL_CHAPTERS.map((ch) => [ch.id, ch])) as Record<
    TutorialChapterId,
    TutorialChapter
  >;

export const TOTAL_TUTORIAL_STEPS = TUTORIAL_CHAPTERS.reduce(
  (sum, ch) => sum + ch.steps.length,
  0
);
