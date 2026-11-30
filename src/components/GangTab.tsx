import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  Boxes,
  Crosshair,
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
  RUNNER_RANKS,
  RUNNER_TIERS,
  WEAPON_CATALOG,
  WEAPON_MAP,
  getGangDailyWages,
  getMaxEnforcers,
  getMaxRunners,
  getTotalArsenalAmmo,
  getTotalArsenalWeapons,
  getWeaponMaintainCost,
  getWeaponRestockCost,
  normalizeGangState,
} from '../data/upgrades';
import { GameState, Lang } from '../engine/types';
import { GangActionType } from '../engine/turnProcessor';
import { computeCombatDeployment, getEscapeChance } from '../engine/combat';
import { getNetWorth } from '../engine/market';
import { getEffectiveGangBonusCost } from '../engine/reputation';

interface Props {
  state: GameState;
  lang: Lang;
  onAction: (action: GangActionType) => void;
}

type GangSubTab = 'crew' | 'arsenal' | 'specialists';

export const GangTab: React.FC<Props> = ({ state, lang, onAction }) => {
  const isAr = lang === 'ar';
  const [subTab, setSubTab] = useState<GangSubTab>('crew');

  const norm = normalizeGangState(state.gang);
  const netWorth = getNetWorth(state);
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
  const bonusCost = getEffectiveGangBonusCost(norm, netWorth, state);
  const isMaxLoyalty = norm.loyalty >= 100;

  // Bulk repair & restock cost previews
  const totalMaintainAllCost = WEAPON_CATALOG.reduce((sum, w) => {
    const st = norm.arsenal[w.id];
    return sum + getWeaponMaintainCost(w.id, st, norm.armoryLevel);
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
      const unitPrice = getWeaponRestockCost(w.id, norm.ammoDepotLevel) / w.ammoPackSize;
      estRestockAllCost += Math.round(add * unitPrice);
      estRestockAllRounds += add;
      remSpace -= add;
    }
  }

  return (
    <div className="space-y-4 text-xs">
      {/* Executive War-Room Summary */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3">
          <div className="text-zinc-400">{isAr ? 'القوة النارية الفعلية' : 'Active Firepower'}</div>
          <div className="text-lg font-mono font-bold text-rose-400">
            {deployment.totalFirepower.toLocaleString()}{' '}
            <span className="text-[11px] text-zinc-400">
              ({currentEnforcerTier.multiplier}x)
            </span>
          </div>
          <div className="text-[10px] text-zinc-500 font-mono">
            {isAr
              ? `مسلّح: ${deployment.armedFighters}/${deployment.totalFighters}`
              : `Armed: ${deployment.armedFighters}/${deployment.totalFighters}`}
          </div>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3">
          <div className="text-zinc-400">{isAr ? 'مخزن السلاح / الذخيرة' : 'Armory / Ammo'}</div>
          <div className="text-sm font-mono font-bold text-sky-300 mt-0.5">
            {usedWeapons}/{armory.weaponCapacity}{' '}
            <span className="text-zinc-500">|</span>{' '}
            <span className="text-amber-300">
              {usedAmmo}/{ammoDepot.ammoCapacity}
            </span>
          </div>
          <div className="text-[10px] text-zinc-500">
            {isAr
              ? `مخزن Lv.${armory.level + 1} • ذخيرة Lv.${ammoDepot.level + 1}`
              : `Armory Lv.${armory.level + 1} • Depot Lv.${ammoDepot.level + 1}`}
          </div>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3">
          <div className="text-zinc-400">{isAr ? 'ولاء العصابة' : 'Gang Loyalty'}</div>
          <div className="text-lg font-mono font-bold text-amber-300">{norm.loyalty}%</div>
          <div className="text-[10px] text-zinc-500 font-mono">
            {isAr ? `الرواتب: $${dailyPayroll.toLocaleString()}/d` : `Payroll: $${dailyPayroll.toLocaleString()}/d`}
          </div>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3">
          <div className="text-zinc-400">{isAr ? 'فرصة الهروب (FBI)' : 'FBI Escape Odds'}</div>
          <div className="text-lg font-mono font-bold text-emerald-400">{escapeOdds}%</div>
        </div>

        <div className="col-span-2 md:col-span-1 bg-zinc-900 border border-zinc-800 rounded-xl p-3">
          <div className="text-zinc-400">{isAr ? 'نقل السلاح دوليًا' : 'Heavy Transit'}</div>
          <div
            className={`text-sm font-bold mt-1 ${
              heavyTransit ? 'text-emerald-400' : 'text-zinc-500'
            }`}
          >
            {heavyTransit ? (isAr ? 'مفعّل (دولي)' : 'Unlocked') : isAr ? 'محلي (HQ فقط)' : 'Local HQ Only'}
          </div>
        </div>
      </div>

      {/* Sub-Navigation */}
      <div className="flex flex-col md:flex-row md:flex-wrap md:items-center md:justify-between gap-2 bg-zinc-900/80 border border-zinc-800 p-2 rounded-xl">
        <div className="grid grid-cols-3 md:flex md:flex-wrap gap-1.5">
          <button
            onClick={() => setSubTab('crew')}
            className={`min-h-[40px] md:min-h-0 flex items-center justify-center gap-1 md:gap-1.5 px-2 md:px-3 py-1.5 rounded-lg font-bold cursor-pointer transition text-[11px] md:text-xs ${
              subTab === 'crew'
                ? 'bg-emerald-600 text-white'
                : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            {isAr
              ? `القوات والرتب (${norm.enforcers + norm.runners})`
              : `Crew & Ranks (${norm.enforcers + norm.runners})`}
          </button>

          <button
            onClick={() => setSubTab('arsenal')}
            className={`min-h-[40px] md:min-h-0 flex items-center justify-center gap-1 md:gap-1.5 px-2 md:px-3 py-1.5 rounded-lg font-bold cursor-pointer transition text-[11px] md:text-xs ${
              subTab === 'arsenal'
                ? 'bg-rose-600 text-white'
                : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            {isAr
              ? `الترسانة والذخيرة (${usedWeapons})`
              : `Arsenal & Ammo (${usedWeapons})`}
          </button>

          <button
            onClick={() => setSubTab('specialists')}
            className={`min-h-[40px] md:min-h-0 flex items-center justify-center gap-1 md:gap-1.5 px-2 md:px-3 py-1.5 rounded-lg font-bold cursor-pointer transition text-[11px] md:text-xs ${
              subTab === 'specialists'
                ? 'bg-sky-600 text-white'
                : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            {isAr ? 'المتخصصون والهروب' : 'Specialists & Escape'}
          </button>
        </div>

        {/* Wealth-Scaled Loyalty Bonus — Disabled cleanly at 100% */}
        <button
          disabled={isMaxLoyalty || totalFunds < bonusCost}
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
          className="w-full md:w-auto min-h-[40px] md:min-h-0 flex items-center justify-center gap-1.5 bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-35 text-amber-300 border border-amber-500/30 px-3 py-1.5 rounded-lg font-bold cursor-pointer"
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
              {nextEnforcerTier && (
                <button
                  disabled={totalFunds < nextEnforcerTier.cost}
                  onClick={() => onAction('upgrade_enforcer_tier')}
                  className="bg-rose-600 hover:bg-rose-500 disabled:opacity-30 text-white px-3 py-1.5 rounded-lg font-mono font-bold shrink-0 cursor-pointer"
                >
                  ${nextEnforcerTier.cost.toLocaleString()}
                </button>
              )}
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
              {nextRunnerTier && (
                <button
                  disabled={totalFunds < nextRunnerTier.cost}
                  onClick={() => onAction('upgrade_runner_tier')}
                  className="bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white px-3 py-1.5 rounded-lg font-mono font-bold shrink-0 cursor-pointer"
                >
                  ${nextRunnerTier.cost.toLocaleString()}
                </button>
              )}
            </div>
          </div>

          {/* Two Wings Side-by-Side */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Paramilitary Wing (4 Ranks) */}
            <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-4 space-y-2.5">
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
                  ? 'أقوى الأسلحة تُسلَّم تلقائيًا لأعلى رتبة قتالية متاحة أولاً، ثم تنزل للرتب الأدنى.'
                  : 'Strongest ready weapons auto-equip to your highest combat rank first, then cascade down.'}
              </div>

              {COMBAT_RANKS.map((rank) => {
                const count = norm.combatUnits[rank.id];
                const unlocked = state.frontLevel >= rank.minFrontLevel;
                const atCap = norm.enforcers >= maxEnforcers;
                const effWage = rank.dailyWage + currentEnforcerTier.extraWagePerMember;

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

                    {!unlocked ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400 shrink-0">
                        <Lock className="w-3 h-3" />
                        Front Lv.{rank.minFrontLevel + 1}
                      </span>
                    ) : (
                      <button
                        disabled={atCap || totalFunds < rank.hireCost}
                        onClick={() => onAction(`hire_combat:${rank.id}`)}
                        className="bg-rose-600 hover:bg-rose-500 disabled:opacity-30 text-white px-3 py-1.5 rounded-lg font-mono font-bold shrink-0 cursor-pointer"
                      >
                        {atCap ? 'MAX' : `$${rank.hireCost.toLocaleString()}`}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Distribution Network (4 Ranks) */}
            <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-4 space-y-2.5">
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

                    {!unlocked ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400 shrink-0">
                        <Lock className="w-3 h-3" />
                        Cargo Lv.{rank.minCargoLevel + 1}
                      </span>
                    ) : (
                      <button
                        disabled={atCap || totalFunds < rank.hireCost}
                        onClick={() => onAction(`hire_runner_rank:${rank.id}`)}
                        className="bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white px-3 py-1.5 rounded-lg font-mono font-bold shrink-0 cursor-pointer"
                      >
                        {atCap ? 'MAX' : `$${rank.hireCost.toLocaleString()}`}
                      </button>
                    )}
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
          {/* Armory vs Ammo Depot Infrastructure Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Armory (Expensive Weapons Storage) */}
            <div className="bg-zinc-900/90 border border-rose-500/35 rounded-xl p-3.5 space-y-2">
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
                {nextArmory && (
                  <button
                    disabled={totalFunds < nextArmory.cost}
                    onClick={() => onAction('upgrade_armory')}
                    className="bg-rose-600 hover:bg-rose-500 disabled:opacity-30 text-white px-3 py-1.5 rounded-lg font-mono font-bold shrink-0 cursor-pointer"
                  >
                    Lv.{nextArmory.level + 1} (${nextArmory.cost.toLocaleString()})
                  </button>
                )}
              </div>

              <div className="space-y-1 font-mono text-[11px]">
                <div className="flex justify-between text-zinc-300">
                  <span>
                    {isAr ? 'سعة الأسلحة:' : 'Weapon Slots:'} {usedWeapons} / {armory.weaponCapacity}
                  </span>
                  <span className="text-zinc-400">
                    ${armory.dailyUpkeep.toLocaleString()}/d • -{Math.round(armory.repairDiscount * 100)}%{' '}
                    {isAr ? 'صيانة' : 'Repair'}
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
                {nextAmmoDepot && (
                  <button
                    disabled={totalFunds < nextAmmoDepot.cost}
                    onClick={() => onAction('upgrade_ammo_depot')}
                    className="bg-amber-600 hover:bg-amber-500 disabled:opacity-30 text-zinc-950 px-3 py-1.5 rounded-lg font-mono font-bold shrink-0 cursor-pointer"
                  >
                    Lv.{nextAmmoDepot.level + 1} (${nextAmmoDepot.cost.toLocaleString()})
                  </button>
                )}
              </div>

              <div className="space-y-1 font-mono text-[11px]">
                <div className="flex justify-between text-zinc-300">
                  <span>
                    {isAr ? 'سعة الذخيرة:' : 'Ammo Capacity:'} {usedAmmo} / {ammoDepot.ammoCapacity}
                  </span>
                  <span className="text-zinc-400">
                    ${ammoDepot.dailyUpkeep.toLocaleString()}/d • -{Math.round(ammoDepot.ammoDiscount * 100)}%{' '}
                    {isAr ? 'ذخيرة' : 'Ammo'}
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
                  disabled={estRestockAllRounds <= 0 || totalFunds < estRestockAllCost}
                  onClick={() => onAction('restock_all_ammo')}
                  className="bg-amber-600 hover:bg-amber-500 disabled:opacity-30 text-zinc-950 px-3 py-1 rounded-lg font-bold font-mono cursor-pointer"
                >
                  {isAr
                    ? `تعبئة كل الذخيرة ($${estRestockAllCost.toLocaleString()})`
                    : `Restock All ($${estRestockAllCost.toLocaleString()})`}
                </button>
                <button
                  disabled={totalMaintainAllCost <= 0 || totalFunds < totalMaintainAllCost}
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
              const restockCost = getWeaponRestockCost(w.id, norm.ammoDepotLevel);
              const maintainCost = getWeaponMaintainCost(w.id, st, norm.armoryLevel);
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
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 font-mono text-[11px]">
                      <button
                        disabled={armoryFull || totalFunds < w.unitCost}
                        onClick={() => onAction(`buy_weapon:${w.id}`)}
                        className="col-span-2 sm:col-span-1 min-h-[40px] sm:min-h-0 bg-rose-600 hover:bg-rose-500 disabled:opacity-30 text-white py-1.5 px-2 rounded-lg font-bold cursor-pointer"
                      >
                        {armoryFull
                          ? isAr
                            ? 'المخزن ممتلئ'
                            : 'Full'
                          : `${isAr ? 'شراء' : 'Buy'} $${w.unitCost.toLocaleString()}`}
                      </button>

                      <button
                        disabled={freeAmmoSpace <= 0 || totalFunds < restockCost}
                        onClick={() => onAction(`restock_ammo:${w.id}`)}
                        className="min-h-[40px] sm:min-h-0 bg-amber-600/25 hover:bg-amber-600/40 disabled:opacity-30 text-amber-200 border border-amber-500/40 py-1.5 px-2 rounded-lg font-bold cursor-pointer"
                      >
                        +{Math.min(w.ammoPackSize, freeAmmoSpace || w.ammoPackSize)} ($
                        {restockCost.toLocaleString()})
                      </button>

                      <button
                        disabled={
                          st.qty <= 0 || st.condition >= 100 || totalFunds < maintainCost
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
          <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-4 space-y-2.5">
            <h3 className="font-bold text-sm text-zinc-100">
              {isAr ? 'المتخصصون (Specialists)' : 'Key Specialists'}
            </h3>

            <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 p-3 rounded-lg">
              <div>
                <div className="font-bold text-zinc-200">
                  {isAr ? 'سائق هروب محترف' : 'Getaway Driver'}
                </div>
                <div className="text-zinc-500">
                  +24% Escape • ${GANG_PRICES.driverDailyWage}/d
                </div>
              </div>
              {norm.hasDriver ? (
                <span className="text-emerald-400 font-bold">{isAr ? 'معيّن ✓' : 'Hired ✓'}</span>
              ) : (
                <button
                  disabled={totalFunds < GANG_PRICES.driverHire}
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
                  -35% Fines & Strong Trial Defense • ${GANG_PRICES.lawyerDailyWage}/d
                </div>
              </div>
              {norm.hasLawyer ? (
                <span className="text-emerald-400 font-bold">{isAr ? 'معيّن ✓' : 'Hired ✓'}</span>
              ) : (
                <button
                  disabled={totalFunds < GANG_PRICES.lawyerHire}
                  onClick={() => onAction('hire_lawyer')}
                  className="bg-purple-600 hover:bg-purple-500 disabled:opacity-30 text-white px-3 py-1.5 rounded-lg font-mono font-bold cursor-pointer"
                >
                  ${GANG_PRICES.lawyerHire.toLocaleString()}
                </button>
              )}
            </div>
          </div>

          <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-4 space-y-2.5">
            <h3 className="font-bold text-sm text-zinc-100">
              {isAr ? 'معدات الهروب التكتيكي' : 'Tactical Escape Gear'}
            </h3>
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
              <button
                disabled={norm.hasSafeHouse || totalFunds < GANG_PRICES.safeHouseCost}
                onClick={() => onAction('buy_safehouse')}
                className="p-2.5 sm:p-3 rounded-lg border border-zinc-700 bg-zinc-950 hover:bg-zinc-800 disabled:opacity-40 text-center cursor-pointer"
              >
                <ShieldAlert className="w-5 h-5 mx-auto mb-1 text-emerald-400" />
                <div className="font-bold">{isAr ? 'مخبأ سري' : 'Safe House'}</div>
                <div className="text-[10px] text-zinc-400 mt-0.5">+16% Escape</div>
                <div className="text-[11px] font-mono text-emerald-300 mt-1">
                  {norm.hasSafeHouse ? '✓' : `$${GANG_PRICES.safeHouseCost / 1000}K`}
                </div>
              </button>

              <button
                disabled={norm.hasFakePassport || totalFunds < GANG_PRICES.fakePassportCost}
                onClick={() => onAction('buy_passport')}
                className="p-2.5 sm:p-3 rounded-lg border border-zinc-700 bg-zinc-950 hover:bg-zinc-800 disabled:opacity-40 text-center cursor-pointer"
              >
                <ShieldAlert className="w-5 h-5 mx-auto mb-1 text-sky-400" />
                <div className="font-bold">{isAr ? 'جواز مزور' : 'Fake Passport'}</div>
                <div className="text-[10px] text-zinc-400 mt-0.5">+14% & Flights</div>
                <div className="text-[11px] font-mono text-sky-300 mt-1">
                  {norm.hasFakePassport ? '✓' : `$${GANG_PRICES.fakePassportCost / 1000}K`}
                </div>
              </button>

              <button
                disabled={norm.hasEscapeVehicle || totalFunds < GANG_PRICES.escapeVehicleCost}
                onClick={() => onAction('buy_vehicle')}
                className="p-2.5 sm:p-3 rounded-lg border border-zinc-700 bg-zinc-950 hover:bg-zinc-800 disabled:opacity-40 text-center cursor-pointer"
              >
                <ShieldAlert className="w-5 h-5 mx-auto mb-1 text-amber-400" />
                <div className="font-bold">{isAr ? 'مركبة هروب' : 'Escape Rig'}</div>
                <div className="text-[10px] text-zinc-400 mt-0.5">+14% Escape</div>
                <div className="text-[11px] font-mono text-amber-300 mt-1">
                  {norm.hasEscapeVehicle ? '✓' : `$${GANG_PRICES.escapeVehicleCost / 1000}K`}
                </div>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};