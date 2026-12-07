import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  ChevronLeft,
  ChevronRight,
  GripHorizontal,
  Lightbulb,
  Search,
  Table2,
  X,
} from 'lucide-react';
import {
  CODEX_PAGES,
  CodexCalloutKind,
  CodexLiveTableId,
  CodexPage,
} from '../data/codex';
import { COMMODITIES } from '../data/commodities';
import { CITIES, CITY_MAP } from '../data/cities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import {
  AMMO_DEPOT_UPGRADES,
  ARMORY_UPGRADES,
  BANK_CONSTANTS,
  CARGO_UPGRADES,
  CD_OPTIONS,
  COMBAT_RANKS,
  DURATION_CONFIGS,
  ENFORCER_TIERS,
  FRONT_UPGRADES,
  GANG_PRICES,
  RUNNER_RANKS,
  RUNNER_TIERS,
  WEAPON_CATALOG,
  getMaxEnforcers,
  getMaxRunners,
} from '../data/upgrades';
import {
  ASSET_BLUEPRINTS,
  ASSET_TIERS,
  INPUT_CONTRACTS,
  PRODUCTION_METHODS,
  getMaxAssets,
} from '../data/assets';
import { REPUTATION_RANKS } from '../data/reputation';
import { HEAT_OPS_CONFIG } from '../engine/heatOps';
import {
  CARTEL_POLICY_CONFIG,
  STASH_HOUSE_TIERS,
  WHOLESALE_TIER_MULT,
} from '../engine/economy';
import {
  LAW_AGENCIES,
  LAW_PERKS,
  UNIDENTIFIED_WP_CAP,
  WANTED_MAX_POINTS,
  WANTED_STAR_THRESHOLDS,
} from '../engine/wanted';
import {
  UNDERWORLD_LADDER_HONOR,
  UNDERWORLD_LADDER_INFAMY,
} from '../engine/underworld';
import { RankEmblem } from './RankEmblem';
import { OverlayPortal } from './ui/OverlayPortal';
import { CartelPricingPolicy, Lang, LawPerkId } from '../engine/types';
import { useDraggable } from '../hooks/useDraggable';

interface Props {
  open: boolean;
  lang: Lang;
  onClose: () => void;
}

const HEAT_TIERS_REF = [
  {
    range: '0% – 34%',
    nameAr: 'هادئ (Calm)',
    nameEn: 'Calm',
    customs: '+0%',
    bribe: '1.00×',
    tax: '0%',
    noteAr: 'لا مداهمات، تجارة طبيعية',
    noteEn: 'No raids, normal street trading',
    color: 'text-emerald-400',
  },
  {
    range: '35% – 59%',
    nameAr: 'تحت المراقبة (Watched)',
    nameEn: 'Watched',
    customs: '+8%',
    bribe: '1.20×',
    tax: '0%',
    noteAr: 'مداهمات الشرطة تبدأ عند 55%+',
    noteEn: 'Local Police raids begin at 55%+',
    color: 'text-sky-400',
  },
  {
    range: '60% – 79%',
    nameAr: 'مُطارد (Hunted)',
    nameEn: 'Hunted',
    customs: '+18%',
    bribe: '1.40×',
    tax: '10%',
    noteAr: 'ضريبة وسطاء 10% • مداهمات FBI تبدأ عند 76%+',
    noteEn: '10% broker tax • FBI raids begin at 76%+',
    color: 'text-amber-400',
  },
  {
    range: '80% – 100%',
    nameAr: 'المطلوب رقم 1 (Most Wanted)',
    nameEn: 'Most Wanted',
    customs: '+28%',
    bribe: '1.75×',
    tax: '16%',
    noteAr: 'حظر طيران دولي (يتطلب جواز مزوّر أو رشوة) + مراقبة سحب بنكي',
    noteEn: 'International No-Fly Alert (needs Fake Passport or Bribe) + Bank watch',
    color: 'text-rose-400',
  },
];

function pageMatchesQuery(page: CodexPage, q: string): boolean {
  if (!q) return true;
  const hay = [
    page.titleAr,
    page.titleEn,
    page.subtitleAr,
    page.subtitleEn,
    page.categoryAr,
    page.categoryEn,
    ...page.sections.flatMap((s) => [
      s.headingAr,
      s.headingEn,
      s.bodyAr,
      s.bodyEn,
      ...(s.bulletsAr || []),
      ...(s.bulletsEn || []),
      s.callout?.titleAr || '',
      s.callout?.titleEn || '',
      s.callout?.textAr || '',
      s.callout?.textEn || '',
    ]),
  ]
    .join(' ')
    .toLowerCase();
  return hay.includes(q);
}

const CalloutBox: React.FC<{
  kind: CodexCalloutKind;
  title: string;
  text: string;
}> = ({ kind, title, text }) => {
  const styles =
    kind === 'formula'
      ? {
          wrap: 'bg-sky-950/35 border-sky-500/35',
          title: 'text-sky-300',
          icon: <Calculator className="w-4 h-4 text-sky-400 shrink-0" />,
        }
      : kind === 'warning'
      ? {
          wrap: 'bg-rose-950/35 border-rose-500/35',
          title: 'text-rose-300',
          icon: <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />,
        }
      : {
          wrap: 'bg-emerald-950/35 border-emerald-500/35',
          title: 'text-emerald-300',
          icon: <Lightbulb className="w-4 h-4 text-emerald-400 shrink-0" />,
        };

  return (
    <div className={`mt-3 rounded-lg border p-3 ${styles.wrap}`}>
      <div className={`flex items-center gap-2 text-xs font-bold ${styles.title}`}>
        {styles.icon}
        <span>{title}</span>
      </div>
      <p className="text-xs text-zinc-200 leading-relaxed mt-1.5 font-mono opacity-90">
        {text}
      </p>
    </div>
  );
};

const TableCard: React.FC<{ title: string; children: React.ReactNode }> = ({
  title,
  children,
}) => (
  <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl overflow-hidden">
    <div className="flex items-center gap-2 px-4 py-2.5 border-b border-zinc-800 bg-zinc-900 text-xs font-bold text-emerald-300">
      <Table2 className="w-4 h-4 text-emerald-400 shrink-0" />
      <span>{title}</span>
    </div>
    <div className="overflow-x-auto overscroll-x-contain">{children}</div>
  </div>
);

const LiveCodexTable: React.FC<{ id: CodexLiveTableId; isAr: boolean }> = ({
  id,
  isAr,
}) => {
  if (id === 'difficulties') {
    const rows = Object.values(DIFFICULTY_CONFIGS);
    return (
      <TableCard
        title={isAr ? 'مقارنة مستويات الصعوبة الأربعة (بيانات حية)' : '4-Difficulty Reference Matrix (Live Data)'}
      >
        <table className="w-full text-[11px] text-start border-collapse">
          <thead className="bg-zinc-950/70 text-zinc-400">
            <tr>
              <th className="p-2.5 text-start">{isAr ? 'المستوى' : 'Level'}</th>
              <th className="p-2.5 text-start">{isAr ? 'البداية (قذر/نظيف)' : 'Start (Dirty/Clean)'}</th>
              <th className="p-2.5 text-start">{isAr ? 'الدين (فائدة)' : 'Debt (Int)'}</th>
              <th className="p-2.5 text-start">{isAr ? 'حرارة/جمارك/مداهمة' : 'Heat/Cust/Raid'}</th>
              <th className="p-2.5 text-start">{isAr ? 'المخزون' : 'Stock'}</th>
              <th className="p-2.5 text-start">{isAr ? 'أرضية دائمة' : 'Eternal Floor'}</th>
              <th className="p-2.5 text-start">{isAr ? 'الطوارئ' : 'Lifelines'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
            {rows.map((d) => (
              <tr key={d.id} className="hover:bg-zinc-800/30">
                <td className="p-2.5 font-bold text-amber-300">{isAr ? d.nameAr : d.nameEn}</td>
                <td className="p-2.5 font-mono">
                  ${d.startDirtyCash.toLocaleString()} / ${d.startCleanCash.toLocaleString()}
                </td>
                <td className="p-2.5 font-mono">
                  ${d.startDebt.toLocaleString()} ({d.debtInterestMult}×)
                </td>
                <td className="p-2.5 font-mono">
                  {d.heatGainMult}× / {d.customsRiskMult}× / {d.raidProbMult}×
                </td>
                <td className="p-2.5 font-mono">{d.stockMult}×</td>
                <td className="p-2.5 font-mono text-emerald-400">
                  {isAr ? '0% (ظرفي)' : '0% (Dynamic)'}
                </td>
                <td className="p-2.5">
                  {d.allowLoanShark && d.allowStreetHustle
                    ? isAr
                      ? 'قرض + شغلانة'
                      : 'Loan + Hustle'
                    : d.allowLoanShark
                    ? isAr
                      ? 'قرض فقط'
                      : 'Loan Only'
                    : isAr
                    ? 'ممنوعة'
                    : 'Disabled'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
    );
  }

  if (id === 'durations') {
    const entries = Object.entries(DURATION_CONFIGS);
    return (
      <TableCard
        title={isAr ? 'مدد الجولات ومعدل فائدة الدين الأساسي' : 'Run Durations & Base Daily Debt Interest'}
      >
        <table className="w-full text-[11px] text-start border-collapse">
          <thead className="bg-zinc-950/70 text-zinc-400">
            <tr>
              <th className="p-2.5 text-start">{isAr ? 'المدة' : 'Duration'}</th>
              <th className="p-2.5 text-start">{isAr ? 'عدد الأيام' : 'Days'}</th>
              <th className="p-2.5 text-start">{isAr ? 'الفائدة اليومية (Medium)' : 'Base Daily Interest (Medium)'}</th>
              <th className="p-2.5 text-start">{isAr ? 'على Legendary (1.6×)' : 'On Legendary (1.6×)'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
            {entries.map(([key, cfg]) => (
              <tr key={key} className="hover:bg-zinc-800/30">
                <td className="p-2.5 font-bold text-emerald-300">
                  {isAr ? cfg.labelAr : cfg.labelEn}
                </td>
                <td className="p-2.5 font-mono">{cfg.days ?? '∞'}</td>
                <td className="p-2.5 font-mono">{(cfg.debtInterest * 100).toFixed(2)}%</td>
                <td className="p-2.5 font-mono text-rose-300">
                  {(Math.min(0.035, cfg.debtInterest * 1.6) * 100).toFixed(2)}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
    );
  }

  if (id === 'heat_tiers') {
    return (
      <TableCard
        title={isAr ? 'جدول شرائح الحرارة (Heat Tiers) وتأثيرها المباشر' : 'Heat Tiers & Exact Penalties'}
      >
        <table className="w-full text-[11px] text-start border-collapse">
          <thead className="bg-zinc-950/70 text-zinc-400">
            <tr>
              <th className="p-2.5 text-start">{isAr ? 'النطاق' : 'Range'}</th>
              <th className="p-2.5 text-start">{isAr ? 'الشريحة' : 'Tier'}</th>
              <th className="p-2.5 text-start">{isAr ? 'زيادة الجمارك' : 'Customs +'}</th>
              <th className="p-2.5 text-start">{isAr ? 'معامل الرشوة' : 'Bribe Mult'}</th>
              <th className="p-2.5 text-start">{isAr ? 'ضريبة الوسطاء' : 'Broker Tax'}</th>
              <th className="p-2.5 text-start">{isAr ? 'التأثيرات الخاصة' : 'Special Effects'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
            {HEAT_TIERS_REF.map((h) => (
              <tr key={h.range} className="hover:bg-zinc-800/30">
                <td className="p-2.5 font-mono font-bold">{h.range}</td>
                <td className={`p-2.5 font-bold ${h.color}`}>
                  {isAr ? h.nameAr : h.nameEn}
                </td>
                <td className="p-2.5 font-mono">{h.customs}</td>
                <td className="p-2.5 font-mono">{h.bribe}</td>
                <td className="p-2.5 font-mono">{h.tax}</td>
                <td className="p-2.5 text-zinc-300">{isAr ? h.noteAr : h.noteEn}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
    );
  }

  if (id === 'commodities') {
    return (
      <TableCard
        title={isAr ? 'جدول الـ 20 سلعة الكامل (مباشر من بيانات اللعبة)' : 'Complete 20-Commodity Reference Table (Live Data)'}
      >
        <table className="w-full text-[11px] text-start border-collapse">
          <thead className="bg-zinc-950/70 text-zinc-400">
            <tr>
              <th className="p-2 text-start">{isAr ? 'السلعة' : 'Commodity'}</th>
              <th className="p-2 text-start">{isAr ? 'الفئة' : 'Category'}</th>
              <th className="p-2 text-start">{isAr ? 'السعر الأساسي' : 'Base $'}</th>
              <th className="p-2 text-start">{isAr ? 'الوزن' : 'Weight'}</th>
              <th className="p-2 text-start">{isAr ? 'القيمة/الوزن' : '$/w'}</th>
              <th className="p-2 text-start">{isAr ? 'الحرارة' : 'Heat'}</th>
              <th className="p-2 text-start">{isAr ? 'الجمارك' : 'Customs'}</th>
              <th className="p-2 text-start">{isAr ? 'التذبذب' : 'Vol'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
            {COMMODITIES.map((c) => (
              <tr key={c.id} className="hover:bg-zinc-800/30">
                <td className="p-2 font-bold text-zinc-100">
                  {isAr ? `${c.nameAr} (${c.nameEn})` : c.nameEn}
                </td>
                <td className="p-2 capitalize text-zinc-400">{c.category}</td>
                <td className="p-2 font-mono text-emerald-300">${c.basePrice.toLocaleString()}</td>
                <td className="p-2 font-mono">{c.weight}w</td>
                <td className="p-2 font-mono text-amber-300">
                  ${Math.round(c.basePrice / c.weight).toLocaleString()}
                </td>
                <td
                  className={`p-2 font-mono ${
                    c.heatFactor >= 1.4 ? 'text-rose-400 font-bold' : ''
                  }`}
                >
                  {c.heatFactor}×
                </td>
                <td
                  className={`p-2 font-mono ${
                    c.customsFactor <= 0.55
                      ? 'text-emerald-400 font-bold'
                      : c.customsFactor >= 1.25
                      ? 'text-rose-400'
                      : ''
                  }`}
                >
                  {c.customsFactor}×
                </td>
                <td className="p-2 font-mono">±{Math.round(c.volatility * 100)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
    );
  }

  if (id === 'cities') {
    return (
      <TableCard
        title={isAr ? `جدول الـ ${CITIES.length} مدينة عالمية بالكامل (مباشر)` : `Complete ${CITIES.length}-City Global Atlas (Live Data)`}
      >
        <table className="w-full text-[11px] text-start border-collapse">
          <thead className="bg-zinc-950/70 text-zinc-400">
            <tr>
              <th className="p-2 text-start">{isAr ? 'المدينة' : 'City'}</th>
              <th className="p-2 text-start">{isAr ? 'النوع' : 'Tier'}</th>
              <th className="p-2 text-start">{isAr ? 'السفر' : 'Transit'}</th>
              <th className="p-2 text-start">{isAr ? 'معامل السعر' : 'Price Mult'}</th>
              <th className="p-2 text-start">{isAr ? 'الشرطة' : 'Police'}</th>
              <th className="p-2 text-start">{isAr ? 'جمارك أساسية' : 'Base Cust'}</th>
              <th className="p-2 text-start">{isAr ? 'السعة' : 'Cap'}</th>
              <th className="p-2 text-start">{isAr ? 'شرط الفتح' : 'Unlock NW'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
            {CITIES.map((city) => (
              <tr key={city.id} className="hover:bg-zinc-800/30">
                <td className="p-2 font-bold text-zinc-100">
                  {isAr ? `${city.nameAr} (${city.regionAr})` : `${city.nameEn} (${city.regionEn})`}
                </td>
                <td className="p-2 capitalize text-zinc-400">{city.type}</td>
                <td className="p-2 font-mono">
                  {city.travelDays}d • ${city.travelCost.toLocaleString()}
                </td>
                <td
                  className={`p-2 font-mono ${
                    city.basePriceMult >= 1.4
                      ? 'text-emerald-300 font-bold'
                      : city.basePriceMult <= 0.8
                      ? 'text-sky-300'
                      : ''
                  }`}
                >
                  {city.basePriceMult}×
                </td>
                <td className="p-2 font-mono">{city.policeMult}×</td>
                <td className="p-2 font-mono">
                  {city.customsBaseRisk === 0
                    ? isAr
                      ? 'محلي'
                      : 'Local'
                    : `${Math.round(city.customsBaseRisk * 100)}%`}
                </td>
                <td className="p-2 font-mono">{city.marketCapacity}</td>
                <td className="p-2 font-mono text-amber-300">
                  {city.unlockMinNetWorth === 0
                    ? isAr
                      ? 'مفتوحة'
                      : 'Starter'
                    : `$${city.unlockMinNetWorth.toLocaleString()}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
    );
  }

  if (id === 'fronts') {
    return (
      <TableCard
        title={isAr ? 'شجرة الواجهات الشرعية (Front Lv.1 – Lv.6)' : 'Legal Front Upgrade Tree (Lv.1 – Lv.6)'}
      >
        <table className="w-full text-[11px] text-start border-collapse">
          <thead className="bg-zinc-950/70 text-zinc-400">
            <tr>
              <th className="p-2 text-start">Lv</th>
              <th className="p-2 text-start">{isAr ? 'الواجهة' : 'Front'}</th>
              <th className="p-2 text-start">{isAr ? 'التكلفة' : 'Cost'}</th>
              <th className="p-2 text-start">{isAr ? 'سقف الغسيل/يوم' : 'Safe Cap/d'}</th>
              <th className="p-2 text-start">{isAr ? 'العمولة' : 'Fee'}</th>
              <th className="p-2 text-start">{isAr ? 'مصروف / دخل' : 'Upkeep / Income'}</th>
              <th className="p-2 text-start">{isAr ? 'جمارك / درع Wanted' : 'Cust / Wanted'}</th>
              <th className="p-2 text-start">{isAr ? 'مصانع / حراس' : 'Assets / Enf'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
            {FRONT_UPGRADES.map((f) => (
              <tr key={f.level} className="hover:bg-zinc-800/30">
                <td className="p-2 font-mono font-bold text-emerald-400">Lv.{f.level + 1}</td>
                <td className="p-2 font-bold">{isAr ? f.nameAr : f.nameEn}</td>
                <td className="p-2 font-mono">${f.cost.toLocaleString()}</td>
                <td className="p-2 font-mono text-sky-300">${f.dailyCap.toLocaleString()}</td>
                <td className="p-2 font-mono">{Math.round(f.feeRate * 100)}%</td>
                <td className="p-2 font-mono">
                  <span className="text-rose-300">-${f.dailyUpkeep.toLocaleString()}</span>
                  {' / '}
                  <span className="text-emerald-300">+${f.passiveIncome.toLocaleString()}</span>
                </td>
                <td className="p-2 font-mono">
                  -{Math.round(f.customsReduction * 100)}% / -{Math.round((f.wantedShieldPct ?? 0) * 100)}%
                </td>
                <td className="p-2 font-mono text-amber-300">
                  {getMaxAssets(f.level)} / {getMaxEnforcers(f.level)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
    );
  }

  if (id === 'cargo') {
    return (
      <TableCard
        title={isAr ? 'شجرة أسطول الشحن واللوجستيات (Cargo Lv.1 – Lv.6)' : 'Logistics & Cargo Fleet Tree (Lv.1 – Lv.6)'}
      >
        <table className="w-full text-[11px] text-start border-collapse">
          <thead className="bg-zinc-950/70 text-zinc-400">
            <tr>
              <th className="p-2 text-start">Lv</th>
              <th className="p-2 text-start">{isAr ? 'الترقية' : 'Upgrade'}</th>
              <th className="p-2 text-start">{isAr ? 'التكلفة' : 'Cost'}</th>
              <th className="p-2 text-start">{isAr ? 'السعة' : 'Capacity'}</th>
              <th className="p-2 text-start">{isAr ? 'مصروف/يوم' : 'Upkeep/d'}</th>
              <th className="p-2 text-start">{isAr ? 'خفض الجمارك' : 'Customs -'}</th>
              <th className="p-2 text-start">{isAr ? 'أسلحة ثقيلة دوليًا' : 'Intl Heavy Weap'}</th>
              <th className="p-2 text-start">{isAr ? 'حد الموزّعين' : 'Max Runners'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
            {CARGO_UPGRADES.map((c) => (
              <tr key={c.level} className="hover:bg-zinc-800/30">
                <td className="p-2 font-mono font-bold text-emerald-400">Lv.{c.level + 1}</td>
                <td className="p-2 font-bold">{isAr ? c.nameAr : c.nameEn}</td>
                <td className="p-2 font-mono">${c.cost.toLocaleString()}</td>
                <td className="p-2 font-mono text-sky-300">{c.capacity.toLocaleString()}w</td>
                <td className="p-2 font-mono text-rose-300">${c.dailyUpkeep.toLocaleString()}</td>
                <td className="p-2 font-mono">-{Math.round(c.customsReduction * 100)}%</td>
                <td className="p-2 font-mono">
                  {c.allowsHeavyWeaponTransit ? (
                    <span className="text-emerald-400 font-bold">{isAr ? 'نعم ✓' : 'Yes ✓'}</span>
                  ) : (
                    <span className="text-zinc-500">{isAr ? 'لا' : 'No'}</span>
                  )}
                </td>
                <td className="p-2 font-mono text-amber-300">{getMaxRunners(c.level)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
    );
  }

  if (id === 'cds_and_bank') {
    return (
      <TableCard
        title={isAr ? 'الشهادات البنكية والثوابت الاستثمارية' : 'Term CDs & Banking Constants'}
      >
        <table className="w-full text-[11px] text-start border-collapse">
          <thead className="bg-zinc-950/70 text-zinc-400">
            <tr>
              <th className="p-2.5 text-start">{isAr ? 'الأداة المالية' : 'Instrument'}</th>
              <th className="p-2.5 text-start">{isAr ? 'الحد الأدنى / الفتح' : 'Min / Unlock'}</th>
              <th className="p-2.5 text-start">{isAr ? 'العائد' : 'Return'}</th>
              <th className="p-2.5 text-start">{isAr ? 'المخاطر والغرامات' : 'Risk & Penalties'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
            {CD_OPTIONS.map((cd) => (
              <tr key={cd.termDays} className="hover:bg-zinc-800/30">
                <td className="p-2.5 font-bold">{isAr ? cd.labelAr : cd.labelEn}</td>
                <td className="p-2.5 font-mono">$1,000</td>
                <td className="p-2.5 font-mono text-emerald-300">
                  +{Math.round(cd.rate * 100)}% ({cd.termDays}d)
                </td>
                <td className="p-2.5">
                  {isAr
                    ? `آمن • كسر مبكر: -${Math.round(BANK_CONSTANTS.cdEarlyPenalty * 100)}% من الأصل`
                    : `Safe • Early break: -${Math.round(BANK_CONSTANTS.cdEarlyPenalty * 100)}% principal`}
                </td>
              </tr>
            ))}
            <tr className="hover:bg-zinc-800/30">
              <td className="p-2.5 font-bold text-sky-300">
                {isAr ? 'سندات حكومية (180 يوم)' : 'Government Bonds (180d)'}
              </td>
              <td className="p-2.5 font-mono">$2,500</td>
              <td className="p-2.5 font-mono text-emerald-300">
                {(BANK_CONSTANTS.govBondMonthlyCoupon * 100).toFixed(1)}% / 30d
              </td>
              <td className="p-2.5">
                {isAr
                  ? `آمن • بيع مبكر: -${Math.round(BANK_CONSTANTS.bondEarlyPenalty * 100)}%`
                  : `Safe • Early sell: -${Math.round(BANK_CONSTANTS.bondEarlyPenalty * 100)}%`}
              </td>
            </tr>
            <tr className="hover:bg-zinc-800/30">
              <td className="p-2.5 font-bold text-amber-300">
                {isAr ? 'سندات شركات (180 يوم)' : 'Corporate Bonds (180d)'}
              </td>
              <td className="p-2.5 font-mono">$2,500</td>
              <td className="p-2.5 font-mono text-emerald-300">
                {(BANK_CONSTANTS.corpBondMonthlyCoupon * 100).toFixed(1)}% / 30d
              </td>
              <td className="p-2.5 text-rose-300">
                {isAr
                  ? `خطر تعثر ${Math.round(BANK_CONSTANTS.corpBondDefaultChance * 100)}%/شهر (استرداد 35%) • بيع مبكر -${Math.round(BANK_CONSTANTS.bondEarlyPenalty * 100)}%`
                  : `${Math.round(BANK_CONSTANTS.corpBondDefaultChance * 100)}%/mo default (35% recovery) • Early sell -${Math.round(BANK_CONSTANTS.bondEarlyPenalty * 100)}%`}
              </td>
            </tr>
            <tr className="hover:bg-zinc-800/30">
              <td className="p-2.5 font-bold text-emerald-400">
                {isAr ? 'حساب الأوفشور (FBI-Proof)' : 'Offshore Account (FBI-Proof)'}
              </td>
              <td className="p-2.5 font-mono">
                ${BANK_CONSTANTS.offshoreUnlockCost.toLocaleString()} / Min $1,000
              </td>
              <td className="p-2.5 font-mono text-emerald-300">
                {(BANK_CONSTANTS.offshoreMonthlyRate * 100).toFixed(1)}% / 30d
              </td>
              <td className="p-2.5">
                {isAr
                  ? `عبر الجاري فقط: إيداع 8%←4% (2% بالملاذات) • استرداد ${Math.round(BANK_CONSTANTS.offshoreWithdrawFee * 100)}% (0% في كايمان) • محصّن من FBI`
                  : `Via Checking only: 8%→4% wire (2% in Havens) • ${Math.round(BANK_CONSTANTS.offshoreWithdrawFee * 100)}% out (0% Cayman) • FBI immune`}
              </td>
            </tr>
          </tbody>
        </table>
      </TableCard>
    );
  }

  if (id === 'asset_blueprints') {
    return (
      <TableCard
        title={isAr ? 'مخططات المنشآت الإنتاجية الـ 6 (Tier 1 الأساسي)' : 'The 6 Production Asset Blueprints (Base Tier 1)'}
      >
        <table className="w-full text-[11px] text-start border-collapse">
          <thead className="bg-zinc-950/70 text-zinc-400">
            <tr>
              <th className="p-2 text-start">{isAr ? 'المنشأة' : 'Facility'}</th>
              <th className="p-2 text-start">{isAr ? 'الفتح (NW / Front)' : 'Unlock'}</th>
              <th className="p-2 text-start">CapEx</th>
              <th className="p-2 text-start">OpEx/d</th>
              <th className="p-2 text-start">{isAr ? 'خامات/دفعة' : 'Input/Batch'}</th>
              <th className="p-2 text-start">{isAr ? 'الدورة والإنتاج' : 'Cycle & Out'}</th>
              <th className="p-2 text-start">{isAr ? 'المخزن' : 'Storage'}</th>
              <th className="p-2 text-start">{isAr ? 'المدن المثالية' : 'Ideal Cities'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
            {ASSET_BLUEPRINTS.map((bp) => (
              <tr key={bp.id} className="hover:bg-zinc-800/30">
                <td className="p-2 font-bold text-amber-300">
                  {isAr ? bp.nameAr : bp.nameEn}
                  {bp.agricultural && (
                    <span className="block text-[10px] font-normal text-emerald-400">
                      {isAr ? 'زراعي (مثالية فقط)' : 'Agri (Ideal only)'}
                    </span>
                  )}
                </td>
                <td className="p-2 font-mono">
                  ${(bp.unlockNetWorth / 1000).toFixed(0)}K / Lv.{bp.unlockFrontLevel + 1}
                </td>
                <td className="p-2 font-mono">${bp.baseCapEx.toLocaleString()}</td>
                <td className="p-2 font-mono text-rose-300">${bp.baseDailyOpEx.toLocaleString()}</td>
                <td className="p-2 font-mono">${bp.baseInputPerBatch.toLocaleString()}</td>
                <td className="p-2 font-mono text-emerald-300">
                  {bp.cycleDays}d → {bp.baseBatchOutput}u
                </td>
                <td className="p-2 font-mono">{bp.baseStorage}u</td>
                <td className="p-2 text-zinc-300">
                  {bp.idealCities
                    .map((cid) => (isAr ? CITY_MAP[cid]?.nameAr : CITY_MAP[cid]?.nameEn) || cid)
                    .join(', ')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
    );
  }

  if (id === 'asset_tiers') {
    return (
      <TableCard
        title={isAr ? 'ترقيات المصانع (Tiers 1 – 4) وعلاوة النقاء' : 'Facility Upgrade Tiers (1 – 4) & Purity Scaling'}
      >
        <table className="w-full text-[11px] text-start border-collapse">
          <thead className="bg-zinc-950/70 text-zinc-400">
            <tr>
              <th className="p-2 text-start">Tier</th>
              <th className="p-2 text-start">{isAr ? 'الاسم' : 'Name'}</th>
              <th className="p-2 text-start">{isAr ? 'تكلفة الترقية' : 'Upgrade Cost'}</th>
              <th className="p-2 text-start">OpEx</th>
              <th className="p-2 text-start">{isAr ? 'الإنتاج' : 'Output'}</th>
              <th className="p-2 text-start">{isAr ? 'التخزين' : 'Storage'}</th>
              <th className="p-2 text-start">{isAr ? 'الحرارة' : 'Heat'}</th>
              <th className="p-2 text-start">{isAr ? 'النقاء (Purity)' : 'Purity'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
            {ASSET_TIERS.map((t) => (
              <tr key={t.tier} className="hover:bg-zinc-800/30">
                <td className="p-2 font-mono font-bold text-emerald-400">T{t.tier}</td>
                <td className="p-2 font-bold">{isAr ? t.nameAr : t.nameEn}</td>
                <td className="p-2 font-mono">
                  {t.upgradeCapExMult === 0 ? 'Base' : `${t.upgradeCapExMult}× CapEx`}
                </td>
                <td className="p-2 font-mono">{t.opExMult}×</td>
                <td className="p-2 font-mono text-sky-300">{t.outputMult}×</td>
                <td className="p-2 font-mono">{t.storageMult}×</td>
                <td className="p-2 font-mono text-rose-300">{t.heatMult}×</td>
                <td className="p-2 font-mono font-bold text-amber-300">{t.purity.toFixed(2)}×</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
    );
  }

  if (id === 'asset_methods_contracts') {
    const methods = Object.values(PRODUCTION_METHODS);
    const contracts = Object.values(INPUT_CONTRACTS);
    return (
      <div className="space-y-3">
        <TableCard
          title={isAr ? 'أساليب التشغيل الأربعة (فترة انتظار 3 أيام)' : 'Production Methods (3-Day Cooldown)'}
        >
          <table className="w-full text-[11px] text-start border-collapse">
            <thead className="bg-zinc-950/70 text-zinc-400">
              <tr>
                <th className="p-2 text-start">{isAr ? 'الأسلوب' : 'Method'}</th>
                <th className="p-2 text-start">{isAr ? 'التكلفة' : 'Cost'}</th>
                <th className="p-2 text-start">{isAr ? 'الإنتاج' : 'Output'}</th>
                <th className="p-2 text-start">{isAr ? 'حرارة الموقع' : 'Site Heat'}</th>
                <th className="p-2 text-start">{isAr ? 'الشك المالي' : 'Suspicion'}</th>
                <th className="p-2 text-start">{isAr ? 'شرط الواجهة' : 'Front Req'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
              {methods.map((m) => (
                <tr key={m.id} className="hover:bg-zinc-800/30">
                  <td className="p-2 font-bold">{isAr ? m.nameAr : m.nameEn}</td>
                  <td className="p-2 font-mono">{m.costMult}×</td>
                  <td className="p-2 font-mono text-emerald-300">{m.outputMult}×</td>
                  <td className="p-2 font-mono text-rose-300">{m.heatMult}×</td>
                  <td className="p-2 font-mono">{m.suspMult}×</td>
                  <td className="p-2 font-mono">
                    {m.minFrontLevel > 0 ? `Lv.${m.minFrontLevel + 1}+` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>

        <TableCard title={isAr ? 'عقود إمداد الخامات الثلاثة' : 'Input Supply Contracts'}>
          <table className="w-full text-[11px] text-start border-collapse">
            <thead className="bg-zinc-950/70 text-zinc-400">
              <tr>
                <th className="p-2 text-start">{isAr ? 'العقد' : 'Contract'}</th>
                <th className="p-2 text-start">{isAr ? 'تكلفة الدفعة' : 'Batch Cost'}</th>
                <th className="p-2 text-start">{isAr ? 'حرارة الموقع' : 'Site Heat'}</th>
                <th className="p-2 text-start">{isAr ? 'شك إضافي/يوم' : 'Extra Susp/d'}</th>
                <th className="p-2 text-start">{isAr ? 'تأخير' : 'Delay Risk'}</th>
                <th className="p-2 text-start">{isAr ? 'شرط الواجهة' : 'Front Req'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
              {contracts.map((ct) => (
                <tr key={ct.id} className="hover:bg-zinc-800/30">
                  <td className="p-2 font-bold">{isAr ? ct.nameAr : ct.nameEn}</td>
                  <td className="p-2 font-mono">{ct.costMult}×</td>
                  <td className="p-2 font-mono">{ct.heatMult}×</td>
                  <td className="p-2 font-mono">+{ct.extraSuspPerDay}</td>
                  <td className="p-2 font-mono">
                    {ct.disruptionChance > 0 ? `${Math.round(ct.disruptionChance * 100)}%` : '0%'}
                  </td>
                  <td className="p-2 font-mono">
                    {ct.minFrontLevel > 0 ? `Lv.${ct.minFrontLevel + 1}+` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      </div>
    );
  }

  if (id === 'combat_ranks') {
    return (
      <TableCard
        title={isAr ? 'رتب الجناح القتالي الأربعة (بيانات حية)' : 'Paramilitary Wing — 4 Combat Ranks (Live Data)'}
      >
        <table className="w-full text-[11px] text-start border-collapse">
          <thead className="bg-zinc-950/70 text-zinc-400">
            <tr>
              <th className="p-2 text-start">R</th>
              <th className="p-2 text-start">{isAr ? 'الرتبة' : 'Rank'}</th>
              <th className="p-2 text-start">{isAr ? 'التكلفة' : 'Hire'}</th>
              <th className="p-2 text-start">{isAr ? 'الأجر/يوم' : 'Wage/d'}</th>
              <th className="p-2 text-start">{isAr ? 'قوة أساسية' : 'Base FP'}</th>
              <th className="p-2 text-start">{isAr ? 'مضاعف السلاح' : 'Wpn Synergy'}</th>
              <th className="p-2 text-start">{isAr ? 'شرط الواجهة' : 'Front Req'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
            {COMBAT_RANKS.map((r) => (
              <tr key={r.id} className="hover:bg-zinc-800/30">
                <td className="p-2 font-mono font-bold text-rose-400">R{r.rankLevel}</td>
                <td className="p-2 font-bold">{isAr ? r.nameAr : r.nameEn}</td>
                <td className="p-2 font-mono text-amber-300">${r.hireCost.toLocaleString()}</td>
                <td className="p-2 font-mono text-rose-300">${r.dailyWage.toLocaleString()}</td>
                <td className="p-2 font-mono">{r.baseFirepower}</td>
                <td className="p-2 font-mono font-bold text-emerald-400">{r.weaponSynergy}×</td>
                <td className="p-2 font-mono">Lv.{r.minFrontLevel + 1}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
    );
  }

  if (id === 'runner_ranks') {
    return (
      <TableCard
        title={isAr ? 'رتب شبكة التوزيع الأربعة (بيانات حية)' : 'Distribution Network — 4 Runner Ranks (Live Data)'}
      >
        <table className="w-full text-[11px] text-start border-collapse">
          <thead className="bg-zinc-950/70 text-zinc-400">
            <tr>
              <th className="p-2 text-start">R</th>
              <th className="p-2 text-start">{isAr ? 'الرتبة' : 'Rank'}</th>
              <th className="p-2 text-start">{isAr ? 'التكلفة' : 'Hire'}</th>
              <th className="p-2 text-start">{isAr ? 'الأجر/يوم' : 'Wage/d'}</th>
              <th className="p-2 text-start">{isAr ? 'الشحن+' : '+Cargo'}</th>
              <th className="p-2 text-start">{isAr ? 'تخفّي الصفقات' : 'Deal Heat -'}</th>
              <th className="p-2 text-start">{isAr ? 'شرط الشحن' : 'Cargo Req'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
            {RUNNER_RANKS.map((r) => (
              <tr key={r.id} className="hover:bg-zinc-800/30">
                <td className="p-2 font-mono font-bold text-sky-400">R{r.rankLevel}</td>
                <td className="p-2 font-bold">{isAr ? r.nameAr : r.nameEn}</td>
                <td className="p-2 font-mono text-amber-300">${r.hireCost.toLocaleString()}</td>
                <td className="p-2 font-mono text-rose-300">${r.dailyWage.toLocaleString()}</td>
                <td className="p-2 font-mono font-bold text-sky-300">+{r.cargoBonus}w</td>
                <td className="p-2 font-mono text-emerald-400">
                  -{(r.dealHeatReduction * 100).toFixed(1)}%
                </td>
                <td className="p-2 font-mono">Lv.{r.minCargoLevel + 1}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
    );
  }

  if (id === 'armory_depots') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <TableCard title={isAr ? 'مخزن السلاح (Armory Lv.1–6)' : 'Armory Upgrades (Lv.1–6)'}>
          <table className="w-full text-[11px] text-start border-collapse">
            <thead className="bg-zinc-950/70 text-zinc-400">
              <tr>
                <th className="p-2 text-start">Lv</th>
                <th className="p-2 text-start">{isAr ? 'الاسم' : 'Name'}</th>
                <th className="p-2 text-start">{isAr ? 'التكلفة' : 'Cost'}</th>
                <th className="p-2 text-start">{isAr ? 'السعة' : 'Slots'}</th>
                <th className="p-2 text-start">{isAr ? 'أقصى فئة' : 'Max Tier'}</th>
                <th className="p-2 text-start">{isAr ? 'تشغيل/يوم' : 'Upkeep/d'}</th>
                <th className="p-2 text-start">{isAr ? 'خصم صيانة' : 'Repair -'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
              {ARMORY_UPGRADES.map((a) => (
                <tr key={a.level} className="hover:bg-zinc-800/30">
                  <td className="p-2 font-mono font-bold text-rose-400">{a.level + 1}</td>
                  <td className="p-2 font-bold">{isAr ? a.nameAr : a.nameEn}</td>
                  <td className="p-2 font-mono">${a.cost.toLocaleString()}</td>
                  <td className="p-2 font-mono text-sky-300">{a.weaponCapacity}</td>
                  <td className="p-2 font-mono text-amber-300">T{a.maxWeaponTier}</td>
                  <td className="p-2 font-mono text-rose-300">${a.dailyUpkeep.toLocaleString()}</td>
                  <td className="p-2 font-mono text-emerald-400">-{Math.round(a.repairDiscount * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>

        <TableCard title={isAr ? 'مخزن الذخيرة (Ammo Depot Lv.1–6)' : 'Ammo Depot Upgrades (Lv.1–6)'}>
          <table className="w-full text-[11px] text-start border-collapse">
            <thead className="bg-zinc-950/70 text-zinc-400">
              <tr>
                <th className="p-2 text-start">Lv</th>
                <th className="p-2 text-start">{isAr ? 'الاسم' : 'Name'}</th>
                <th className="p-2 text-start">{isAr ? 'التكلفة' : 'Cost'}</th>
                <th className="p-2 text-start">{isAr ? 'السعة' : 'Ammo Cap'}</th>
                <th className="p-2 text-start">{isAr ? 'تشغيل/يوم' : 'Upkeep/d'}</th>
                <th className="p-2 text-start">{isAr ? 'خصم ذخيرة' : 'Ammo -'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
              {AMMO_DEPOT_UPGRADES.map((d) => (
                <tr key={d.level} className="hover:bg-zinc-800/30">
                  <td className="p-2 font-mono font-bold text-amber-400">{d.level + 1}</td>
                  <td className="p-2 font-bold">{isAr ? d.nameAr : d.nameEn}</td>
                  <td className="p-2 font-mono">${d.cost.toLocaleString()}</td>
                  <td className="p-2 font-mono text-amber-300">{d.ammoCapacity}</td>
                  <td className="p-2 font-mono text-rose-300">${d.dailyUpkeep.toLocaleString()}</td>
                  <td className="p-2 font-mono text-emerald-400">-{Math.round(d.ammoDiscount * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      </div>
    );
  }

  if (id === 'weapon_arsenal') {
    return (
      <TableCard
        title={isAr ? 'ترسانة الأسلحة الـ 7 فئات (بيانات حية)' : 'The 7-Class Syndicate Weapon Arsenal (Live Data)'}
      >
        <table className="w-full text-[11px] text-start border-collapse">
          <thead className="bg-zinc-950/70 text-zinc-400">
            <tr>
              <th className="p-2 text-start">T</th>
              <th className="p-2 text-start">{isAr ? 'السلاح' : 'Weapon'}</th>
              <th className="p-2 text-start">{isAr ? 'السعر' : 'Cost'}</th>
              <th className="p-2 text-start">{isAr ? 'القوة' : 'FP'}</th>
              <th className="p-2 text-start">{isAr ? 'ذخيرة/قتال' : 'Ammo/Fight'}</th>
              <th className="p-2 text-start">{isAr ? 'عبوة الذخيرة' : 'Restock Pack'}</th>
              <th className="p-2 text-start">{isAr ? 'النقل الدولي' : 'Intl Transit'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
            {WEAPON_CATALOG.map((w) => (
              <tr key={w.id} className="hover:bg-zinc-800/30">
                <td className="p-2 font-mono font-bold text-rose-400">T{w.tier}</td>
                <td className="p-2 font-bold">{isAr ? w.nameAr : w.nameEn}</td>
                <td className="p-2 font-mono text-amber-300">${w.unitCost.toLocaleString()}</td>
                <td className="p-2 font-mono font-bold text-rose-300">+{w.firepower}</td>
                <td className="p-2 font-mono">{w.ammoPerFight}</td>
                <td className="p-2 font-mono">
                  +{w.ammoPackSize} (${w.ammoPackCost.toLocaleString()})
                </td>
                <td className="p-2">
                  {w.portable ? (
                    <span className="text-emerald-400 font-bold">{isAr ? 'محمول دائمًا' : 'Always Portable'}</span>
                  ) : (
                    <span className="text-zinc-400">Cargo Lv.4+</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
    );
  }

  if (id === 'gang_roster') {
    const items = [
      {
        nameAr: 'سائق هروب (Driver)',
        nameEn: 'Getaway Driver',
        cost: GANG_PRICES.driverHire,
        wage: `$${GANG_PRICES.driverDailyWage}/d`,
        effectAr: '+22% هروب تكتيكي + إلغاء عقوبة الوزن وخفض خسارة الكاش القذر',
        effectEn: '+22% Tactical Escape + negates cargo weight drag & cuts cash loss',
      },
      {
        nameAr: 'محامي فاسد (Lawyer)',
        nameEn: 'Corrupt Lawyer',
        cost: GANG_PRICES.lawyerHire,
        wage: `$${GANG_PRICES.lawyerDailyWage}/d`,
        effectAr: '-35% غرامات/كفالات/رشاوى • -1.5/d حرارة • دعم المحكمة',
        effectEn: '-35% bribes/bail/fines • -1.5/d Heat • Court defense boost',
      },
      {
        nameAr: 'مخبأ سري (Safe House)',
        nameEn: 'Safe House',
        cost: GANG_PRICES.safeHouseCost,
        wage: '$0',
        effectAr: '+15% هروب تكتيكي + يفتح عملية الاختفاء Go Dark',
        effectEn: '+15% Tactical Escape + unlocks Go Dark Lay-Low',
      },
      {
        nameAr: 'جواز سفر مزوّر (Fake Passport)',
        nameEn: 'Fake Passport',
        cost: GANG_PRICES.fakePassportCost,
        wage: '$0',
        effectAr: '+13% هروب + يكسر حظر الطيران (80%+) + رحلة هروب دولية (1d)',
        effectEn: '+13% escape + bypasses No-Fly (80%+) + 1d abroad escape flight',
      },
      {
        nameAr: 'مركبة هروب (Escape Vehicle)',
        nameEn: 'Escape Vehicle',
        cost: GANG_PRICES.escapeVehicleCost,
        wage: '$0',
        effectAr: '+13% هروب تكتيكي + إلغاء عقوبة الوزن وخفض خسارة الكاش القذر',
        effectEn: '+13% Tactical Escape + negates cargo weight drag & cuts cash loss',
      },
    ];
    return (
      <TableCard
        title={isAr ? 'المتخصصون ومعدات الهروب التكتيكي' : 'Key Specialists & Tactical Escape Gear'}
      >
        <table className="w-full text-[11px] text-start border-collapse">
          <thead className="bg-zinc-950/70 text-zinc-400">
            <tr>
              <th className="p-2 text-start">{isAr ? 'العنصر' : 'Item / Role'}</th>
              <th className="p-2 text-start">{isAr ? 'التكلفة' : 'Cost'}</th>
              <th className="p-2 text-start">{isAr ? 'الأجر اليومي' : 'Daily Wage'}</th>
              <th className="p-2 text-start">{isAr ? 'التأثير الفعلي' : 'Exact Effect'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
            {items.map((it, idx) => (
              <tr key={idx} className="hover:bg-zinc-800/30">
                <td className="p-2 font-bold">{isAr ? it.nameAr : it.nameEn}</td>
                <td className="p-2 font-mono text-amber-300">${it.cost.toLocaleString()}</td>
                <td className="p-2 font-mono text-rose-300">{it.wage}</td>
                <td className="p-2 text-zinc-300">{isAr ? it.effectAr : it.effectEn}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
    );
  }

  if (id === 'gang_tiers') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <TableCard title={isAr ? 'ترقيات الموزّعين (Runner Tiers)' : 'Runner Tiers'}>
          <table className="w-full text-[11px] text-start border-collapse">
            <thead className="bg-zinc-950/70 text-zinc-400">
              <tr>
                <th className="p-2 text-start">T</th>
                <th className="p-2 text-start">{isAr ? 'الاسم' : 'Name'}</th>
                <th className="p-2 text-start">{isAr ? 'التكلفة' : 'Cost'}</th>
                <th className="p-2 text-start">{isAr ? 'السعة' : 'Cargo'}</th>
                <th className="p-2 text-start">{isAr ? 'تخفي' : 'Heat -'}</th>
                <th className="p-2 text-start">{isAr ? 'أجر+' : '+Wage'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
              {RUNNER_TIERS.map((r) => (
                <tr key={r.tier} className="hover:bg-zinc-800/30">
                  <td className="p-2 font-mono font-bold text-emerald-400">T{r.tier}</td>
                  <td className="p-2 font-bold">{isAr ? r.nameAr : r.nameEn}</td>
                  <td className="p-2 font-mono">${r.cost.toLocaleString()}</td>
                  <td className="p-2 font-mono text-sky-300">{r.multiplier}×</td>
                  <td className="p-2 font-mono text-emerald-300">
                    -{Math.round(r.heatReduction * 100)}%
                  </td>
                  <td className="p-2 font-mono">+${r.extraWagePerMember}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>

        <TableCard title={isAr ? 'ترقيات الحراس (Enforcer Tiers)' : 'Enforcer Tiers'}>
          <table className="w-full text-[11px] text-start border-collapse">
            <thead className="bg-zinc-950/70 text-zinc-400">
              <tr>
                <th className="p-2 text-start">T</th>
                <th className="p-2 text-start">{isAr ? 'الاسم' : 'Name'}</th>
                <th className="p-2 text-start">{isAr ? 'التكلفة' : 'Cost'}</th>
                <th className="p-2 text-start">{isAr ? 'القوة' : 'Power'}</th>
                <th className="p-2 text-start">{isAr ? 'خسائر-' : 'Loss -'}</th>
                <th className="p-2 text-start">{isAr ? 'أجر+' : '+Wage'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
              {ENFORCER_TIERS.map((e) => (
                <tr key={e.tier} className="hover:bg-zinc-800/30">
                  <td className="p-2 font-mono font-bold text-amber-400">T{e.tier}</td>
                  <td className="p-2 font-bold">{isAr ? e.nameAr : e.nameEn}</td>
                  <td className="p-2 font-mono">${e.cost.toLocaleString()}</td>
                  <td className="p-2 font-mono text-amber-300">{e.multiplier}×</td>
                  <td className="p-2 font-mono text-emerald-300">-{Math.round(e.casualtyMitigation * 100)}%</td>
                  <td className="p-2 font-mono">+${e.extraWagePerMember}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      </div>
    );
  }

  if (id === 'reputation_ranks') {
    return (
      <TableCard
        title={isAr ? 'سلم الرتب والسمعة الكامل (Rank 1 – Rank 10)' : 'Complete Reputation & Cartel Rank Ladder (Rank 1 – Rank 10)'}
      >
        <table className="w-full text-[11px] text-start border-collapse">
          <thead className="bg-zinc-950/70 text-zinc-400">
            <tr>
              <th className="p-2 text-start">Lv</th>
              <th className="p-2 text-start">{isAr ? 'اللقب' : 'Rank Title'}</th>
              <th className="p-2 text-start">Min RP</th>
              <th className="p-2 text-start">{isAr ? 'شروط الإمبراطورية' : 'Empire Gates'}</th>
              <th className="p-2 text-start">{isAr ? 'ثقة الجملة' : 'Wholesale'}</th>
              <th className="p-2 text-start">{isAr ? 'نفوذ المجلس' : 'Council'}</th>
              <th className="p-2 text-start">{isAr ? 'خصم اللوبي' : 'Discount'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
            {REPUTATION_RANKS.map((r) => {
              const parts: string[] = [];
              if (r.gates.minNetWorth > 0)
                parts.push(`$${(r.gates.minNetWorth / 1000).toLocaleString()}K NW`);
              if (r.gates.minFrontLevel > 0) parts.push(`Front Lv.${r.gates.minFrontLevel + 1}`);
              if (r.gates.minEnforcers > 0) parts.push(`${r.gates.minEnforcers} Fighters`);
              if (r.gates.minAssets > 0) parts.push(`${r.gates.minAssets} Assets`);
              if (r.gates.requireOffshore) parts.push('Offshore $10K+');
              return (
                <tr key={r.level} className="hover:bg-zinc-800/30">
                  <td className="p-2 font-mono font-bold text-amber-300">
                    <span className="inline-flex items-center gap-1.5">
                      <RankEmblem rank={r.level} size={16} />
                      <span>R{r.level}</span>
                    </span>
                  </td>
                  <td className="p-2 font-bold">
                    {isAr ? `${r.nameAr} (${r.nameEn})` : r.nameEn}
                  </td>
                  <td className="p-2 font-mono">{r.minRp.toLocaleString()}</td>
                  <td className="p-2 font-mono text-zinc-300">
                    {parts.length > 0 ? parts.join(' • ') : '—'}
                  </td>
                  <td className="p-2 font-mono text-emerald-400">
                    +{Math.round(r.wholesaleSaleBonus * 100)}%
                  </td>
                  <td className="p-2 font-mono text-sky-300">+{r.councilInfluenceBonus}</td>
                  <td className="p-2 font-mono text-amber-300">
                    -{Math.round(r.lobbyDiscount * 100)}%
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableCard>
    );
  }

  if (id === 'heat_countermeasures') {
    const opsRows = [
      {
        nameAr: `الاختفاء في الوكر (Go Dark • ${HEAT_OPS_CONFIG.goDarkDays} أيام)`,
        nameEn: `Go Dark Lay-Low (${HEAT_OPS_CONFIG.goDarkDays}d)`,
        reqAr: 'امتلاك Safe House ($40K)',
        reqEn: 'Own Safe House ($40K)',
        effectAr: `-${HEAT_OPS_CONFIG.goDarkImmediateCool}% فوري + -${HEAT_OPS_CONFIG.goDarkDailyCool}%/يوم • -65% خطر مداهمة`,
        effectEn: `-${HEAT_OPS_CONFIG.goDarkImmediateCool}% instant + -${HEAT_OPS_CONFIG.goDarkDailyCool}%/d • -65% raid risk`,
        costAr: `$${HEAT_OPS_CONFIG.goDarkDailyUpkeep}/يوم • تجميد السوق/السفر/المصانع • إلغاء نفس اليوم يستعيد النزول الفعلي فقط`,
        costEn: `$${HEAT_OPS_CONFIG.goDarkDailyUpkeep}/d • Pauses Market/Travel/Assets • Same-day abort reverts exact drop only`,
        cd: `${HEAT_OPS_CONFIG.goDarkCooldownDays}d`,
      },
      {
        nameAr: 'طمس الملفات (Burn Dossier)',
        nameEn: 'Burn the Dossier',
        reqAr: 'محامي فاسد + واجهة Lv.2+',
        reqEn: 'Corrupt Lawyer + Front Lv.2+',
        effectAr: `-${HEAT_OPS_CONFIG.dossierCool}% Heat فوري (0 أيام مفقودة)`,
        effectEn: `-${HEAT_OPS_CONFIG.dossierCool}% Heat instant (0 days lost)`,
        costAr: `كاش نظيف/جاري فقط ($12K+ متصاعد 1.6×) • +${HEAT_OPS_CONFIG.dossierSuspicionGain}% شك مالي`,
        costEn: `Clean/Checking only ($12K+, 1.6× repeat) • +${HEAT_OPS_CONFIG.dossierSuspicionGain}% Suspicion`,
        cd: `${HEAT_OPS_CONFIG.dossierCooldownDays}d`,
      },
      {
        nameAr: 'كبش فداء استباقي (Scapegoat)',
        nameEn: 'Preemptive Scapegoat',
        reqAr: '1 قائد R3+ أو 2 عناصر R2+ + بضاعة $2K+',
        reqEn: '1 Senior (R3+) or 2 Mid (R2+) + $2K+ Cargo',
        effectAr: `-${HEAT_OPS_CONFIG.scapegoatCool}% Heat فوري (للطوارئ القصوى)`,
        effectEn: `-${HEAT_OPS_CONFIG.scapegoatCool}% Heat instant (emergency relief)`,
        costAr: `خسارة الكوادر + 35%–100% بضاعة الجيب • -${HEAT_OPS_CONFIG.scapegoatLoyaltyHit} ولاء • -${HEAT_OPS_CONFIG.scapegoatRpPenalty} RP`,
        costEn: `Lose operatives + 35%–100% pocket cargo • -${HEAT_OPS_CONFIG.scapegoatLoyaltyHit} Loyalty • -${HEAT_OPS_CONFIG.scapegoatRpPenalty} RP`,
        cd: `${HEAT_OPS_CONFIG.scapegoatCooldownDays}d`,
      },
    ];
    return (
      <TableCard
        title={isAr ? 'آليات تقليل الـ Heat الفورية (Counter-Surveillance)' : 'Active Heat Countermeasures Reference (Live Config)'}
      >
        <table className="w-full text-[11px] text-start border-collapse">
          <thead className="bg-zinc-950/70 text-zinc-400">
            <tr>
              <th className="p-2 text-start">{isAr ? 'العملية' : 'Countermeasure'}</th>
              <th className="p-2 text-start">{isAr ? 'الشرط' : 'Requirement'}</th>
              <th className="p-2 text-start">{isAr ? 'التأثير' : 'Effect'}</th>
              <th className="p-2 text-start">{isAr ? 'الثمن والعواقب' : 'Cost & Trade-Off'}</th>
              <th className="p-2 text-start">CD</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
            {opsRows.map((r, idx) => (
              <tr key={idx} className="hover:bg-zinc-800/30">
                <td className="p-2 font-bold text-amber-300">{isAr ? r.nameAr : r.nameEn}</td>
                <td className="p-2 text-zinc-300">{isAr ? r.reqAr : r.reqEn}</td>
                <td className="p-2 font-mono text-emerald-400">{isAr ? r.effectAr : r.effectEn}</td>
                <td className="p-2 text-rose-300">{isAr ? r.costAr : r.costEn}</td>
                <td className="p-2 font-mono">{r.cd}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
    );
  }

  if (id === 'daily_expenses_breakdown') {
    const expRows = [
      {
        srcAr: 'الواجهة الشرعية (Legal Front)',
        srcEn: 'Legal Front (Starter Night Cafe → Lv.6)',
        whenAr: 'من اليوم الأول (Lv.1 = $100)',
        whenEn: 'From Day 1 (Lv.1 = $100)',
        rangeAr: '-$100 إلى -$14,000/يوم (يقابلها دخل نضيف $0 → +$18,000)',
        rangeEn: '-$100 to -$14,000/d (offset by $0 → +$18,000 clean income)',
        tipAr: 'من Lv.3 فأعلى تحقق صافي ربح يومي موجب.',
        tipEn: 'Turns net cash-positive from Lv.3 onward.',
      },
      {
        srcAr: 'أسطول الشحن (Cargo Fleet)',
        srcEn: 'Cargo Fleet (Lv.1 → Lv.6)',
        whenAr: 'من Lv.2+',
        whenEn: 'From Lv.2+',
        rangeAr: '$0 ثم -$120 إلى -$15,000/يوم',
        rangeEn: '$0 then -$120 up to -$15,000/d',
        tipAr: 'لا ترقِّ للغواصات إلا مع تجارة ضخمة تغطي $15K/يوم.',
        tipEn: 'Avoid upgrading until trade volume easily exceeds upkeep.',
      },
      {
        srcAr: 'رواتب العصابة والمتخصصين',
        srcEn: 'Syndicate Crew & Specialists',
        whenAr: 'عند التجنيد',
        whenEn: 'When hired',
        rangeAr: `مقاتل $${COMBAT_RANKS[0].dailyWage}–$${COMBAT_RANKS[COMBAT_RANKS.length - 1].dailyWage.toLocaleString()} • موزّع $${RUNNER_RANKS[0].dailyWage}–$${RUNNER_RANKS[RUNNER_RANKS.length - 1].dailyWage.toLocaleString()} • سائق $${GANG_PRICES.driverDailyWage} • محامي $${GANG_PRICES.lawyerDailyWage}`,
        rangeEn: `Fighters $${COMBAT_RANKS[0].dailyWage}–$${COMBAT_RANKS[COMBAT_RANKS.length - 1].dailyWage.toLocaleString()} • Runners $${RUNNER_RANKS[0].dailyWage}–$${RUNNER_RANKS[RUNNER_RANKS.length - 1].dailyWage.toLocaleString()} • Driver $${GANG_PRICES.driverDailyWage} • Lawyer $${GANG_PRICES.lawyerDailyWage}`,
        tipAr: 'وظّف المتخصصين أولاً قبل تضخيم الجيش.',
        tipEn: 'Hire Driver & Lawyer early before scaling high-wage ranks.',
      },
      {
        srcAr: 'مخزن السلاح ومخزن الذخيرة',
        srcEn: 'Armory & Ammo Depot',
        whenAr: 'من Lv.2+',
        whenEn: 'From Lv.2+',
        rangeAr: `السلاح -$${ARMORY_UPGRADES[1].dailyUpkeep.toLocaleString()}→-$${ARMORY_UPGRADES[ARMORY_UPGRADES.length - 1].dailyUpkeep.toLocaleString()}/يوم • الذخيرة -$${AMMO_DEPOT_UPGRADES[1].dailyUpkeep.toLocaleString()}→-$${AMMO_DEPOT_UPGRADES[AMMO_DEPOT_UPGRADES.length - 1].dailyUpkeep.toLocaleString()}/يوم`,
        rangeEn: `Armory -$${ARMORY_UPGRADES[1].dailyUpkeep.toLocaleString()}→-$${ARMORY_UPGRADES[ARMORY_UPGRADES.length - 1].dailyUpkeep.toLocaleString()}/d • Depot -$${AMMO_DEPOT_UPGRADES[1].dailyUpkeep.toLocaleString()}→-$${AMMO_DEPOT_UPGRADES[AMMO_DEPOT_UPGRADES.length - 1].dailyUpkeep.toLocaleString()}/d`,
        tipAr: 'لا توسّع مخزن السلاح قبل أن تمتلئ سعته الحالية.',
        tipEn: 'Expand Armory only when slots or weapon tiers are needed.',
      },
      {
        srcAr: 'المنشآت الإنتاجية (Assets)',
        srcEn: 'Production Assets (OpEx + Batches)',
        whenAr: 'عند بناء مصنع',
        whenEn: 'When built',
        rangeAr: 'OpEx يومي + تكلفة خامات عند كل دورة',
        rangeEn: 'Daily OpEx + batch input cost each cycle',
        tipAr: 'استخدم Mothball (-75% OpEx) واشترِ Precursors (-25% خامات).',
        tipEn: 'Use Mothball (-75% OpEx) & Precursors (-25% chemical inputs).',
      },
      {
        srcAr: 'المخازن السرية وبورصة الجملة',
        srcEn: 'Stash Houses & Wholesale Lots',
        whenAr: 'عند فتح مخزن/عرض',
        whenEn: 'When active',
        rangeAr: 'حراسة المخزن -$160/-$380/-$820/يوم • الجملة -($20 + 0.5%/يوم)',
        rangeEn: 'Stash -$160/-$380/-$820/d • Wholesale -($20 + 0.5%/d)',
        tipAr: 'فعّل Auto-Drip واسحب العروض غير المبيعة.',
        tipEn: 'Run Auto-Drip and cancel stale unsold wholesale lots.',
      },
      {
        srcAr: 'الاختفاء بالمخبأ (Go Dark) وفائدة الدين',
        srcEn: 'Safe House Go Dark & Debt Interest',
        whenAr: 'أثناء الاختفاء / وجود دين',
        whenEn: 'While hiding / in debt',
        rangeAr: 'الاختفاء -$600/يوم • الفائدة تُضاف يوميًا فوق الـ Debt',
        rangeEn: 'Go Dark -$600/d • Interest compounds onto Debt daily',
        tipAr: 'سدد الدين مبكرًا وراقب التقرير اليومي ورادار النزيف داخل Ledger v2.',
        tipEn: 'Clear debt early & audit Daily Dossier + Burn Rate Radar in Ledger v2.',
      },
    ];
    return (
      <TableCard
        title={isAr ? 'خريطة المصاريف اليومية التلقائية (كل الجهات التي تخصم)' : 'Complete Daily Operating Expense Breakdown'}
      >
        <table className="w-full text-[11px] text-start border-collapse">
          <thead className="bg-zinc-950/70 text-zinc-400">
            <tr>
              <th className="p-2 text-start">{isAr ? 'البند / الجهة' : 'Expense Source'}</th>
              <th className="p-2 text-start">{isAr ? 'يبدأ من' : 'Starts'}</th>
              <th className="p-2 text-start">{isAr ? 'القيمة اليومية' : 'Daily Cost'}</th>
              <th className="p-2 text-start">{isAr ? 'نصيحة كمش المصروف' : 'Optimization Tip'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
            {expRows.map((r, idx) => (
              <tr key={idx} className="hover:bg-zinc-800/30">
                <td className="p-2 font-bold text-amber-300">{isAr ? r.srcAr : r.srcEn}</td>
                <td className="p-2 font-mono text-zinc-400">{isAr ? r.whenAr : r.whenEn}</td>
                <td className="p-2 font-mono text-rose-300">{isAr ? r.rangeAr : r.rangeEn}</td>
                <td className="p-2 text-emerald-300">{isAr ? r.tipAr : r.tipEn}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
    );
  }

  if (id === 'stash_and_cartel') {
    const policies: CartelPricingPolicy[] = ['undercut', 'balanced', 'squeeze'];
    return (
      <div className="space-y-3">
        <TableCard
          title={
            isAr
              ? 'مستويات المخازن السرية (Stash Houses Lv.1–3 — مباشر من المحرك)'
              : 'City Stash House Tiers (Lv.1–3 — Live Engine Data)'
          }
        >
          <table className="w-full text-[11px] text-start border-collapse">
            <thead className="bg-zinc-950/70 text-zinc-400">
              <tr>
                <th className="p-2 text-start">{isAr ? 'المستوى' : 'Level'}</th>
                <th className="p-2 text-start">{isAr ? 'السعة' : 'Capacity'}</th>
                <th className="p-2 text-start">{isAr ? 'تكلفة محلي' : 'Local Cost'}</th>
                <th className="p-2 text-start">{isAr ? 'تكلفة دولي' : 'Intl Cost'}</th>
                <th className="p-2 text-start">{isAr ? 'حراسة يومية' : 'Daily Upkeep'}</th>
                <th className="p-2 text-start">{isAr ? 'قيمة التصفية والثروة' : 'Equity / Close Refund'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
              {STASH_HOUSE_TIERS.map((t) => (
                <tr key={t.level} className="hover:bg-zinc-800/30">
                  <td className="p-2 font-mono font-bold text-amber-300">Lv.{t.level}</td>
                  <td className="p-2 font-mono font-bold text-emerald-300">{t.capacity}w</td>
                  <td className="p-2 font-mono">${t.localCost.toLocaleString()}</td>
                  <td className="p-2 font-mono">${t.intlCost.toLocaleString()}</td>
                  <td className="p-2 font-mono text-rose-300">-${t.upkeep.toLocaleString()}/d</td>
                  <td className="p-2 text-zinc-300">
                    {isAr ? '55% في الثروة وعند الإغلاق فارغًا' : '55% in Net Worth & empty closure'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>

        <TableCard
          title={
            isAr
              ? 'سياسات تسعير الكارتل (عند العطش ≥ 40) وبورصة الجملة'
              : 'Cartel Pricing Policies (Thirst ≥ 40) & Wholesale Tiers'
          }
        >
          <table className="w-full text-[11px] text-start border-collapse">
            <thead className="bg-zinc-950/70 text-zinc-400">
              <tr>
                <th className="p-2 text-start">{isAr ? 'السياسة' : 'Policy'}</th>
                <th className="p-2 text-start">{isAr ? 'معامل السعر' : 'Price Mult'}</th>
                <th className="p-2 text-start">{isAr ? 'حصة التقطير' : 'Auto-Drip Share'}</th>
                <th className="p-2 text-start">{isAr ? 'جذب مغناطيس المهربين' : 'Magnet Mult (Solo)'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
              {policies.map((pId) => {
                const cfg = CARTEL_POLICY_CONFIG[pId];
                return (
                  <tr key={pId} className="hover:bg-zinc-800/30">
                    <td className="p-2 font-bold text-sky-300">
                      {isAr ? cfg.nameAr : cfg.nameEn}
                    </td>
                    <td className="p-2 font-mono font-bold">{cfg.priceMult.toFixed(2)}×</td>
                    <td className="p-2 font-mono text-emerald-300">
                      {Math.round(cfg.dripDemandShare * 100)}%
                    </td>
                    <td className="p-2 font-mono text-amber-300">{cfg.magnetMult.toFixed(2)}×</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="px-3 py-2 bg-zinc-950/60 border-t border-zinc-800 text-[11px] text-zinc-400">
            {isAr
              ? `شرائح بورصة الجملة: Undercut (${WHOLESALE_TIER_MULT.undercut}×) • Market (${WHOLESALE_TIER_MULT.market}×) • Premium (${WHOLESALE_TIER_MULT.premium}×) — رسوم يومية $20 + 0.5%، ويُعاد العرض المنتهي للمخزن السري بالمدينة أو يُصفّى الفائض تلقائيًا بـ 65%.`
              : `Wholesale Tiers: Undercut (${WHOLESALE_TIER_MULT.undercut}×) • Market (${WHOLESALE_TIER_MULT.market}×) • Premium (${WHOLESALE_TIER_MULT.premium}×) — $20 + 0.5%/d carry fee; expired lots return to that city's Stash House or auto-liquidate overflow at 65%.`}
          </div>
        </TableCard>
      </div>
    );
  }

  if (id === 'global_map_events') {
    const eventRows = [
      {
        nameAr: 'موسم مهرجانات (Festival Surge)',
        nameEn: 'Festival Surge',
        effectAr: '+45% سعر وطلب على سلع المدينة المميزة',
        effectEn: '+45% price & demand on signature commodities',
        tipAr: 'أفضل نافذة لتصريف البضاعة الفاخرة والنقية قبل يوم انتهاء الحدث.',
        tipEn: 'Prime window to unload pure luxury cargo before expiry day.',
        cls: 'text-emerald-300',
      },
      {
        nameAr: 'إضراب موظفي الجمارك (Customs Strike)',
        nameEn: 'Customs Strike',
        effectAr: '-45% خطر التفتيش الجمركي و-30% تكلفة الرشوة',
        effectEn: '-45% customs interception risk & -30% border bribe cost',
        tipAr: 'مثالي لعبور الشحنات الثقيلة والمطارات المشددة (سخيبول / هونج كونج).',
        tipEn: 'Ideal for heavy bulk runs through strict hubs (Schiphol / Hong Kong).',
        cls: 'text-sky-300',
      },
      {
        nameAr: 'فائض شحنات ضخم (Supply Glut)',
        nameEn: 'Supply Glut',
        effectAr: '-28% سعر شراء و+70% مخزون على سلع المنبع',
        effectEn: '-28% buy price & +70% stock on origin goods',
        tipAr: 'اشترِ بأقصى سعة شحن وخزّن في المخازن السرية أو حوّل لأسواق فاخرة.',
        tipEn: 'Load up at peak discount to stash or flip in luxury markets.',
        cls: 'text-amber-300',
      },
      {
        nameAr: 'حملة أمنية مشددة (Joint DEA Sweep)',
        nameEn: 'Joint DEA Sweep',
        effectAr: '+25% خطر الجمارك و+30% شراسة الشرطة (حرارة أعلى)',
        effectEn: '+25% customs risk & +30% police Heat pressure',
        tipAr: 'تجنّب الشحنات عالية الحرارة فيها أو استخدم رشوة جمارك/مسار بديل.',
        tipEn: 'Avoid high-heat deals there or rotate to a calmer corridor.',
        cls: 'text-rose-300',
      },
      {
        nameAr: 'نافذة تمويل ظل (Shadow Finance Window)',
        nameEn: 'Shadow Finance Window',
        effectAr: '-2% رسوم إيداع أوفشور إضافية و+30% سقف غسيل يومي',
        effectEn: '-2% extra Offshore wire fee & +30% safe launder cap',
        tipAr: 'يتراكم مع ميزات زيورخ وكايمان ودبي لتوفير عشرات الآلاف على التحويلات.',
        tipEn: 'Stacks with Zurich, Cayman & Dubai traits to slash wire fees.',
        cls: 'text-teal-300',
      },
    ];
    return (
      <TableCard
        title={
          isAr
            ? 'دليل الأحداث العالمية الديناميكية (2–3 أحداث نشطة على الخريطة)'
            : 'Dynamic Global Map Events Guide (2–3 Active Worldwide)'
        }
      >
        <table className="w-full text-[11px] text-start border-collapse">
          <thead className="bg-zinc-950/70 text-zinc-400">
            <tr>
              <th className="p-2 text-start">{isAr ? 'الحدث العالمي' : 'Global Event'}</th>
              <th className="p-2 text-start">{isAr ? 'التأثير الميكانيكي' : 'Exact Mechanical Effect'}</th>
              <th className="p-2 text-start">{isAr ? 'الاستغلال الاحترافي' : 'Strategic Play'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
            {eventRows.map((r, idx) => (
              <tr key={idx} className="hover:bg-zinc-800/30">
                <td className={`p-2 font-bold ${r.cls}`}>{isAr ? r.nameAr : r.nameEn}</td>
                <td className="p-2 font-mono text-zinc-200">{isAr ? r.effectAr : r.effectEn}</td>
                <td className="p-2 text-zinc-400">{isAr ? r.tipAr : r.tipEn}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableCard>
    );
  }

  if (id === 'wanted_escalation') {
    const starRows = [
      { star: '0★', range: `0 – ${WANTED_STAR_THRESHOLDS[1] - 1}`, gap: `+${WANTED_STAR_THRESHOLDS[1]}`, sens: '1.00×', noteAr: 'شبح نظيف — لا ملاحقة مؤسسية', noteEn: 'Clean Ghost — No institutional pursuit', cls: 'text-emerald-300' },
      { star: '1★', range: `${WANTED_STAR_THRESHOLDS[1]} – ${WANTED_STAR_THRESHOLDS[2] - 1}`, gap: `+${WANTED_STAR_THRESHOLDS[2] - WANTED_STAR_THRESHOLDS[1]}`, sens: '1.12×', noteAr: `الشرطة المحلية (سقف الشبح غير المُعرّف: ${UNIDENTIFIED_WP_CAP} WP)`, noteEn: `Local Precinct (Unidentified Ghost cap: ${UNIDENTIFIED_WP_CAP} WP)`, cls: 'text-amber-300' },
      { star: '2★', range: `${WANTED_STAR_THRESHOLDS[2]} – ${WANTED_STAR_THRESHOLDS[3] - 1}`, gap: `+${WANTED_STAR_THRESHOLDS[3] - WANTED_STAR_THRESHOLDS[2]}`, sens: '1.24×', noteAr: 'الجمارك وDEA (+5% تدقيق حدودي)', noteEn: 'Customs & DEA (+5% border scrutiny)', cls: 'text-amber-400' },
      { star: '3★', range: `${WANTED_STAR_THRESHOLDS[3]} – ${WANTED_STAR_THRESHOLDS[4] - 1}`, gap: `+${WANTED_STAR_THRESHOLDS[4] - WANTED_STAR_THRESHOLDS[3]}`, sens: '1.36×', noteAr: 'FBI إقليمي + تفعيل حظر الطيران (No-Fly)', noteEn: 'FBI Regional + Airport No-Fly Watchlist', cls: 'text-orange-400' },
      { star: '4★', range: `${WANTED_STAR_THRESHOLDS[4]} – ${WANTED_STAR_THRESHOLDS[5] - 1}`, gap: `+${WANTED_STAR_THRESHOLDS[5] - WANTED_STAR_THRESHOLDS[4]}`, sens: '1.48×', noteAr: 'فرقة FBI الفيدرالية (+15% جمارك)', noteEn: 'Federal Task Force (+15% customs)', cls: 'text-rose-400' },
      { star: '5★', range: `${WANTED_STAR_THRESHOLDS[5]} – ${WANTED_MAX_POINTS}`, gap: 'MAX', sens: '1.60×', noteAr: 'الإنتربول (نشرة حمراء • +20% جمارك)', noteEn: 'Interpol Red Notice (+20% customs)', cls: 'text-rose-300 font-black' },
    ];
    return (
      <div className="space-y-3">
        <TableCard
          title={
            isAr
              ? 'المنحنى التصاعدي للمطلوبية المؤسسية (0 – 2,500 WP)'
              : 'Escalating Institutional Wanted Curve (0 – 2,500 WP)'
          }
        >
          <table className="w-full text-[11px] text-start border-collapse">
            <thead className="bg-zinc-950/70 text-zinc-400">
              <tr>
                <th className="p-2 text-start">{isAr ? 'النجوم' : 'Stars'}</th>
                <th className="p-2 text-start">{isAr ? 'النطاق (WP)' : 'WP Range'}</th>
                <th className="p-2 text-start">{isAr ? 'الفجوة التالية' : 'Next Gap'}</th>
                <th className="p-2 text-start">{isAr ? 'حساسية Heat' : 'Heat Mult'}</th>
                <th className="p-2 text-start">{isAr ? 'الجهة والأثر' : 'Agency & Impact'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-zinc-200 font-mono">
              {starRows.map((r) => (
                <tr key={r.star} className="hover:bg-zinc-800/30">
                  <td className={`p-2 font-bold ${r.cls}`}>{r.star}</td>
                  <td className="p-2">{r.range}</td>
                  <td className="p-2 text-sky-300">{r.gap}</td>
                  <td className="p-2 text-amber-300">{r.sens}</td>
                  <td className="p-2 font-sans text-zinc-300">{isAr ? r.noteAr : r.noteEn}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>

        <TableCard
          title={
            isAr
              ? 'الجهات القانونية الأربع وأدوات النفوذ الثلاث (Law Perks)'
              : 'The 4 Law Agencies & 3 Counter-Intelligence Perks'
          }
        >
          <table className="w-full text-[11px] text-start border-collapse">
            <thead className="bg-zinc-950/70 text-zinc-400">
              <tr>
                <th className="p-2 text-start">{isAr ? 'الجهة / الأداة' : 'Agency / Perk'}</th>
                <th className="p-2 text-start">{isAr ? 'التكلفة' : 'Cost'}</th>
                <th className="p-2 text-start">{isAr ? 'التفاصيل والأثر' : 'Details & Mechanics'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
              {LAW_AGENCIES.map((ag) => (
                <tr key={ag.id} className="hover:bg-zinc-800/30">
                  <td className="p-2 font-bold text-amber-300">{isAr ? ag.nameAr : ag.nameEn}</td>
                  <td className="p-2 font-mono text-sky-300">${ag.gatherCost.toLocaleString()}</td>
                  <td className="p-2 text-zinc-300">
                    {isAr ? ag.jurisdictionAr : ag.jurisdictionEn} •{' '}
                    <span className="font-mono text-emerald-300">-{ag.threatWpCut} WP</span>
                  </td>
                </tr>
              ))}
              {(Object.keys(LAW_PERKS) as LawPerkId[]).map((pid) => {
                const pk = LAW_PERKS[pid];
                return (
                  <tr key={pid} className="hover:bg-zinc-800/30 bg-zinc-950/35">
                    <td className="p-2 font-bold text-emerald-300">{isAr ? pk.nameAr : pk.nameEn}</td>
                    <td className="p-2 font-mono text-amber-300">${pk.cost.toLocaleString()}</td>
                    <td className="p-2 text-zinc-300">{isAr ? pk.descAr : pk.descEn}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableCard>
      </div>
    );
  }

  if (id === 'underworld_5x5') {
    return (
      <TableCard
        title={
          isAr
            ? 'سلم سمعة المافيا المتماثل 5 × 5 (−1,500 إلى +1,500 UP)'
            : 'Symmetric 5×5 Underworld Standing Ladder (−1,500 to +1,500 UP)'
        }
      >
        <table className="w-full text-[11px] text-start border-collapse">
          <thead className="bg-zinc-950/70 text-zinc-400">
            <tr>
              <th className="p-2 text-start">{isAr ? 'العتبة' : 'Threshold'}</th>
              <th className="p-2 text-start text-rose-300">{isAr ? 'مسار الرهبة (Infamy)' : 'Path of Infamy'}</th>
              <th className="p-2 text-start">{isAr ? 'مزايا الرهبة' : 'Infamy Modifiers'}</th>
              <th className="p-2 text-start text-emerald-300">{isAr ? 'مسار الشرف (Honor)' : 'Path of Honor'}</th>
              <th className="p-2 text-start">{isAr ? 'مزايا الشرف' : 'Honor Modifiers'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-zinc-200">
            {UNDERWORLD_LADDER_INFAMY.map((inf, idx) => {
              const hon = UNDERWORLD_LADDER_HONOR[idx];
              return (
                <tr key={inf.tier} className="hover:bg-zinc-800/30">
                  <td className="p-2 font-mono font-bold text-amber-300">
                    ±{inf.threshold.toLocaleString()} UP
                  </td>
                  <td className="p-2 font-bold text-rose-300">
                    {isAr ? inf.nameAr : inf.nameEn}
                  </td>
                  <td className="p-2 font-mono text-[10px] text-zinc-300">
                    +{Math.round(inf.threatBonus * 100)}% Threat • -{Math.round(inf.combatHireDiscount * 100)}% Hire • +{Math.round(inf.brokerTaxDelta * 100)}% Broker
                  </td>
                  <td className="p-2 font-bold text-emerald-300">
                    {isAr ? hon.nameAr : hon.nameEn}
                  </td>
                  <td className="p-2 font-mono text-[10px] text-zinc-300">
                    {Math.round(hon.brokerTaxDelta * 100)}% Broker • {hon.councilWeightMult.toFixed(2)}× Council{hon.vipContractsUnlocked ? ' • VIP Bulk' : ''}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableCard>
    );
  }

  return null;
};

export const CodexModal: React.FC<Props> = ({ open, lang, onClose }) => {
  const [pageIdx, setPageIdx] = useState(0);
  const [search, setSearch] = useState('');
  const { setTargetRef, dragHandleProps, dragStyle, isDragging, hasMoved } = useDraggable({ enabled: open, resetKey: open });
  const [mobileChaptersOpen, setMobileChaptersOpen] = useState(false);
  const contentRef = useRef<HTMLDivElement | null>(null);

  const isAr = lang === 'ar';
  const query = search.trim().toLowerCase();

  const filteredPages = useMemo(
    () => CODEX_PAGES.filter((p) => pageMatchesQuery(p, query)),
    [query]
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (contentRef.current) {
      contentRef.current.scrollTop = 0;
    }
  }, [pageIdx]);

  if (!open) return null;

  const activePage =
    query && !filteredPages.some((p) => p.pageNumber === CODEX_PAGES[pageIdx]?.pageNumber)
      ? filteredPages[0] ?? null
      : CODEX_PAGES[pageIdx];

  const activeMasterIdx = activePage
    ? CODEX_PAGES.findIndex((p) => p.id === activePage.id)
    : -1;
  const navPages = query ? filteredPages : CODEX_PAGES;
  const activeNavIdx = activePage
    ? navPages.findIndex((p) => p.id === activePage.id)
    : -1;
  const goToNavIdx = (targetNavIdx: number) => {
    const targetPage = navPages[targetNavIdx];
    if (!targetPage) return;
    const masterIdx = CODEX_PAGES.findIndex((p) => p.id === targetPage.id);
    if (masterIdx >= 0) setPageIdx(masterIdx);
  };

  return (
    <OverlayPortal>
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[70] bg-black/90 sm:backdrop-blur-sm flex items-center justify-center p-0 md:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={setTargetRef} style={dragStyle} className={`${isDragging || hasMoved ? "" : "bl-slide-up"} bg-zinc-950 md:border border-white/[0.1] rounded-none md:rounded-2xl max-w-6xl w-full h-[100dvh] md:h-[90vh] flex flex-col overflow-hidden shadow-[0_24px_80px_rgba(0,0,0,0.85)] pt-safe pb-safe`}>
        {/* Header */}
        <div {...dragHandleProps} title="Drag header to move (double-click to recenter)" className="flex flex-wrap items-center justify-between gap-2.5 md:gap-3 px-3.5 md:px-5 py-3 md:py-3.5 border-b border-zinc-800 bg-zinc-900/90 shrink-0 md:cursor-grab md:active:cursor-grabbing md:select-none">
          <div className="flex items-center gap-2.5">
            <GripHorizontal className="hidden md:block w-4 h-4 text-zinc-500 shrink-0" aria-hidden="true" />
            <div className="p-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30">
              <BookOpen className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <div className="text-sm md:text-base font-black text-emerald-400 leading-tight">
                {isAr ? 'موسوعة Black Ledger الشاملة' : 'The Black Ledger Codex'}
              </div>
              <div className="text-[11px] text-zinc-400">
                {isAr
                  ? `${CODEX_PAGES.length} فصلاً • معادلات المحرك وجداول البيانات الحية`
                  : `${CODEX_PAGES.length} Chapters • Exact Engine Formulas & Live Reference Tables`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                aria-label={isAr ? 'بحث في الموسوعة' : 'Search codex'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  isAr ? 'ابحث في الموسوعة (FBI، نقاء، جمارك...)' : 'Search codex (FBI, purity, customs...)'
                }
                className="w-full min-h-[40px] md:min-h-0 ps-8 pe-8 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-base md:text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
              />
              {search && (
                <button
                  type="button"
                  aria-label={isAr ? 'مسح البحث' : 'Clear search'}
                  onClick={() => setSearch('')}
                  className="absolute top-1/2 -translate-y-1/2 end-2 text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              onClick={onClose}
              aria-label="Close"
              className="w-9 h-9 md:w-auto md:h-auto flex items-center justify-center p-1.5 rounded-lg bg-zinc-800/80 md:bg-transparent hover:bg-zinc-800 text-zinc-300 md:text-zinc-400 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
          {/* Phone Compact Chapter Toggle Bar (< md) */}
          <div className="md:hidden px-3 py-2 border-b border-zinc-800 bg-zinc-900/70 flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileChaptersOpen((v) => !v)}
              className="flex-1 min-w-0 min-h-[38px] flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-xs font-bold text-emerald-300 cursor-pointer"
            >
              <span className="truncate">
                {activePage
                  ? `${String(activePage.pageNumber).padStart(2, '0')}. ${isAr ? activePage.titleAr : activePage.titleEn}`
                  : isAr
                  ? 'اختر فصلاً'
                  : 'Select Chapter'}
              </span>
              <span className="text-[10px] text-zinc-400 shrink-0">
                {mobileChaptersOpen ? (isAr ? 'إخفاء ▲' : 'Hide ▲') : (isAr ? 'الفصول ▼' : 'Chapters ▼')}
              </span>
            </button>
          </div>

          {/* Sidebar Chapters (Always visible on Desktop md+, Toggleable on Phone) */}
          <div
            className={`${
              mobileChaptersOpen || Boolean(query) ? 'block' : 'hidden'
            } md:block md:w-72 border-b md:border-b-0 md:border-e border-zinc-800 bg-zinc-900/40 p-2.5 overflow-y-auto overscroll-contain space-y-1 max-h-56 md:max-h-none shrink-0`}
          >
            {query && (
              <div className="px-2.5 py-1 text-[11px] font-mono text-emerald-400">
                {isAr
                  ? `نتائج البحث: ${filteredPages.length} / ${CODEX_PAGES.length}`
                  : `Matches: ${filteredPages.length} / ${CODEX_PAGES.length}`}
              </div>
            )}

            {filteredPages.map((p) => {
              const masterIdx = CODEX_PAGES.findIndex((item) => item.id === p.id);
              const isSelected = activePage?.id === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => {
                    setPageIdx(masterIdx);
                    setMobileChaptersOpen(false);
                  }}
                  className={`w-full text-start px-3 py-2 rounded-lg text-xs transition cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 font-semibold'
                      : 'text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200 border border-transparent'
                  }`}
                >
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-[10px] opacity-60 shrink-0">
                      {String(p.pageNumber).padStart(2, '0')}.
                    </span>
                    <span className="leading-snug">{isAr ? p.titleAr : p.titleEn}</span>
                  </div>
                  <div className="text-[10px] text-zinc-500 mt-0.5 ps-5">
                    {isAr ? p.categoryAr : p.categoryEn}
                  </div>
                </button>
              );
            })}

            {filteredPages.length === 0 && (
              <div className="p-4 text-center text-xs text-zinc-500">
                {isAr ? 'لا توجد نتائج مطابقة لبحثك.' : 'No matching chapters found.'}
              </div>
            )}
          </div>

          {/* Active Page Content */}
          <div ref={contentRef} className="flex-1 min-h-0 p-3.5 sm:p-5 md:p-6 overflow-y-auto overscroll-contain space-y-4 md:space-y-5">
            {!activePage ? (
              <div className="h-full flex items-center justify-center text-sm text-zinc-500">
                {isAr ? 'جرّب كلمة بحث أخرى.' : 'Try a different search term.'}
              </div>
            ) : (
              <>
                <div className="border-b border-zinc-800/80 pb-4">
                  <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
                    <span>
                      {isAr
                        ? `فصل ${activePage.pageNumber} من ${CODEX_PAGES.length}`
                        : `Chapter ${activePage.pageNumber} of ${CODEX_PAGES.length}`}
                    </span>
                    <span className="text-zinc-600">•</span>
                    <span className="text-zinc-400">
                      {isAr ? activePage.categoryAr : activePage.categoryEn}
                    </span>
                  </div>
                  <h2 className="text-xl md:text-2xl font-black text-zinc-100 mt-1">
                    {isAr ? activePage.titleAr : activePage.titleEn}
                  </h2>
                  <p className="text-xs md:text-sm text-zinc-400 mt-1">
                    {isAr ? activePage.subtitleAr : activePage.subtitleEn}
                  </p>
                </div>

                {/* Narrative Sections */}
                <div className="space-y-4">
                  {activePage.sections.map((sec, i) => {
                    const bullets = isAr ? sec.bulletsAr : sec.bulletsEn;
                    return (
                      <div
                        key={i}
                        className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-4 md:p-5 space-y-2"
                      >
                        <h3 className="text-sm md:text-base font-bold text-amber-300">
                          {isAr ? sec.headingAr : sec.headingEn}
                        </h3>
                        <p className="text-xs md:text-[13px] text-zinc-300 leading-relaxed">
                          {isAr ? sec.bodyAr : sec.bodyEn}
                        </p>

                        {bullets && bullets.length > 0 && (
                          <ul className="space-y-1.5 pt-1 text-xs md:text-[13px] text-zinc-300 leading-relaxed list-disc ps-5 marker:text-emerald-400">
                            {bullets.map((b, bi) => (
                              <li key={bi}>{b}</li>
                            ))}
                          </ul>
                        )}

                        {sec.callout && (
                          <CalloutBox
                            kind={sec.callout.kind}
                            title={isAr ? sec.callout.titleAr : sec.callout.titleEn}
                            text={isAr ? sec.callout.textAr : sec.callout.textEn}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Live Data Tables */}
                {activePage.liveTables && activePage.liveTables.length > 0 && (
                  <div className="space-y-4 pt-1">
                    {activePage.liveTables.map((tid) => (
                      <LiveCodexTable key={tid} id={tid} isAr={isAr} />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Footer Pagination */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-zinc-800 bg-zinc-900/90 text-xs">
          <button
            type="button"
            disabled={activeNavIdx <= 0}
            onClick={() => goToNavIdx(activeNavIdx - 1)}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-zinc-200 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4 rtl:rotate-0 ltr:rotate-180" />
            {isAr ? 'الفصل السابق' : 'Previous'}
          </button>

          <span className="font-mono text-zinc-400">
            {query
              ? `${activeNavIdx >= 0 ? activeNavIdx + 1 : 0} / ${navPages.length}`
              : `${activeMasterIdx >= 0 ? activeMasterIdx + 1 : 0} / ${CODEX_PAGES.length}`}
          </span>

          <button
            type="button"
            disabled={activeNavIdx < 0 || activeNavIdx >= navPages.length - 1}
            onClick={() => goToNavIdx(activeNavIdx + 1)}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white font-semibold cursor-pointer"
          >
            {isAr ? 'الفصل التالي' : 'Next'}
            <ChevronLeft className="w-4 h-4 rtl:rotate-0 ltr:rotate-180" />
          </button>
        </div>
      </div>
    </div>
    </OverlayPortal>
  );
};