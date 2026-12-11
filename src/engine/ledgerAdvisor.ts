import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { formatMoney, formatSignedMoney } from '../utils/format';
import { getTotalAssetEquity } from './assets';
import { normalizeLedgerState } from './ledger';
import {
  DayDossier,
  EmpireAnalytics,
  getBankTotal,
  getTotalLiquidAndBank,
} from './ledgerAnalytics';
import { getNetWorth } from './market';
import { GameState, Lang, LedgerEntry, LedgerFactor } from './types';

export type StrategyGrade = 'S' | 'A' | 'B' | 'C' | 'D' | 'F';
export type DiagnosticSeverity = 'strength' | 'warning' | 'critical' | 'tip';

export interface StrategyPillarScore {
  id: 'profitability' | 'efficiency' | 'safety' | 'risk_control' | 'momentum';
  labelAr: string;
  labelEn: string;
  score: number;
  noteAr: string;
  noteEn: string;
}

export interface DiagnosticFinding {
  id: string;
  severity: DiagnosticSeverity;
  titleAr: string;
  titleEn: string;
  summaryAr: string;
  summaryEn: string;
  actionAr: string;
  actionEn: string;
}

export interface CapitalAllocationSlice {
  id: 'dirty' | 'clean' | 'bank_domestic' | 'offshore' | 'inventory' | 'assets_stash';
  labelAr: string;
  labelEn: string;
  amount: number;
  pct: number;
  colorClass: string;
}

export interface CashFlowBucket {
  id: string;
  labelAr: string;
  labelEn: string;
  amount: number;
  pct: number;
}

export interface CashFlowWaterfall {
  inflows: CashFlowBucket[];
  outflows: CashFlowBucket[];
  totalInflow: number;
  totalOutflow: number;
  netCashFlow: number;
  leakageTotal: number;
  leakagePctOfRevenue: number;
}

export interface EmpireStrategyReport {
  overallScore: number;
  grade: StrategyGrade;
  archetypeAr: string;
  archetypeEn: string;
  archetypeDescAr: string;
  archetypeDescEn: string;
  executiveSummaryAr: string;
  executiveSummaryEn: string;
  pillars: StrategyPillarScore[];
  findings: DiagnosticFinding[];
  capitalAllocation: CapitalAllocationSlice[];
  waterfall: CashFlowWaterfall;
  dirtyCashExposurePct: number;
  debtToAssetsPct: number;
  hasOffshoreShield: boolean;
  velocity7dPerDay: number;
  bestDay: { day: number; delta: number } | null;
  worstDay: { day: number; delta: number } | null;
}

export interface EntryNarrative {
  story: string;
  takeaway?: string;
}

export interface DayNarrative {
  story: string;
  cashStory: string;
  heatStory: string;
  reconciled: boolean;
  drift: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function gradeFromScore(score: number): StrategyGrade {
  if (score >= 88) return 'S';
  if (score >= 76) return 'A';
  if (score >= 64) return 'B';
  if (score >= 50) return 'C';
  if (score >= 35) return 'D';
  return 'F';
}

function numFmt(n: number): string {
  const clean = Number.isFinite(n) ? Math.round(n) : 0;
  return clean.toLocaleString('en-US');
}

function pctFmt(n: number): string {
  const clean = Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
  return Number.isInteger(clean) ? `${clean}%` : `${clean.toFixed(1)}%`;
}

export function describeFactorNarrative(f: LedgerFactor, lang: Lang): string {
  const isAr = lang === 'ar';
  const absMoney = formatMoney(Math.abs(f.val));
  const signedMoney = formatSignedMoney(f.val);
  const absPct = pctFmt(Math.abs(f.val));

  switch (f.code) {
    case 'market_price':
      return isAr
        ? `السعر الأساسي في السوق كان ${absMoney} للوحدة قبل الضرائب والمضاعفات.`
        : `Base street market price was ${absMoney}/unit before multipliers and taxes.`;
    case 'purity_mult':
      return isAr
        ? `نقاء البضاعة عدّل سعر البيع بمضاعف ${f.val.toFixed(2)}×.`
        : `Product purity adjusted the sale price by ${f.val.toFixed(2)}×.`;
    case 'policy_mult':
      return isAr
        ? f.val > 1
          ? `سياسة الكارتل (الاحتكار/العصر) رفعت سعر البيع إلى ${f.val.toFixed(2)}×.`
          : `سياسة خفض الأسعار (Undercut) خفّضت السعر إلى ${f.val.toFixed(2)}× لتوسيع حصتك السوقية أسرع.`
        : f.val > 1
        ? `Your cartel pricing policy lifted unit revenue by ${f.val.toFixed(2)}×.`
        : `Your Undercut price war discounted unit price to ${f.val.toFixed(2)}× to capture market share faster.`;
    case 'broker_tax':
      return isAr
        ? f.val > 0
          ? `أضاف وسطاء الشارع عمولة ${absPct} فوق سعر الشراء بسبب مستوى الحرارة والسمعة.`
          : `اقتطع وسطاء الشارع عمولة ${absPct} من عائد البيع بسبب الحرارة والسمعة.`
        : f.val > 0
        ? `Street brokers added a ${absPct} surcharge onto your buy price (Heat + Alignment).`
        : `Street brokers took a ${absPct} cut from your sale revenue (Heat + Alignment).`;
    case 'unit_price':
      return isAr
        ? `استقر صافي سعر الوحدة الفعلي عند ${absMoney}.`
        : `Final effective unit price settled at ${absMoney}.`;
    case 'total_cost':
      return isAr
        ? `تم سداد إجمالي تكلفة الصفقة البالغة ${absMoney} من سيولتك.`
        : `Paid a total outlay of ${absMoney} from your available cash.`;
    case 'new_avg_cost':
      return isAr
        ? `أصبح متوسط تكلفة حيازتك لهذه السلعة ${absMoney} للوحدة.`
        : `Your updated average cost basis for this item is now ${absMoney}/unit.`;
    case 'avg_cost':
      return isAr
        ? `كانت تكلفة شرائك الأصلية ${absMoney} للوحدة.`
        : `Your original cost basis was ${absMoney}/unit.`;
    case 'net_profit':
      return isAr
        ? f.val >= 0
          ? `حقّقت الصفقة ربحًا صافيًا قدره ${signedMoney}.`
          : `تكبّدت الصفقة خسارة صافية قدرها ${signedMoney} مقارنة بتكلفة الشراء.`
        : f.val >= 0
        ? `This sale generated a net realized profit of ${signedMoney}.`
        : `This sale realized a net loss of ${signedMoney} against your cost basis.`;
    case 'margin_pct':
      return isAr
        ? `بلغ هامش العائد على التكلفة (ROI) ${f.val > 0 ? '+' : ''}${Math.round(f.val)}%.`
        : `Return on cost basis (ROI) was ${f.val > 0 ? '+' : ''}${Math.round(f.val)}%.`;
    case 'heat_gain':
      return isAr
        ? `لفتت حركة الصفقة انتباه السلطات ورفعت الحرارة +${absPct}.`
        : `Trade activity drew street attention and raised Heat by +${absPct}.`;
    case 'trade_rp':
      return isAr
        ? `عزّزت هذه الصفقة الناجحة نفوذك بمقدار +${numFmt(f.val)} نقطة سمعة (RP).`
        : `This profitable deal boosted your syndicate reputation by +${numFmt(f.val)} RP.`;
    case 'front_passive':
      return isAr
        ? `درّت واجهتك الشرعية دخلاً نظيفًا يوميًا بقيمة +${absMoney}.`
        : `Your legal front generated +${absMoney} in clean daily passive income.`;
    case 'council_tribute':
      return isAr
        ? `حصّلت إتاوة مجلس العرّاب اليومية من المنافسين بقيمة +${absMoney}.`
        : `Collected +${absMoney} in daily Godfather Council tribute from rivals.`;
    case 'vassal_tribute':
      return isAr
        ? `دفعت لك العصابات التابعة تحت رعايتك إتاوة يومية بقيمة +${absMoney}.`
        : `Your sponsored vassal crews remitted +${absMoney} in daily patronage tribute.`;
    case 'monopoly_skim':
      return isAr
        ? `حصدت شبكة احتكارك المحلية عوائد كشط سوقي بقيمة +${absMoney}.`
        : `Your local commodity monopolies yielded +${absMoney} in street skim revenue.`;
    case 'drip_sales':
      return isAr
        ? `باعت شبكة التقطير التلقائي من مخازنك بضائع بقيمة +${absMoney}.`
        : `Your Stash Auto-Drip network sold +${absMoney} worth of stock quietly.`;
    case 'peak_dump_sales':
      return isAr
        ? `نفّذ أمر التفريغ التلقائي عند الذروة (Auto Peak Dump) بيع بضائع من مخزنك بقيمة +${absMoney}.`
        : `Auto Peak Dump triggered on your Stash and liquidated +${absMoney} worth of stock.`;
    case 'bulk_auto_sales':
      return isAr
        ? `أتمّت بورصة حاويات الكارتيل (Cartel Bulk) بيع عرضك التلقائي بعائد +${absMoney}.`
        : `Cartel Bulk Exchange settled your automated Sell Order for +${absMoney}.`;
    case 'bulk_escrow_refund':
      return isAr
        ? `أعادت بورصة الكارتيل ضمان أمر شراء منتهي الصلاحية بالكامل (+${absMoney}).`
        : `Expired Cartel Bulk Buy Order refunded +${absMoney} of locked Escrow.`;
    case 'wholesale_sales':
      return isAr
        ? `اشترى سماسرة بورصة الجملة من عروضك النشطة بقيمة +${absMoney}.`
        : `Brokers purchased +${absMoney} from your active Wholesale Board lots.`;
    case 'wl_expiry_liq':
      return isAr
        ? `تمت تصفية عروض جملة منتهية الصلاحية بنسبة 65% بعائد +${absMoney}.`
        : `Expired Wholesale lots liquidated at 65% salvage value for +${absMoney}.`;
    case 'player_loan_repaid':
      return isAr
        ? `تحصيل قروض من مكتبك للإقراض السري أضاف ${absMoney} إلى كاشك القذر.`
        : `Borrower repayments from your Loan Shark Desk added ${absMoney} to Dirty Cash.`;
    case 'bank_credit_debit':
      return isAr
        ? `خصم تلقائي من الحساب الجاري لتسوية خط الائتمان البنكي (${absMoney}).`
        : `Automatic Checking debit to settle your Bank Credit Line (${absMoney}).`;
    case 'bank_yield':
      return isAr
        ? `أضافت خزنة الأوفشور وعوائدك البنكية أرباحًا بقيمة +${absMoney}.`
        : `Offshore Vault and banking operations credited +${absMoney} in interest yield.`;
    case 'front_cargo_upkeep':
      return isAr
        ? `سُدّدت مصاريف تشغيل الواجهة الشرعية وأسطول الشحن بقيمة ${signedMoney}.`
        : `Paid ${absMoney} in daily Legal Front and Cargo Fleet operating upkeep.`;
    case 'gang_wages':
      return isAr
        ? `صُرفت رواتب مقاتلي وموزّعي العصابة اليومية بقيمة ${signedMoney}.`
        : `Paid ${absMoney} in daily syndicate payroll (fighters, runners, specialists).`;
    case 'hideout_upkeep':
      return isAr
        ? `خُصمت تكلفة الإقامة والتمويه في المخبأ السري (Go Dark) بقيمة ${signedMoney}.`
        : `Spent ${absMoney} on Safe House concealment and logistics (Go Dark).`;
    case 'asset_costs':
      return isAr
        ? `استهلكت مصانعك ومنشآتك مصاريف تشغيل وخامات بقيمة ${signedMoney}.`
        : `Production facilities consumed ${absMoney} in daily OpEx and raw inputs.`;
    case 'stash_upkeep':
      return isAr
        ? `سُدّدت أجور حراسة وصيانة المخازن السرية بقيمة ${signedMoney}.`
        : `Paid ${absMoney} to guard and maintain your city Stash Houses.`;
    case 'wl_carry_fees':
      return isAr
        ? `خُصمت رسوم تخزين وعرض لبضائعك المفتوحة في بورصة الجملة بقيمة ${signedMoney}.`
        : `Paid ${absMoney} in carry fees on open Wholesale Board listings.`;
    case 'bond_default_loss':
      return isAr
        ? `تعثّرت سندات شركات في محفظتك مما أدى لشطب خسارة ${signedMoney}.`
        : `Corporate bond default wrote off ${absMoney} of invested principal.`;
    case 'collector_seized':
      return isAr
        ? `صادر محصّلو المرابي ${absMoney} قسرًا بسبب تأخر سداد القرض.`
        : `Loan Shark collectors forcibly seized ${absMoney} for overdue debt.`;
    case 'tax_audit_fine':
      return isAr
        ? `صادر التفتيش الضريبي ${absMoney} من الكاش النظيف والحساب الجاري.`
        : `Financial tax audit seized ${absMoney} from Clean Cash and Checking.`;
    case 'power_vacuum_extort':
      return isAr
        ? `اضطررت لدفع إتاوة حماية ${absMoney} لعصابات الشوارع بسبب ضعف قوتك القتالية.`
        : `Rival street crews extorted ${absMoney} due to insufficient combat deterrence.`;
    case 'unpaid_shortfall':
      return isAr
        ? `عجزت سيولتك عن سداد ${absMoney} من المصاريف، فهبط ولاء العصابة عقابًا على ذلك.`
        : `Liquidity fell ${absMoney} short of daily bills, triggering a Gang Loyalty drop.`;
    case 'heat_assets':
      return isAr ? `أضاف تشغيل المصانع +${absPct} إلى مؤشر الحرارة.` : `Active industrial facilities added +${absPct} Heat.`;
    case 'heat_eco':
      return isAr ? `رفعت مبيعات التقطير والجملة الحرارة بمقدار +${absPct}.` : `Auto-Drip and Wholesale market turnover added +${absPct} Heat.`;
    case 'heat_collector':
      return isAr ? `تسببت مداهمة محصّلي الديون في ضجة أمنية رفعت الحرارة +${absPct}.` : `Debt Collector clash drew police attention (+${absPct} Heat).`;
    case 'heat_council':
      return isAr ? `زادت تحركات المجلس والاحتكار من المراقبة (+${absPct} Heat).` : `Council decrees and kingpin scrutiny raised Heat by +${absPct}.`;
    case 'heat_audit':
      return isAr ? `أشعل التفتيش الضريبي إنذارًا أمنيًا رفع الحرارة +${absPct}.` : `The tax audit triggered federal scrutiny (+${absPct} Heat).`;
    case 'cool_base':
      return isAr ? `هدأت الأجواء تلقائيًا بالتبريد اليومي الأساسي (-${absPct}).` : `Natural daily cooldown reduced Heat by -${absPct}.`;
    case 'cool_front':
      return isAr ? `وفّر غطاء واجهتك الشرعية تبريدًا إضافيًا (-${absPct}).` : `Your Legal Front cover cooled Heat by -${absPct}.`;
    case 'cool_lawyer':
      return isAr ? `خفّف المحامي الفاسد الضغط الأمني بمقدار -${absPct}.` : `Your Corrupt Lawyer suppressed Heat by -${absPct}.`;
    case 'cool_godfather':
      return isAr ? `منحتك حصانة العرّاب تبريدًا إضافيًا (-${absPct}).` : `Godfather influence cooled Heat by -${absPct}.`;
    case 'cool_godark':
      return isAr ? `أدّى الاختفاء في المخبأ السري (Go Dark) لتبريد حاد (-${absPct}).` : `Laying Low in your Safe House cooled Heat aggressively by -${absPct}.`;
    case 'cool_city':
      return isAr ? `ساعدتك طبيعة المدينة الهادئة على التبريد (-${absPct}).` : `Local city stealth traits added -${absPct} Heat decay.`;
    case 'heat_floor_clamp':
      return isAr
        ? `منعت أرضية الحرارة الظرفية النشطة (${absPct}) هبوط الحرارة دون هذا الحد اليوم.`
        : `An active situational Heat Floor (${absPct}) prevented cooling further today.`;
    case 'escape_odds':
      return isAr ? `كانت فرصة الهروب التكتيكي المحسوبة ${Math.round(f.val)}%.` : `Calculated tactical escape probability was ${Math.round(f.val)}%.`;
    case 'firefight_odds':
      return isAr ? `كانت فرصة النصر في الاشتباك المسلح ${Math.round(f.val)}%.` : `Calculated armed firefight win probability was ${Math.round(f.val)}%.`;
    case 'bribe_odds':
      return isAr ? `كانت فرصة قبول الرشوة الطارئة ${Math.round(f.val)}%.` : `Emergency bribe acceptance probability was ${Math.round(f.val)}%.`;
    case 'bribe_paid':
      return isAr ? `دُفع مبلغ ${absMoney} كرشوة لإغلاق الملف الأمني.` : `Paid ${absMoney} in bribe money to close the raid file.`;
    case 'dirty_cash_lost':
      return isAr ? `فُقد أو صودر ${absMoney} من الكاش القذر.` : `Lost or forfeited ${absMoney} in Dirty Cash.`;
    case 'cargo_seized_val':
      return isAr ? `صودرت بضاعة من جيبك تقدّر قيمتها الدفترية بـ ${absMoney}.` : `Authorities seized pocket contraband valued at ${absMoney}.`;
    case 'fighters_lost':
      return isAr ? `سقط ${numFmt(Math.abs(f.val))} مقاتلين من صفوف عصابتك خلال المواجهة.` : `Lost ${numFmt(Math.abs(f.val))} combat fighter(s) during the clash.`;
    case 'weapons_lost':
      return isAr ? `فُقدت أو أُتلفت ${numFmt(Math.abs(f.val))} قطعة سلاح في الميدان.` : `Lost or broke ${numFmt(Math.abs(f.val))} weapon(s) in action.`;
    case 'ammo_used':
      return isAr ? `استُهلكت ${numFmt(Math.abs(f.val))} طلقة/مخزن ذخيرة خلال الاشتباك.` : `Expended ${numFmt(Math.abs(f.val))} rounds of ammunition.`;
    case 'heat_change':
      return isAr
        ? f.val >= 0
          ? `ارتفعت الحرارة نتيجة هذا الحدث بمقدار +${absPct}.`
          : `انخفضت الحرارة نتيجة هذا الإجراء بمقدار -${absPct}.`
        : f.val >= 0
        ? `Heat increased by +${absPct} from this event.`
        : `Heat dropped by -${absPct} from this action.`;
    default:
      return isAr
        ? `${f.code}: ${f.unit === '$' ? signedMoney : f.val}${f.unit && f.unit !== '$' ? f.unit : ''}`
        : `${f.code}: ${f.unit === '$' ? signedMoney : f.val}${f.unit && f.unit !== '$' ? f.unit : ''}`;
  }
}

export function narrateLedgerEntry(entry: LedgerEntry, lang: Lang): EntryNarrative {
  const isAr = lang === 'ar';
  const city = entry.cityId ? CITY_MAP[entry.cityId] : null;
  const cityLabel = city ? (isAr ? city.nameAr : city.nameEn) : '';
  const item = entry.itemId ? COMMODITY_MAP[entry.itemId] : null;
  const itemLabel = item ? (isAr ? item.nameAr : item.nameEn) : '';
  const fMap = new Map<string, LedgerFactor>();
  for (const f of entry.factors || []) fMap.set(f.code, f);

  const locAr = cityLabel ? `في ${cityLabel}` : '';
  const locEn = cityLabel ? `in ${cityLabel}` : '';

  if (entry.kind === 'buy' || entry.kind === 'hoard') {
    const qty = entry.qty ?? 0;
    const cost = Math.abs(entry.cashDelta ?? 0);
    const unit = entry.unitPrice ?? fMap.get('unit_price')?.val ?? 0;
    const tax = fMap.get('broker_tax')?.val ?? 0;
    const heat = entry.heatDelta ?? fMap.get('heat_gain')?.val ?? 0;
    const verbAr = entry.kind === 'hoard' ? 'خزّنت مباشرة من السوق إلى المخزن السري' : 'اشتريت';
    const verbEn = entry.kind === 'hoard' ? 'hoarded straight into your Stash House' : 'purchased';
    return {
      story: isAr
        ? `${verbAr} ${numFmt(qty)} وحدة من ${itemLabel || 'البضاعة'} ${locAr} بتكلفة إجمالية ${formatMoney(cost)} (صافي ${formatMoney(unit)}/وحدة${tax > 0 ? ` شاملة عمولة وسطاء ${tax}%` : ''})${heat > 0 ? `، مما أضاف +${pctFmt(heat)} إلى مؤشر الحرارة` : ''}.`
        : `You ${verbEn} ${numFmt(qty)}x ${itemLabel || 'goods'} ${locEn} for ${formatMoney(cost)} (${formatMoney(unit)}/unit${tax > 0 ? ` incl. ${tax}% broker surcharge` : ''})${heat > 0 ? `, adding +${pctFmt(heat)} Heat` : ''}.`,
      takeaway:
        tax >= 12
          ? isAr
            ? 'تنبيه كفاءة: دفعت عمولة وسطاء مرتفعة عند الشراء — تبريد الحرارة أولاً يرفع هامش ربحك.'
            : 'Efficiency tip: High broker tax inflated your entry cost — cool Heat before bulk buying.'
          : undefined,
    };
  }

  if (entry.kind === 'sell' || entry.kind === 'peak_dump' || entry.kind === 'bulk_contract_sell') {
    const qty = entry.qty ?? 0;
    const rev = Math.max(0, entry.cashDelta ?? 0);
    const pnl = entry.profit ?? fMap.get('net_profit')?.val ?? 0;
    const roi = fMap.get('margin_pct')?.val;
    const tax = Math.abs(fMap.get('broker_tax')?.val ?? 0);
    const kindAr =
      entry.kind === 'peak_dump'
        ? 'فرّغت دفعة ذروة من المخزن'
        : entry.kind === 'bulk_contract_sell'
        ? 'نفّذت عقد تصدير حاويات'
        : 'بعت';
    const kindEn =
      entry.kind === 'peak_dump'
        ? 'executed a Stash Peak Dump of'
        : entry.kind === 'bulk_contract_sell'
        ? 'fulfilled a Cartel Bulk Export of'
        : 'sold';
    const resAr =
      pnl > 0
        ? `وحققت ربحًا صافيًا ${formatSignedMoney(pnl)}${roi !== undefined ? ` (عائد +${Math.round(roi)}%)` : ''}`
        : pnl < 0
        ? `لكنك تكبّدت خسارة صافية ${formatSignedMoney(pnl)} مقارنة بسعر التكلفة`
        : 'بنقطة تعادل دون ربح أو خسارة';
    const resEn =
      pnl > 0
        ? `booking a net profit of ${formatSignedMoney(pnl)}${roi !== undefined ? ` (+${Math.round(roi)}% ROI)` : ''}`
        : pnl < 0
        ? `realizing a net loss of ${formatSignedMoney(pnl)} below cost basis`
        : 'breaking even against cost basis';
    return {
      story: isAr
        ? `${kindAr} ${numFmt(qty)} وحدة من ${itemLabel || 'البضاعة'} ${locAr} بإيراد ${formatMoney(rev)}${tax > 0 ? ` بعد خصم ${tax}% ضريبة وسطاء` : ''}، ${resAr}.`
        : `You ${kindEn} ${numFmt(qty)}x ${itemLabel || 'goods'} ${locEn} for ${formatMoney(rev)}${tax > 0 ? ` after ${tax}% broker tax` : ''}, ${resEn}.`,
      takeaway:
        pnl < 0
          ? isAr
            ? 'صفقة خاسرة: راقب مؤشر التشبّع والعطش في السوق قبل التفريغ لتفادي البيع بأقل من متوسط التكلفة.'
            : 'Losing trade: check city saturation and thirst before unloading below your average cost.'
          : roi !== undefined && roi >= 45
          ? isAr
            ? 'صفقة ممتازة بهامش ربح قوي — كرّر هذا المسار التجاري عند تعافي الطلب.'
            : 'High-margin execution — repeat this arbitrage lane once city demand recovers.'
          : undefined,
    };
  }

  if (entry.kind === 'daily_pnl') {
    const net = entry.cashDelta ?? 0;
    const inSum = (entry.factors || [])
      .filter((f) => f.val > 0 && f.code !== 'unpaid_shortfall')
      .reduce((s, f) => s + f.val, 0);
    const outSum = (entry.factors || [])
      .filter((f) => f.val < 0)
      .reduce((s, f) => s + Math.abs(f.val), 0);
    return {
      story: isAr
        ? `في إغلاق اليوم ${entry.day}، دخلت خزينتك تدفقات تلقائية بقيمة ${formatMoney(inSum)} مقابل مصاريف تشغيلية مسددة بقيمة ${formatMoney(outSum)}، لينتهي صافي التدفق التشغيلي عند ${formatSignedMoney(net)}.`
        : `At Day ${entry.day} close, automated operations brought in ${formatMoney(inSum)} against ${formatMoney(outSum)} in operating expenses, closing at ${formatSignedMoney(net)} net operating cash flow.`,
      takeaway:
        outSum > inSum && inSum === 0
          ? isAr
            ? 'مصاريفك اليومية تُموَّل من الكاش فقط دون دخل سلبي — تطوير الواجهة الشرعية أو المصانع يقلّص هذا النزيف.'
            : 'Daily upkeep is draining liquid cash with zero passive cover — upgrading Front or Assets offsets this burn.'
          : undefined,
    };
  }

  if (entry.kind === 'launder') {
    const fee = Math.abs(entry.cashDelta ?? 0);
    return {
      story: isAr
        ? `غسلت أموالاً قذرة عبر واجهتك الشرعية ${locAr} بتكلفة عمولة غسيل ${formatMoney(fee)} لتحويلها إلى كاش نظيف قابل للإيداع البنكي.`
        : `Laundered dirty cash through your Legal Front ${locEn}, paying ${formatMoney(fee)} in wash fees to convert it into bankable Clean Cash.`,
    };
  }

  if (entry.kind === 'tax_audit') {
    const fine = Math.abs(entry.cashDelta ?? 0);
    return {
      story: isAr
        ? `تعرّضت لتفتيش ضريبي مفاجئ ${locAr} نتيجة ارتفاع مؤشر الشك المالي، مما أدّى لمصادرة ${formatMoney(fine)} من الكاش النظيف والحساب الجاري ورفع الحرارة.`
        : `A surprise tax audit struck ${locEn} due to elevated financial Suspicion, seizing ${formatMoney(fine)} from Clean Cash & Checking and spiking Heat.`,
      takeaway: isAr
        ? 'للحماية مستقبلاً: التزم بسقف الغسيل الآمن، أو انقل الفائض لخزنة الأوفشور (محمية 100% من التفتيش الضريبي).'
        : 'Prevention: stay under safe daily wash limits or move reserves into Offshore (100% immune to tax audits).',
    };
  }

  if (
    entry.kind === 'raid_bribe' ||
    entry.kind === 'raid_escape' ||
    entry.kind === 'firefight_win' ||
    entry.kind === 'firefight_loss' ||
    entry.kind === 'fallguy'
  ) {
    const cashImpact = entry.cashDelta ?? 0;
    return {
      story: isAr
        ? `شهد اليوم ${entry.day} مواجهة أمنية (${entry.titleAr}) ${locAr}${cashImpact !== 0 ? ` بأثر نقدي مباشر ${formatSignedMoney(cashImpact)}` : ''}. ${entry.detailAr || ''}`
        : `Day ${entry.day} saw a law-enforcement confrontation (${entry.titleEn}) ${locEn}${cashImpact !== 0 ? ` with a direct cash impact of ${formatSignedMoney(cashImpact)}` : ''}. ${entry.detailEn || ''}`,
      takeaway:
        entry.severity === 'danger'
          ? isAr
            ? 'أزمة مكلفة: راقب عتبة المداهمات وفعّل Go Dark أو الجواسيس (Moles) قبل تجاوز منطقة الخطر.'
            : 'Costly crisis: monitor raid thresholds and deploy Go Dark or Compromised Moles before crossing danger zones.'
          : undefined,
    };
  }

  const cashPartAr =
    typeof entry.cashDelta === 'number' && entry.cashDelta !== 0
      ? ` بأثر نقدي مباشر قدره ${formatSignedMoney(entry.cashDelta)}`
      : '';
  const cashPartEn =
    typeof entry.cashDelta === 'number' && entry.cashDelta !== 0
      ? ` with a direct cash impact of ${formatSignedMoney(entry.cashDelta)}`
      : '';

  return {
    story: isAr
      ? `سُجّلت عملية «${entry.titleAr}» ${locAr}${cashPartAr}${entry.detailAr ? ` — ${entry.detailAr}.` : '.'}`
      : `Logged "${entry.titleEn}" ${locEn}${cashPartEn}${entry.detailEn ? ` — ${entry.detailEn}.` : '.'}`,
  };
}

export function narrateDayDossier(d: DayDossier, lang: Lang): DayNarrative {
  const isAr = lang === 'ar';
  const city = CITY_MAP[d.cityId];
  const cityName = city ? (isAr ? city.nameAr : city.nameEn) : d.cityId;
  const snap = d.snapshot;

  if (!snap) {
    const txCount = d.entries.length;
    const story = isAr
      ? d.isLiveToday
        ? `اليوم ${d.day} ما زال قيد التشغيل في ${cityName}: نفّذت حتى الآن ${txCount} عملية بتدفق يدوي ${formatSignedMoney(d.manualCashDelta)}${d.dayRealizedProfit !== 0 ? ` وربح تجاري محقّق ${formatSignedMoney(d.dayRealizedProfit)}` : ''}. سيُغلق الجرد المحاسبي تلقائيًا فور إنهاء اليوم.`
        : `في اليوم ${d.day} بمدينة ${cityName}، سُجّلت ${txCount} عملية بتدفق نقدي ${formatSignedMoney(d.manualCashDelta)}.`
      : d.isLiveToday
      ? `Day ${d.day} is live in ${cityName}: ${txCount} action(s) logged so far with ${formatSignedMoney(d.manualCashDelta)} manual cash flow${d.dayRealizedProfit !== 0 ? ` and ${formatSignedMoney(d.dayRealizedProfit)} realized trade profit` : ''}. Full Opening → Closing reconciliation commits on End Day.`
      : `On Day ${d.day} in ${cityName}, ${txCount} operation(s) were logged with ${formatSignedMoney(d.manualCashDelta)} cash flow.`;
    return { story, cashStory: '', heatStory: '', reconciled: true, drift: 0 };
  }

  const inflows = snap.cashFactors.filter((f) => f.val > 0 && f.code !== 'unpaid_shortfall');
  const outflows = snap.cashFactors.filter((f) => f.val < 0);
  const inTotal = inflows.reduce((s, f) => s + f.val, 0);
  const outTotal = outflows.reduce((s, f) => s + Math.abs(f.val), 0);
  const drift = snap.cashDelta - d.factorsCashSum;
  const reconciled = Math.abs(drift) <= 2;

  const statusAr = snap.layingLow ? ' (في وضع الاختفاء Go Dark)' : snap.inTransit ? ' (أثناء السفر الدولي)' : '';
  const statusEn = snap.layingLow ? ' (Laying Low / Go Dark)' : snap.inTransit ? ' (In International Transit)' : '';

  const story = isAr
    ? `في اليوم ${d.day} داخل ${cityName}${statusAr}، تغيّرت ثروتك الصافية من ${formatMoney(snap.netWorthStart)} إلى ${formatMoney(snap.netWorth)} (${formatSignedMoney(snap.netWorthDelta)}). عند إغلاق اليوم تحركت السيولة من ${formatMoney(snap.cashStart)} إلى ${formatMoney(snap.cashEnd)} (${formatSignedMoney(snap.cashDelta)})، والحرارة من ${snap.heatStart}% إلى ${snap.heat}%.`
    : `On Day ${d.day} in ${cityName}${statusEn}, your Net Worth moved from ${formatMoney(snap.netWorthStart)} to ${formatMoney(snap.netWorth)} (${formatSignedMoney(snap.netWorthDelta)}). At close, liquidity shifted from ${formatMoney(snap.cashStart)} to ${formatMoney(snap.cashEnd)} (${formatSignedMoney(snap.cashDelta)}), and Heat from ${snap.heatStart}% to ${snap.heat}%.`;

  const topIn = inflows.slice().sort((a, b) => b.val - a.val)[0];
  const topOut = outflows.slice().sort((a, b) => a.val - b.val)[0];

  const cashStory = isAr
    ? `إجمالي التدفقات الداخلة عند الإغلاق +${formatMoney(inTotal)}${topIn ? ` — ${describeFactorNarrative(topIn, 'ar')}` : ''} وإجمالي المصاريف -${formatMoney(outTotal)}${topOut ? ` — ${describeFactorNarrative(topOut, 'ar')}` : ''}`
    : `End-of-day inflows totaled +${formatMoney(inTotal)}${topIn ? ` — ${describeFactorNarrative(topIn, 'en')}` : ''} against -${formatMoney(outTotal)} in outflows${topOut ? ` — ${describeFactorNarrative(topOut, 'en')}` : ''}`;

  const heatUp = snap.heatFactors.filter((f) => f.val > 0 && f.code !== 'heat_floor_clamp');
  const heatDown = snap.heatFactors.filter((f) => f.val < 0);
  const upSum = Math.round(heatUp.reduce((s, f) => s + f.val, 0) * 10) / 10;
  const downSum = Math.round(heatDown.reduce((s, f) => s + Math.abs(f.val), 0) * 10) / 10;
  const clamped = snap.heatFactors.find((f) => f.code === 'heat_floor_clamp');

  const heatStory = isAr
    ? `تولّدت حرارة جديدة قدرها +${pctFmt(upSum)} مقابل تبريد إجمالي -${pctFmt(downSum)}${clamped ? `، لكن أرضية الحرارة الظرفية (${pctFmt(clamped.val)}) أوقفت الهبوط عند هذا الحد` : ''}.`
    : `Generated +${pctFmt(upSum)} Heat against -${pctFmt(downSum)} total cooling${clamped ? `, clamped by an active situational Heat Floor of ${pctFmt(clamped.val)}` : ''}.`;

  return { story, cashStory, heatStory, reconciled, drift };
}

export function analyzeEmpireStrategy(
  state: GameState,
  analytics: EmpireAnalytics,
  actorId: string = 'player'
): EmpireStrategyReport {
  const ledger = normalizeLedgerState(state.ledger);
  const stats = ledger.stats;
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const netWorth = getNetWorth(state, actorId);
  const totalLiquidBank = getTotalLiquidAndBank(state);
  const bankTotal = getBankTotal(state);
  const domesticBank = Math.max(0, bankTotal - (state.bank?.offshore || 0));
  const offshore = Math.max(0, state.bank?.offshore || 0);
  const dirtyCash = Math.max(0, state.dirtyCash || 0);
  const cleanCash = Math.max(0, state.cleanCash || 0);
  const debt = Math.max(0, state.debt || 0);

  let inventoryValue = 0;
  for (const [cid, slot] of Object.entries(state.inventory || {})) {
    if (!slot || slot.qty <= 0) continue;
    const refPrice = state.prices?.[cid]?.price ?? slot.avgCost ?? COMMODITY_MAP[cid]?.basePrice ?? 0;
    inventoryValue += Math.round(slot.qty * refPrice);
  }
  const assetsAndStashEquity = Math.round(
    getTotalAssetEquity(state) +
      Object.values(state.stashHouses || {}).reduce(
        (sum, h) => sum + Math.round((h?.level || 1) * 4400),
        0
      )
  );
  const grossAssets = Math.max(
    1,
    dirtyCash + cleanCash + domesticBank + offshore + inventoryValue + assetsAndStashEquity
  );

  const rawAllocation: CapitalAllocationSlice[] = [
    { id: 'dirty', labelAr: 'كاش قذر (معرّض للمصادرة)', labelEn: 'Dirty Cash (Raid Risk)', amount: dirtyCash, pct: Math.round((dirtyCash / grossAssets) * 100), colorClass: 'bg-rose-500' },
    { id: 'clean', labelAr: 'كاش نظيف', labelEn: 'Clean Cash', amount: cleanCash, pct: Math.round((cleanCash / grossAssets) * 100), colorClass: 'bg-emerald-500' },
    { id: 'bank_domestic', labelAr: 'الحساب الجاري بالبنك', labelEn: 'Domestic Checking Bank', amount: domesticBank, pct: Math.round((domesticBank / grossAssets) * 100), colorClass: 'bg-sky-500' },
    { id: 'offshore', labelAr: 'خزنة أوفشور (محمية 100%)', labelEn: 'Offshore Vault (100% Safe)', amount: offshore, pct: Math.round((offshore / grossAssets) * 100), colorClass: 'bg-teal-400' },
    { id: 'inventory', labelAr: 'بضاعة جارية', labelEn: 'Active Inventory', amount: inventoryValue, pct: Math.round((inventoryValue / grossAssets) * 100), colorClass: 'bg-amber-400' },
    { id: 'assets_stash', labelAr: 'منشآت ومخازن', labelEn: 'Facilities & Stash Equity', amount: assetsAndStashEquity, pct: Math.round((assetsAndStashEquity / grossAssets) * 100), colorClass: 'bg-indigo-400' },
  ];
  const capitalAllocation: CapitalAllocationSlice[] = rawAllocation.filter((s) => s.amount > 0);

  const dirtyCashExposurePct = Math.round((dirtyCash / grossAssets) * 100);
  const debtToAssetsPct = Math.round((debt / grossAssets) * 100);
  const hasOffshoreShield = offshore >= 10_000;

  const rawInflows = [
    { id: 'trade_rev', labelAr: 'إيرادات التجارة والتصدير', labelEn: 'Trade & Bulk Sales Revenue', amount: Math.max(0, stats.totalTradeRevenue) },
    { id: 'passive_rev', labelAr: 'دخل الواجهة وإتاوات الإمبراطورية', labelEn: 'Legal Front, Monopoly & Tributes', amount: Math.max(0, stats.totalPassiveIncome) },
    { id: 'bank_rev', labelAr: 'أرباح البنك والأوفشور', labelEn: 'Bank & Offshore Interest Yield', amount: Math.max(0, stats.totalBankYield) },
    { id: 'loans_in', labelAr: 'قروض المرابي المستلمة', labelEn: 'Loan Shark Borrowings', amount: Math.max(0, stats.totalLoansBorrowed) },
  ].filter((x) => x.amount > 0);

  const legacyTravelFares =
    (stats.totalTravelFares ?? 0) > 0
      ? Math.max(0, stats.totalTravelFares ?? 0)
      : ledger.entries.reduce((sum, e) => {
          if (e.kind !== 'travel' || typeof e.cashDelta !== 'number' || e.cashDelta >= 0) return sum;
          const m = /Ticket\s+\$([\d,]+)/i.exec(e.detailEn || '');
          if (m) return sum + Math.max(0, Number(m[1].replace(/,/g, '')) || 0);
          return sum + Math.abs(e.cashDelta);
        }, 0);

  const rawOutflows = [
    { id: 'trade_cost', labelAr: 'تكلفة شراء البضائع', labelEn: 'Inventory & Cargo Purchases', amount: Math.max(0, stats.totalTradeCost) },
    { id: 'upkeep_paid', labelAr: 'مصاريف التشغيل والرواتب', labelEn: 'Operating Upkeep & Payroll', amount: Math.max(0, stats.totalUpkeepPaid) },
    { id: 'travel_fares', labelAr: 'تذاكر السفر والتنقل', labelEn: 'Travel & Transit Fares', amount: legacyTravelFares },
    { id: 'gang_spend', labelAr: 'تسليح العصابة والتجنيد', labelEn: 'Gang Recruitment & Arsenal', amount: Math.max(0, stats.totalGangSpend) },
    { id: 'fines_bribes', labelAr: 'غرامات ورشاوى (تسرّب)', labelEn: 'Fines & Bribes (Leakage)', amount: Math.max(0, stats.totalFinesAndBribes) },
    { id: 'launder_fees', labelAr: 'عمولات غسيل وحوالات (تسرّب)', labelEn: 'Launder & Wire Fees (Leakage)', amount: Math.max(0, stats.totalLaunderFees) },
    { id: 'debt_service', labelAr: 'سداد ديون وفوائد', labelEn: 'Debt Repayments & Interest', amount: Math.max(0, stats.totalDebtPaid) },
  ].filter((x) => x.amount > 0);

  const totalInflow = rawInflows.reduce((s, b) => s + b.amount, 0);
  const totalOutflow = rawOutflows.reduce((s, b) => s + b.amount, 0);
  const grossOpRev = stats.totalTradeRevenue + stats.totalPassiveIncome + stats.totalBankYield;
  const leakageTotal = stats.totalFinesAndBribes + stats.totalLaunderFees + stats.totalInterestAccrued;
  const leakagePctOfRevenue = grossOpRev > 0 ? Math.round((leakageTotal / grossOpRev) * 100) : 0;

  const waterfall: CashFlowWaterfall = {
    inflows: rawInflows.map((x) => ({ ...x, pct: totalInflow > 0 ? Math.round((x.amount / totalInflow) * 100) : 0 })),
    outflows: rawOutflows.map((x) => ({ ...x, pct: totalOutflow > 0 ? Math.round((x.amount / totalOutflow) * 100) : 0 })),
    totalInflow,
    totalOutflow,
    netCashFlow: totalInflow - totalOutflow,
    leakageTotal,
    leakagePctOfRevenue,
  };

  const traj = analytics.trajectory;
  let velocity7dPerDay = 0;
  if (traj.length >= 2) {
    const startPt = traj[Math.max(0, traj.length - 8)];
    const endPt = traj[traj.length - 1];
    velocity7dPerDay = Math.round((endPt.netWorth - startPt.netWorth) / Math.max(1, endPt.day - startPt.day));
  }

  let bestDay: { day: number; delta: number } | null = null;
  let worstDay: { day: number; delta: number } | null = null;
  for (const d of analytics.dayDossiers) {
    if (!d.snapshot) continue;
    const del = d.snapshot.netWorthDelta;
    if (!bestDay || del > bestDay.delta) bestDay = { day: d.day, delta: del };
    if (!worstDay || del < worstDay.delta) worstDay = { day: d.day, delta: del };
  }

  const totalSales = analytics.winningSalesCount + analytics.losingSalesCount;
  const profitMarginPct =
    stats.totalTradeRevenue > 0 ? Math.round((stats.totalRealizedProfit / stats.totalTradeRevenue) * 100) : 0;

  const profitabilityScore =
    totalSales === 0
      ? 55
      : clamp(Math.round(analytics.tradeWinRatePct * 0.55 + clamp(profitMarginPct + 20, 0, 65) * 0.7), 5, 100);

  const passiveCoveragePct =
    analytics.burn.dailyFixedUpkeep > 0
      ? Math.round((analytics.burn.dailyPassiveIncome / analytics.burn.dailyFixedUpkeep) * 100)
      : 100;
  const runwayFactor =
    analytics.burn.pocketRunwayDays === null ? 100 : clamp(analytics.burn.pocketRunwayDays * 5, 0, 100);
  const efficiencyScore = clamp(Math.round(clamp(passiveCoveragePct, 0, 100) * 0.45 + runwayFactor * 0.55), 5, 100);

  let safetyScore = 70;
  if (dirtyCashExposurePct > 70) safetyScore -= 25;
  else if (dirtyCashExposurePct > 50) safetyScore -= 12;
  if (hasOffshoreShield) safetyScore += 20;
  else if (netWorth >= 40_000) safetyScore -= 18;
  if (debtToAssetsPct > 50) safetyScore -= 25;
  else if (debtToAssetsPct > 25) safetyScore -= 12;
  else if (debt === 0) safetyScore += 10;
  safetyScore = clamp(safetyScore, 5, 100);

  let riskScore = 88;
  riskScore -= Math.min(40, Math.round(leakagePctOfRevenue * 0.9));
  if (state.heat >= 76) riskScore -= 25;
  else if (state.heat >= diff.raidHeatThreshold) riskScore -= 12;
  if (state.suspicion >= diff.auditThreshold) riskScore -= 18;
  const crisesPer10d = state.day > 1 ? (analytics.totalCrises / state.day) * 10 : 0;
  riskScore -= Math.min(20, Math.round(crisesPer10d * 4));
  riskScore = clamp(riskScore, 5, 100);

  const momentumScore =
    traj.length < 2
      ? 60
      : velocity7dPerDay > 0
      ? clamp(60 + Math.round(Math.log10(1 + velocity7dPerDay / 500) * 28), 60, 100)
      : clamp(55 - Math.round(Math.log10(1 + Math.abs(velocity7dPerDay) / 500) * 28), 10, 55);

  const pillars: StrategyPillarScore[] = [
    {
      id: 'profitability',
      labelAr: 'كفاءة التجارة والربحية',
      labelEn: 'Trade Profitability',
      score: profitabilityScore,
      noteAr: totalSales > 0 ? `نسبة صفقات رابحة ${analytics.tradeWinRatePct}% • هامش ربح ${profitMarginPct}%` : 'لم تُغلق صفقات بيع بعد',
      noteEn: totalSales > 0 ? `${analytics.tradeWinRatePct}% win rate • ${profitMarginPct}% profit margin` : 'No closed sales yet',
    },
    {
      id: 'efficiency',
      labelAr: 'كفاءة التشغيل وكفاية السيولة',
      labelEn: 'Operating Efficiency',
      score: efficiencyScore,
      noteAr:
        analytics.burn.netDailyBurn === 0
          ? `فائض يومي +${formatMoney(analytics.burn.netDailySurplus)}/يوم`
          : `تغطية سلبية ${passiveCoveragePct}% • كفاية الجيب ${analytics.burn.pocketRunwayDays} يوم`,
      noteEn:
        analytics.burn.netDailyBurn === 0
          ? `Daily surplus +${formatMoney(analytics.burn.netDailySurplus)}/d`
          : `${passiveCoveragePct}% passive cover • ${analytics.burn.pocketRunwayDays}d pocket runway`,
    },
    {
      id: 'safety',
      labelAr: 'أمان رأس المال والأوفشور',
      labelEn: 'Capital Safety',
      score: safetyScore,
      noteAr: hasOffshoreShield
        ? `درع أوفشور مفعّل (${formatMoney(offshore)}) • انكشاف القذر ${dirtyCashExposurePct}%`
        : `بلا درع أوفشور ($10K+) • كاش قذر ${dirtyCashExposurePct}%`,
      noteEn: hasOffshoreShield
        ? `Offshore shield active (${formatMoney(offshore)}) • ${dirtyCashExposurePct}% dirty exposure`
        : `No $10K+ Offshore shield • ${dirtyCashExposurePct}% dirty exposure`,
    },
    {
      id: 'risk_control',
      labelAr: 'ضبط المخاطر ومنع التسرّب',
      labelEn: 'Risk & Leakage Control',
      score: riskScore,
      noteAr: `نسبة التسرّب ${leakagePctOfRevenue}% من الإيرادات • ${analytics.totalCrises} أزمة`,
      noteEn: `${leakagePctOfRevenue}% cost leakage of revenue • ${analytics.totalCrises} crises`,
    },
    {
      id: 'momentum',
      labelAr: 'زخم النمو (آخر 7 أيام)',
      labelEn: '7-Day Growth Velocity',
      score: momentumScore,
      noteAr: traj.length >= 2 ? `متوسط النمو ${formatSignedMoney(velocity7dPerDay)}/يوم` : 'يتطلب يومين على الأقل للقياس',
      noteEn: traj.length >= 2 ? `Average velocity ${formatSignedMoney(velocity7dPerDay)}/day` : 'Needs at least 2 days to measure',
    },
  ];

  const overallScore = Math.round(
    profitabilityScore * 0.25 + efficiencyScore * 0.2 + safetyScore * 0.2 + riskScore * 0.2 + momentumScore * 0.15
  );
  const grade = gradeFromScore(overallScore);

  let archetypeAr = 'تاجر تأسيسي (Early Hustler)';
  let archetypeEn = 'Early Street Operator';
  let archetypeDescAr = 'ما زلت في مرحلة بناء رأس المال الأولي واكتشاف أفضل مسارات المراجحة.';
  let archetypeDescEn = 'Building initial bankroll and probing your highest-margin trade lanes.';

  if (state.day >= 4) {
    if (analytics.burn.netDailyBurn > 0 && (analytics.burn.pocketRunwayDays ?? 99) <= 5) {
      archetypeAr = 'إمبراطورية تنزف مصاريف (Over-Leveraged)';
      archetypeEn = 'Over-Leveraged Bleeding Empire';
      archetypeDescAr = 'مصاريفك الثابتة تتفوق على سيولة جيبك المتاحة؛ الأولوية القصوى لتقليص النزيف أو تسييل المخزون.';
      archetypeDescEn = 'Fixed overhead is outpacing your pocket liquidity — cut burn or liquidate stock immediately.';
    } else if (state.heat >= 70 || leakagePctOfRevenue >= 25) {
      archetypeAr = 'مغامر عالي المخاطرة (High-Heat Sprinter)';
      archetypeEn = 'High-Heat Risk Sprinter';
      archetypeDescAr = 'تتحرك بسرعة وعدوانية عالية لكن الغرامات والحرارة تأكل جزءًا كبيرًا من أرباحك الصافية.';
      archetypeDescEn = 'Fast aggressive growth, but Heat spikes and fines are eating a heavy slice of your net gains.';
    } else if ((state.assets || []).length >= 2 || passiveCoveragePct >= 80) {
      archetypeAr = 'بارون صناعي وتدفقات سلبية (Cashflow Baron)';
      archetypeEn = 'Industrial Cashflow Baron';
      archetypeDescAr = 'استراتيجية ناضجة تعتمد على الأصول الإنتاجية والدخل السلبي المستدام لتقليل الاعتماد على المخاطرة اليومية.';
      archetypeDescEn = 'Mature syndicate anchored by production assets and recurring passive cashflow.';
    } else if (totalSales >= 3 && analytics.tradeWinRatePct >= 75 && riskScore >= 70) {
      archetypeAr = 'تاجر موازنة محترف (Precision Arbitrageur)';
      archetypeEn = 'Precision Arbitrageur';
      archetypeDescAr = 'انضباط تجاري ممتاز، نسبة صفقات رابحة عالية، وتحكم ذكي في الحرارة والضرائب.';
      archetypeDescEn = 'High trade win rate, clean profit margins, and disciplined Heat & audit control.';
    } else {
      archetypeAr = 'نقابة صاعدة متوازنة (Balanced Syndicate)';
      archetypeEn = 'Balanced Rising Syndicate';
      archetypeDescAr = 'توازن جيد بين التوسع والسيولة مع فرص واضحة لتحسين الهوامش وتقليل التسرّب.';
      archetypeDescEn = 'Solid balance between expansion and liquidity with clear levers to sharpen ROI.';
    }
  }

  const findings: DiagnosticFinding[] = [];

  if (analytics.burn.netDailyBurn > 0 && (analytics.burn.pocketRunwayDays ?? 999) <= 5) {
    findings.push({
      id: 'short_runway',
      severity: 'critical',
      titleAr: 'خلل حرج: سيولة الجيب تكفي لأيام معدودة فقط!',
      titleEn: 'Critical Leak: Pocket Cash Runway Is Dangerously Short!',
      summaryAr: `مصاريفك اليومية الصافية (${formatMoney(analytics.burn.netDailyBurn)}/يوم) ستستنزف سيولة جيبك (${formatMoney(analytics.burn.pocketLiquidity)}) خلال ${analytics.burn.pocketRunwayDays} يوم فقط، مما سيهوي بولاء العصابة (-8/يوم) ويفتح خطر التمرد.`,
      summaryEn: `Net daily burn (${formatMoney(analytics.burn.netDailyBurn)}/d) will exhaust your pocket cash (${formatMoney(analytics.burn.pocketLiquidity)}) in ${analytics.burn.pocketRunwayDays} day(s), triggering -8 Loyalty penalties and mutiny risk.`,
      actionAr: 'بِع جزءًا من بضاعتك فورًا، أو اسحب من البنك، أو جمّد المصانع غير المربحة وسرّح الفائض.',
      actionEn: 'Liquidate inventory, withdraw from Checking, or mothball idle sites and trim excess payroll.',
    });
  } else if (analytics.burn.netDailyBurn === 0 && analytics.burn.dailyPassiveIncome > 0) {
    findings.push({
      id: 'self_sustaining',
      severity: 'strength',
      titleAr: 'نقطة قوة: إمبراطوريتك تموّل نفسها ذاتيًا بالكامل',
      titleEn: 'Strength: Self-Sustaining Positive Cashflow Engine',
      summaryAr: `دخلك السلبي اليومي (${formatMoney(analytics.burn.dailyPassiveIncome)}/يوم) يغطي كامل مصاريفك الثابتة (${formatMoney(analytics.burn.dailyFixedUpkeep)}/يوم) ويترك فائضًا صافيًا +${formatMoney(analytics.burn.netDailySurplus)}/يوم.`,
      summaryEn: `Daily passive income (${formatMoney(analytics.burn.dailyPassiveIncome)}/d) fully covers your fixed upkeep (${formatMoney(analytics.burn.dailyFixedUpkeep)}/d), yielding +${formatMoney(analytics.burn.netDailySurplus)}/d surplus.`,
      actionAr: 'استثمر الفائض اليومي في الأوفشور أو توسيع منشآت الإنتاج لرفع سرعة النمو التراكمي.',
      actionEn: 'Channel your daily surplus into Offshore reserves or Tier-up facilities to compound wealth.',
    });
  }

  if (leakageTotal >= 2_500 && leakagePctOfRevenue >= 22) {
    findings.push({
      id: 'high_leakage',
      severity: leakagePctOfRevenue >= 38 ? 'critical' : 'warning',
      titleAr: `تسرّب مالي مرتفع: ${leakagePctOfRevenue}% من إيراداتك تذهب هدرًا!`,
      titleEn: `High Cost Leakage: ${leakagePctOfRevenue}% of Revenue Lost to Friction!`,
      summaryAr: `صرفت ${formatMoney(leakageTotal)} على الغرامات والرشاوى (${formatMoney(stats.totalFinesAndBribes)}) وعمولات الغسيل (${formatMoney(stats.totalLaunderFees)}) وفوائد الديون (${formatMoney(stats.totalInterestAccrued)}) — أي ما يعادل ${leakagePctOfRevenue}% من إجمالي إيراداتك.`,
      summaryEn: `You lost ${formatMoney(leakageTotal)} to fines/bribes (${formatMoney(stats.totalFinesAndBribes)}), wash fees (${formatMoney(stats.totalLaunderFees)}), and debt interest (${formatMoney(stats.totalInterestAccrued)}) — ${leakagePctOfRevenue}% of gross revenue.`,
      actionAr: 'برّد الحرارة قبل الصفقات الكبرى لتجنّب الرشاوى الطارئة، سدد الدين أولاً، واستغل زيورخ/كايمان لتخفيض عمولات الغسيل.',
      actionEn: 'Cool Heat before major deals to avoid emergency bribes, clear debt first, and route wires via Zurich/Cayman.',
    });
  } else if (stats.totalTradeRevenue >= 20_000 && leakagePctOfRevenue <= 10) {
    findings.push({
      id: 'low_leakage',
      severity: 'strength',
      titleAr: 'انضباط مالي ممتاز: نسبة التسرّب والهدر منخفضة جدًا',
      titleEn: 'Strength: Ultra-Low Operational Friction & Leakage',
      summaryAr: `لا يتجاوز الهدر في الغرامات والعمولات ${leakagePctOfRevenue}% فقط من إيراداتك (${formatMoney(leakageTotal)})، ما يعني أن معظم أرباحك تتحول فعليًا إلى ثروة صافية.`,
      summaryEn: `Total fines, fees, and interest represent only ${leakagePctOfRevenue}% of revenue (${formatMoney(leakageTotal)}), preserving nearly all gross gains as Net Worth.`,
      actionAr: 'حافظ على نفس وتيرة التبريد والالتزام بالسقف الآمن للغسيل أثناء توسعك للمدن الدولية.',
      actionEn: 'Maintain this cooling discipline and safe wash pacing as you scale into international hubs.',
    });
  }

  if (netWorth >= 35_000 && !hasOffshoreShield) {
    findings.push({
      id: 'missing_offshore_shield',
      severity: dirtyCashExposurePct >= 55 ? 'critical' : 'warning',
      titleAr: 'ثغرة أمان: ثروتك بلا درع أوفشور ($10,000+)',
      titleEn: 'Security Gap: No $10,000+ Offshore Survival Shield',
      summaryAr: `بلغت ثروتك الصافية ${formatMoney(netWorth)} (منها ${dirtyCashExposurePct}% كاش قذر معرّض للمصادرة) دون وجود $10,000 في الأوفشور. أي إدانة فيدرالية الآن تعني خسارة الجولة فورًا!`,
      summaryEn: `Your Net Worth reached ${formatMoney(netWorth)} (${dirtyCashExposurePct}% exposed Dirty Cash) without $10,000 in Offshore. A single Federal conviction would immediately trigger Game Over!`,
      actionAr: 'افتح حساب الأوفشور من تبويب البنك وحوّل على الأقل $12,000 لتأمين خط رجعة مضمون ضد الـ FBI.',
      actionEn: 'Unlock Offshore in the Bank tab and wire at least $12,000 to lock in guaranteed FBI survival.',
    });
  }

  if (totalSales >= 3) {
    const bestComm = analytics.commodities[0];
    const worstComm = [...analytics.commodities].sort((a, b) => a.realizedProfit - b.realizedProfit)[0];
    if (analytics.tradeWinRatePct >= 75 && stats.totalRealizedProfit > 0) {
      const bItem = bestComm ? COMMODITY_MAP[bestComm.commodityId] : null;
      findings.push({
        id: 'strong_trading',
        severity: 'strength',
        titleAr: `أداء تجاري قوي: ${analytics.tradeWinRatePct}% من صفقاتك رابحة`,
        titleEn: `Strength: ${analytics.tradeWinRatePct}% Trade Win Rate`,
        summaryAr: `أغلقت ${analytics.winningSalesCount} صفقة رابحة مقابل ${analytics.losingSalesCount} خاسرة بمتوسط ربح ${formatSignedMoney(analytics.avgProfitPerSale)} لكل عملية بيع${bItem && bestComm.realizedProfit > 0 ? `، وتتصدر «${bItem.nameAr}» أرباحك بـ ${formatSignedMoney(bestComm.realizedProfit)} (عائد ${bestComm.roiPct}%)` : ''}.`,
        summaryEn: `Closed ${analytics.winningSalesCount} winning sales vs ${analytics.losingSalesCount} losing sales (${formatSignedMoney(analytics.avgProfitPerSale)} avg profit/sale)${bItem && bestComm.realizedProfit > 0 ? `, led by ${bItem.nameEn} at ${formatSignedMoney(bestComm.realizedProfit)} (${bestComm.roiPct}% ROI)` : ''}.`,
        actionAr: 'ركّز حجم الشحن والتخزين على أفضل 3 سلع ربحية ووسّع حصتها في المدن المستهدفة.',
        actionEn: 'Concentrate cargo weight and stash capacity into your top 3 highest-ROI commodities.',
      });
    }
    if (worstComm && worstComm.realizedProfit < -500) {
      const wItem = COMMODITY_MAP[worstComm.commodityId];
      findings.push({
        id: 'losing_commodity',
        severity: 'warning',
        titleAr: `خلل تجاري: سلعة «${wItem?.nameAr || worstComm.commodityId}» تسبب خسارة صافية`,
        titleEn: `Trade Drag: ${wItem?.nameEn || worstComm.commodityId} Is Losing Money`,
        summaryAr: `حقّقت تداولاتك في «${wItem?.nameAr || worstComm.commodityId}» خسارة صافية قدرها ${formatSignedMoney(worstComm.realizedProfit)} (متوسط شراء ${formatMoney(worstComm.avgBuyPrice)} مقابل بيع ${formatMoney(worstComm.avgSellPrice)}).`,
        summaryEn: `Trades in ${wItem?.nameEn || worstComm.commodityId} lost ${formatSignedMoney(worstComm.realizedProfit)} (avg buy ${formatMoney(worstComm.avgBuyPrice)} vs avg sell ${formatMoney(worstComm.avgSellPrice)}).`,
        actionAr: 'توقّف عن بيعها في مدن متشبعة أو تحت ضريبة وسطاء مرتفعة، وانتقل لمدن العطش المرتفع قبل التصريف.',
        actionEn: 'Avoid unloading in saturated markets or under high broker tax; wait for high-thirst hubs.',
      });
    }
  }

  if (debt >= 3_000 && state.debtInterestRate > 0) {
    const dailyInt = Math.round(debt * state.debtInterestRate);
    findings.push({
      id: 'debt_drag',
      severity: debtToAssetsPct >= 40 ? 'critical' : 'warning',
      titleAr: `نزيف فوائد الديون: تدفع ${formatMoney(dailyInt)} يوميًا مجانًا`,
      titleEn: `Debt Interest Drag: Bleeding ${formatMoney(dailyInt)}/day`,
      summaryAr: `دينك الحالي البالغ ${formatMoney(debt)} يتضخم بفائدة ${(state.debtInterestRate * 100).toFixed(2)}%/يوم (${formatMoney(dailyInt)}/يوم) وقد راكم حتى الآن ${formatMoney(stats.totalInterestAccrued)} من الفوائد.`,
      summaryEn: `Your ${formatMoney(debt)} debt compounds at ${(state.debtInterestRate * 100).toFixed(2)}%/day (${formatMoney(dailyInt)}/d) and has already cost ${formatMoney(stats.totalInterestAccrued)} in interest.`,
      actionAr:
        dirtyCash + cleanCash >= debt
          ? 'لديك كاش يكفي لسداد كامل الدين الآن — سدّده فورًا لوقف الفائدة المركّبة!'
          : 'خصص أرباح صفقتك القادمة لإغلاق الدين قبل شراء ترقيات غير ضرورية.',
      actionEn:
        dirtyCash + cleanCash >= debt
          ? 'You hold enough cash to wipe this debt today — pay it off immediately to stop compounding!'
          : 'Prioritize clearing debt with your next trade profit before buying optional upgrades.',
    });
  }

  const dangerCity = [...analytics.cities]
    .filter((c) => c.finesAndBribes >= 3_000 || c.crisesCount >= 2)
    .sort((a, b) => b.finesAndBribes - a.finesAndBribes)[0];
  if (dangerCity) {
    const cObj = CITY_MAP[dangerCity.cityId];
    findings.push({
      id: 'danger_city',
      severity: 'warning',
      titleAr: `بؤرة خطر: مدينة «${cObj?.nameAr || dangerCity.cityId}» تستنزفك أمنيًا`,
      titleEn: `Risk Hotspot: ${cObj?.nameEn || dangerCity.cityId} Is Draining Cash`,
      summaryAr: `سجّلت هذه المدينة ${dangerCity.crisesCount} أزمة وكلّفتك ${formatMoney(dangerCity.finesAndBribes)} في غرامات ورشاوى (صافي التدفق ${formatSignedMoney(dangerCity.netCashFlow)}).`,
      summaryEn: `This hub logged ${dangerCity.crisesCount} crisis event(s) and drained ${formatMoney(dangerCity.finesAndBribes)} in fines & bribes (net flow ${formatSignedMoney(dangerCity.netCashFlow)}).`,
      actionAr: 'خفّض حجم الشحنات فيها أو استخدم جواسيس القانون/التقطير الهادئ بدل التفريغ الصاخب.',
      actionEn: 'Reduce loud street dumps here or deploy Compromised Moles / quiet Stash Drip instead.',
    });
  }

  if (state.heat >= diff.raidHeatThreshold || state.suspicion >= diff.auditThreshold) {
    findings.push({
      id: 'live_threshold_alert',
      severity: state.heat >= 76 || state.suspicion >= diff.auditThreshold + 20 ? 'critical' : 'warning',
      titleAr: 'إنذار فوري: أنت داخل منطقة المداهمة أو التفتيش الضريبي الآن',
      titleEn: 'Live Risk Alert: Inside Active Raid or Tax Audit Zone',
      summaryAr: `على مستوى ${diff.nameAr}، تبدأ المداهمات من ${diff.raidHeatThreshold}% حرارة (الحالي ${Math.round(state.heat)}%) ويبدأ التفتيش الضريبي من ${diff.auditThreshold}% شك (الحالي ${Math.round(state.suspicion)}%).`,
      summaryEn: `On ${diff.nameEn}, raids trigger at ≥${diff.raidHeatThreshold}% Heat (now ${Math.round(state.heat)}%) and tax audits at ≥${diff.auditThreshold}% Suspicion (now ${Math.round(state.suspicion)}%).`,
      actionAr: 'افتح غرفة التمويه (Go Dark / حرق الملف) أو سافر لزيورخ لتبريد الشك قبل إنهاء اليوم.',
      actionEn: 'Open Heat Ops (Go Dark / Burn Dossier) or fly to Zurich to cool Suspicion before ending the day.',
    });
  }

  if (
    findings.length < 5 &&
    dirtyCash + cleanCash >= 80_000 &&
    (state.assets || []).length === 0 &&
    (state.bank?.lendingContracts?.length || 0) === 0
  ) {
    findings.push({
      id: 'idle_cash_tip',
      severity: 'tip',
      titleAr: 'فرصة ضائعة: سيولة كبيرة راكدة بدون عائد يومي',
      titleEn: 'Opportunity: Large Idle Cash Earning 0% Yield',
      summaryAr: `تحمل ${formatMoney(dirtyCash + cleanCash)} نقدًا بدون أي مصانع إنتاجية أو عقود إقراض نشطة، مما يبطئ نموك التراكمي مقارنة بقدرتك الحقيقية.`,
      summaryEn: `You are holding ${formatMoney(dirtyCash + cleanCash)} in idle cash with zero production assets or active lending contracts, leaving compound returns on the table.`,
      actionAr: 'ابنِ أول منشأة إنتاجية عالية الهامش، أو شغّل سيولتك في مكتب الإقراض الإمبراطوري (Loan Shark Desk) وخزنة الأوفشور.',
      actionEn: 'Build your first high-margin production facility, or deploy capital via your Empire Loan Shark Desk and Offshore Vault.',
    });
  }

  if (findings.length === 0) {
    findings.push({
      id: 'early_baseline',
      severity: 'tip',
      titleAr: 'بداية نظيفة: ابدأ تسجيل صفقاتك لتفعيل التحليل العميق',
      titleEn: 'Clean Start: Execute Trades to Unlock Deep Diagnostics',
      summaryAr: `أنت في اليوم ${state.day} بثروة ${formatMoney(netWorth)} وسيولة ${formatMoney(totalLiquidBank)} دون مخالفات أو نزيف حتى الآن.`,
      summaryEn: `You are on Day ${state.day} with ${formatMoney(netWorth)} Net Worth and ${formatMoney(totalLiquidBank)} liquidity with zero crises so far.`,
      actionAr: 'اشترِ سلع التخصص الرخيصة من الأحياء المحلية وبِعها في أسواق العطش المرتفع ثم راجع التقرير هنا.',
      actionEn: 'Buy cheap specialty goods locally, sell into high-thirst hubs, and check back for live CFO diagnostics.',
    });
  }

  const sevOrder: Record<DiagnosticSeverity, number> = { critical: 0, warning: 1, strength: 2, tip: 3 };
  findings.sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity]);

  const critCount = findings.filter((f) => f.severity === 'critical').length;
  const warnCount = findings.filter((f) => f.severity === 'warning').length;
  const healthAr =
    critCount > 0
      ? `يوجد ${critCount} خلل حرج يحتاج لتدخل فوري قبل التوسع.`
      : warnCount > 0
      ? `الوضع العام مستقر لكن هناك ${warnCount} ملاحظة لتحسين كفاءتك وتقليص الهدر.`
      : 'أداؤك المالي منضبط ومستقر دون أي اختلالات حرجة.';
  const healthEn =
    critCount > 0
      ? `${critCount} critical issue(s) need immediate attention before expanding.`
      : warnCount > 0
      ? `Overall finances are stable, with ${warnCount} optimization warning(s) to sharpen returns.`
      : 'Your financial operations are disciplined and healthy with zero critical leaks.';

  const executiveSummaryAr = `في اليوم ${state.day}، تبلغ ثروتك الصافية ${formatMoney(netWorth)} (منها ${formatMoney(totalLiquidBank)} سيولة وبنك، و${formatMoney(debt)} ديون) بتقييم استراتيجي «${grade}» (${overallScore}/100) ضمن نمط «${archetypeAr}». ${analytics.burn.netDailyBurn > 0 ? `نزيفك التشغيلي الصافي هو ${formatMoney(analytics.burn.netDailyBurn)}/يوم (يكفي جيبك لـ ${analytics.burn.pocketRunwayDays} يوم)` : `إمبراطوريتك تحقق فائضًا تشغيليًا +${formatMoney(analytics.burn.netDailySurplus)}/يوم`}، مع نسبة تسرّب ${leakagePctOfRevenue}% من الإيرادات. ${healthAr}`;
  const executiveSummaryEn = `On Day ${state.day}, your Net Worth stands at ${formatMoney(netWorth)} (${formatMoney(totalLiquidBank)} liquid & bank, ${formatMoney(debt)} debt), earning a Grade "${grade}" (${overallScore}/100) as a ${archetypeEn}. ${analytics.burn.netDailyBurn > 0 ? `Net operating burn is ${formatMoney(analytics.burn.netDailyBurn)}/day (${analytics.burn.pocketRunwayDays}d pocket runway)` : `Your empire generates a +${formatMoney(analytics.burn.netDailySurplus)}/day operating surplus`}, with ${leakagePctOfRevenue}% revenue cost leakage. ${healthEn}`;

  return {
    overallScore,
    grade,
    archetypeAr,
    archetypeEn,
    archetypeDescAr,
    archetypeDescEn,
    executiveSummaryAr,
    executiveSummaryEn,
    pillars,
    findings,
    capitalAllocation,
    waterfall,
    dirtyCashExposurePct,
    debtToAssetsPct,
    hasOffshoreShield,
    velocity7dPerDay,
    bestDay,
    worstDay,
  };
}

function csvSafeCell(raw: unknown): string {
  const str = String(raw ?? '').replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (neutralized.includes(',') || neutralized.includes('"')) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function buildLedgerCsv(entries: LedgerEntry[], lang: Lang): string {
  const isAr = lang === 'ar';
  const header = isAr
    ? ['اليوم', 'الفئة', 'العملية', 'المدينة', 'السلعة', 'الكمية', 'الأثر النقدي', 'الربح المحقق', 'تغير الحرارة', 'التفسير الكامل']
    : ['Day', 'Category', 'Operation', 'City', 'Commodity', 'Qty', 'CashDelta', 'RealizedProfit', 'HeatDelta', 'FullNarrative'];

  const rows = [header.map(csvSafeCell).join(',')];
  for (const e of entries) {
    const city = e.cityId ? CITY_MAP[e.cityId] : null;
    const item = e.itemId ? COMMODITY_MAP[e.itemId] : null;
    rows.push(
      [
        e.day,
        e.category,
        isAr ? e.titleAr : e.titleEn,
        city ? (isAr ? city.nameAr : city.nameEn) : '',
        item ? (isAr ? item.nameAr : item.nameEn) : '',
        e.qty ?? '',
        e.cashDelta ?? 0,
        e.profit ?? '',
        e.heatDelta ?? 0,
        narrateLedgerEntry(e, lang).story,
      ]
        .map(csvSafeCell)
        .join(',')
    );
  }
  return `\uFEFF${rows.join('\n')}`;
}

export function buildLedgerJsonReport(
  state: GameState,
  analytics: EmpireAnalytics,
  report: EmpireStrategyReport
): string {
  const ledger = normalizeLedgerState(state.ledger);
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      day: state.day,
      difficulty: state.difficulty,
      gameMode: state.gameMode || 'tycoon',
      strategyGrade: report.grade,
      strategyScore: report.overallScore,
      archetype: report.archetypeEn,
      executiveSummary: report.executiveSummaryEn,
      pillars: report.pillars,
      diagnostics: report.findings,
      capitalAllocation: report.capitalAllocation,
      cashFlowWaterfall: report.waterfall,
      burnRate: analytics.burn,
      commodities: analytics.commodities,
      cities: analytics.cities,
      lifetimeStats: ledger.stats,
      dailySnapshots: ledger.dailySnapshots || [],
      entries: ledger.entries,
    },
    null,
    2
  );
}
