import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Boxes,
  Crosshair,
  EyeOff,
  HeartHandshake,
  Lock,
  Package,
  Shield,
  ShieldAlert,
  Swords,
  Users,
  Wrench,
} from 'lucide-react';
import {
  AMMO_DEPOT_UPGRADES,
  ARMORY_UPGRADES,
  CARGO_UPGRADES,
  COMBAT_RANKS,
  COMBAT_RANK_MAP,
  ENFORCER_TIERS,
  GANG_PRICES,
  LIQUIDATION_REFUND_RATE,
  RUNNER_RANKS,
  RUNNER_TIERS,
  WEAPON_CATALOG,
  WEAPON_MAP,
  getAmmoSellValue,
  getGangDailyWages,
  getMaxEnforcers,
  getMaxRunners,
  getTotalArsenalAmmo,
  getTotalArsenalWeapons,
  normalizeGangState,
} from '../data/upgrades';
import { GameState, Lang } from '../engine/types';
import { GangActionType, getAmmoDepotDowngradeStatus, getArmoryDowngradeStatus } from '../engine/turnProcessor';
import { computeCombatDeployment, getEscapeChance } from '../engine/combat';
import { getCargoCapacity, getCargoUsed, getNetWorth } from '../engine/market';
import { getAvailableEnforcers } from '../engine/assets';
import { isLayingLow } from '../engine/heatOps';
import {
  getEffectiveAmmoRestockCost,
  getEffectiveWeaponBuyCost,
  getEffectiveWeaponMaintainCost,
  getEffectiveWeaponSellValue,
} from '../engine/worldEvents';
import { CITY_MAP } from '../data/cities';
import { getEffectiveGangBonusCost } from '../engine/reputation';
import { getPlayerUnderworldAlignment } from '../engine/underworld';
import { estimateConvoyEscortFp } from '../engine/bulkMarket';

interface Props {
  state: GameState;
  lang: Lang;
  myActorId?: string;
  onAction: (action: GangActionType) => void;
  navIntent?: { seq: number; subView?: string; focusEntityId?: string };
}

type GangSubTab = 'crew' | 'arsenal' | 'specialists';

export const GangTab: React.FC<Props> = React.memo(({
  state,
  lang,
  myActorId = 'player',
  onAction,
  navIntent,
}) => {
  const isAr = lang === 'ar';
  const [subTab, setSubTab] = useState<GangSubTab>('crew');
  const [confirmKey, setConfirmKey] = useState<string | null>(null);

  useEffect(() => {
    if (!navIntent?.subView) return;
    const valid: GangSubTab[] = ['crew', 'arsenal', 'specialists'];
    if (valid.includes(navIntent.subView as GangSubTab)) {
      const target = navIntent.subView as GangSubTab;
      const t = window.setTimeout(() => setSubTab(target), 0);
      return () => window.clearTimeout(t);
    }
  }, [navIntent]);

  useEffect(() => {
    if (!confirmKey) return;
    const t = setTimeout(() => setConfirmKey(null), 4000);
    return () => clearTimeout(t);
  }, [confirmKey]);

  const triggerConfirm = (key: string, action: GangActionType) => {
    if (confirmKey === key) {
      setConfirmKey(null);
      onAction(action);
    } else {
      setConfirmKey(key);
    }
  };

  const norm = normalizeGangState(state.gang);
  const netWorth = getNetWorth(state, myActorId);
  const totalFunds = state.dirtyCash + state.cleanCash + state.bank.checking;
  const deployment = computeCombatDeployment(state);
  const escapeOdds = getEscapeChance(state, true);
  const heavyTransit = CARGO_UPGRADES[state.cargoLevel]?.allowsHeavyWeaponTransit;

  const maxRunners = getMaxRunners(state.cargoLevel);
  const maxEnforcers = getMaxEnforcers(state.frontLevel);

  const currentRunnerTier = RUNNER_TIERS[norm.runnerTier - 1];
  const nextRunnerTier = RUNNER_TIERS[norm.runnerTier];
  const currentEnforcerTier = ENFORCER_TIERS[norm.enforcerTier - 1];
  const nextEnforcerTier = ENFORCER_TIERS[norm.enforcerTier];

  const armory = ARMORY_UPGRADES[norm.armoryLevel];
  const nextArmory = ARMORY_UPGRADES[norm.armoryLevel + 1];
  const ammoDepot = AMMO_DEPOT_UPGRADES[norm.ammoDepotLevel];
  const nextAmmoDepot = AMMO_DEPOT_UPGRADES[norm.ammoDepotLevel + 1];

  const usedWeapons = getTotalArsenalWeapons(norm.arsenal);
  const usedAmmo = getTotalArsenalAmmo(norm.arsenal);
  const freeAmmoSpace = Math.max(0, ammoDepot.ammoCapacity - usedAmmo);

  const dailyPayroll = getGangDailyWages(norm);
  const bonusCost = getEffectiveGangBonusCost(norm, netWorth, state, myActorId);
  const freeEnforcers = getAvailableEnforcers(state);
  const uwAlign = getPlayerUnderworldAlignment(state);
  const convoyEscortFp = estimateConvoyEscortFp(state);
  const usedCargo = getCargoUsed(state.inventory);
  const armoryDown = getArmoryDowngradeStatus(state);
  const depotDown = getAmmoDepotDowngradeStatus(state);
  const layingLow = isLayingLow(state);
  const isCrisis =
    state.gameOver ||
    Boolean(state.activeRaid) ||
    Boolean(state.activeTrial) ||
    Boolean(state.council?.electionPending);
  const isMaxLoyalty = norm.loyalty >= 100;

  // Bulk repair & restock cost previews
  const totalMaintainAllCost = WEAPON_CATALOG.reduce((sum, w) => {
    const st = norm.arsenal[w.id];
    return sum + getEffectiveWeaponMaintainCost(w.id, st, norm.armoryLevel, state.cityId);
  }, 0);

  let estRestockAllCost = 0;
  let estRestockAllRounds = 0;
  {
    let remSpace = freeAmmoSpace;
    const desc = [...WEAPON_CATALOG].sort((a, b) => b.firepower - a.firepower);
    for (const w of desc) {
      const st = norm.arsenal[w.id];
      if (!st || st.qty <= 0 || remSpace <= 0) continue;
      const needed = Math.max(0, st.qty * w.ammoPerFight * 3 - st.ammo);
      const add = Math.min(needed, remSpace);
      if (add <= 0) continue;
      const unitPrice = getEffectiveAmmoRestockCost(w.id, norm.ammoDepotLevel, state.cityId, state.cargoLevel) / w.ammoPackSize;
      estRestockAllCost += Math.round(add * unitPrice);
      estRestockAllRounds += add;
      remSpace -= add;
    }
  }

  return (
    <div className="space-y-4 text-xs">
      {layingLow && (
        <div className="flex items-center gap-2 bg-sky-950/45 border border-sky-500/50 text-sky-200 px-3 py-2.5 rounded-xl text-xs">
          <EyeOff className="w-4 h-4 text-sky-300 shrink-0" />
          <span>
            {isAr
              ? `أنت مختبئ في المخبأ السري (متبقي ${state.heatOps?.layingLowDaysLeft} يوم): التجنيد وتجارة السلاح والذخيرة مغلقة مؤقتًا حتى تخرج من الاختفاء.`
              : `Laying Low in Safe House (${state.heatOps?.layingLowDaysLeft}d left): Recruiting and arms/ammo trading are paused until you break cover.`}
          </span>
        </div>
      )}

      {/* ================= LUXURY NOIR SYNDICATE WAR-ROOM HERO ================= */}
      <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-zinc-950 shadow-[0_12px_40px_rgba(0,0,0,0.55)]">
        <div
          className={`pointer-events-none absolute inset-0 ${
            subTab === 'arsenal'
              ? 'bg-[radial-gradient(ellipse_at_top_right,_rgba(225,29,72,0.16),_transparent_58%)]'
              : subTab === 'specialists'
              ? 'bg-[radial-gradient(ellipse_at_top_right,_rgba(14,165,233,0.14),_transparent_58%)]'
              : 'bg-[radial-gradient(ellipse_at_top_right,_rgba(245,158,11,0.12),_transparent_58%)]'
          }`}
        />

        <div className="relative p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 flex items-center justify-center shrink-0">
                <Swords className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-zinc-400">
                  {isAr ? 'غرفة عمليات العصابة والترسانة' : 'SYNDICATE // WAR-ROOM & ARSENAL'}
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-0.5">
                  <h2 className="font-black text-base text-zinc-100">
                    {isAr
                      ? `القوات الميدانية (${norm.enforcers + norm.runners})`
                      : `Syndicate Forces (${norm.enforcers + norm.runners})`}
                  </h2>
                  <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/35 text-sky-300">
                    {isAr ? `قافلة الحاويات: ${convoyEscortFp} FP` : `Convoy Escort: ${convoyEscortFp} FP`}
                  </span>
                  {uwAlign.combatHireDiscount > 0 && (
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/35 text-rose-300">
                      {isAr
                        ? `خصم تجنيد -${Math.round(uwAlign.combatHireDiscount * 100)}%`
                        : `Hire -${Math.round(uwAlign.combatHireDiscount * 100)}%`}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Wealth-Scaled Loyalty Bonus — Disabled cleanly at 100% */}
            <button
              type="button"
              disabled={isCrisis || isMaxLoyalty || totalFunds < bonusCost}
              onClick={() => onAction('pay_bonus')}
              title={
                isMaxLoyalty
                  ? isAr
                    ? 'الولاء عند الحد الأقصى 100% بالفعل'
                    : 'Loyalty is already maxed at 100%'
                  : isAr
                  ? 'تكلفة المكافأة تتناسب مع رواتب العصابة وثروتك'
                  : 'Bonus scales with syndicate payroll and Net Worth'
              }
              className="w-full md:w-auto min-h-[38px] md:min-h-0 flex items-center justify-center gap-1.5 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-35 text-amber-200 border border-amber-500/40 px-3 py-1.5 rounded-xl font-bold cursor-pointer transition"
            >
              <HeartHandshake className="w-3.5 h-3.5" />
              {isMaxLoyalty
                ? isAr
                  ? 'الولاء مكتمل (100%)'
                  : 'Loyalty Maxed (100%)'
                : isAr
                ? `مكافأة ولاء +20% ($${bonusCost.toLocaleString()})`
                : `Loyalty Bonus +20% ($${bonusCost.toLocaleString()})`}
            </button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
            <div className="bg-zinc-900/75 border border-white/[0.06] rounded-xl p-2.5">
              <div className="text-[10px] text-zinc-400">{isAr ? 'القوة النارية' : 'Active Firepower'}</div>
              <div className="text-base font-mono font-black text-rose-400 mt-0.5">
                {deployment.totalFirepower.toLocaleString()}{' '}
                <span className="text-[10px] text-zinc-400">
                  ({currentEnforcerTier.multiplier}x)
                </span>
              </div>
              <div className="text-[10px] text-zinc-500 font-mono">
                {isAr
                  ? `مسلّح: ${deployment.armedFighters}/${deployment.totalFighters}`
                  : `Armed: ${deployment.armedFighters}/${deployment.totalFighters}`}
              </div>
            </div>

            <div className="bg-zinc-900/75 border border-white/[0.06] rounded-xl p-2.5">
              <div className="text-[10px] text-zinc-400">{isAr ? 'السلاح / الذخيرة' : 'Armory / Ammo'}</div>
              <div className="text-sm font-mono font-black text-sky-300 mt-0.5">
                {usedWeapons}/{armory.weaponCapacity}{' '}
                <span className="text-zinc-600">|</span>{' '}
                <span className="text-amber-300">
                  {usedAmmo}/{ammoDepot.ammoCapacity}
                </span>
              </div>
              <div className="text-[10px] text-zinc-500">
                {isAr
                  ? `مخزن L${armory.level + 1} • ذخيرة L${ammoDepot.level + 1}`
                  : `Armory L${armory.level + 1} • Depot L${ammoDepot.level + 1}`}
              </div>
            </div>

            <div className="bg-zinc-900/75 border border-white/[0.06] rounded-xl p-2.5">
              <div className="text-[10px] text-zinc-400">{isAr ? 'ولاء العصابة' : 'Gang Loyalty'}</div>
              <div className="text-base font-mono font-black text-amber-300 mt-0.5">{norm.loyalty}%</div>
              <div className="text-[10px] text-zinc-500 font-mono">
                {isAr ? `$${dailyPayroll.toLocaleString()}/ي` : `$${dailyPayroll.toLocaleString()}/d`}
              </div>
            </div>

            <div className="bg-zinc-900/75 border border-white/[0.06] rounded-xl p-2.5">
              <div className="text-[10px] text-zinc-400">{isAr ? 'هروب (FBI)' : 'FBI Escape'}</div>
              <div className="text-base font-mono font-black text-emerald-400 mt-0.5">{escapeOdds}%</div>
            </div>

            <div className="col-span-2 md:col-span-1 bg-zinc-900/75 border border-white/[0.06] rounded-xl p-2.5">
              <div className="text-[10px] text-zinc-400">{isAr ? 'نقل السلاح دوليًا' : 'Heavy Transit'}</div>
              <div
                className={`text-sm font-black mt-1 ${
                  heavyTransit ? 'text-emerald-400' : 'text-zinc-500'
                }`}
              >
                {heavyTransit ? (isAr ? 'مفعّل (دولي)' : 'UNLOCKED') : isAr ? 'محلي (HQ)' : 'HQ ONLY'}
              </div>
            </div>
          </div>
        </div>

        {/* Segmented 3-Mode War-Room Switcher */}
        <div className="grid grid-cols-3 border-t border-white/[0.07] bg-zinc-900/60">
          <button
            type="button"
            onClick={() => setSubTab('crew')}
            className={`min-h-[42px] flex items-center justify-center gap-1.5 px-2 py-2.5 font-bold cursor-pointer transition text-[11px] border-b-2 ${
              subTab === 'crew'
                ? 'bg-zinc-900 text-emerald-300 border-emerald-400'
                : 'text-zinc-400 border-transparent hover:text-zinc-200 hover:bg-zinc-900/40'
            }`}
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {isAr
                ? `القوات (${norm.enforcers + norm.runners})`
                : `Crew (${norm.enforcers + norm.runners})`}
            </span>
          </button>

          <button
            type="button"
            data-tour="gang-subtab-arsenal"
            onClick={() => setSubTab('arsenal')}
            className={`min-h-[42px] flex items-center justify-center gap-1.5 px-2 py-2.5 font-bold cursor-pointer transition text-[11px] border-b-2 ${
              subTab === 'arsenal'
                ? 'bg-zinc-900 text-rose-300 border-rose-400'
                : 'text-zinc-400 border-transparent hover:text-zinc-200 hover:bg-zinc-900/40'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {isAr ? `الترسانة (${usedWeapons})` : `Arsenal (${usedWeapons})`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('specialists')}
            className={`min-h-[42px] flex items-center justify-center gap-1.5 px-2 py-2.5 font-bold cursor-pointer transition text-[11px] border-b-2 ${
              subTab === 'specialists'
                ? 'bg-zinc-900 text-sky-300 border-sky-400'
                : 'text-zinc-400 border-transparent hover:text-zinc-200 hover:bg-zinc-900/40'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {isAr ? 'المتخصصون والهروب' : 'Specialists'}
            </span>
          </button>
        </div>
      </div>

      {/* === SUB-TAB 1: HIERARCHICAL CREW & DIVISION DOCTRINES === */}
      {subTab === 'crew' && (
        <div className="space-y-4">
          {/* Division Doctrine Tiers */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="bg-rose-950/20 border border-rose-500/30 rounded-xl p-3.5 flex items-center justify-between gap-2">
              <div>
                <div className="font-bold text-rose-300 flex items-center gap-1">
                  <ArrowUpCircle className="w-4 h-4" />
                  {isAr
                    ? `عقيدة الجناح القتالي (Tier ${norm.enforcerTier}/4): ${currentEnforcerTier.nameAr}`
                    : `Paramilitary Doctrine (Tier ${norm.enforcerTier}/4): ${currentEnforcerTier.nameEn}`}
                </div>
                <div className="text-[11px] text-zinc-400 mt-0.5">
                  {nextEnforcerTier
                    ? isAr
                      ? `التالي: ${nextEnforcerTier.nameAr} — ${nextEnforcerTier.descAr}`
                      : `Next: ${nextEnforcerTier.nameEn} — ${nextEnforcerTier.descEn}`
                    : isAr
                    ? 'وصلت لأعلى عقيدة قتالية (2.1x قوة نارية و-45% خسائر)!'
                    : 'Max Paramilitary Doctrine reached (2.1x firepower & -45% losses)!'}
                </div>
              </div>
              <div className="flex flex-col items-end gap-1.5 shrink-0">
                {nextEnforcerTier && (
                  <button
                    type="button"
                    disabled={isCrisis || totalFunds < nextEnforcerTier.cost}
                    onClick={() => onAction('upgrade_enforcer_tier')}
                    className="bg-rose-600 hover:bg-rose-500 disabled:opacity-30 text-white px-3 py-1.5 rounded-lg font-mono font-bold cursor-pointer"
                  >
                    ${nextEnforcerTier.cost.toLocaleString()}
                  </button>
                )}
                {norm.enforcerTier > 1 && (
                  <button
                    type="button"
                    disabled={isCrisis}
                    onClick={() => triggerConfirm('down_enf_tier', 'downgrade_enforcer_tier')}
                    title={isAr ? 'خفض العقيدة يقلص الأجر الإضافي اليومي (-3 ولاء)' : 'Step down doctrine to cut extra daily wages (-3 Loyalty)'}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition disabled:opacity-30 ${
                      confirmKey === 'down_enf_tier'
                        ? 'bg-amber-500 text-zinc-950 border-amber-400'
                        : 'bg-zinc-950 hover:bg-rose-950/50 text-zinc-300 border-zinc-700'
                    }`}
                  >
                    {confirmKey === 'down_enf_tier'
                      ? isAr ? 'تأكيد الخفض؟' : 'Confirm?'
                      : isAr ? `خفض لـ T${norm.enforcerTier - 1}` : `Step Down T${norm.enforcerTier - 1}`}
                  </button>
                )}
              </div>
            </div>

            <div className="bg-sky-950/20 border border-sky-500/30 rounded-xl p-3.5 flex items-center justify-between gap-2">
              <div>
                <div className="font-bold text-sky-300 flex items-center gap-1">
                  <ArrowUpCircle className="w-4 h-4" />
                  {isAr
                    ? `عقيدة شبكة التوزيع (Tier ${norm.runnerTier}/4): ${currentRunnerTier.nameAr}`
                    : `Distribution Doctrine (Tier ${norm.runnerTier}/4): ${currentRunnerTier.nameEn}`}
                </div>
                <div className="text-[11px] text-zinc-400 mt-0.5">
                  {nextRunnerTier
                    ? isAr
                      ? `التالي: ${nextRunnerTier.nameAr} — ${nextRunnerTier.descAr}`
                      : `Next: ${nextRunnerTier.nameEn} — ${nextRunnerTier.descEn}`
                    : isAr
                    ? 'وصلت لأعلى عقيدة توزيع (2.15x سعة و-22% حرارة)!'
                    : 'Max Distribution Doctrine reached (2.15x cargo & -22% Heat)!'}
                </div>
              </div>
              <div className="flex flex-col items-end gap-1.5 shrink-0">
                {nextRunnerTier && (
                  <button
                    type="button"
                    disabled={isCrisis || totalFunds < nextRunnerTier.cost}
                    onClick={() => onAction('upgrade_runner_tier')}
                    className="bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white px-3 py-1.5 rounded-lg font-mono font-bold cursor-pointer"
                  >
                    ${nextRunnerTier.cost.toLocaleString()}
                  </button>
                )}
                {norm.runnerTier > 1 && (() => {
                  const candGang = normalizeGangState({ ...norm, runnerTier: norm.runnerTier - 1 });
                  const canStepDown = !isCrisis && usedCargo <= getCargoCapacity({ ...state, gang: candGang });
                  return (
                    <button
                      type="button"
                      disabled={!canStepDown}
                      title={
                        canStepDown
                          ? (isAr ? 'خفض العقيدة يقلص الأجر الإضافي اليومي (-3 ولاء)' : 'Step down doctrine to cut extra daily wages (-3 Loyalty)')
                          : (isAr ? 'خفّف حمولة الشنطة أولاً قبل خفض العقيدة.' : 'Unload pocket cargo before stepping down capacity.')
                      }
                      onClick={() => triggerConfirm('down_run_tier', 'downgrade_runner_tier')}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition disabled:opacity-30 ${
                        confirmKey === 'down_run_tier'
                          ? 'bg-amber-500 text-zinc-950 border-amber-400'
                          : 'bg-zinc-950 hover:bg-rose-950/50 text-zinc-300 border-zinc-700'
                      }`}
                    >
                      {confirmKey === 'down_run_tier'
                        ? isAr ? 'تأكيد الخفض؟' : 'Confirm?'
                        : isAr ? `خفض لـ T${norm.runnerTier - 1}` : `Step Down T${norm.runnerTier - 1}`}
                    </button>
                  );
                })()}
              </div>
            </div>
          </div>

          {/* Two Wings Side-by-Side */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Paramilitary Wing (4 Ranks) */}
            <div className="bg-zinc-950/90 border border-white/[0.08] rounded-2xl p-4 space-y-2.5 shadow-[0_8px_28px_rgba(0,0,0,0.4)]">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-rose-300 flex items-center gap-1.5">
                  <Swords className="w-4 h-4" />
                  {isAr ? 'الجناح القتالي الهرمي' : 'Paramilitary Wing (4 Ranks)'}
                </h3>
                <span className="font-mono text-[11px] text-zinc-400">
                  {norm.enforcers} / {maxEnforcers}{' '}
                  <span className="text-zinc-500">
                    ({isAr ? 'الحد مع الواجهة' : 'Front cap'})
                  </span>
                </span>
              </div>

              <div className="text-[11px] text-zinc-400 bg-zinc-950 border border-zinc-800/80 rounded-lg px-2.5 py-1.5">
                {isAr
                  ? 'كل عنصر = مقاتل واحد يحمل قطعة سلاح واحدة (1:1). الواجهة الشرعية توفر غطاء الرواتب الوهمية وتفتح الرتب العليا.'
                  : '1 unit = 1 individual fighter equipped with 1 weapon (1:1). Legal Front provides no-show payroll cover & unlocks elite ranks.'}
                {' • '}
                <strong className="text-sky-300 font-mono">
                  {isAr ? `قوة تأمين قوافل الحاويات: ${convoyEscortFp} FP` : `Bulk Convoy Escort Ready: ${convoyEscortFp} FP`}
                </strong>
                {uwAlign.combatHireDiscount > 0 && (
                  <span className="ms-1.5 text-rose-300 font-mono font-bold">
                    ({isAr ? `خصم سمعة -${Math.round(uwAlign.combatHireDiscount * 100)}%` : `Infamous -${Math.round(uwAlign.combatHireDiscount * 100)}%`})
                  </span>
                )}
              </div>

              {COMBAT_RANKS.map((rank) => {
                const count = norm.combatUnits[rank.id];
                const unlocked = state.frontLevel >= rank.minFrontLevel;
                const atCap = norm.enforcers >= maxEnforcers;
                const effWage = rank.dailyWage + currentEnforcerTier.extraWagePerMember;
                const effHireCost = Math.max(
                  500,
                  Math.round(rank.hireCost * (1 - uwAlign.combatHireDiscount))
                );

                return (
                  <div
                    key={rank.id}
                    className={`bg-zinc-950 border rounded-lg p-3 flex items-center justify-between gap-2 ${
                      unlocked ? 'border-zinc-800' : 'border-zinc-800/50 opacity-60'
                    }`}
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-bold text-zinc-100 flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-mono bg-rose-500/20 text-rose-300 px-1.5 py-0.5 rounded">
                          R{rank.rankLevel}
                        </span>
                        <span>{isAr ? rank.nameAr : rank.nameEn}</span>
                        <span className="font-mono text-sky-300">×{count}</span>
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {isAr ? rank.descAr : rank.descEn}
                      </div>
                      <div className="text-[10px] font-mono text-zinc-500">
                        {isAr ? 'قوة:' : 'Base FP:'} {rank.baseFirepower} •{' '}
                        {isAr ? 'مضاعف السلاح:' : 'Wpn Synergy:'}{' '}
                        <strong className="text-emerald-400">{rank.weaponSynergy}x</strong> •{' '}
                        ${effWage.toLocaleString()}/d
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {count > 0 && (
                        <button
                          type="button"
                          disabled={isCrisis || freeEnforcers <= 0}
                          title={
                            freeEnforcers <= 0
                              ? isAr
                                ? 'اسحب حارسًا من حامية المصانع أولاً قبل التسريح.'
                                : 'Unassign a site garrison guard before dismissing.'
                              : isAr
                              ? 'تسريح فرد واحد (إيقاف الراتب، -2 ولاء)'
                              : 'Dismiss 1 fighter (stops wage, -2 Loyalty)'
                          }
                          onClick={() => triggerConfirm(`dis_c_${rank.id}`, `dismiss_combat:${rank.id}`)}
                          className={`px-2 py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer transition disabled:opacity-30 ${
                            confirmKey === `dis_c_${rank.id}`
                              ? 'bg-amber-500 text-zinc-950 border-amber-400'
                              : 'bg-zinc-900 hover:bg-rose-950/60 text-zinc-300 hover:text-rose-300 border-zinc-700'
                          }`}
                        >
                          {confirmKey === `dis_c_${rank.id}`
                            ? isAr ? 'تأكيد؟' : 'Sure?'
                            : isAr ? 'تسريح' : '-1'}
                        </button>
                      )}
                      {!unlocked ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400">
                          <Lock className="w-3 h-3" />
                          Front Lv.{rank.minFrontLevel + 1}
                        </span>
                      ) : (
                        <button
                          type="button"
                          data-tour={`gang-hire-${rank.id}`}
                          disabled={isCrisis || layingLow || atCap || totalFunds < effHireCost}
                          onClick={() => onAction(`hire_combat:${rank.id}`)}
                          className="min-h-[40px] sm:min-h-[34px] bg-rose-600 hover:bg-rose-500 active:scale-95 disabled:opacity-30 text-white px-3 py-1.5 rounded-xl font-mono font-bold cursor-pointer transition"
                        >
                          {atCap ? (isAr ? 'الحد الأقصى' : 'MAX') : `$${effHireCost.toLocaleString()}`}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Distribution Network (4 Ranks) */}
            <div className="bg-zinc-950/90 border border-white/[0.08] rounded-2xl p-4 space-y-2.5 shadow-[0_8px_28px_rgba(0,0,0,0.4)]">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-sky-300 flex items-center gap-1.5">
                  <Package className="w-4 h-4" />
                  {isAr ? 'شبكة التوزيع الهرمية' : 'Distribution Network (4 Ranks)'}
                </h3>
                <span className="font-mono text-[11px] text-zinc-400">
                  {norm.runners} / {maxRunners}{' '}
                  <span className="text-zinc-500">
                    ({isAr ? 'الحد مع الشحن' : 'Cargo cap'})
                  </span>
                </span>
              </div>

              <div className="text-[11px] text-zinc-400 bg-zinc-950 border border-zinc-800/80 rounded-lg px-2.5 py-1.5">
                {isAr
                  ? 'كل رتبة أعلى تضاعف سعة الشحن وتخفض حرارة الصفقات وخطر الجمارك.'
                  : 'Higher ranks multiply cargo capacity, cool deal Heat, and reduce customs risk.'}
              </div>

              {RUNNER_RANKS.map((rank) => {
                const count = norm.runnerUnits[rank.id];
                const unlocked = state.cargoLevel >= rank.minCargoLevel;
                const atCap = norm.runners >= maxRunners;
                const effCargo = Math.round(rank.cargoBonus * currentRunnerTier.multiplier);
                const effWage = rank.dailyWage + currentRunnerTier.extraWagePerMember;

                return (
                  <div
                    key={rank.id}
                    className={`bg-zinc-950 border rounded-lg p-3 flex items-center justify-between gap-2 ${
                      unlocked ? 'border-zinc-800' : 'border-zinc-800/50 opacity-60'
                    }`}
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-bold text-zinc-100 flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-mono bg-sky-500/20 text-sky-300 px-1.5 py-0.5 rounded">
                          R{rank.rankLevel}
                        </span>
                        <span>{isAr ? rank.nameAr : rank.nameEn}</span>
                        <span className="font-mono text-emerald-300">×{count}</span>
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {isAr ? rank.descAr : rank.descEn}
                      </div>
                      <div className="text-[10px] font-mono text-zinc-500">
                        +{effCargo} Cargo • -{Math.round(rank.dealHeatReduction * 1000) / 10}% Heat •{' '}
                        ${effWage.toLocaleString()}/d
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {count > 0 && (() => {
                        const candGang = normalizeGangState({
                          ...norm,
                          runnerUnits: { ...norm.runnerUnits, [rank.id]: count - 1 },
                        });
                        const canDismissRunner = !isCrisis && usedCargo <= getCargoCapacity({ ...state, gang: candGang });
                        return (
                          <button
                            type="button"
                            disabled={!canDismissRunner}
                            title={
                              canDismissRunner
                                ? isAr
                                  ? 'تسريح فرد واحد (إيقاف الراتب، -2 ولاء)'
                                  : 'Dismiss 1 distributor (stops wage, -2 Loyalty)'
                                : isAr
                                ? 'خفّف حمولة الشنطة أولاً قبل التسريح.'
                                : 'Unload pocket cargo before dismissing.'
                            }
                            onClick={() => triggerConfirm(`dis_r_${rank.id}`, `dismiss_runner:${rank.id}`)}
                            className={`px-2 py-1.5 rounded-lg text-[10px] font-bold border cursor-pointer transition disabled:opacity-30 ${
                              confirmKey === `dis_r_${rank.id}`
                                ? 'bg-amber-500 text-zinc-950 border-amber-400'
                                : 'bg-zinc-900 hover:bg-rose-950/60 text-zinc-300 hover:text-rose-300 border-zinc-700'
                            }`}
                          >
                            {confirmKey === `dis_r_${rank.id}`
                              ? isAr ? 'تأكيد؟' : 'Sure?'
                              : isAr ? 'تسريح' : '-1'}
                          </button>
                        );
                      })()}
                      {!unlocked ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400">
                          <Lock className="w-3 h-3" />
                          Cargo Lv.{rank.minCargoLevel + 1}
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={isCrisis || layingLow || atCap || totalFunds < rank.hireCost}
                          onClick={() => onAction(`hire_runner_rank:${rank.id}`)}
                          className="min-h-[40px] sm:min-h-[34px] bg-sky-400 hover:bg-sky-300 active:scale-95 disabled:opacity-30 text-zinc-950 px-3 py-1.5 rounded-xl font-mono font-black cursor-pointer transition"
                        >
                          {atCap ? (isAr ? 'الحد الأقصى' : 'MAX') : `$${rank.hireCost.toLocaleString()}`}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* === SUB-TAB 2: ARMORY, AMMO DEPOT & 7-CLASS ARSENAL === */}
      {subTab === 'arsenal' && (
        <div className="space-y-4">
          {Boolean(CITY_MAP[state.cityId]?.traits?.weaponBuyDiscount) && (() => {
            const c = CITY_MAP[state.cityId];
            const sellPct = Math.round((c?.traits?.weaponSellRate ?? 0.55) * 100);
            const repDisc = Math.round((c?.traits?.weaponRepairDiscount ?? 0) * 100);
            return (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-950/45 border border-emerald-500/45 text-emerald-200 rounded-xl px-3 py-2 text-xs">
                <span className="font-bold">
                  {isAr
                    ? `سوق السلاح السوداء (${c?.nameAr}): خصم -15% أسلحة وذخيرة • بيع ${sellPct}%${repDisc > 0 ? ` • صيانة -${repDisc}%` : ''}`
                    : `Underworld Arms Bazaar (${c?.nameEn}): -15% Arms & Ammo • ${sellPct}% Resale${repDisc > 0 ? ` • -${repDisc}% Repair` : ''}`}
                </span>
                {!heavyTransit && (
                  <span className="text-[11px] text-amber-300 font-semibold">
                    {isAr
                      ? 'خصم السلاح الثقيل يتطلب شحن Cargo Lv.4+'
                      : 'Heavy arms discount requires Cargo Lv.4+'}
                  </span>
                )}
              </div>
            );
          })()}
          {/* Armory vs Ammo Depot Infrastructure Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Armory (Expensive Weapons Storage) */}
            <div className="bg-zinc-950/90 border border-rose-500/35 rounded-2xl p-4 space-y-2 shadow-[0_8px_28px_rgba(0,0,0,0.4)]">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-sm text-rose-300 flex items-center gap-1.5">
                    <Shield className="w-4 h-4" />
                    {isAr
                      ? `مخزن السلاح (Lv.${armory.level + 1}/6): ${armory.nameAr}`
                      : `Armory (Lv.${armory.level + 1}/6): ${armory.nameEn}`}
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-0.5">
                    {isAr ? armory.descAr : armory.descEn}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  {nextArmory && (
                    <button
                      type="button"
                      disabled={isCrisis || totalFunds < nextArmory.cost}
                      onClick={() => onAction('upgrade_armory')}
                      className="bg-rose-600 hover:bg-rose-500 disabled:opacity-30 text-white px-3 py-1.5 rounded-lg font-mono font-bold cursor-pointer"
                    >
                      Lv.{nextArmory.level + 1} (${nextArmory.cost.toLocaleString()})
                    </button>
                  )}
                  {norm.armoryLevel > 0 && (
                    <button
                      type="button"
                      disabled={!armoryDown.eligible}
                      title={isAr ? armoryDown.reasonAr : armoryDown.reasonEn}
                      onClick={() => triggerConfirm('down_armory', 'downgrade_armory')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-mono text-[10px] font-bold border cursor-pointer transition disabled:opacity-30 ${
                        confirmKey === 'down_armory'
                          ? 'bg-amber-500 text-zinc-950 border-amber-400'
                          : 'bg-zinc-950 hover:bg-rose-950/60 text-zinc-300 border-zinc-700'
                      }`}
                    >
                      <ArrowDownCircle className="w-3 h-3 shrink-0" />
                      {confirmKey === 'down_armory'
                        ? isAr ? `تأكيد (+$${armoryDown.refund.toLocaleString()})؟` : `Confirm (+$${armoryDown.refund.toLocaleString()})?`
                        : `Lv.${armoryDown.targetLevel + 1} (+$${armoryDown.refund.toLocaleString()})`}
                    </button>
                  )}
                </div>
              </div>
              {norm.armoryLevel > 0 && !armoryDown.eligible && armoryDown.reasonEn && (
                <div className="text-[10px] text-amber-400/90 leading-snug">
                  {isAr ? armoryDown.reasonAr : armoryDown.reasonEn}
                </div>
              )}

              <div className="space-y-1 font-mono text-[11px]">
                <div className="flex justify-between text-zinc-300">
                  <span>
                    {isAr ? 'سعة الأسلحة:' : 'Weapon Slots:'} {usedWeapons} / {armory.weaponCapacity}
                  </span>
                  <span className="text-zinc-400">
                    ${armory.dailyUpkeep.toLocaleString()}/d
                    {armory.repairDiscount > 0
                      ? ` • -${Math.round(armory.repairDiscount * 100)}% ${isAr ? 'صيانة' : 'Repair'}`
                      : ''}
                  </span>
                </div>
                <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-rose-500"
                    style={{
                      width: `${Math.min(100, (usedWeapons / armory.weaponCapacity) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Ammo Depot (Cheaper Munitions Storage) */}
            <div className="bg-zinc-900/90 border border-amber-500/35 rounded-xl p-3.5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-sm text-amber-300 flex items-center gap-1.5">
                    <Boxes className="w-4 h-4" />
                    {isAr
                      ? `مخزن الذخيرة (Lv.${ammoDepot.level + 1}/6): ${ammoDepot.nameAr}`
                      : `Ammo Depot (Lv.${ammoDepot.level + 1}/6): ${ammoDepot.nameEn}`}
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-0.5">
                    {isAr ? ammoDepot.descAr : ammoDepot.descEn}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  {nextAmmoDepot && (
                    <button
                      type="button"
                      disabled={isCrisis || totalFunds < nextAmmoDepot.cost}
                      onClick={() => onAction('upgrade_ammo_depot')}
                      className="bg-amber-600 hover:bg-amber-500 disabled:opacity-30 text-zinc-950 px-3 py-1.5 rounded-lg font-mono font-bold cursor-pointer"
                    >
                      Lv.{nextAmmoDepot.level + 1} (${nextAmmoDepot.cost.toLocaleString()})
                    </button>
                  )}
                  {norm.ammoDepotLevel > 0 && (
                    <button
                      type="button"
                      disabled={!depotDown.eligible}
                      title={isAr ? depotDown.reasonAr : depotDown.reasonEn}
                      onClick={() => triggerConfirm('down_depot', 'downgrade_ammo_depot')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-mono text-[10px] font-bold border cursor-pointer transition disabled:opacity-30 ${
                        confirmKey === 'down_depot'
                          ? 'bg-amber-500 text-zinc-950 border-amber-400'
                          : 'bg-zinc-950 hover:bg-rose-950/60 text-zinc-300 border-zinc-700'
                      }`}
                    >
                      <ArrowDownCircle className="w-3 h-3 shrink-0" />
                      {confirmKey === 'down_depot'
                        ? isAr ? `تأكيد (+$${depotDown.refund.toLocaleString()})؟` : `Confirm (+$${depotDown.refund.toLocaleString()})?`
                        : `Lv.${depotDown.targetLevel + 1} (+$${depotDown.refund.toLocaleString()})`}
                    </button>
                  )}
                </div>
              </div>
              {norm.ammoDepotLevel > 0 && !depotDown.eligible && depotDown.reasonEn && (
                <div className="text-[10px] text-amber-400/90 leading-snug">
                  {isAr ? depotDown.reasonAr : depotDown.reasonEn}
                </div>
              )}

              <div className="space-y-1 font-mono text-[11px]">
                <div className="flex justify-between text-zinc-300">
                  <span>
                    {isAr ? 'سعة الذخيرة:' : 'Ammo Capacity:'} {usedAmmo} / {ammoDepot.ammoCapacity}
                  </span>
                  <span className="text-zinc-400">
                    ${ammoDepot.dailyUpkeep.toLocaleString()}/d
                    {ammoDepot.ammoDiscount > 0
                      ? ` • -${Math.round(ammoDepot.ammoDiscount * 100)}% ${isAr ? 'ذخيرة' : 'Ammo'}`
                      : ''}
                  </span>
                </div>
                <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-500"
                    style={{
                      width: `${Math.min(100, (usedAmmo / ammoDepot.ammoCapacity) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Top-Down Live Assignment Preview + Bulk Buttons */}
          <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-zinc-100">
                {isAr
                  ? 'التوزيع التكتيكي التلقائي (الأقوى لأعلى رتبة أولاً)'
                  : 'Live Top-Down Weapon Assignment (Strongest → Highest Rank)'}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isCrisis || layingLow || estRestockAllRounds <= 0 || totalFunds < estRestockAllCost}
                  onClick={() => onAction('restock_all_ammo')}
                  className="bg-amber-600 hover:bg-amber-500 disabled:opacity-30 text-zinc-950 px-3 py-1 rounded-lg font-bold font-mono cursor-pointer"
                >
                  {isAr
                    ? `تعبئة كل الذخيرة ($${estRestockAllCost.toLocaleString()})`
                    : `Restock All ($${estRestockAllCost.toLocaleString()})`}
                </button>
                <button
                  type="button"
                  disabled={isCrisis || totalMaintainAllCost <= 0 || totalFunds < totalMaintainAllCost}
                  onClick={() => onAction('maintain_all_weapons')}
                  className="flex items-center gap-1 bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white px-3 py-1 rounded-lg font-bold font-mono cursor-pointer"
                >
                  <Wrench className="w-3 h-3" />
                  {isAr
                    ? `صيانة الكل ($${totalMaintainAllCost.toLocaleString()})`
                    : `Maintain All ($${totalMaintainAllCost.toLocaleString()})`}
                </button>
              </div>
            </div>

            {(deployment.unloadedWeapons > 0 || deployment.jammedWeapons > 0) && (
              <div className="flex items-center gap-1.5 text-[11px] text-amber-300 bg-amber-950/40 border border-amber-500/35 rounded-lg px-2.5 py-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isAr
                    ? `تنبيه: لديك ${deployment.unloadedWeapons} سلاح بدون ذخيرة كافية و${deployment.jammedWeapons} سلاح متعطل (الحالة <= 10%) — لن يشاركوا في الاشتباك!`
                    : `Warning: ${deployment.unloadedWeapons} weapon(s) lack ammo and ${deployment.jammedWeapons} are jammed (Condition <= 10%) — excluded from combat!`}
                </span>
              </div>
            )}

            {deployment.assignments.length === 0 ? (
              <div className="text-[11px] text-zinc-500">
                {isAr
                  ? 'جنّد مقاتلين واشترِ أسلحة مع ذخيرة لبدء التوزيع التكتيكي التلقائي.'
                  : 'Recruit fighters and stock loaded weapons to activate automatic top-down assignment.'}
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
                {deployment.assignments.map((a, idx) => {
                  const r = COMBAT_RANK_MAP[a.rankId];
                  const w = WEAPON_MAP[a.weaponId];
                  return (
                    <span
                      key={idx}
                      className="bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1 text-zinc-200"
                    >
                      <strong className="text-rose-300">
                        R{r.rankLevel} {isAr ? r.nameAr.split(' (')[0] : r.nameEn.split(' (')[0]}
                      </strong>{' '}
                      ×{a.count} →{' '}
                      <strong className="text-amber-300">
                        {isAr ? w.nameAr.split(' ')[0] : w.nameEn.split(' ')[0]}
                      </strong>{' '}
                      <span className="text-emerald-400">(+{a.firepower} FP)</span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          {/* 7-Class Weapon Arsenal Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {WEAPON_CATALOG.map((w) => {
              const st = norm.arsenal[w.id];
              const unlocked = w.tier <= armory.maxWeaponTier;
              const armoryFull = usedWeapons >= armory.weaponCapacity;
              const weaponBuyCost = getEffectiveWeaponBuyCost(w.id, state.cityId, state.cargoLevel);
              const restockCost = getEffectiveAmmoRestockCost(w.id, norm.ammoDepotLevel, state.cityId, state.cargoLevel);
              const maintainCost = getEffectiveWeaponMaintainCost(w.id, st, norm.armoryLevel, state.cityId);
              const condColor =
                st.condition >= 75
                  ? 'bg-emerald-500'
                  : st.condition >= 40
                  ? 'bg-amber-500'
                  : 'bg-rose-500';
              const fightsSupported =
                st.qty > 0 ? Math.floor(st.ammo / Math.max(1, st.qty * w.ammoPerFight)) : 0;

              return (
                <div
                  key={w.id}
                  className={`border rounded-xl p-3.5 space-y-2.5 ${
                    unlocked
                      ? 'bg-zinc-900/85 border-zinc-800'
                      : 'bg-zinc-950/60 border-zinc-800/50 opacity-60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-zinc-100 flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-mono bg-zinc-800 text-zinc-300 px-1.5 py-0.5 rounded">
                          T{w.tier}
                        </span>
                        <span>{isAr ? w.nameAr : w.nameEn}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded ${
                            w.portable
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-zinc-800 text-zinc-400'
                          }`}
                        >
                          {w.portable ? (isAr ? 'محمول' : 'Portable') : 'HQ / Cargo 4+'}
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        {isAr ? w.descAr : w.descEn}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-rose-400 shrink-0">
                      +{w.firepower} FP
                    </span>
                  </div>

                  {/* Stock, Ammo & Condition Telemetry */}
                  <div className="grid grid-cols-3 gap-2 bg-zinc-950 border border-zinc-800 rounded-lg p-2 font-mono text-[11px]">
                    <div>
                      <div className="text-[10px] text-zinc-500">
                        {isAr ? 'القطع' : 'Owned'}
                      </div>
                      <div className="font-bold text-zinc-100">{st.qty}</div>
                    </div>

                    <div>
                      <div className="text-[10px] text-zinc-500">
                        {isAr ? 'الذخيرة' : 'Ammo'} ({w.ammoPerFight}/f)
                      </div>
                      <div
                        className={`font-bold ${
                          st.qty > 0 && st.ammo < w.ammoPerFight
                            ? 'text-rose-400'
                            : 'text-amber-300'
                        }`}
                      >
                        {st.ammo}{' '}
                        {st.qty > 0 && (
                          <span className="text-[10px] text-zinc-500">
                            ({fightsSupported}f)
                          </span>
                        )}
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-[10px] text-zinc-500">
                        <span>{isAr ? 'الحالة' : 'Cond'}</span>
                        <span>{st.condition}%</span>
                      </div>
                      <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden mt-1">
                        <div
                          className={`h-full ${condColor}`}
                          style={{ width: `${st.condition}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Action Row */}
                  {!unlocked ? (
                    <div className="flex items-center gap-1.5 text-[11px] text-amber-400 font-semibold pt-1">
                      <Lock className="w-3.5 h-3.5" />
                      {isAr
                        ? `يتطلب مخزن سلاح Lv.${Math.max(1, w.tier - 1)}`
                        : `Requires Armory Lv.${Math.max(1, w.tier - 1)}`}
                    </div>
                  ) : (
                    <div className="space-y-1.5 font-mono text-[11px]">
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          disabled={isCrisis || layingLow || armoryFull || totalFunds < weaponBuyCost}
                          onClick={() => onAction(`buy_weapon:${w.id}`)}
                          className="col-span-2 sm:col-span-1 min-h-[40px] sm:min-h-0 bg-rose-600 hover:bg-rose-500 disabled:opacity-30 text-white py-1.5 px-2 rounded-lg font-bold cursor-pointer"
                        >
                          {armoryFull
                            ? isAr
                              ? 'المخزن ممتلئ'
                              : 'Full'
                            : `${isAr ? 'شراء' : 'Buy'} $${weaponBuyCost.toLocaleString()}`}
                        </button>

                        {(() => {
                          const addRounds = Math.min(w.ammoPackSize, freeAmmoSpace);
                          const proratedCost =
                            addRounds > 0
                              ? Math.max(20, Math.round((restockCost * addRounds) / w.ammoPackSize))
                              : restockCost;
                          return (
                            <button
                              type="button"
                              disabled={isCrisis || layingLow || addRounds <= 0 || totalFunds < proratedCost}
                              onClick={() => onAction(`restock_ammo:${w.id}`)}
                              className="min-h-[40px] sm:min-h-0 bg-amber-600/25 hover:bg-amber-600/40 disabled:opacity-30 text-amber-200 border border-amber-500/40 py-1.5 px-2 rounded-lg font-bold cursor-pointer"
                            >
                              +{addRounds || w.ammoPackSize} (${proratedCost.toLocaleString()})
                            </button>
                          );
                        })()}

                        <button
                          type="button"
                          disabled={
                            isCrisis || st.qty <= 0 || st.condition >= 100 || totalFunds < maintainCost
                          }
                          onClick={() => onAction(`maintain_weapon:${w.id}`)}
                          className="min-h-[40px] sm:min-h-0 flex items-center justify-center gap-1 bg-sky-600/25 hover:bg-sky-600/40 disabled:opacity-30 text-sky-200 border border-sky-500/40 py-1.5 px-2 rounded-lg font-bold cursor-pointer"
                        >
                          <Wrench className="w-3 h-3" />
                          {st.condition >= 100
                            ? '100%'
                            : `$${maintainCost.toLocaleString()}`}
                        </button>
                      </div>

                      {(st.qty > 0 || st.ammo > 0) && (() => {
                        const gunSell = getEffectiveWeaponSellValue(w.id, st.condition, state.cityId, state.cargoLevel);
                        const ammoSellQty = Math.min(w.ammoPackSize, st.ammo);
                        const ammoSell = getAmmoSellValue(w.id, ammoSellQty);
                        return (
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              disabled={isCrisis || layingLow || st.qty <= 0}
                              onClick={() => triggerConfirm(`sell_w_${w.id}`, `sell_weapon:${w.id}`)}
                              className={`min-h-[34px] sm:min-h-0 py-1 px-2 rounded-lg border font-bold cursor-pointer transition disabled:opacity-25 ${
                                confirmKey === `sell_w_${w.id}`
                                  ? 'bg-amber-500 text-zinc-950 border-amber-400'
                                  : 'bg-zinc-950 hover:bg-rose-950/60 text-zinc-300 hover:text-emerald-300 border-zinc-800'
                              }`}
                            >
                              {confirmKey === `sell_w_${w.id}`
                                ? isAr ? `تأكيد (+$${gunSell.toLocaleString()})؟` : `Confirm (+$${gunSell.toLocaleString()})?`
                                : isAr ? `بيع 1 (+$${gunSell.toLocaleString()})` : `Sell 1 (+$${gunSell.toLocaleString()})`}
                            </button>

                            <button
                              type="button"
                              disabled={isCrisis || layingLow || st.ammo <= 0}
                              onClick={() => triggerConfirm(`sell_a_${w.id}`, `sell_ammo:${w.id}`)}
                              className={`min-h-[34px] sm:min-h-0 py-1 px-2 rounded-lg border font-bold cursor-pointer transition disabled:opacity-25 ${
                                confirmKey === `sell_a_${w.id}`
                                  ? 'bg-amber-500 text-zinc-950 border-amber-400'
                                  : 'bg-zinc-950 hover:bg-amber-950/50 text-zinc-400 hover:text-amber-300 border-zinc-800'
                              }`}
                            >
                              {confirmKey === `sell_a_${w.id}`
                                ? isAr ? `تأكيد (+$${ammoSell.toLocaleString()})؟` : `Confirm (+$${ammoSell.toLocaleString()})?`
                                : isAr ? `بيع -${ammoSellQty} ذخيرة (+$${ammoSell.toLocaleString()})` : `Sell -${ammoSellQty} Ammo (+$${ammoSell.toLocaleString()})`}
                            </button>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* === SUB-TAB 3: SPECIALISTS & ESCAPE GEAR === */}
      {subTab === 'specialists' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-zinc-950/90 border border-white/[0.08] rounded-2xl p-4 space-y-2.5 shadow-[0_8px_28px_rgba(0,0,0,0.4)]">
            <h3 className="font-bold text-sm text-zinc-100">
              {isAr ? 'المتخصصون (Specialists)' : 'Key Specialists'}
            </h3>

            <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 p-3 rounded-lg">
              <div>
                <div className="font-bold text-zinc-200">
                  {isAr ? 'سائق هروب محترف' : 'Getaway Driver'}
                </div>
                <div className="text-zinc-500">
                  {isAr
                    ? `+22% هروب تكتيكي • $${GANG_PRICES.driverDailyWage}/يوم`
                    : `+22% Escape • $${GANG_PRICES.driverDailyWage}/d`}
                </div>
              </div>
              {norm.hasDriver ? (
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-emerald-400 font-bold">{isAr ? 'معيّن ✓' : 'Hired ✓'}</span>
                  <button
                    type="button"
                    disabled={isCrisis}
                    onClick={() => triggerConfirm('fire_driver', 'fire_driver')}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition disabled:opacity-30 ${
                      confirmKey === 'fire_driver'
                        ? 'bg-amber-500 text-zinc-950 border-amber-400'
                        : 'bg-zinc-900 hover:bg-rose-950/60 text-rose-300 border-rose-500/35'
                    }`}
                  >
                    {confirmKey === 'fire_driver'
                      ? isAr ? 'تأكيد (-5 ولاء)؟' : 'Confirm (-5 Lyl)?'
                      : isAr ? 'إنهاء العقد' : 'Fire'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isCrisis || layingLow || totalFunds < GANG_PRICES.driverHire}
                  onClick={() => onAction('hire_driver')}
                  className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white px-3 py-1.5 rounded-lg font-mono font-bold cursor-pointer"
                >
                  ${GANG_PRICES.driverHire.toLocaleString()}
                </button>
              )}
            </div>

            <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 p-3 rounded-lg">
              <div>
                <div className="font-bold text-zinc-200">
                  {isAr ? 'محامي فاسد (Fixer)' : 'Corrupt Lawyer'}
                </div>
                <div className="text-zinc-500">
                  {isAr
                    ? `-35% غرامات وكفالات ودفاع محكمة • $${GANG_PRICES.lawyerDailyWage}/يوم`
                    : `-35% Fines & Strong Trial Defense • $${GANG_PRICES.lawyerDailyWage}/d`}
                </div>
              </div>
              {norm.hasLawyer ? (
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-emerald-400 font-bold">{isAr ? 'معيّن ✓' : 'Hired ✓'}</span>
                  <button
                    type="button"
                    disabled={isCrisis}
                    onClick={() => triggerConfirm('fire_lawyer', 'fire_lawyer')}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition disabled:opacity-30 ${
                      confirmKey === 'fire_lawyer'
                        ? 'bg-amber-500 text-zinc-950 border-amber-400'
                        : 'bg-zinc-900 hover:bg-rose-950/60 text-rose-300 border-rose-500/35'
                    }`}
                  >
                    {confirmKey === 'fire_lawyer'
                      ? isAr ? 'تأكيد (-5 ولاء)؟' : 'Confirm (-5 Lyl)?'
                      : isAr ? 'إنهاء العقد' : 'Fire'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isCrisis || layingLow || totalFunds < GANG_PRICES.lawyerHire}
                  onClick={() => onAction('hire_lawyer')}
                  className="bg-purple-600 hover:bg-purple-500 disabled:opacity-30 text-white px-3 py-1.5 rounded-lg font-mono font-bold cursor-pointer"
                >
                  ${GANG_PRICES.lawyerHire.toLocaleString()}
                </button>
              )}
            </div>
          </div>

          <div className="bg-zinc-950/90 border border-white/[0.08] rounded-2xl p-4 space-y-2.5 shadow-[0_8px_28px_rgba(0,0,0,0.4)]">
            <h3 className="font-bold text-sm text-zinc-100">
              {isAr ? 'معدات الهروب التكتيكي' : 'Tactical Escape Gear'}
            </h3>
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
              <div className="p-2.5 sm:p-3 rounded-lg border border-zinc-700 bg-zinc-950 flex flex-col items-center justify-between text-center gap-1.5">
                <div>
                  <ShieldAlert className="w-5 h-5 mx-auto mb-1 text-emerald-400" />
                  <div className="font-bold">{isAr ? 'مخبأ سري' : 'Safe House'}</div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">
                    {isAr ? '+15% واختفاء Go Dark' : '+15% & Go Dark'}
                  </div>
                </div>
                {norm.hasSafeHouse ? (
                  <button
                    type="button"
                    disabled={isCrisis || layingLow}
                    title={layingLow ? (isAr ? 'لا يمكن البيع أثناء الاختفاء بالداخل!' : 'Cannot sell while Laying Low inside!') : undefined}
                    onClick={() => triggerConfirm('sell_sh', 'sell_safehouse')}
                    className={`w-full py-1 px-1.5 rounded-lg text-[10px] font-mono font-bold border cursor-pointer transition disabled:opacity-30 ${
                      confirmKey === 'sell_sh'
                        ? 'bg-amber-500 text-zinc-950 border-amber-400'
                        : 'bg-zinc-900 hover:bg-rose-950/60 text-rose-300 border-rose-500/35'
                    }`}
                  >
                    {confirmKey === 'sell_sh'
                      ? isAr ? 'تأكيد؟' : 'Sure?'
                      : `${isAr ? 'بيع' : 'Sell'} +$${Math.round((GANG_PRICES.safeHouseCost * LIQUIDATION_REFUND_RATE) / 1000)}K`}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isCrisis || layingLow || totalFunds < GANG_PRICES.safeHouseCost}
                    onClick={() => onAction('buy_safehouse')}
                    className="w-full py-1 px-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white font-mono font-bold text-[11px] cursor-pointer"
                  >
                    ${GANG_PRICES.safeHouseCost / 1000}K
                  </button>
                )}
              </div>

              <div className="p-2.5 sm:p-3 rounded-lg border border-zinc-700 bg-zinc-950 flex flex-col items-center justify-between text-center gap-1.5">
                <div>
                  <ShieldAlert className="w-5 h-5 mx-auto mb-1 text-sky-400" />
                  <div className="font-bold">{isAr ? 'جواز مزور' : 'Fake Passport'}</div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">
                    {isAr ? '+13% وكسر الحظر' : '+13% & Flights'}
                  </div>
                </div>
                {norm.hasFakePassport ? (
                  <span className="text-[10px] font-bold text-sky-400 py-1">
                    {isAr ? 'شخصي ✓' : 'Owned ✓'}
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={isCrisis || layingLow || totalFunds < GANG_PRICES.fakePassportCost}
                    onClick={() => onAction('buy_passport')}
                    className="w-full py-1 px-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white font-mono font-bold text-[11px] cursor-pointer"
                  >
                    ${GANG_PRICES.fakePassportCost / 1000}K
                  </button>
                )}
              </div>

              <div className="p-2.5 sm:p-3 rounded-lg border border-zinc-700 bg-zinc-950 flex flex-col items-center justify-between text-center gap-1.5">
                <div>
                  <ShieldAlert className="w-5 h-5 mx-auto mb-1 text-amber-400" />
                  <div className="font-bold">{isAr ? 'مركبة هروب' : 'Escape Rig'}</div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">
                    {isAr ? '+13% هروب تكتيكي' : '+13% Escape'}
                  </div>
                </div>
                {norm.hasEscapeVehicle ? (
                  <button
                    type="button"
                    disabled={isCrisis}
                    onClick={() => triggerConfirm('sell_veh', 'sell_vehicle')}
                    className={`w-full py-1 px-1.5 rounded-lg text-[10px] font-mono font-bold border cursor-pointer transition disabled:opacity-30 ${
                      confirmKey === 'sell_veh'
                        ? 'bg-amber-500 text-zinc-950 border-amber-400'
                        : 'bg-zinc-900 hover:bg-rose-950/60 text-rose-300 border-rose-500/35'
                    }`}
                  >
                    {confirmKey === 'sell_veh'
                      ? isAr ? 'تأكيد؟' : 'Sure?'
                      : `${isAr ? 'بيع' : 'Sell'} +$${(Math.round(GANG_PRICES.escapeVehicleCost * LIQUIDATION_REFUND_RATE) / 1000).toFixed(1)}K`}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isCrisis || layingLow || totalFunds < GANG_PRICES.escapeVehicleCost}
                    onClick={() => onAction('buy_vehicle')}
                    className="w-full py-1 px-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-30 text-zinc-950 font-mono font-bold text-[11px] cursor-pointer"
                  >
                    ${GANG_PRICES.escapeVehicleCost / 1000}K
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
