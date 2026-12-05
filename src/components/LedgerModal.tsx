import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Calendar,
  ChevronDown,
  ChevronUp,
  Crown,
  DollarSign,
  Eye,
  FileText,
  Flame,
  MapPin,
  ScrollText,
  Search,
  ShieldAlert,
  ShoppingBag,
  Swords,
  TrendingUp,
  X,
} from 'lucide-react';
import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { normalizeLedgerState } from '../engine/ledger';
import {
  computeEmpireAnalytics,
  DayDossier,
  getTotalLiquidAndBank,
  isCrisisEntry,
  TrajectoryPoint,
} from '../engine/ledgerAnalytics';
import { getNetWorth } from '../engine/market';
import {
  GameState,
  Lang,
  LedgerCategory,
  LedgerEntry,
  LedgerFactor,
} from '../engine/types';
import { formatMoney, formatSignedMoney } from '../utils/format';

interface Props {
  open: boolean;
  state: GameState;
  lang: Lang;
  myActorId?: string;
  onClose: () => void;
}

type MainView = 'dossier' | 'feed' | 'analytics';
type FilterTab = 'all' | LedgerCategory;

const PAGE_SIZE = 40;

const FACTOR_LABELS: Record<string, { ar: string; en: string }> = {
  // Trade breakdown
  market_price: { ar: 'سعر السوق الأساسي', en: 'Base Market Price' },
  purity_mult: { ar: 'مضاعف النقاء', en: 'Purity Multiplier' },
  policy_mult: { ar: 'سياسة الكارتل', en: 'Cartel Policy' },
  broker_tax: { ar: 'ضريبة الوسطاء (Heat + السمعة)', en: 'Broker Tax (Heat & Alignment)' },
  unit_price: { ar: 'سعر الوحدة الصافي', en: 'Effective Unit Price' },
  total_cost: { ar: 'إجمالي التكلفة', en: 'Total Cost' },
  new_avg_cost: { ar: 'متوسط الشراء الجديد', en: 'New Avg Cost' },
  avg_cost: { ar: 'متوسط التكلفة', en: 'Avg Cost Basis' },
  net_profit: { ar: 'الربح/الخسارة المحقّقة', en: 'Realized P&L' },
  margin_pct: { ar: 'هامش العائد (ROI)', en: 'Margin (ROI)' },
  heat_gain: { ar: 'أثر الصفقة على Heat', en: 'Trade Heat Impact' },
  trade_rp: { ar: 'سمعة مكتسبة (RP)', en: 'Trade RP Earned' },

  // Daily Cash Bridge
  front_passive: { ar: 'دخل الواجهة الشرعية', en: 'Legal Front Income' },
  council_tribute: { ar: 'إتاوة العرّاب', en: 'Godfather Tribute' },
  drip_sales: { ar: 'مبيعات التقطير (Drip)', en: 'Auto-Drip Sales' },
  wholesale_sales: { ar: 'مبيعات بورصة الجملة', en: 'Wholesale Sales' },
  wl_expiry_liq: { ar: 'تصفية عروض منتهية (65%)', en: 'WL Expiry Liq (65%)' },
  bank_yield: { ar: 'عوائد البنك والأوفشور', en: 'Bank & Offshore Yield' },
  front_cargo_upkeep: { ar: 'مصاريف الواجهة والشحن', en: 'Front & Cargo Upkeep' },
  gang_wages: { ar: 'رواتب العصابة', en: 'Crew Daily Wages' },
  hideout_upkeep: { ar: 'تكلفة الاختفاء (Go Dark)', en: 'Safe House Hideout' },
  asset_costs: { ar: 'تشغيل وخامات المصانع', en: 'Assets OpEx & Inputs' },
  stash_upkeep: { ar: 'حراسة المخازن السرية', en: 'Stash House Guards' },
  wl_carry_fees: { ar: 'رسوم عروض الجملة النشطة', en: 'Wholesale Carry Fees' },
  bond_default_loss: { ar: 'خسارة تعثر سندات', en: 'Bond Default Write-Off' },
  collector_seized: { ar: 'مصادرة محصّل القروض', en: 'Debt Collector Seizure' },
  tax_audit_fine: { ar: 'غرامة التفتيش الضريبي', en: 'Tax Audit Fine Paid' },
  power_vacuum_extort: { ar: 'إتاوة فراغ السلطة', en: 'Power Vacuum Extortion' },
  audit_fine_assessed: { ar: 'الغرامة المقررة', en: 'Assessed Audit Fine' },
  suspicion_trigger: { ar: 'مستوى الشك وقت التفتيش', en: 'Suspicion at Trigger' },
  unpaid_shortfall: { ar: 'عجز غير مسدد (خُصم ولاء)', en: 'Unpaid Shortfall (Loyalty Hit)' },

  // Daily Heat Bridge
  heat_assets: { ar: 'حرارة تشغيل المصانع', en: 'Production Assets Heat' },
  heat_eco: { ar: 'حرارة التقطير والجملة', en: 'Drip & Wholesale Heat' },
  heat_collector: { ar: 'ضجة محصّل القروض', en: 'Debt Collector Heat' },
  heat_council: { ar: 'تحركات المجلس والخصوم', en: 'Council / Rival Heat' },
  heat_audit: { ar: 'قفزة التفتيش الضريبي', en: 'Tax Audit Heat Spike' },
  cool_base: { ar: 'تبريد يومي أساسي', en: 'Base Daily Cooling' },
  cool_front: { ar: 'غطاء الواجهة الشرعية', en: 'Legal Front Cover' },
  cool_lawyer: { ar: 'تبريد المحامي الفاسد', en: 'Corrupt Lawyer Cool' },
  cool_godfather: { ar: 'حصانة العرّاب', en: 'Godfather Shield' },
  cool_godark: { ar: 'اختفاء المخبأ (Go Dark)', en: 'Safe House Lay-Low' },
  cool_city: { ar: 'ميزة تبريد المدينة', en: 'City Cooling Trait' },
  heat_floor_clamp: { ar: 'أرضية الحرارة الظرفية', en: 'Active Situational Heat Floor' },

  // Combat & Trials
  escape_odds: { ar: 'احتمال الهروب المحسوب', en: 'Calculated Escape Odds' },
  firefight_odds: { ar: 'احتمال النصر الناري', en: 'Firefight Win Odds' },
  bribe_odds: { ar: 'احتمال قبول الرشوة', en: 'Bribe Acceptance Odds' },
  bribe_paid: { ar: 'قيمة الرشوة المدفوعة', en: 'Bribe Paid' },
  dirty_cash_lost: { ar: 'كاش قذر مصادَر/مفقود', en: 'Dirty Cash Lost/Seized' },
  cargo_seized_val: { ar: 'قيمة البضاعة المصادرة', en: 'Seized Cargo Value' },
  case_strength: { ar: 'قوة ملف الادعاء', en: 'Prosecution Case Strength' },
  fighters_lost: { ar: 'قتلى المقاتلين', en: 'Fighters KIA' },
  weapons_lost: { ar: 'أسلحة مفقودة/تالفة', en: 'Weapons Lost/Broken' },
  ammo_used: { ar: 'ذخيرة مستهلكة', en: 'Ammo Expended' },
  heat_change: { ar: 'تغير الحرارة (Heat)', en: 'Heat Change' },
};

const RISK_FLAG_LABELS: Record<string, { ar: string; en: string }> = {
  unpaid_upkeep: { ar: 'عجز مصاريف', en: 'Unpaid Upkeep' },
  tax_audit: { ar: 'تفتيش ضريبي', en: 'Tax Audit' },
  raid: { ar: 'مداهمة', en: 'Raid' },
  site_raid: { ar: 'مداهمة مصنع', en: 'Site Raid' },
  site_incident: { ar: 'أزمة منشأة', en: 'Site Incident' },
  mutiny: { ar: 'خيانة عمال', en: 'Mutiny' },
  bond_default: { ar: 'تعثر سند', en: 'Bond Default' },
  debt_collector: { ar: 'محصّل قروض', en: 'Debt Collector' },
  power_vacuum: { ar: 'فراغ سلطة', en: 'Power Vacuum' },
};

function formatOutflow(val: number): string {
  const rounded = Math.max(0, Math.round(val));
  return rounded === 0 ? '$0' : `-$${rounded.toLocaleString()}`;
}

function formatInflow(val: number): string {
  const rounded = Math.max(0, Math.round(val));
  return rounded === 0 ? '$0' : `+$${rounded.toLocaleString()}`;
}

function formatFactorValue(f: LedgerFactor): string {
  const v = f.val;
  if (f.unit === '$') {
    if (
      f.code === 'market_price' ||
      f.code === 'unit_price' ||
      f.code === 'avg_cost' ||
      f.code === 'new_avg_cost' ||
      f.code === 'unpaid_shortfall'
    ) {
      return `$${Math.abs(Math.round(v)).toLocaleString()}`;
    }
    return formatSignedMoney(v);
  }
  if (f.unit === '%') {
    const sign =
      v > 0 &&
      (f.code.startsWith('heat_') ||
        f.code === 'heat_gain' ||
        f.code === 'heat_change' ||
        f.code === 'margin_pct' ||
        f.code === 'broker_tax')
        ? '+'
        : '';
    const numStr = Number.isInteger(v) ? String(v) : v.toFixed(1);
    return `${sign}${numStr}%`;
  }
  if (f.unit === 'x') return `${v.toFixed(2)}×`;
  if (f.unit === 'rp') return `${v > 0 ? '+' : ''}${Math.round(v)} RP`;
  if (f.unit === 'd') return `${Math.round(v)}d`;
  if (f.unit === 'u') return `${Math.round(v).toLocaleString()}`;
  return String(v);
}

function factorToneClass(tone?: LedgerFactor['tone']): string {
  if (tone === 'pos') return 'text-emerald-400';
  if (tone === 'neg') return 'text-rose-400';
  if (tone === 'warn') return 'text-amber-300';
  return 'text-zinc-200';
}

function formatSignedDelta(val: number, unit: string = ''): string {
  const r = Number.isInteger(val) ? val : Math.round(val * 10) / 10;
  if (r === 0) return `0${unit}`;
  return `${r > 0 ? '+' : ''}${r}${unit}`;
}

const TrajectorySparkline: React.FC<{
  points: TrajectoryPoint[];
  isAr: boolean;
}> = ({ points, isAr }) => {
  if (points.length < 2) {
    return (
      <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-4 text-center text-zinc-500 text-[11px]">
        {isAr
          ? 'أنهِ يومًا واحدًا على الأقل ليظهر مسار نمو الثروة والـ Heat البياني.'
          : 'Complete at least 1 day to render your Net Worth & Heat trajectory chart.'}
      </div>
    );
  }

  const W = 560;
  const H = 132;
  const PAD_X = 16;
  const PAD_Y = 14;

  const nwVals = points.map((p) => p.netWorth);
  const minNw = Math.min(...nwVals);
  const maxNw = Math.max(...nwVals);
  const nwSpan = Math.max(1, maxNw - minNw);

  const toX = (idx: number) =>
    PAD_X + (idx / Math.max(1, points.length - 1)) * (W - PAD_X * 2);
  const toNwY = (nw: number) =>
    H - PAD_Y - ((nw - minNw) / nwSpan) * (H - PAD_Y * 2);
  const toHeatY = (heat: number) =>
    H - PAD_Y - (Math.max(0, Math.min(100, heat)) / 100) * (H - PAD_Y * 2);

  const nwPolyline = points
    .map((p, idx) => `${toX(idx).toFixed(1)},${toNwY(p.netWorth).toFixed(1)}`)
    .join(' ');
  const heatPolyline = points
    .map((p, idx) => `${toX(idx).toFixed(1)},${toHeatY(p.heat).toFixed(1)}`)
    .join(' ');

  const areaPath = `M ${toX(0).toFixed(1)},${(H - PAD_Y).toFixed(1)} L ${points
    .map((p, idx) => `${toX(idx).toFixed(1)},${toNwY(p.netWorth).toFixed(1)}`)
    .join(' L ')} L ${toX(points.length - 1).toFixed(1)},${(H - PAD_Y).toFixed(1)} Z`;

  const first = points[0];
  const last = points[points.length - 1];
  const deltaNw = last.netWorth - first.netWorth;

  return (
    <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 font-bold text-zinc-200">
          <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
          <span>
            {isAr
              ? `مسار صافي الثروة والـ Heat (يوم ${first.day} ← ${last.day})`
              : `Net Worth & Heat Trajectory (Day ${first.day} → ${last.day})`}
          </span>
        </div>
        <div className="flex items-center gap-3 font-mono text-[10px]">
          <span className="inline-flex items-center gap-1 text-emerald-300">
            <span className="w-2.5 h-0.5 bg-emerald-400 inline-block" />
            {isAr ? 'الثروة' : 'Net Worth'}: {formatSignedMoney(deltaNw)}
          </span>
          <span className="inline-flex items-center gap-1 text-rose-300">
            <span className="w-2.5 h-0.5 bg-rose-400/80 inline-block" />
            Heat: {Math.round(last.heat)}%
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-32 bg-zinc-950/90 border border-zinc-800/80 rounded-lg"
        role="img"
        aria-label={isAr ? 'رسم بياني لتطور الثروة والحرارة' : 'Net Worth and Heat trend chart'}
      >
        <line x1={PAD_X} y1={PAD_Y} x2={W - PAD_X} y2={PAD_Y} stroke="#27272a" strokeDasharray="3 3" />
        <line x1={PAD_X} y1={H / 2} x2={W - PAD_X} y2={H / 2} stroke="#27272a" strokeDasharray="3 3" />
        <line x1={PAD_X} y1={H - PAD_Y} x2={W - PAD_X} y2={H - PAD_Y} stroke="#27272a" />

        <path d={areaPath} fill="rgba(16, 185, 129, 0.12)" />
        <polyline
          fill="none"
          stroke="#34d399"
          strokeWidth="2.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={nwPolyline}
        />
        <polyline
          fill="none"
          stroke="#fb7185"
          strokeWidth="1.6"
          strokeDasharray="4 3"
          strokeLinejoin="round"
          points={heatPolyline}
        />
        <circle
          cx={toX(points.length - 1)}
          cy={toNwY(last.netWorth)}
          r="3.5"
          fill="#34d399"
        />
        <circle
          cx={toX(points.length - 1)}
          cy={toHeatY(last.heat)}
          r="3"
          fill="#fb7185"
        />
      </svg>

      <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500">
        <span>
          {isAr ? 'الأدنى:' : 'Min:'} {formatMoney(minNw)}
        </span>
        <span>
          {isAr ? 'الأعلى:' : 'Peak:'} {formatMoney(maxNw)}
        </span>
        <span>
          {isAr ? 'الحالي:' : 'Now:'} {formatMoney(last.netWorth)}
        </span>
      </div>
    </div>
  );
};

export const LedgerModal: React.FC<Props> = ({
  open,
  state,
  lang,
  myActorId = 'player',
  onClose,
}) => {
  const [mainView, setMainView] = useState<MainView>('dossier');
  const [tab, setTab] = useState<FilterTab>('all');
  const [crisesOnly, setCrisesOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [dayFilter, setDayFilter] = useState('');
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);
  const [expandedDay, setExpandedDay] = useState<number | null>(state.day);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [open, mainView, tab, crisesOnly, search, dayFilter]);

  const ledger = useMemo(
    () => (open ? normalizeLedgerState(state.ledger) : null),
    [open, state.ledger]
  );
  const analytics = useMemo(
    () => (open ? computeEmpireAnalytics(state, myActorId) : null),
    [open, state, myActorId]
  );
  const liveNetWorth = useMemo(
    () => (open ? getNetWorth(state, myActorId) : 0),
    [open, state, myActorId]
  );
  const liveCashBank = useMemo(
    () => (open ? getTotalLiquidAndBank(state) : 0),
    [open, state]
  );

  const categoryCounts = useMemo(() => {
    if (!ledger) return { all: 0, finance: 0, trade: 0, gang: 0, empire: 0 };
    let finance = 0;
    let trade = 0;
    let gang = 0;
    let empire = 0;
    for (const e of ledger.entries) {
      if (e.category === 'finance') finance++;
      else if (e.category === 'trade') trade++;
      else if (e.category === 'gang') gang++;
      else if (e.category === 'empire') empire++;
    }
    return { all: ledger.entries.length, finance, trade, gang, empire };
  }, [ledger]);

  const filteredEntries = useMemo(() => {
    if (!ledger) return [];
    const q = search.trim().toLowerCase();
    const dayNum = dayFilter.trim() ? parseInt(dayFilter.trim(), 10) : null;
    return ledger.entries.filter((e) => {
      if (tab !== 'all' && e.category !== tab) return false;
      if (crisesOnly && !isCrisisEntry(e)) return false;
      if (dayNum !== null && Number.isFinite(dayNum) && e.day !== dayNum) return false;
      if (q) {
        const city = e.cityId ? CITY_MAP[e.cityId] : null;
        const item = e.itemId ? COMMODITY_MAP[e.itemId] : null;
        const hay = [
          e.titleAr,
          e.titleEn,
          e.detailAr || '',
          e.detailEn || '',
          city?.nameAr || '',
          city?.nameEn || '',
          item?.nameAr || '',
          item?.nameEn || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [ledger, tab, crisesOnly, search, dayFilter]);

  const filteredDossiers = useMemo(() => {
    if (!analytics) return [];
    const q = search.trim().toLowerCase();
    const dayNum = dayFilter.trim() ? parseInt(dayFilter.trim(), 10) : null;
    return analytics.dayDossiers.filter((d) => {
      if (crisesOnly && d.crisesCount === 0 && d.riskFlags.length === 0) return false;
      if (dayNum !== null && Number.isFinite(dayNum) && d.day !== dayNum) return false;
      if (q) {
        const city = CITY_MAP[d.cityId];
        const hay = [
          city?.nameAr || '',
          city?.nameEn || '',
          ...d.entries.map(
            (e) => `${e.titleAr} ${e.titleEn} ${e.detailAr || ''} ${e.detailEn || ''}`
          ),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [analytics, crisesOnly, search, dayFilter]);

  if (!open || !ledger || !analytics) return null;

  const isAr = lang === 'ar';
  const stats = ledger.stats;

  const netOperatingCashFlow =
    stats.totalRealizedProfit +
    stats.totalPassiveIncome +
    stats.totalBankYield -
    stats.totalUpkeepPaid -
    stats.totalLaunderFees -
    stats.totalFinesAndBribes;

  const categoryBadge = (cat: LedgerCategory) => {
    if (cat === 'finance') {
      return {
        label: isAr ? 'المالية' : 'Finance',
        cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
        icon: <DollarSign className="w-3 h-3" />,
      };
    }
    if (cat === 'trade') {
      return {
        label: isAr ? 'التجارة' : 'Trade',
        cls: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
        icon: <ShoppingBag className="w-3 h-3" />,
      };
    }
    if (cat === 'gang') {
      return {
        label: isAr ? 'العصابة' : 'Gang',
        cls: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
        icon: <Swords className="w-3 h-3" />,
      };
    }
    return {
      label: isAr ? 'الإمبراطورية' : 'Empire',
      cls: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
      icon: <Crown className="w-3 h-3" />,
    };
  };

  const severityBorder = (sev?: LedgerEntry['severity']) => {
    if (sev === 'positive') return 'border-s-emerald-500';
    if (sev === 'danger') return 'border-s-rose-500';
    if (sev === 'warn') return 'border-s-amber-500';
    return 'border-s-zinc-700';
  };

  const renderFactorGrid = (factors: LedgerFactor[], headingAr?: string, headingEn?: string) => {
    if (!factors || factors.length === 0) return null;
    return (
      <div className="space-y-1.5">
        {headingAr && headingEn && (
          <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            {isAr ? headingAr : headingEn}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {factors.map((f, idx) => {
            const label = FACTOR_LABELS[f.code] || { ar: f.code, en: f.code };
            return (
              <div
                key={`${f.code}-${idx}`}
                className="flex items-center justify-between gap-2 bg-zinc-950/85 border border-zinc-800/80 rounded-lg px-2.5 py-1.5 text-[11px]"
              >
                <span className="text-zinc-400 truncate">
                  {isAr ? label.ar : label.en}
                </span>
                <span className={`font-mono font-bold shrink-0 ${factorToneClass(f.tone)}`}>
                  {formatFactorValue(f)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderEntryRow = (e: LedgerEntry) => {
    const badge = categoryBadge(e.category);
    const city = e.cityId ? CITY_MAP[e.cityId] : null;
    const item = e.itemId ? COMMODITY_MAP[e.itemId] : null;
    const expanded = expandedId === e.id;
    const hasRichDetails =
      Boolean(e.factors && e.factors.length > 0) ||
      e.heatDelta !== undefined ||
      e.suspicionDelta !== undefined ||
      e.loyaltyDelta !== undefined ||
      e.rpDelta !== undefined;

    return (
      <div
        key={e.id}
        className={`bg-zinc-900/75 border border-zinc-800 border-s-4 ${severityBorder(
          e.severity
        )} rounded-xl overflow-hidden transition`}
      >
        <button
          type="button"
          onClick={() => setExpandedId(expanded ? null : e.id)}
          className="w-full text-start px-3 py-2.5 hover:bg-zinc-800/40 transition cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap mb-1">
                <span className="font-mono text-[10px] font-bold bg-zinc-950 text-zinc-300 border border-zinc-800 px-1.5 py-0.5 rounded">
                  {isAr ? `يوم ${e.day}` : `D${e.day}`}
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded border ${badge.cls}`}
                >
                  {badge.icon}
                  {badge.label}
                </span>
                {city && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] text-zinc-400">
                    <MapPin className="w-2.5 h-2.5" />
                    {isAr ? city.nameAr : city.nameEn}
                  </span>
                )}
                {e.heatDelta !== undefined && e.heatDelta !== 0 && (
                  <span
                    className={`inline-flex items-center gap-0.5 font-mono text-[10px] px-1.5 py-0.5 rounded border ${
                      e.heatDelta > 0
                        ? 'bg-rose-950/50 text-rose-300 border-rose-500/35'
                        : 'bg-emerald-950/50 text-emerald-300 border-emerald-500/35'
                    }`}
                  >
                    <Flame className="w-2.5 h-2.5" />
                    {formatSignedDelta(e.heatDelta, '%')}
                  </span>
                )}
                {e.loyaltyDelta !== undefined && e.loyaltyDelta !== 0 && (
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded border bg-amber-950/50 text-amber-300 border-amber-500/35">
                    {isAr ? 'ولاء' : 'Loy'} {formatSignedDelta(e.loyaltyDelta)}
                  </span>
                )}
                {hasRichDetails && !expanded && (
                  <span className="text-[9px] font-bold text-indigo-300/90 bg-indigo-500/10 border border-indigo-500/25 px-1.5 py-0.5 rounded">
                    {isAr ? 'تحليل السبب' : 'Breakdown'}
                  </span>
                )}
              </div>

              <div className="font-bold text-zinc-100 leading-snug">
                {isAr ? e.titleAr : e.titleEn}
              </div>

              {(e.detailAr || e.detailEn) && (
                <div className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                  {isAr ? e.detailAr : e.detailEn}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="text-end font-mono">
                {e.cashDelta !== undefined && e.cashDelta !== 0 && (
                  <div
                    className={`font-bold ${
                      e.cashDelta > 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {formatSignedMoney(e.cashDelta)}
                  </div>
                )}
                {e.debtDelta !== undefined && e.debtDelta !== 0 && (
                  <div
                    className={`text-[10px] font-bold ${
                      e.debtDelta < 0 ? 'text-emerald-300' : 'text-amber-300'
                    }`}
                  >
                    {isAr ? 'دين' : 'Debt'} {formatSignedMoney(e.debtDelta)}
                  </div>
                )}
                {e.profit !== undefined && e.profit !== 0 && (
                  <div
                    className={`text-[10px] font-bold ${
                      e.profit > 0 ? 'text-sky-300' : 'text-amber-400'
                    }`}
                  >
                    {isAr ? 'ربح' : 'P&L'} {formatSignedMoney(e.profit)}
                  </div>
                )}
              </div>
              {expanded ? (
                <ChevronUp className="w-4 h-4 text-zinc-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-zinc-500" />
              )}
            </div>
          </div>
        </button>

        {expanded && (
          <div className="px-3 pb-3 pt-2.5 border-t border-zinc-800/80 bg-zinc-950/60 space-y-2.5 text-[11px]">
            {e.factors &&
              e.factors.length > 0 &&
              renderFactorGrid(
                e.factors,
                'التفكيك الرقمي وأسباب النتيجة',
                'Cause & Effect Numeric Breakdown'
              )}

            {(e.heatDelta !== undefined ||
              e.suspicionDelta !== undefined ||
              e.loyaltyDelta !== undefined ||
              e.rpDelta !== undefined) && (
              <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                {e.heatDelta !== undefined && e.heatDelta !== 0 && (
                  <span className="bg-zinc-900 border border-zinc-800 px-2 py-0.5 rounded text-rose-300">
                    Heat: {formatSignedDelta(e.heatDelta, '%')}
                  </span>
                )}
                {e.suspicionDelta !== undefined && e.suspicionDelta !== 0 && (
                  <span className="bg-zinc-900 border border-zinc-800 px-2 py-0.5 rounded text-amber-300">
                    {isAr ? 'الشك المالي:' : 'Suspicion:'}{' '}
                    {formatSignedDelta(e.suspicionDelta, '%')}
                  </span>
                )}
                {e.loyaltyDelta !== undefined && e.loyaltyDelta !== 0 && (
                  <span className="bg-zinc-900 border border-zinc-800 px-2 py-0.5 rounded text-amber-300">
                    {isAr ? 'ولاء العصابة:' : 'Loyalty:'}{' '}
                    {formatSignedDelta(e.loyaltyDelta)}
                  </span>
                )}
                {e.rpDelta !== undefined && e.rpDelta !== 0 && (
                  <span className="bg-zinc-900 border border-zinc-800 px-2 py-0.5 rounded text-emerald-300">
                    RP: {formatSignedDelta(e.rpDelta)}
                  </span>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[10px] pt-1 border-t border-zinc-800/60">
              <div>
                <span className="text-zinc-500 block font-sans">
                  {isAr ? 'نوع القيد' : 'Event Kind'}
                </span>
                <span className="text-zinc-300">{e.kind}</span>
              </div>
              {item && (
                <div>
                  <span className="text-zinc-500 block font-sans">
                    {isAr ? 'السلعة' : 'Commodity'}
                  </span>
                  <span className="text-zinc-200">{isAr ? item.nameAr : item.nameEn}</span>
                </div>
              )}
              {e.qty !== undefined && (
                <div>
                  <span className="text-zinc-500 block font-sans">
                    {isAr ? 'الكمية' : 'Quantity'}
                  </span>
                  <span className="text-zinc-200">×{e.qty.toLocaleString()}</span>
                </div>
              )}
              {e.unitPrice !== undefined && (
                <div>
                  <span className="text-zinc-500 block font-sans">
                    {isAr ? 'سعر الوحدة' : 'Unit Price'}
                  </span>
                  <span className="text-zinc-200">${e.unitPrice.toLocaleString()}</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderDayCard = (d: DayDossier) => {
    const isOpen = expandedDay === d.day;
    const snap = d.snapshot;
    const city = CITY_MAP[d.cityId];
    const hasRisk = d.riskFlags.length > 0 || d.crisesCount > 0;

    return (
      <div
        key={`day-${d.day}`}
        className={`bg-zinc-900/80 border rounded-xl overflow-hidden transition ${
          hasRisk ? 'border-rose-500/40' : 'border-zinc-800'
        }`}
      >
        <button
          type="button"
          onClick={() => setExpandedDay(isOpen ? null : d.day)}
          className="w-full text-start px-3.5 py-3 hover:bg-zinc-800/40 transition cursor-pointer"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 font-mono font-black text-xs bg-indigo-500/20 text-indigo-200 border border-indigo-500/40 px-2 py-0.5 rounded-lg">
                <Calendar className="w-3 h-3" />
                {isAr ? `اليوم ${d.day}` : `Day ${d.day}`}
              </span>
              {d.isLiveToday && (
                <span className="text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-1.5 py-0.5 rounded">
                  {isAr ? 'اليوم الحالي' : 'LIVE'}
                </span>
              )}
              {city && (
                <span className="inline-flex items-center gap-0.5 text-[11px] text-zinc-300">
                  <MapPin className="w-3 h-3 text-zinc-500" />
                  {isAr ? city.nameAr : city.nameEn}
                </span>
              )}
              {snap?.layingLow && (
                <span className="text-[10px] font-bold bg-sky-500/15 text-sky-300 border border-sky-500/35 px-1.5 py-0.5 rounded">
                  {isAr ? 'اختفاء (Go Dark)' : 'Go Dark'}
                </span>
              )}
              {snap?.inTransit && (
                <span className="text-[10px] font-bold bg-zinc-800 text-zinc-300 border border-zinc-700 px-1.5 py-0.5 rounded">
                  {isAr ? 'في الرحلة' : 'In Transit'}
                </span>
              )}
              {d.riskFlags.map((flag) => {
                const fl = RISK_FLAG_LABELS[flag] || { ar: flag, en: flag };
                return (
                  <span
                    key={flag}
                    className="inline-flex items-center gap-1 text-[10px] font-bold bg-rose-950/70 text-rose-300 border border-rose-500/45 px-1.5 py-0.5 rounded"
                  >
                    <AlertTriangle className="w-2.5 h-2.5" />
                    {isAr ? fl.ar : fl.en}
                  </span>
                );
              })}
            </div>

            <div className="flex items-center gap-3 font-mono text-[11px]">
              {snap ? (
                <>
                  <span
                    className={`font-bold ${
                      snap.cashDelta > 0
                        ? 'text-emerald-400'
                        : snap.cashDelta < 0
                        ? 'text-rose-400'
                        : 'text-zinc-400'
                    }`}
                  >
                    {isAr ? 'التشغيل:' : 'Tick:'} {formatSignedMoney(snap.cashDelta)}
                  </span>
                  <span
                    className={`hidden sm:inline font-bold ${
                      snap.heatDelta > 0
                        ? 'text-rose-400'
                        : snap.heatDelta < 0
                        ? 'text-emerald-400'
                        : 'text-zinc-400'
                    }`}
                  >
                    🔥 {Math.round(snap.heat)}% ({formatSignedDelta(snap.heatDelta, '%')})
                  </span>
                </>
              ) : (
                <span className="text-zinc-400">
                  {isAr ? `${d.entries.length} عمليات` : `${d.entries.length} ops`}
                </span>
              )}
              {isOpen ? (
                <ChevronUp className="w-4 h-4 text-zinc-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-zinc-400" />
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-[10px] font-mono text-zinc-400">
            <span>
              {isAr ? 'عمليات اليوم:' : 'Operations:'} {d.entries.length}
            </span>
            {d.manualCashDelta !== 0 && (
              <span className={d.manualCashDelta > 0 ? 'text-emerald-300' : 'text-rose-300'}>
                {isAr ? 'تدفق الصفقات/الأوامر:' : 'Manual Flow:'}{' '}
                {formatSignedMoney(d.manualCashDelta)}
              </span>
            )}
            {d.dayRealizedProfit !== 0 && (
              <span className={d.dayRealizedProfit > 0 ? 'text-sky-300' : 'text-amber-300'}>
                {isAr ? 'ربح تجاري:' : 'Trade P&L:'} {formatSignedMoney(d.dayRealizedProfit)}
              </span>
            )}
            {snap && (
              <span className={snap.netWorthDelta >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                {isAr ? 'تغير الثروة:' : 'NW Δ:'} {formatSignedMoney(snap.netWorthDelta)}
              </span>
            )}
          </div>
        </button>

        {isOpen && (
          <div className="px-3.5 pb-3.5 pt-3 border-t border-zinc-800/90 bg-zinc-950/55 space-y-3">
            {snap ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
                  <div className="bg-zinc-900/90 border border-zinc-800 rounded-lg p-2.5">
                    <div className="text-[10px] text-zinc-500 font-sans">
                      {isAr ? 'جسر السيولة والبنك' : 'Cash & Bank Bridge'}
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5">
                      ${snap.cashStart.toLocaleString()} → ${snap.cashEnd.toLocaleString()}
                    </div>
                    <div
                      className={`font-black text-sm mt-0.5 ${
                        snap.cashDelta > 0
                          ? 'text-emerald-400'
                          : snap.cashDelta < 0
                          ? 'text-rose-400'
                          : 'text-zinc-300'
                      }`}
                    >
                      {formatSignedMoney(snap.cashDelta)}
                    </div>
                  </div>

                  <div className="bg-zinc-900/90 border border-zinc-800 rounded-lg p-2.5">
                    <div className="text-[10px] text-zinc-500 font-sans">
                      {isAr ? 'صافي الثروة (Net Worth)' : 'Net Worth Bridge'}
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5">
                      {formatMoney(snap.netWorthStart)} → {formatMoney(snap.netWorth)}
                    </div>
                    <div
                      className={`font-black text-sm mt-0.5 ${
                        snap.netWorthDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatSignedMoney(snap.netWorthDelta)}
                    </div>
                  </div>

                  <div className="bg-zinc-900/90 border border-zinc-800 rounded-lg p-2.5">
                    <div className="text-[10px] text-zinc-500 font-sans">
                      {isAr ? 'مؤشر الحرارة (Heat)' : 'Heat Movement'}
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5">
                      {snap.heatStart}% → {snap.heat}%
                    </div>
                    <div
                      className={`font-black text-sm mt-0.5 ${
                        snap.heatDelta > 0
                          ? 'text-rose-400'
                          : snap.heatDelta < 0
                          ? 'text-emerald-400'
                          : 'text-zinc-300'
                      }`}
                    >
                      {formatSignedDelta(snap.heatDelta, '%')}
                    </div>
                  </div>

                  <div className="bg-zinc-900/90 border border-zinc-800 rounded-lg p-2.5">
                    <div className="text-[10px] text-zinc-500 font-sans">
                      {isAr ? 'الولاء / الشك / الدين' : 'Loyalty / Susp / Debt'}
                    </div>
                    <div className="text-[10px] text-zinc-300 mt-0.5">
                      {isAr ? 'ولاء' : 'Loy'} {snap.loyalty}% ({formatSignedDelta(snap.loyaltyDelta)})
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5">
                      {isAr ? 'شك' : 'Susp'} {snap.suspicion}% •{' '}
                      {snap.debtDelta !== 0
                        ? `${isAr ? 'دين' : 'Debt'} ${formatSignedMoney(snap.debtDelta)}`
                        : `${isAr ? 'دين' : 'Debt'} $${snap.debt.toLocaleString()}`}
                    </div>
                  </div>
                </div>

                {snap.cashFactors.length > 0 &&
                  renderFactorGrid(
                    snap.cashFactors,
                    'لماذا تغيّر الرصيد عند نهاية اليوم؟',
                    'Why Cash & Bank Moved (End-of-Day Tick)'
                  )}

                {snap.heatFactors.length > 0 &&
                  renderFactorGrid(
                    snap.heatFactors,
                    'لماذا تغيّرت الحرارة (Heat) اليوم؟',
                    'Why Heat Changed Today'
                  )}
              </>
            ) : (
              <div className="bg-zinc-900/70 border border-zinc-800 rounded-lg px-3 py-2 text-[11px] text-zinc-400 flex flex-wrap items-center justify-between gap-2">
                <span>
                  {d.isLiveToday
                    ? isAr
                      ? 'يوم جارٍ الآن — سيُسجَّل جسر الإغلاق الشامل (الكاش + الحرارة + الولاء) فور إنهاء اليوم.'
                      : 'Active live day — full Opening → Closing Bridge (Cash, Heat & Loyalty) commits when you end the day.'
                    : isAr
                    ? 'يوم من حفظ سابق (لا يحتوي على لقطة جسر يومية) — جميع عملياته متاحة أدناه.'
                    : 'Legacy day record (no snapshot stored) — all recorded operations appear below.'}
                </span>
                {d.isLiveToday && (
                  <span className="font-mono text-zinc-200 font-bold">
                    {isAr ? 'الثروة الآن:' : 'Live NW:'} {formatMoney(liveNetWorth)} •{' '}
                    {isAr ? 'سيولة+بنك:' : 'Cash+Bank:'} {formatMoney(liveCashBank)}
                  </span>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                {isAr
                  ? `كل عمليات وأحداث اليوم ${d.day} (${d.entries.length})`
                  : `All Day ${d.day} Operations & Events (${d.entries.length})`}
              </div>
              {d.entries.length === 0 ? (
                <div className="text-[11px] text-zinc-500 bg-zinc-900/50 border border-dashed border-zinc-800 rounded-lg py-4 text-center">
                  {isAr
                    ? 'لم تُسجَّل عمليات مالية أو تكتيكية في هذا اليوم بعد.'
                    : 'No financial or tactical operations logged on this day yet.'}
                </div>
              ) : (
                <div className="space-y-1.5">{d.entries.map(renderEntryRow)}</div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  const visibleEntries = filteredEntries.slice(0, visibleCount);
  const remainingCount = Math.max(0, filteredEntries.length - visibleEntries.length);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isAr ? 'السجل الأسود الشامل' : 'Black Ledger Intelligence Dossier'}
        className="w-full max-w-4xl h-[92dvh] sm:h-[88dvh] bg-zinc-950 border border-zinc-800 rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden text-xs pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-zinc-800 bg-zinc-900/95 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/40 text-indigo-300 flex items-center justify-center shrink-0">
              <ScrollText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-black text-sm sm:text-base text-zinc-100 truncate">
                {isAr
                  ? 'السجل الأسود — ملف الاستخبارات والمحاسبة'
                  : 'Black Ledger — Intelligence & Financial Dossier'}
              </h2>
              <div className="text-[11px] font-mono text-zinc-400">
                {isAr
                  ? `اليوم ${state.day} • ${ledger.entries.length} عملية • ${(ledger.dailySnapshots || []).length} يوم موثّق • ${analytics.totalCrises} أزمة`
                  : `Day ${state.day} • ${ledger.entries.length} entries • ${(ledger.dailySnapshots || []).length} day bridges • ${analytics.totalCrises} crises`}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق السجل' : 'Close Ledger'}
            className="min-w-[38px] min-h-[38px] rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-2.5 border-b border-zinc-800 bg-zinc-900/50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="grid grid-cols-3 gap-1.5 w-full sm:w-auto bg-zinc-950 border border-zinc-800 p-1 rounded-xl">
            {(
              [
                {
                  id: 'dossier',
                  ar: 'التقرير اليومي',
                  en: 'Daily Dossier',
                  icon: <Calendar className="w-3.5 h-3.5" />,
                },
                {
                  id: 'feed',
                  ar: 'سجل العمليات',
                  en: 'Operations',
                  icon: <FileText className="w-3.5 h-3.5" />,
                },
                {
                  id: 'analytics',
                  ar: 'تحليلات الإمبراطورية',
                  en: 'Analytics',
                  icon: <BarChart3 className="w-3.5 h-3.5" />,
                },
              ] as const
            ).map((v) => (
              <button
                key={v.id}
                type="button"
                data-tour={`ledger-tab-${v.id}`}
                onClick={() => { setMainView(v.id); setVisibleCount(PAGE_SIZE); }}
                className={`min-h-[34px] px-3 py-1 rounded-lg font-bold text-[11px] inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  mainView === v.id
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
                }`}
              >
                {v.icon}
                <span>{isAr ? v.ar : v.en}</span>
              </button>
            ))}
          </div>

          <div className="hidden md:flex items-center gap-2 font-mono text-[10px]">
            <span className="bg-zinc-900 border border-zinc-800 px-2.5 py-1 rounded-lg text-zinc-300">
              {analytics.burn.netDailyBurn > 0 ? (
                <>
                  {isAr ? 'نزيف يومي:' : 'Net Burn:'}{' '}
                  <strong className="text-rose-400">
                    -${analytics.burn.netDailyBurn.toLocaleString()}/d
                  </strong>
                  {analytics.burn.pocketRunwayDays !== null && (
                    <span className="text-zinc-400">
                      {' '}
                      (
                      {isAr
                        ? `كفاية ${analytics.burn.pocketRunwayDays}ي`
                        : `${analytics.burn.pocketRunwayDays}d pocket`}
                      )
                    </span>
                  )}
                </>
              ) : (
                <>
                  {isAr ? 'فائض سلبي:' : 'Passive Surplus:'}{' '}
                  <strong className="text-emerald-400">
                    +${analytics.burn.netDailySurplus.toLocaleString()}/d
                  </strong>
                </>
              )}
            </span>
          </div>
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3.5">
          {mainView !== 'analytics' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[160px]">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => { setSearch(e.target.value); setVisibleCount(PAGE_SIZE); }}
                    aria-label={isAr ? 'بحث في السجل' : 'Search ledger'}
                    placeholder={
                      isAr
                        ? 'ابحث بسلعة، مدينة، أو سبب...'
                        : 'Search commodity, city, or cause...'
                    }
                    className="w-full min-h-[36px] bg-zinc-900 border border-zinc-800 focus:border-indigo-500/60 outline-none rounded-lg ps-8 pe-3 py-1.5 text-zinc-200 placeholder:text-zinc-500"
                  />
                </div>
                <input
                  type="number"
                  min={1}
                  value={dayFilter}
                  onChange={(e) => { setDayFilter(e.target.value); setVisibleCount(PAGE_SIZE); }}
                  aria-label={isAr ? 'تصفية برقم اليوم' : 'Filter by day number'}
                  placeholder={isAr ? 'اليوم #' : 'Day #'}
                  className="w-20 min-h-[36px] bg-zinc-900 border border-zinc-800 focus:border-indigo-500/60 outline-none rounded-lg px-2.5 py-1.5 font-mono text-zinc-200 placeholder:text-zinc-500"
                />
                <button
                  type="button"
                  onClick={() => { setCrisesOnly((v) => !v); setVisibleCount(PAGE_SIZE); }}
                  className={`min-h-[36px] px-2.5 py-1.5 rounded-lg font-bold text-[11px] border inline-flex items-center gap-1.5 cursor-pointer transition ${
                    crisesOnly
                      ? 'bg-rose-600/25 border-rose-500 text-rose-200'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>{isAr ? 'الأزمات فقط' : 'Crises Only'}</span>
                </button>
              </div>

              {mainView === 'feed' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', ar: 'الكل', en: 'All', count: categoryCounts.all },
                      { id: 'finance', ar: 'المالية', en: 'Finance', count: categoryCounts.finance },
                      { id: 'trade', ar: 'التجارة', en: 'Trade', count: categoryCounts.trade },
                      { id: 'gang', ar: 'العصابة', en: 'Gang', count: categoryCounts.gang },
                      { id: 'empire', ar: 'الإمبراطورية', en: 'Empire', count: categoryCounts.empire },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => { setTab(f.id); setVisibleCount(PAGE_SIZE); }}
                      className={`min-h-[30px] px-2.5 py-1 rounded-lg font-bold text-[11px] border transition cursor-pointer ${
                        tab === f.id
                          ? 'bg-indigo-600/25 border-indigo-500 text-indigo-200'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {isAr ? f.ar : f.en}{' '}
                      <span className="font-mono opacity-75">({f.count})</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {mainView === 'dossier' && (
            <div className="space-y-2.5">
              {filteredDossiers.length === 0 ? (
                <div className="text-center py-12 text-zinc-500 bg-zinc-900/40 border border-dashed border-zinc-800 rounded-xl">
                  <Eye className="w-7 h-7 mx-auto mb-2 opacity-40" />
                  <div>
                    {isAr
                      ? 'لا توجد أيام مطابقة لخيارات البحث الحالية.'
                      : 'No days match your current filters.'}
                  </div>
                </div>
              ) : (
                filteredDossiers.map(renderDayCard)
              )}
            </div>
          )}

          {mainView === 'feed' && (
            <>
              {visibleEntries.length === 0 ? (
                <div className="text-center py-12 text-zinc-500 bg-zinc-900/40 border border-dashed border-zinc-800 rounded-xl">
                  <FileText className="w-7 h-7 mx-auto mb-2 opacity-40" />
                  <div>
                    {isAr
                      ? 'لا توجد قيود مطابقة للبحث الحالي.'
                      : 'No ledger entries match your current filter.'}
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {visibleEntries.map(renderEntryRow)}
                  {remainingCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                      className="w-full min-h-[40px] bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-indigo-300 rounded-xl font-bold cursor-pointer transition"
                    >
                      {isAr
                        ? `عرض المزيد (${remainingCount} قيد متبقي)`
                        : `Load More (${remainingCount} remaining)`}
                    </button>
                  )}
                </div>
              )}
            </>
          )}

          {mainView === 'analytics' && (
            <div className="space-y-3.5">
              <div className="bg-zinc-900/85 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-zinc-100">
                    <Activity className="w-4 h-4 text-amber-400" />
                    <span>
                      {isAr
                        ? 'رادار النزيف اليومي وكفاية السيولة (Burn Rate & Runway)'
                        : 'Daily Burn Rate & Liquidity Runway Radar'}
                    </span>
                  </div>
                  {analytics.burn.pocketRunwayDays !== null &&
                    analytics.burn.pocketRunwayDays <= 5 && (
                      <span className="text-[10px] font-bold bg-rose-950/80 text-rose-300 border border-rose-500/50 px-2 py-0.5 rounded">
                        {isAr ? 'تحذير سيولة!' : 'Low Runway!'}
                      </span>
                    )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono">
                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                    <div className="text-[10px] text-zinc-500 font-sans">
                      {isAr ? 'المصاريف الثابتة/يوم' : 'Fixed Upkeep / Day'}
                    </div>
                    <div className="text-sm font-black text-rose-400 mt-0.5">
                      {formatOutflow(analytics.burn.dailyFixedUpkeep)}
                    </div>
                  </div>
                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                    <div className="text-[10px] text-zinc-500 font-sans">
                      {isAr ? 'الدخل السلبي/يوم' : 'Passive Income / Day'}
                    </div>
                    <div className="text-sm font-black text-emerald-400 mt-0.5">
                      {formatInflow(analytics.burn.dailyPassiveIncome)}
                    </div>
                  </div>
                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                    <div className="text-[10px] text-zinc-500 font-sans">
                      {isAr ? 'كفاية كاش الجيب' : 'Pocket Cash Runway'}
                    </div>
                    <div
                      className={`text-sm font-black mt-0.5 ${
                        analytics.burn.pocketRunwayDays === null
                          ? 'text-emerald-400'
                          : analytics.burn.pocketRunwayDays <= 5
                          ? 'text-rose-400'
                          : 'text-amber-300'
                      }`}
                    >
                      {analytics.burn.pocketRunwayDays === null
                        ? isAr
                          ? 'آمن (فائض)'
                          : 'Infinite'
                        : isAr
                        ? `${analytics.burn.pocketRunwayDays} يوم`
                        : `${analytics.burn.pocketRunwayDays} days`}
                    </div>
                  </div>
                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                    <div className="text-[10px] text-zinc-500 font-sans">
                      {isAr ? 'كفاية إجمالي السيولة' : 'Total Liquid Runway'}
                    </div>
                    <div className="text-sm font-black text-sky-300 mt-0.5">
                      {analytics.burn.totalRunwayDays === null
                        ? isAr
                          ? 'آمن (فائض)'
                          : 'Infinite'
                        : isAr
                        ? `${analytics.burn.totalRunwayDays} يوم`
                        : `${analytics.burn.totalRunwayDays} days`}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 font-mono text-[10px] text-zinc-400">
                  <span>
                    {isAr ? 'واجهة:' : 'Front:'} {formatOutflow(analytics.burn.frontUpkeep)}
                  </span>
                  <span>•</span>
                  <span>
                    {isAr ? 'شحن:' : 'Cargo:'} {formatOutflow(analytics.burn.cargoUpkeep)}
                  </span>
                  <span>•</span>
                  <span>
                    {isAr ? 'عصابة:' : 'Crew:'} {formatOutflow(analytics.burn.gangWages)}
                  </span>
                  <span>•</span>
                  <span>
                    {isAr ? 'مخازن:' : 'Stash:'} {formatOutflow(analytics.burn.stashUpkeep)}
                  </span>
                  <span>•</span>
                  <span>
                    {isAr ? 'مصانع:' : 'Assets:'} {formatOutflow(analytics.burn.assetOpEx)}
                  </span>
                  {analytics.burn.hideoutUpkeep > 0 && (
                    <>
                      <span>•</span>
                      <span className="text-sky-300">
                        {isAr ? 'اختفاء:' : 'Hideout:'} -$
                        {analytics.burn.hideoutUpkeep.toLocaleString()}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <TrajectorySparkline points={analytics.trajectory} isAr={isAr} />

              <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3.5 space-y-2">
                <div className="font-bold text-zinc-100 flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-sky-400" />
                  <span>
                    {isAr
                      ? 'أداء السلع (الأكثر ربحًا وخسارة)'
                      : 'Commodity P&L Leaderboard'}
                  </span>
                </div>
                {analytics.commodities.length === 0 ? (
                  <div className="text-[11px] text-zinc-500 py-3 text-center">
                    {isAr
                      ? 'لا توجد صفقات تجارية مسجلة بعد.'
                      : 'No commodity trades recorded yet.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px] font-mono">
                      <thead>
                        <tr className="text-zinc-500 border-b border-zinc-800 text-start font-sans">
                          <th className="py-1.5 pe-2 text-start">
                            {isAr ? 'السلعة' : 'Commodity'}
                          </th>
                          <th className="py-1.5 px-2 text-end">{isAr ? 'بيع' : 'Sold'}</th>
                          <th className="py-1.5 px-2 text-end">
                            {isAr ? 'متوسط شراء/بيع' : 'Avg Buy / Sell'}
                          </th>
                          <th className="py-1.5 px-2 text-end">
                            {isAr ? 'الربح الصافي' : 'Realized P&L'}
                          </th>
                          <th className="py-1.5 ps-2 text-end">ROI</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analytics.commodities.slice(0, 10).map((c) => {
                          const item = COMMODITY_MAP[c.commodityId];
                          return (
                            <tr key={c.commodityId} className="border-b border-zinc-800/50">
                              <td className="py-1.5 pe-2 font-sans font-bold text-zinc-200">
                                {item ? (isAr ? item.nameAr : item.nameEn) : c.commodityId}
                              </td>
                              <td className="py-1.5 px-2 text-end text-zinc-300">
                                ×{c.soldQty.toLocaleString()}
                              </td>
                              <td className="py-1.5 px-2 text-end text-zinc-400">
                                ${c.avgBuyPrice.toLocaleString()} / ${c.avgSellPrice.toLocaleString()}
                              </td>
                              <td
                                className={`py-1.5 px-2 text-end font-bold ${
                                  c.realizedProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                {formatSignedMoney(c.realizedProfit)}
                              </td>
                              <td
                                className={`py-1.5 ps-2 text-end font-bold ${
                                  c.roiPct >= 0 ? 'text-sky-300' : 'text-amber-400'
                                }`}
                              >
                                {c.roiPct > 0 ? `+${c.roiPct}%` : `${c.roiPct}%`}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3.5 space-y-2">
                <div className="font-bold text-zinc-100 flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-amber-400" />
                  <span>
                    {isAr ? 'أداء المدن والتدفقات النقدية' : 'City Performance & Cash Flow'}
                  </span>
                </div>
                {analytics.cities.length === 0 ? (
                  <div className="text-[11px] text-zinc-500 py-3 text-center">
                    {isAr ? 'لا توجد عمليات مرتبطة بمدن بعد.' : 'No city-linked activity yet.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px] font-mono">
                      <thead>
                        <tr className="text-zinc-500 border-b border-zinc-800 font-sans">
                          <th className="py-1.5 pe-2 text-start">{isAr ? 'المدينة' : 'City'}</th>
                          <th className="py-1.5 px-2 text-end">{isAr ? 'داخل' : 'Inflow'}</th>
                          <th className="py-1.5 px-2 text-end">{isAr ? 'خارج' : 'Outflow'}</th>
                          <th className="py-1.5 px-2 text-end">
                            {isAr ? 'غرامات/رشاوى' : 'Fines/Bribes'}
                          </th>
                          <th className="py-1.5 ps-2 text-end">{isAr ? 'الصافي' : 'Net Flow'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analytics.cities.slice(0, 10).map((ct) => {
                          const city = CITY_MAP[ct.cityId];
                          return (
                            <tr key={ct.cityId} className="border-b border-zinc-800/50">
                              <td className="py-1.5 pe-2 font-sans font-bold text-zinc-200">
                                {city ? (isAr ? city.nameAr : city.nameEn) : ct.cityId}
                                {ct.crisesCount > 0 && (
                                  <span className="ms-1.5 text-[9px] font-mono text-rose-300 bg-rose-950/60 border border-rose-500/40 px-1 rounded">
                                    !{ct.crisesCount}
                                  </span>
                                )}
                              </td>
                              <td className="py-1.5 px-2 text-end text-emerald-400">
                                {formatInflow(ct.inflow)}
                              </td>
                              <td className="py-1.5 px-2 text-end text-rose-400">
                                {formatOutflow(ct.outflow)}
                              </td>
                              <td className="py-1.5 px-2 text-end text-amber-300">
                                {formatOutflow(ct.finesAndBribes)}
                              </td>
                              <td
                                className={`py-1.5 ps-2 text-end font-bold ${
                                  ct.netCashFlow >= 0 ? 'text-emerald-300' : 'text-rose-300'
                                }`}
                              >
                                {formatSignedMoney(ct.netCashFlow)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
                <div className="font-bold text-zinc-100 flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-emerald-400" />
                  <span>
                    {isAr
                      ? 'ملخص الأرباح والخسائر الدائم للجولة (Lifetime P&L)'
                      : 'Permanent Run-Lifetime P&L Statement'}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono">
                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                    <span className="text-[10px] text-zinc-500 block font-sans">
                      {isAr ? 'أرباح التجارة المحقّقة' : 'Realized Trade Profit'}
                    </span>
                    <span
                      className={`text-sm font-black ${
                        stats.totalRealizedProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {formatSignedMoney(stats.totalRealizedProfit)}
                    </span>
                  </div>
                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                    <span className="text-[10px] text-zinc-500 block font-sans">
                      {isAr ? 'صافي التدفق التشغيلي' : 'Net Operating Flow'}
                    </span>
                    <span
                      className={`text-sm font-black ${
                        netOperatingCashFlow >= 0 ? 'text-sky-300' : 'text-amber-400'
                      }`}
                    >
                      {formatSignedMoney(netOperatingCashFlow)}
                    </span>
                  </div>
                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                    <span className="text-[10px] text-zinc-500 block font-sans">
                      {isAr ? 'مصاريف تشغيل مدفوعة' : 'Actual Upkeep Paid'}
                    </span>
                    <span className="text-sm font-black text-rose-400">
                      {formatOutflow(stats.totalUpkeepPaid)}
                    </span>
                  </div>
                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                    <span className="text-[10px] text-zinc-500 block font-sans">
                      {isAr ? 'غرامات ورشاوى وعمولات' : 'Fines, Bribes & Fees'}
                    </span>
                    <span className="text-sm font-black text-amber-300">
                      {formatOutflow(stats.totalFinesAndBribes + stats.totalLaunderFees)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[10px] text-zinc-300 bg-zinc-950/70 border border-zinc-800/80 rounded-lg px-2.5 py-2">
                  <div>
                    <span className="text-zinc-500 font-sans block">
                      {isAr ? 'إيرادات التجارة' : 'Trade Revenue'}
                    </span>
                    <strong className="text-emerald-300">
                      {formatInflow(stats.totalTradeRevenue)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-zinc-500 font-sans block">
                      {isAr ? 'عوائد البنك والواجهات' : 'Bank & Front Yield'}
                    </span>
                    <strong className="text-emerald-300">
                      {formatInflow(stats.totalBankYield + stats.totalPassiveIncome)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-zinc-500 font-sans block">
                      {isAr ? 'إنفاق العصابة والفوائد' : 'Gang Spend & Interest'}
                    </span>
                    <strong className="text-rose-300">
                      {formatOutflow(stats.totalGangSpend + stats.totalInterestAccrued)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-zinc-500 font-sans block">
                      {isAr ? 'الاشتباكات والخسائر' : 'Combat Record'}
                    </span>
                    <strong className="text-zinc-200">
                      {stats.firefightsWon}W / {stats.firefightsLost}L • {stats.totalFightersLost} KIA
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
