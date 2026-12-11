import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crown,
  DollarSign,
  Download,
  Eye,
  FileText,
  Flame,
  GripHorizontal,
  Lightbulb,
  MapPin,
  ScrollText,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Swords,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { CITY_MAP } from '../data/cities';
import { COMMODITY_MAP } from '../data/commodities';
import { normalizeLedgerState } from '../engine/ledger';
import {
  analyzeEmpireStrategy,
  buildLedgerCsv,
  buildLedgerJsonReport,
  describeFactorNarrative,
  DiagnosticSeverity,
  narrateDayDossier,
  narrateLedgerEntry,
  StrategyGrade,
} from '../engine/ledgerAdvisor';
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
import { useDraggable } from '../hooks/useDraggable';
import { OverlayPortal } from './ui/OverlayPortal';

interface Props {
  open: boolean;
  state: GameState;
  lang: Lang;
  myActorId?: string;
  initialView?: MainView;
  onClose: () => void;
}

type MainView = 'strategy' | 'dossier' | 'feed' | 'analytics';
type FilterTab = 'all' | LedgerCategory;
type FlowFilter = 'all' | 'inflow' | 'outflow' | 'crises';
type TimeRangeFilter = 'all' | 'today' | '7d' | '30d';

const PAGE_SIZE = 40;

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
  return rounded === 0 ? '$0' : `-$${rounded.toLocaleString('en-US')}`;
}

function formatInflow(val: number): string {
  const rounded = Math.max(0, Math.round(val));
  return rounded === 0 ? '$0' : `+$${rounded.toLocaleString('en-US')}`;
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
      return `$${Math.abs(Math.round(v)).toLocaleString('en-US')}`;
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
  if (f.unit === 'u') return `${Math.round(v).toLocaleString('en-US')}`;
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

function gradeBadgeClasses(grade: StrategyGrade): string {
  if (grade === 'S') return 'bg-amber-500/20 text-amber-300 border-amber-400/60';
  if (grade === 'A') return 'bg-emerald-500/20 text-emerald-300 border-emerald-400/60';
  if (grade === 'B') return 'bg-sky-500/20 text-sky-300 border-sky-400/60';
  if (grade === 'C') return 'bg-zinc-700/60 text-zinc-200 border-zinc-500/60';
  if (grade === 'D') return 'bg-orange-500/20 text-orange-300 border-orange-400/60';
  return 'bg-rose-500/20 text-rose-300 border-rose-500/60';
}

function pillarBarColor(score: number): string {
  if (score >= 78) return 'bg-emerald-500';
  if (score >= 58) return 'bg-sky-500';
  if (score >= 40) return 'bg-amber-500';
  return 'bg-rose-500';
}

function diagnosticCardStyle(sev: DiagnosticSeverity): {
  box: string;
  badge: string;
  labelAr: string;
  labelEn: string;
} {
  if (sev === 'critical') {
    return {
      box: 'bg-rose-950/35 border-rose-500/45',
      badge: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
      labelAr: 'خلل حرج',
      labelEn: 'CRITICAL LEAK',
    };
  }
  if (sev === 'warning') {
    return {
      box: 'bg-amber-950/30 border-amber-500/40',
      badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
      labelAr: 'تنبيه وتحسين',
      labelEn: 'OPTIMIZE',
    };
  }
  if (sev === 'strength') {
    return {
      box: 'bg-emerald-950/30 border-emerald-500/40',
      badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
      labelAr: 'نقطة قوة',
      labelEn: 'STRENGTH',
    };
  }
  return {
    box: 'bg-sky-950/30 border-sky-500/35',
    badge: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    labelAr: 'فرصة استراتيجية',
    labelEn: 'OPPORTUNITY',
  };
}

function triggerFileDownload(content: string, filename: string, mime: string): void {
  try {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    // Ignore restricted browser download context
  }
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
        <circle cx={toX(points.length - 1)} cy={toNwY(last.netWorth)} r="3.5" fill="#34d399" />
        <circle cx={toX(points.length - 1)} cy={toHeatY(last.heat)} r="3" fill="#fb7185" />
      </svg>

      <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500">
        <span>{isAr ? 'الأدنى:' : 'Min:'} {formatMoney(minNw)}</span>
        <span>{isAr ? 'الأعلى:' : 'Peak:'} {formatMoney(maxNw)}</span>
        <span>{isAr ? 'الحالي:' : 'Now:'} {formatMoney(last.netWorth)}</span>
      </div>
    </div>
  );
};

export const LedgerModal: React.FC<Props> = ({
  open,
  state,
  lang,
  myActorId = 'player',
  initialView = 'strategy',
  onClose,
}) => {
  const [mainView, setMainView] = useState<MainView>(initialView);
  const [tab, setTab] = useState<FilterTab>('all');
  const [flowFilter, setFlowFilter] = useState<FlowFilter>('all');
  const [timeRange, setTimeRange] = useState<TimeRangeFilter>('all');
  const [search, setSearch] = useState('');
  const [dayFilter, setDayFilter] = useState('');
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);
  const [expandedDay, setExpandedDay] = useState<number | null>(state.day);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string>('');
  const { setTargetRef, dragHandleProps, dragStyle } = useDraggable({ enabled: open, resetKey: open });
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const assignDialogRef = useCallback(
    (node: HTMLDivElement | null) => {
      dialogRef.current = node;
      setTargetRef(node);
    },
    [setTargetRef]
  );
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // BL-12: WAI-ARIA Modal Focus Trap — moves focus inside Ledger on open, traps Tab/Shift+Tab, restores on close
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const FOCUSABLE =
      'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const getFocusables = (): HTMLElement[] => {
      if (!dialogRef.current) return [];
      return Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null || el.getClientRects().length > 0
      );
    };

    let focusRaf = 0;
    if (typeof window !== 'undefined') {
      focusRaf = window.requestAnimationFrame(() => {
        if (!dialogRef.current || dialogRef.current.contains(document.activeElement)) return;
        const focusables = getFocusables();
        if (focusables.length > 0) focusables[0].focus();
        else dialogRef.current.focus();
      });
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = getFocusables();
        if (focusables.length === 0) {
          e.preventDefault();
          dialogRef.current.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (!active || !dialogRef.current.contains(active)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      if (focusRaf && typeof window !== 'undefined') window.cancelAnimationFrame(focusRaf);
      window.removeEventListener('keydown', onKey);
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [open, onClose]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [open, mainView, tab, flowFilter, timeRange, search, dayFilter]);

  useEffect(() => {
    if (!exportNotice) return;
    const t = setTimeout(() => setExportNotice(''), 3000);
    return () => clearTimeout(t);
  }, [exportNotice]);

  const ledger = useMemo(
    () => (open ? normalizeLedgerState(state.ledger) : null),
    [open, state.ledger]
  );
  const analytics = useMemo(
    () => (open ? computeEmpireAnalytics(state, myActorId) : null),
    [open, state, myActorId]
  );
  const strategyReport = useMemo(
    () => (open && analytics ? analyzeEmpireStrategy(state, analytics, myActorId) : null),
    [open, state, analytics, myActorId]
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

  const minAllowedDay = useMemo(() => {
    if (timeRange === 'today') return state.day;
    if (timeRange === '7d') return Math.max(1, state.day - 6);
    if (timeRange === '30d') return Math.max(1, state.day - 29);
    return 1;
  }, [timeRange, state.day]);

  const filteredEntries = useMemo(() => {
    if (!ledger) return [];
    const q = search.trim().toLowerCase();
    const dayNum = dayFilter.trim() ? parseInt(dayFilter.trim(), 10) : null;
    return ledger.entries.filter((e) => {
      if (e.day < minAllowedDay) return false;
      if (tab !== 'all' && e.category !== tab) return false;
      if (flowFilter === 'crises' && !isCrisisEntry(e)) return false;
      if (flowFilter === 'inflow' && !((e.cashDelta ?? 0) > 0)) return false;
      if (flowFilter === 'outflow' && !((e.cashDelta ?? 0) < 0)) return false;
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
  }, [ledger, tab, flowFilter, minAllowedDay, search, dayFilter]);

  const filteredDossiers = useMemo(() => {
    if (!analytics) return [];
    const q = search.trim().toLowerCase();
    const dayNum = dayFilter.trim() ? parseInt(dayFilter.trim(), 10) : null;
    return analytics.dayDossiers.filter((d) => {
      if (d.day < minAllowedDay) return false;
      if (flowFilter === 'crises' && d.crisesCount === 0 && d.riskFlags.length === 0) return false;
      if (flowFilter === 'inflow' && (d.snapshot ? d.snapshot.cashDelta <= 0 : d.manualCashDelta <= 0)) return false;
      if (flowFilter === 'outflow' && (d.snapshot ? d.snapshot.cashDelta >= 0 : d.manualCashDelta >= 0)) return false;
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
  }, [analytics, flowFilter, minAllowedDay, search, dayFilter]);

  if (!open || !ledger || !analytics || !strategyReport) return null;

  const isAr = lang === 'ar';
  const stats = ledger.stats;
  const netOperatingCashFlow =
    stats.totalRealizedProfit +
    stats.totalPassiveIncome +
    stats.totalBankYield -
    stats.totalUpkeepPaid -
    stats.totalLaunderFees -
    stats.totalFinesAndBribes;

  const handleExportCsv = () => {
    const csv = buildLedgerCsv(filteredEntries.length > 0 ? filteredEntries : ledger.entries, lang);
    triggerFileDownload(csv, `BlackLedger_D${state.day}_Statement.csv`, 'text/csv;charset=utf-8');
    setExportNotice(
      isAr ? 'تم تنزيل كشف الحساب بصيغة CSV (جاهز لـ Excel).' : 'Downloaded CSV financial statement (Excel-ready).'
    );
  };

  const handleExportJson = () => {
    const json = buildLedgerJsonReport(state, analytics, strategyReport);
    triggerFileDownload(json, `BlackLedger_D${state.day}_CFO_Report.json`, 'application/json;charset=utf-8');
    setExportNotice(
      isAr ? 'تم تنزيل التقرير الاستراتيجي الكامل بصيغة JSON.' : 'Downloaded complete CFO Strategy Report (.json).'
    );
  };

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

  const renderNarrativeFactors = (
    factors: LedgerFactor[],
    headingAr: string,
    headingEn: string
  ) => {
    if (!factors || factors.length === 0) return null;
    return (
      <div className="space-y-1.5">
        <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
          {isAr ? headingAr : headingEn}
        </div>
        <div className="space-y-1.5">
          {factors.map((f, idx) => (
            <div
              key={`${f.code}-${idx}`}
              className="flex items-start justify-between gap-3 bg-zinc-950/90 border border-zinc-800/80 rounded-lg px-3 py-2 text-[11px]"
            >
              <span className="text-zinc-300 leading-relaxed">
                {describeFactorNarrative(f, lang)}
              </span>
              <span className={`font-mono font-bold shrink-0 ${factorToneClass(f.tone)}`}>
                {formatFactorValue(f)}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderEntryRow = (e: LedgerEntry) => {
    const badge = categoryBadge(e.category);
    const city = e.cityId ? CITY_MAP[e.cityId] : null;
    const item = e.itemId ? COMMODITY_MAP[e.itemId] : null;
    const expanded = expandedId === e.id;
    const narrative = narrateLedgerEntry(e, lang);
    const hasRichDetails =
      Boolean(e.factors && e.factors.length > 0) ||
      Boolean(e.suspicionDelta) ||
      Boolean(e.loyaltyDelta) ||
      Boolean(e.rpDelta);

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
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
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
                {item && e.qty !== undefined && (
                  <span className="text-[10px] font-mono text-zinc-400">
                    • ×{e.qty.toLocaleString('en-US')} {isAr ? item.nameAr : item.nameEn}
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
                    <span dir="ltr">{formatSignedDelta(e.heatDelta, '%')}</span>
                  </span>
                )}
              </div>

              <div className="font-bold text-zinc-100 text-xs">
                {isAr ? e.titleAr : e.titleEn}
              </div>

              <p className="text-[11px] text-zinc-300 leading-relaxed">
                {narrative.story}
              </p>

              {narrative.takeaway && (
                <div className="inline-flex items-center gap-1.5 text-[10px] text-amber-200 bg-amber-950/35 border border-amber-500/30 rounded-lg px-2 py-1 mt-0.5">
                  <Lightbulb className="w-3 h-3 text-amber-400 shrink-0" />
                  <span>{narrative.takeaway}</span>
                </div>
              )}
            </div>

            <div className="flex flex-col items-end gap-1 shrink-0 font-mono">
              {typeof e.cashDelta === 'number' && e.cashDelta !== 0 && (
                <span
                  dir="ltr"
                  className={`text-xs font-black ${
                    e.cashDelta > 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatSignedMoney(e.cashDelta)}
                </span>
              )}
              {typeof e.profit === 'number' && e.profit !== 0 && (
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded border ${
                    e.profit > 0
                      ? 'bg-emerald-950/50 text-emerald-300 border-emerald-500/35'
                      : 'bg-rose-950/50 text-rose-300 border-rose-500/35'
                  }`}
                >
                  {isAr ? 'صافي' : 'P&L'} {formatSignedMoney(e.profit)}
                </span>
              )}
              {hasRichDetails && (
                <span className="text-[10px] text-zinc-500 inline-flex items-center gap-0.5 font-sans">
                  {expanded ? (
                    <>
                      {isAr ? 'إخفاء التفصيل' : 'Hide Details'} <ChevronUp className="w-3 h-3" />
                    </>
                  ) : (
                    <>
                      {isAr ? 'تفصيل كامل' : 'Full Breakdown'} <ChevronDown className="w-3 h-3" />
                    </>
                  )}
                </span>
              )}
            </div>
          </div>
        </button>

        {expanded && hasRichDetails && (
          <div className="px-3 pb-3 pt-2.5 border-t border-zinc-800/80 bg-zinc-950/60 space-y-2.5">
            {renderNarrativeFactors(
              e.factors || [],
              'التفسير المحاسبي المفصّل لهذه العملية',
              'Step-by-Step Forensic Breakdown'
            )}
            {(e.suspicionDelta || e.loyaltyDelta || e.rpDelta) && (
              <div className="flex flex-wrap gap-2 text-[10px] font-mono">
                {e.suspicionDelta !== undefined && e.suspicionDelta !== 0 && (
                  <span className="bg-purple-950/45 border border-purple-500/35 text-purple-200 px-2 py-0.5 rounded">
                    {isAr ? 'تغيّر الشك المالي:' : 'Suspicion Delta:'}{' '}
                    {formatSignedDelta(e.suspicionDelta, '%')}
                  </span>
                )}
                {e.loyaltyDelta !== undefined && e.loyaltyDelta !== 0 && (
                  <span className="bg-sky-950/45 border border-sky-500/35 text-sky-200 px-2 py-0.5 rounded">
                    {isAr ? 'تغيّر ولاء العصابة:' : 'Loyalty Delta:'}{' '}
                    {formatSignedDelta(e.loyaltyDelta, '%')}
                  </span>
                )}
                {e.rpDelta !== undefined && e.rpDelta !== 0 && (
                  <span className="bg-amber-950/45 border border-amber-500/35 text-amber-200 px-2 py-0.5 rounded">
                    {isAr ? 'تغيّر النفوذ:' : 'Reputation:'}{' '}
                    {formatSignedDelta(e.rpDelta, ' RP')}
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderDayDossierCard = (d: DayDossier) => {
    const city = CITY_MAP[d.cityId];
    const snap = d.snapshot;
    const isOpen = expandedDay === d.day;
    const dayNarr = narrateDayDossier(d, lang);

    return (
      <div
        key={d.day}
        className="bg-zinc-900/75 border border-zinc-800 rounded-xl overflow-hidden"
      >
        <button
          type="button"
          onClick={() => setExpandedDay(isOpen ? null : d.day)}
          className="w-full text-start px-3.5 py-3 hover:bg-zinc-800/40 transition cursor-pointer"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono font-black text-xs bg-indigo-500/20 text-indigo-200 border border-indigo-500/40 px-2 py-0.5 rounded-lg">
                {isAr ? `اليوم ${d.day}` : `Day ${d.day}`}
              </span>
              {d.isLiveToday && (
                <span className="text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 px-1.5 py-0.5 rounded">
                  {isAr ? 'اليوم الحالي' : 'LIVE'}
                </span>
              )}
              {snap && (
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                    dayNarr.reconciled
                      ? 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40'
                      : 'bg-amber-950/60 text-amber-300 border-amber-500/40'
                  }`}
                >
                  <CheckCircle2 className="w-2.5 h-2.5" />
                  {dayNarr.reconciled
                    ? isAr
                      ? 'جرد متطابق 100%'
                      : '100% Reconciled'
                    : isAr
                    ? `فرق ${formatSignedMoney(dayNarr.drift)}`
                    : `Drift ${formatSignedMoney(dayNarr.drift)}`}
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-[11px] text-zinc-300 font-semibold">
                <MapPin className="w-3 h-3 text-zinc-400" />
                {city ? (isAr ? city.nameAr : city.nameEn) : d.cityId}
              </span>
              {d.riskFlags.map((fl) => {
                const lb = RISK_FLAG_LABELS[fl] || { ar: fl, en: fl };
                return (
                  <span
                    key={fl}
                    className="inline-flex items-center gap-1 text-[10px] font-bold bg-rose-950/60 text-rose-300 border border-rose-500/40 px-1.5 py-0.5 rounded"
                  >
                    <AlertTriangle className="w-2.5 h-2.5" />
                    {isAr ? lb.ar : lb.en}
                  </span>
                );
              })}
            </div>

            <div className="flex items-center gap-2.5 font-mono text-[11px]">
              {snap ? (
                <span
                  className={`font-black ${
                    snap.netWorthDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {isAr ? 'الثروة' : 'NW'} {formatSignedMoney(snap.netWorthDelta)}
                </span>
              ) : (
                <span className="text-zinc-300">
                  {formatSignedMoney(d.manualCashDelta)}
                </span>
              )}
              <span className="text-[10px] text-zinc-500">
                {d.entries.length} {isAr ? 'عملية' : 'ops'}
              </span>
              {isOpen ? (
                <ChevronUp className="w-4 h-4 text-zinc-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-zinc-400" />
              )}
            </div>
          </div>

          <p className="text-[11px] text-zinc-300 leading-relaxed mt-2">
            {dayNarr.story}
          </p>
        </button>

        {isOpen && (
          <div className="px-3.5 pb-3.5 pt-3 border-t border-zinc-800/90 bg-zinc-950/55 space-y-3">
            {snap && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
                  <div className="bg-zinc-900/90 border border-zinc-800 rounded-lg p-2.5">
                    <div className="text-[10px] text-zinc-500 font-sans">
                      {isAr ? 'جسر السيولة والبنك' : 'Cash & Bank Bridge'}
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5">
                      {formatMoney(snap.cashStart)} → {formatMoney(snap.cashEnd)}
                    </div>
                    <div
                      className={`font-black text-sm mt-0.5 ${
                        snap.cashDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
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
                        : `${isAr ? 'دين' : 'Debt'} ${formatMoney(snap.debt)}`}
                    </div>
                  </div>
                </div>

                {dayNarr.cashStory && (
                  <div className="bg-zinc-900/70 border border-zinc-800 rounded-lg px-3 py-2 text-[11px] text-zinc-300 leading-relaxed">
                    <span className="font-bold text-emerald-300 me-1.5">
                      {isAr ? 'ملخص حركة الكاش:' : 'Cash Summary:'}
                    </span>
                    {dayNarr.cashStory}
                  </div>
                )}

                {renderNarrativeFactors(
                  snap.cashFactors,
                  'لماذا تغيّر الرصيد عند إغلاق اليوم؟ (بالتفصيل)',
                  'Why Cash & Bank Changed at Day Close'
                )}

                {dayNarr.heatStory && (
                  <div className="bg-zinc-900/70 border border-zinc-800 rounded-lg px-3 py-2 text-[11px] text-zinc-300 leading-relaxed">
                    <span className="font-bold text-rose-300 me-1.5">
                      {isAr ? 'ملخص حركة الحرارة:' : 'Heat Summary:'}
                    </span>
                    {dayNarr.heatStory}
                  </div>
                )}

                {renderNarrativeFactors(
                  snap.heatFactors,
                  'تفصيل أسباب ارتفاع وتبريد الحرارة اليوم',
                  'Detailed Heat Generation & Cooling Breakdown'
                )}
              </>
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
    <OverlayPortal>
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        ref={assignDialogRef}
        tabIndex={-1}
        data-ledger-dialog="true"
        style={dragStyle}
        role="dialog"
        aria-modal="true"
        aria-label={isAr ? 'السجل الأسود — المستشار المالي والتحليل الاستراتيجي' : 'Black Ledger — CFO & Strategy Dossier'}
        className="w-full max-w-5xl h-[93dvh] sm:h-[90dvh] bg-zinc-950 border border-zinc-800 rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden text-xs pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div {...dragHandleProps} title="Drag header to move (double-click to recenter)" className="flex items-center justify-between gap-3 px-4 py-3 border-b border-zinc-800 bg-zinc-900/95 shrink-0 md:cursor-grab md:active:cursor-grabbing md:select-none">
          <div className="flex items-center gap-2.5 min-w-0">
            <GripHorizontal className="hidden md:block w-4 h-4 text-zinc-500 shrink-0" aria-hidden="true" />
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/40 text-indigo-300 flex items-center justify-center shrink-0">
              <ScrollText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-black text-sm sm:text-base text-zinc-100 truncate">
                {isAr
                  ? 'السجل الأسود v3 — المستشار المالي وتحليل الاستراتيجية'
                  : 'Black Ledger v3 — Forensic CFO & Strategy Dossier'}
              </h2>
              <div className="text-[11px] font-mono text-zinc-400 truncate">
                {isAr
                  ? `اليوم ${state.day} • التقييم ${strategyReport.grade} (${strategyReport.overallScore}/100) • ${ledger.entries.length} عملية • ${(ledger.dailySnapshots || []).length} يوم موثّق`
                  : `Day ${state.day} • Grade ${strategyReport.grade} (${strategyReport.overallScore}/100) • ${ledger.entries.length} ops • ${(ledger.dailySnapshots || []).length} day bridges`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              className="hidden sm:inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 font-bold text-[11px] cursor-pointer"
              title={isAr ? 'تصدير كشف الحساب CSV' : 'Export CSV Statement'}
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              CSV
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="hidden sm:inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 font-bold text-[11px] cursor-pointer"
              title={isAr ? 'تصدير التقرير الكامل JSON' : 'Export Full JSON Report'}
            >
              <Download className="w-3.5 h-3.5 text-sky-400" />
              JSON
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق السجل' : 'Close Ledger'}
              className="min-w-[38px] min-h-[38px] rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {exportNotice && (
          <div className="px-4 py-1.5 bg-emerald-950/70 border-b border-emerald-500/40 text-emerald-200 text-[11px] flex items-center gap-2 shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>{exportNotice}</span>
          </div>
        )}

        {/* 4-Tab Navigation Bar (preserves data-tour="ledger-tab-analytics" for Academy!) */}
        <div className="px-4 py-2.5 border-b border-zinc-800 bg-zinc-900/50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 w-full lg:w-auto bg-zinc-950 border border-zinc-800 p-1 rounded-xl">
            {(
              [
                { id: 'strategy', ar: 'التشخيص والاستراتيجية', en: 'CFO & Strategy', icon: <Award className="w-3.5 h-3.5" /> },
                { id: 'dossier', ar: 'اليوميات السردية', en: 'Daily Journal', icon: <Calendar className="w-3.5 h-3.5" /> },
                { id: 'feed', ar: 'سجل التاريخ المالي', en: 'Full History', icon: <FileText className="w-3.5 h-3.5" /> },
                { id: 'analytics', ar: 'تحليل البيانات', en: 'Data Analytics', icon: <BarChart3 className="w-3.5 h-3.5" /> },
              ] as const
            ).map((v) => {
              const active = mainView === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  data-tour={`ledger-tab-${v.id}`}
                  onClick={() => setMainView(v.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    active
                      ? 'bg-indigo-600 text-white shadow'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
                  }`}
                >
                  {v.icon}
                  <span className="truncate">{isAr ? v.ar : v.en}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 font-mono text-[11px] ms-auto">
            <span className="bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1 text-zinc-300">
              {isAr ? 'الثروة:' : 'NW:'}{' '}
              <strong dir="ltr" className="text-emerald-400">{formatMoney(liveNetWorth)}</strong>
            </span>
            <span className="bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1 text-zinc-300">
              {isAr ? 'سيولة+بنك:' : 'Liquid:'}{' '}
              <strong dir="ltr" className="text-sky-300">{formatMoney(liveCashBank)}</strong>
            </span>
          </div>
        </div>

        {/* Search & Smart Filters (shown on Daily Journal & Full History) */}
        {(mainView === 'dossier' || mainView === 'feed') && (
          <div className="px-4 py-2.5 border-b border-zinc-800/80 bg-zinc-950/90 space-y-2 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  placeholder={isAr ? 'ابحث باسم سلعة، مدينة، أو عملية...' : 'Search commodity, city, or action...'}
                  className="w-full min-h-[36px] bg-zinc-900 border border-zinc-800 focus:border-indigo-500 rounded-lg ps-8 pe-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none"
                />
              </div>

              <input
                type="number"
                min={1}
                value={dayFilter}
                onChange={(e) => {
                  setDayFilter(e.target.value);
                  setVisibleCount(PAGE_SIZE);
                }}
                placeholder={isAr ? 'يوم #' : 'Day #'}
                className="w-20 min-h-[36px] bg-zinc-900 border border-zinc-800 focus:border-indigo-500 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-100 placeholder:text-zinc-500 outline-none"
              />

              <div className="inline-flex bg-zinc-900 border border-zinc-800 rounded-lg p-0.5 gap-0.5">
                {(
                  [
                    { id: 'all', ar: 'الكل', en: 'All' },
                    { id: 'inflow', ar: 'داخل (+)', en: 'In (+)' },
                    { id: 'outflow', ar: 'خارج (-)', en: 'Out (-)' },
                    { id: 'crises', ar: 'أزمات', en: 'Crises' },
                  ] as const
                ).map((fl) => (
                  <button
                    key={fl.id}
                    type="button"
                    onClick={() => {
                      setFlowFilter(fl.id);
                      setVisibleCount(PAGE_SIZE);
                    }}
                    className={`min-h-[30px] px-2 rounded-md text-[11px] font-bold transition cursor-pointer ${
                      flowFilter === fl.id
                        ? fl.id === 'crises'
                          ? 'bg-rose-600 text-white'
                          : fl.id === 'inflow'
                          ? 'bg-emerald-600 text-white'
                          : fl.id === 'outflow'
                          ? 'bg-amber-600 text-white'
                          : 'bg-zinc-700 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {isAr ? fl.ar : fl.en}
                  </button>
                ))}
              </div>

              <div className="inline-flex bg-zinc-900 border border-zinc-800 rounded-lg p-0.5 gap-0.5 font-mono">
                {(
                  [
                    { id: 'all', ar: 'الكل', en: 'All' },
                    { id: 'today', ar: 'اليوم', en: 'Today' },
                    { id: '7d', ar: '7ي', en: '7d' },
                    { id: '30d', ar: '30ي', en: '30d' },
                  ] as const
                ).map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => {
                      setTimeRange(tr.id);
                      setVisibleCount(PAGE_SIZE);
                    }}
                    className={`min-h-[30px] px-2 rounded-md text-[11px] font-bold transition cursor-pointer ${
                      timeRange === tr.id
                        ? 'bg-indigo-600 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {isAr ? tr.ar : tr.en}
                  </button>
                ))}
              </div>
            </div>

            {mainView === 'feed' && (
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', ar: 'كل الفئات', en: 'All Categories' },
                    { id: 'trade', ar: 'التجارة', en: 'Trade' },
                    { id: 'finance', ar: 'المالية والبنك', en: 'Finance' },
                    { id: 'gang', ar: 'العصابة والأمن', en: 'Gang & Law' },
                    { id: 'empire', ar: 'الإمبراطورية', en: 'Empire' },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setTab(c.id);
                      setVisibleCount(PAGE_SIZE);
                    }}
                    className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                      tab === c.id
                        ? 'bg-indigo-600/25 border-indigo-400/60 text-indigo-200'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {isAr ? c.ar : c.en} ({categoryCounts[c.id]})
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Scrollable Content */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* ================= TAB 1: CFO & STRATEGY ADVISOR ================= */}
          {mainView === 'strategy' && (
            <div className="space-y-4">
              {/* Executive Summary Hero Card */}
              <div className="bg-gradient-to-br from-zinc-900 via-zinc-900/95 to-indigo-950/35 border border-indigo-500/30 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 flex-1 min-w-[220px]">
                    <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {isAr ? 'تقييم المستشار المالي (CFO Executive Brief)' : 'CFO Executive Strategy Brief'}
                      </span>
                    </div>
                    <h3 className="text-base sm:text-lg font-black text-zinc-100">
                      {isAr ? strategyReport.archetypeAr : strategyReport.archetypeEn}
                    </h3>
                    <p className="text-xs text-zinc-400">
                      {isAr ? strategyReport.archetypeDescAr : strategyReport.archetypeDescEn}
                    </p>
                  </div>

                  <div
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl border ${gradeBadgeClasses(
                      strategyReport.grade
                    )}`}
                  >
                    <div className="text-3xl font-black font-mono leading-none">
                      {strategyReport.grade}
                    </div>
                    <div className="text-[10px] leading-tight">
                      <div className="font-bold opacity-80">
                        {isAr ? 'مؤشر الكفاءة' : 'STRATEGY SCORE'}
                      </div>
                      <div className="font-mono font-black text-sm">
                        {strategyReport.overallScore}/100
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-zinc-950/80 border border-zinc-800 rounded-xl p-3 text-xs text-zinc-200 leading-relaxed">
                  {isAr ? strategyReport.executiveSummaryAr : strategyReport.executiveSummaryEn}
                </div>

                {/* 5 Quantitative Pillar Score Bars */}
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  {strategyReport.pillars.map((p) => (
                    <div
                      key={p.id}
                      className="bg-zinc-950/85 border border-zinc-800/90 rounded-xl p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px]">
                        <span className="font-bold text-zinc-300 truncate">
                          {isAr ? p.labelAr : p.labelEn}
                        </span>
                        <span className="font-mono font-black text-zinc-100">{p.score}</span>
                      </div>
                      <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${pillarBarColor(p.score)}`}
                          style={{ width: `${p.score}%` }}
                        />
                      </div>
                      <div className="text-[10px] text-zinc-400 leading-snug">
                        {isAr ? p.noteAr : p.noteEn}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Automated CFO Diagnostics: "هل أشتغل صح ولا عندي خلل؟" */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-black text-zinc-100 flex items-center gap-2 text-sm">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <span>
                      {isAr
                        ? 'رادار التشخيص الذكي — هل تسير بشكل صحيح أم لديك خلل؟'
                        : 'Live Diagnostic Radar — Strengths, Leaks & Action Plan'}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-zinc-400">
                    {strategyReport.findings.length} {isAr ? 'ملاحظات' : 'signals'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {strategyReport.findings.map((f) => {
                    const st = diagnosticCardStyle(f.severity);
                    return (
                      <div
                        key={f.id}
                        className={`rounded-xl border p-3.5 space-y-2 ${st.box}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-black text-zinc-100 text-xs leading-snug">
                            {isAr ? f.titleAr : f.titleEn}
                          </div>
                          <span
                            className={`text-[9px] font-black px-1.5 py-0.5 rounded border shrink-0 ${st.badge}`}
                          >
                            {isAr ? st.labelAr : st.labelEn}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-300 leading-relaxed">
                          {isAr ? f.summaryAr : f.summaryEn}
                        </p>
                        <div className="bg-zinc-950/75 border border-white/[0.06] rounded-lg px-2.5 py-1.5 text-[11px] text-zinc-200 flex items-start gap-1.5">
                          <Lightbulb className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                          <span>
                            <strong className="text-amber-300 me-1">
                              {isAr ? 'التوصية:' : 'Action:'}
                            </strong>
                            {isAr ? f.actionAr : f.actionEn}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Capital Allocation Breakdown */}
              <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-zinc-100 flex items-center gap-2">
                    <Eye className="w-4 h-4 text-sky-400" />
                    <span>
                      {isAr ? 'توزيع رأس المال ومستوى الأمان' : 'Capital Allocation & Exposure'}
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-zinc-400">
                    {isAr ? 'نسبة الدين للأصول:' : 'Debt/Assets:'}{' '}
                    <strong className={strategyReport.debtToAssetsPct > 30 ? 'text-rose-400' : 'text-emerald-400'}>
                      {strategyReport.debtToAssetsPct}%
                    </strong>
                  </div>
                </div>

                {strategyReport.capitalAllocation.length > 0 && (
                  <>
                    <div className="h-3 w-full rounded-full bg-zinc-950 border border-zinc-800 overflow-hidden flex">
                      {strategyReport.capitalAllocation.map((sl) => (
                        <div
                          key={sl.id}
                          className={`h-full ${sl.colorClass}`}
                          style={{ width: `${Math.max(2, sl.pct)}%` }}
                          title={`${isAr ? sl.labelAr : sl.labelEn}: ${formatMoney(sl.amount)} (${sl.pct}%)`}
                        />
                      ))}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {strategyReport.capitalAllocation.map((sl) => (
                        <div
                          key={sl.id}
                          className="flex items-center justify-between gap-2 bg-zinc-950/85 border border-zinc-800/80 rounded-lg px-2.5 py-2 text-[11px]"
                        >
                          <span className="inline-flex items-center gap-2 text-zinc-300 truncate">
                            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${sl.colorClass}`} />
                            <span className="truncate">{isAr ? sl.labelAr : sl.labelEn}</span>
                          </span>
                          <span className="font-mono font-bold text-zinc-100 shrink-0">
                            {formatMoney(sl.amount)} <span className="text-zinc-500">({sl.pct}%)</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* ================= TAB 2: DAILY NARRATIVE JOURNAL ================= */}
          {mainView === 'dossier' && (
            <div className="space-y-2.5">
              {filteredDossiers.length === 0 ? (
                <div className="bg-zinc-900/60 border border-dashed border-zinc-800 rounded-xl py-10 text-center text-zinc-500">
                  {isAr
                    ? 'لا توجد أيام مطابقة لخيارات البحث أو التصفية الحالية.'
                    : 'No daily dossiers match your current filter.'}
                </div>
              ) : (
                filteredDossiers.map(renderDayDossierCard)
              )}
            </div>
          )}

          {/* ================= TAB 3: FULL FINANCIAL HISTORY ================= */}
          {mainView === 'feed' && (
            <div className="space-y-2">
              {visibleEntries.length === 0 ? (
                <div className="bg-zinc-900/60 border border-dashed border-zinc-800 rounded-xl py-10 text-center text-zinc-500">
                  {isAr
                    ? 'لا توجد عمليات مطابقة للتصفية الحالية.'
                    : 'No financial entries match the active filters.'}
                </div>
              ) : (
                <>
                  {visibleEntries.map(renderEntryRow)}
                  {remainingCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                      className="w-full min-h-[40px] rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-bold cursor-pointer"
                    >
                      {isAr
                        ? `عرض المزيد (${remainingCount} عملية متبقية)`
                        : `Load More (${remainingCount} remaining)`}
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {/* ================= TAB 4: DATA ANALYTICS & WATERFALL ================= */}
          {mainView === 'analytics' && (
            <div className="space-y-4">
              {/* Mobile Export Bar */}
              <div className="flex sm:hidden gap-2">
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-900 border border-zinc-700 text-emerald-300 font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isAr ? 'تصدير CSV' : 'Export CSV'}
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-900 border border-zinc-700 text-sky-300 font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isAr ? 'تصدير JSON' : 'Export JSON'}
                </button>
              </div>

              {/* KPI Strip: Burn Rate, Runway, Win Rate, 7d Velocity */}
              <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
                <div className="font-bold text-zinc-100 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-rose-400" />
                  <span>
                    {isAr
                      ? 'رادار النزيف اليومي وكفاءة التنفيذ (Burn Rate & Execution KPIs)'
                      : 'Daily Burn Rate, Runway & Execution KPIs'}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono">
                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                    <span className="text-[10px] text-zinc-500 font-sans block">
                      {analytics.burn.netDailyBurn > 0
                        ? isAr
                          ? 'صافي النزيف اليومي'
                          : 'Net Daily Burn'
                        : isAr
                        ? 'فائض يومي تلقائي'
                        : 'Daily Net Surplus'}
                    </span>
                    <span
                      className={`text-sm font-black ${
                        analytics.burn.netDailyBurn > 0 ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {analytics.burn.netDailyBurn > 0
                        ? formatOutflow(analytics.burn.netDailyBurn)
                        : formatInflow(analytics.burn.netDailySurplus)}
                    </span>
                  </div>

                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                    <span className="text-[10px] text-zinc-500 font-sans block">
                      {isAr ? 'كفاية السيولة (Runway)' : 'Pocket / Total Runway'}
                    </span>
                    <span className="text-sm font-black text-sky-300">
                      {analytics.burn.pocketRunwayDays === null
                        ? '∞'
                        : `${analytics.burn.pocketRunwayDays}d / ${analytics.burn.totalRunwayDays}d`}
                    </span>
                  </div>

                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                    <span className="text-[10px] text-zinc-500 font-sans block">
                      {isAr ? 'نسبة الصفقات الرابحة' : 'Trade Win Rate'}
                    </span>
                    <span className="text-sm font-black text-emerald-400">
                      {analytics.tradeWinRatePct}%{' '}
                      <span className="text-[10px] text-zinc-400">
                        ({analytics.winningSalesCount}W/{analytics.losingSalesCount}L)
                      </span>
                    </span>
                  </div>

                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                    <span className="text-[10px] text-zinc-500 font-sans block">
                      {isAr ? 'متوسط النمو (7 أيام)' : '7-Day Velocity'}
                    </span>
                    <span
                      className={`text-sm font-black inline-flex items-center gap-1 ${
                        strategyReport.velocity7dPerDay >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {strategyReport.velocity7dPerDay >= 0 ? (
                        <TrendingUp className="w-3.5 h-3.5" />
                      ) : (
                        <TrendingDown className="w-3.5 h-3.5" />
                      )}
                      {formatSignedMoney(strategyReport.velocity7dPerDay)}/d
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] font-mono text-zinc-400 bg-zinc-950/70 border border-zinc-800/80 rounded-lg px-2.5 py-1.5">
                  <span>{isAr ? 'واجهة:' : 'Front:'} {formatOutflow(analytics.burn.frontUpkeep)}</span>
                  <span>•</span>
                  <span>{isAr ? 'شحن:' : 'Cargo:'} {formatOutflow(analytics.burn.cargoUpkeep)}</span>
                  <span>•</span>
                  <span>{isAr ? 'رواتب:' : 'Wages:'} {formatOutflow(analytics.burn.gangWages)}</span>
                  <span>•</span>
                  <span>{isAr ? 'مخازن:' : 'Stash:'} {formatOutflow(analytics.burn.stashUpkeep)}</span>
                  <span>•</span>
                  <span>{isAr ? 'مصانع:' : 'Assets:'} {formatOutflow(analytics.burn.assetOpEx)}</span>
                  {strategyReport.bestDay && (
                    <>
                      <span>•</span>
                      <span className="text-emerald-400">
                        {isAr ? `أفضل يوم: ي${strategyReport.bestDay.day}` : `Best: D${strategyReport.bestDay.day}`}{' '}
                        ({formatSignedMoney(strategyReport.bestDay.delta)})
                      </span>
                    </>
                  )}
                  {strategyReport.worstDay && strategyReport.worstDay.delta < 0 && (
                    <>
                      <span>•</span>
                      <span className="text-rose-400">
                        {isAr ? `أسوأ يوم: ي${strategyReport.worstDay.day}` : `Worst: D${strategyReport.worstDay.day}`}{' '}
                        ({formatSignedMoney(strategyReport.worstDay.delta)})
                      </span>
                    </>
                  )}
                </div>
              </div>

              <TrajectorySparkline points={analytics.trajectory} isAr={isAr} />

              {/* Cash Flow Waterfall (Where every dollar came from & where it went!) */}
              <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-zinc-100 flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-400" />
                    <span>
                      {isAr
                        ? 'شلال التدفقات النقدية (من أين دخل المال وإلى أين ذهب؟)'
                        : 'Cash Flow Waterfall (Sources vs Uses & Leakage)'}
                    </span>
                  </div>
                  <span
                    className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                      strategyReport.waterfall.leakagePctOfRevenue >= 22
                        ? 'bg-rose-950/60 text-rose-300 border-rose-500/40'
                        : 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40'
                    }`}
                  >
                    {isAr ? 'نسبة التسرّب:' : 'Cost Leakage:'}{' '}
                    {strategyReport.waterfall.leakagePctOfRevenue}% (
                    {formatMoney(strategyReport.waterfall.leakageTotal)})
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="bg-zinc-950/80 border border-zinc-800 rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold text-emerald-300">
                      <span>{isAr ? 'مصادر الدخول (Inflows)' : 'Cash Inflows'}</span>
                      <span className="font-mono">{formatInflow(strategyReport.waterfall.totalInflow)}</span>
                    </div>
                    {strategyReport.waterfall.inflows.length === 0 ? (
                      <div className="text-[11px] text-zinc-500">
                        {isAr ? 'لا توجد تدفقات داخلة بعد.' : 'No inflows logged yet.'}
                      </div>
                    ) : (
                      strategyReport.waterfall.inflows.map((b) => (
                        <div key={b.id} className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-zinc-300">{isAr ? b.labelAr : b.labelEn}</span>
                            <span className="font-mono text-emerald-400 font-bold">
                              {formatInflow(b.amount)} ({b.pct}%)
                            </span>
                          </div>
                          <div className="h-1.5 bg-zinc-900 rounded-full overflow-hidden">
                            <div className="h-full bg-emerald-500/80 rounded-full" style={{ width: `${Math.max(3, b.pct)}%` }} />
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="bg-zinc-950/80 border border-zinc-800 rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold text-rose-300">
                      <span>{isAr ? 'منافذ الصرف (Outflows)' : 'Cash Outflows'}</span>
                      <span className="font-mono">{formatOutflow(strategyReport.waterfall.totalOutflow)}</span>
                    </div>
                    {strategyReport.waterfall.outflows.length === 0 ? (
                      <div className="text-[11px] text-zinc-500">
                        {isAr ? 'لا توجد مصروفات بعد.' : 'No outflows logged yet.'}
                      </div>
                    ) : (
                      strategyReport.waterfall.outflows.map((b) => (
                        <div key={b.id} className="space-y-1">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-zinc-300">{isAr ? b.labelAr : b.labelEn}</span>
                            <span className="font-mono text-rose-400 font-bold">
                              {formatOutflow(b.amount)} ({b.pct}%)
                            </span>
                          </div>
                          <div className="h-1.5 bg-zinc-900 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                b.id === 'fines_bribes' || b.id === 'launder_fees'
                                  ? 'bg-amber-500/85'
                                  : 'bg-rose-500/80'
                              }`}
                              style={{ width: `${Math.max(3, b.pct)}%` }}
                            />
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Commodity P&L Leaderboard */}
              <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3.5 space-y-2">
                <div className="font-bold text-zinc-100 flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-sky-400" />
                  <span>{isAr ? 'أداء السلع (الأكثر ربحًا وخسارة)' : 'Commodity P&L Leaderboard'}</span>
                </div>
                {analytics.commodities.length === 0 ? (
                  <div className="text-[11px] text-zinc-500 py-3 text-center">
                    {isAr ? 'لا توجد صفقات تجارية مسجلة بعد.' : 'No commodity trades recorded yet.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px] font-mono">
                      <thead>
                        <tr className="text-zinc-500 border-b border-zinc-800 text-start font-sans">
                          <th className="py-1.5 pe-2 text-start">{isAr ? 'السلعة' : 'Commodity'}</th>
                          <th className="py-1.5 px-2 text-end">{isAr ? 'بيع' : 'Sold'}</th>
                          <th className="py-1.5 px-2 text-end">{isAr ? 'متوسط شراء/بيع' : 'Avg Buy / Sell'}</th>
                          <th className="py-1.5 px-2 text-end">{isAr ? 'الربح الصافي' : 'Realized P&L'}</th>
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
                                ×{c.soldQty.toLocaleString('en-US')}
                              </td>
                              <td className="py-1.5 px-2 text-end text-zinc-400">
                                {formatMoney(c.avgBuyPrice)} / {formatMoney(c.avgSellPrice)}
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

              {/* City Performance & Cash Flow */}
              <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3.5 space-y-2">
                <div className="font-bold text-zinc-100 flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-amber-400" />
                  <span>{isAr ? 'أداء المدن والتدفقات النقدية' : 'City Performance & Cash Flow'}</span>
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
                          <th className="py-1.5 px-2 text-end">{isAr ? 'غرامات/رشاوى' : 'Fines/Bribes'}</th>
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

              {/* Permanent Run-Lifetime P&L Statement */}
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
                    <span className={`text-sm font-black ${stats.totalRealizedProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {formatSignedMoney(stats.totalRealizedProfit)}
                    </span>
                  </div>
                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                    <span className="text-[10px] text-zinc-500 block font-sans">
                      {isAr ? 'صافي التدفق التشغيلي' : 'Net Operating Flow'}
                    </span>
                    <span className={`text-sm font-black ${netOperatingCashFlow >= 0 ? 'text-sky-300' : 'text-amber-400'}`}>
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
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
    </OverlayPortal>
  );
};
