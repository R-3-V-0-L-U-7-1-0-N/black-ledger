import React from 'react';
import { ArrowUpCircle, Crosshair, HeartHandshake, ShieldAlert, Users } from 'lucide-react';
import {
  CARGO_UPGRADES,
  ENFORCER_TIERS,
  GANG_PRICES,
  RUNNER_TIERS,
  getMaxEnforcers,
  getMaxRunners,
  getMaxWeaponsPerCategory,
} from '../data/upgrades';
import { GameState, Lang } from '../engine/types';
import { GangActionType } from '../engine/turnProcessor';
import { getActiveFirepower, getEscapeChance } from '../engine/combat';

interface Props {
  state: GameState;
  lang: Lang;
  onAction: (action: GangActionType) => void;
}

export const GangTab: React.FC<Props> = ({ state, lang, onAction }) => {
  const isAr = lang === 'ar';
  const totalFunds = state.dirtyCash + state.cleanCash + state.bank.checking;
  const firepower = getActiveFirepower(state);
  const escapeOdds = getEscapeChance(state, true);
  const heavyTransit = CARGO_UPGRADES[state.cargoLevel]?.allowsHeavyWeaponTransit;

  const maxRunners = getMaxRunners(state.cargoLevel);
  const maxEnforcers = getMaxEnforcers(state.frontLevel);
  const maxWeapons = getMaxWeaponsPerCategory(state.gang.enforcers);

  const runnerTierNum = state.gang.runnerTier || 1;
  const enforcerTierNum = state.gang.enforcerTier || 1;
  const currentRunnerTier = RUNNER_TIERS[Math.min(RUNNER_TIERS.length - 1, runnerTierNum - 1)];
  const nextRunnerTier = RUNNER_TIERS[runnerTierNum];
  const currentEnforcerTier =
    ENFORCER_TIERS[Math.min(ENFORCER_TIERS.length - 1, enforcerTierNum - 1)];
  const nextEnforcerTier = ENFORCER_TIERS[enforcerTierNum];

  const bonusCost =
    Math.max(1, state.gang.runners + state.gang.enforcers) *
    GANG_PRICES.bonusCostPerMember;

  return (
    <div className="space-y-4 text-xs">
      {/* Gang Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3">
          <div className="text-zinc-400">{isAr ? 'القوة النارية المتاحة' : 'Active Firepower'}</div>
          <div className="text-lg font-mono font-bold text-rose-400">
            {firepower}{' '}
            <span className="text-[11px] text-zinc-400">
              ({currentEnforcerTier.multiplier}x)
            </span>
          </div>
        </div>
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3">
          <div className="text-zinc-400">{isAr ? 'فرصة الهروب (FBI)' : 'FBI Escape Odds'}</div>
          <div className="text-lg font-mono font-bold text-emerald-400">{escapeOdds}%</div>
        </div>
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3">
          <div className="text-zinc-400">{isAr ? 'ولاء العصابة' : 'Gang Loyalty'}</div>
          <div className="text-lg font-mono font-bold text-amber-300">{state.gang.loyalty}%</div>
        </div>
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3">
          <div className="text-zinc-400">{isAr ? 'نقل السلاح الثقيل دوليًا' : 'Heavy Weapon Transit'}</div>
          <div
            className={`text-sm font-bold mt-1 ${
              heavyTransit ? 'text-emerald-400' : 'text-zinc-500'
            }`}
          >
            {heavyTransit ? (isAr ? 'مفعّل' : 'Unlocked') : isAr ? 'محصور في المقر (HQ)' : 'HQ Only'}
          </div>
        </div>
      </div>

      {/* Tier Quality Upgrades (Efficiency instead of endless armies) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="bg-sky-950/20 border border-sky-500/30 rounded-xl p-3.5 flex items-center justify-between gap-2">
          <div>
            <div className="font-bold text-sky-300 flex items-center gap-1">
              <ArrowUpCircle className="w-4 h-4" />
              {isAr
                ? `تطوير الموزعين (Tier ${runnerTierNum}/4): ${currentRunnerTier.nameAr}`
                : `Runner Tier (${runnerTierNum}/4): ${currentRunnerTier.nameEn}`}
            </div>
            <div className="text-[11px] text-zinc-400 mt-0.5">
              {nextRunnerTier
                ? isAr
                  ? `التالي: ${nextRunnerTier.nameAr} — ${nextRunnerTier.descAr}`
                  : `Next: ${nextRunnerTier.nameEn} — ${nextRunnerTier.descEn}`
                : isAr
                ? 'أقصى مستوى كفاءة للموزعين!'
                : 'Max Runner efficiency reached!'}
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

        <div className="bg-rose-950/20 border border-rose-500/30 rounded-xl p-3.5 flex items-center justify-between gap-2">
          <div>
            <div className="font-bold text-rose-300 flex items-center gap-1">
              <ArrowUpCircle className="w-4 h-4" />
              {isAr
                ? `تطوير الحراس (Tier ${enforcerTierNum}/4): ${currentEnforcerTier.nameAr}`
                : `Enforcer Tier (${enforcerTierNum}/4): ${currentEnforcerTier.nameEn}`}
            </div>
            <div className="text-[11px] text-zinc-400 mt-0.5">
              {nextEnforcerTier
                ? isAr
                  ? `التالي: ${nextEnforcerTier.nameAr} — ${nextEnforcerTier.descAr}`
                  : `Next: ${nextEnforcerTier.nameEn} — ${nextEnforcerTier.descEn}`
                : isAr
                ? 'أقصى مستوى قتالي للحراس!'
                : 'Max Enforcer combat tier reached!'}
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
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Roster */}
        <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-zinc-100 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-sky-400" />
              {isAr ? 'تشكيل العصابة (بسقف واقعي)' : 'Gang Roster (Capped)'}
            </h3>
            <button
              disabled={totalFunds < bonusCost}
              onClick={() => onAction('pay_bonus')}
              className="flex items-center gap-1 bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-30 text-amber-300 border border-amber-500/30 px-2.5 py-1 rounded-lg cursor-pointer"
            >
              <HeartHandshake className="w-3.5 h-3.5" />
              {isAr
                ? `مكافأة ولاء ($${bonusCost.toLocaleString()})`
                : `Bonus ($${bonusCost.toLocaleString()})`}
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 p-2.5 rounded-lg">
              <div>
                <div className="font-bold text-zinc-200">
                  {isAr
                    ? `موزّعون (Runners): ${state.gang.runners} / ${maxRunners}`
                    : `Runners: ${state.gang.runners} / ${maxRunners}`}
                </div>
                <div className="text-zinc-500">
                  +{Math.round(GANG_PRICES.runnerCargoBonus * currentRunnerTier.multiplier)} Cargo • $
                  {GANG_PRICES.runnerDailyWage + currentRunnerTier.extraWagePerMember}/d{' '}
                  <span className="text-zinc-600">
                    ({isAr ? 'الحد يزيد مع اللوجستيات' : 'Cap scales w/ Cargo'})
                  </span>
                </div>
              </div>
              <button
                disabled={state.gang.runners >= maxRunners || totalFunds < GANG_PRICES.runnerHire}
                onClick={() => onAction('hire_runner')}
                className="bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white px-3 py-1 rounded-lg font-mono cursor-pointer"
              >
                {state.gang.runners >= maxRunners
                  ? 'MAX'
                  : `+$${GANG_PRICES.runnerHire.toLocaleString()}`}
              </button>
            </div>

            <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 p-2.5 rounded-lg">
              <div>
                <div className="font-bold text-zinc-200">
                  {isAr
                    ? `حراس مسلحون (Enforcers): ${state.gang.enforcers} / ${maxEnforcers}`
                    : `Enforcers: ${state.gang.enforcers} / ${maxEnforcers}`}
                </div>
                <div className="text-zinc-500">
                  +{Math.round(GANG_PRICES.enforcerFirepower * currentEnforcerTier.multiplier)}{' '}
                  Firepower • ${GANG_PRICES.enforcerDailyWage + currentEnforcerTier.extraWagePerMember}/d{' '}
                  <span className="text-zinc-600">
                    ({isAr ? 'الحد يزيد مع الواجهة' : 'Cap scales w/ Front'})
                  </span>
                </div>
              </div>
              <button
                disabled={
                  state.gang.enforcers >= maxEnforcers || totalFunds < GANG_PRICES.enforcerHire
                }
                onClick={() => onAction('hire_enforcer')}
                className="bg-rose-600 hover:bg-rose-500 disabled:opacity-30 text-white px-3 py-1 rounded-lg font-mono cursor-pointer"
              >
                {state.gang.enforcers >= maxEnforcers
                  ? 'MAX'
                  : `+$${GANG_PRICES.enforcerHire.toLocaleString()}`}
              </button>
            </div>

            <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 p-2.5 rounded-lg">
              <div>
                <div className="font-bold text-zinc-200">
                  {isAr ? 'سائق هروب محترف' : 'Getaway Driver'}
                </div>
                <div className="text-zinc-500">
                  +24% Escape • ${GANG_PRICES.driverDailyWage}/d
                </div>
              </div>
              {state.gang.hasDriver ? (
                <span className="text-emerald-400 font-bold">{isAr ? 'معيّن' : 'Hired'}</span>
              ) : (
                <button
                  disabled={totalFunds < GANG_PRICES.driverHire}
                  onClick={() => onAction('hire_driver')}
                  className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white px-3 py-1 rounded-lg font-mono cursor-pointer"
                >
                  ${GANG_PRICES.driverHire.toLocaleString()}
                </button>
              )}
            </div>

            <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 p-2.5 rounded-lg">
              <div>
                <div className="font-bold text-zinc-200">
                  {isAr ? 'محامي فاسد (Fixer)' : 'Corrupt Lawyer'}
                </div>
                <div className="text-zinc-500">
                  -35% Fines & Strong Trial Defense • ${GANG_PRICES.lawyerDailyWage}/d
                </div>
              </div>
              {state.gang.hasLawyer ? (
                <span className="text-emerald-400 font-bold">{isAr ? 'معيّن' : 'Hired'}</span>
              ) : (
                <button
                  disabled={totalFunds < GANG_PRICES.lawyerHire}
                  onClick={() => onAction('hire_lawyer')}
                  className="bg-purple-600 hover:bg-purple-500 disabled:opacity-30 text-white px-3 py-1 rounded-lg font-mono cursor-pointer"
                >
                  ${GANG_PRICES.lawyerHire.toLocaleString()}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Arsenal & Escape Gear */}
        <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-zinc-100 flex items-center gap-1.5">
              <Crosshair className="w-4 h-4 text-rose-400" />
              {isAr ? 'ترسانة الأسلحة ومعدات الهروب' : 'Arsenal & Escape Gear'}
            </h3>
            <span className="text-[11px] text-zinc-400 font-mono">
              {isAr ? `الحد لكل فئة: ${maxWeapons}` : `Cap/Type: ${maxWeapons}`}
            </span>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 p-2.5 rounded-lg">
              <div>
                <div className="font-bold text-zinc-200">
                  {isAr
                    ? `مسدسات 9mm (محمولة): ${state.gang.lightWeapons} / ${maxWeapons}`
                    : `9mm Pistols (Portable): ${state.gang.lightWeapons} / ${maxWeapons}`}
                </div>
                <div className="text-zinc-500">+{GANG_PRICES.lightWeaponPower} Base Firepower</div>
              </div>
              <button
                disabled={
                  state.gang.lightWeapons >= maxWeapons ||
                  totalFunds < GANG_PRICES.lightWeaponCost
                }
                onClick={() => onAction('buy_light')}
                className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-zinc-100 px-3 py-1 rounded-lg font-mono cursor-pointer"
              >
                {state.gang.lightWeapons >= maxWeapons
                  ? 'MAX'
                  : `$${GANG_PRICES.lightWeaponCost.toLocaleString()}`}
              </button>
            </div>

            <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 p-2.5 rounded-lg">
              <div>
                <div className="font-bold text-zinc-200">
                  {isAr
                    ? `رشاشات SMG (مقر HQ): ${state.gang.mediumWeapons} / ${maxWeapons}`
                    : `SMGs / Shotguns (HQ): ${state.gang.mediumWeapons} / ${maxWeapons}`}
                </div>
                <div className="text-zinc-500">+{GANG_PRICES.mediumWeaponPower} Base Firepower</div>
              </div>
              <button
                disabled={
                  state.gang.mediumWeapons >= maxWeapons ||
                  totalFunds < GANG_PRICES.mediumWeaponCost
                }
                onClick={() => onAction('buy_medium')}
                className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-zinc-100 px-3 py-1 rounded-lg font-mono cursor-pointer"
              >
                {state.gang.mediumWeapons >= maxWeapons
                  ? 'MAX'
                  : `$${GANG_PRICES.mediumWeaponCost.toLocaleString()}`}
              </button>
            </div>

            <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 p-2.5 rounded-lg">
              <div>
                <div className="font-bold text-zinc-200">
                  {isAr
                    ? `بنادق ثقيلة + دروع (HQ): ${state.gang.heavyWeapons} / ${maxWeapons}`
                    : `Assault Rifles + Kevlar (HQ): ${state.gang.heavyWeapons} / ${maxWeapons}`}
                </div>
                <div className="text-zinc-500">+{GANG_PRICES.heavyWeaponPower} Base Firepower</div>
              </div>
              <button
                disabled={
                  state.gang.heavyWeapons >= maxWeapons ||
                  totalFunds < GANG_PRICES.heavyWeaponCost
                }
                onClick={() => onAction('buy_heavy')}
                className="bg-rose-700 hover:bg-rose-600 disabled:opacity-30 text-white px-3 py-1 rounded-lg font-mono cursor-pointer"
              >
                {state.gang.heavyWeapons >= maxWeapons
                  ? 'MAX'
                  : `$${GANG_PRICES.heavyWeaponCost.toLocaleString()}`}
              </button>
            </div>

            <div className="pt-2 border-t border-zinc-800 grid grid-cols-3 gap-2">
              <button
                disabled={state.gang.hasSafeHouse || totalFunds < GANG_PRICES.safeHouseCost}
                onClick={() => onAction('buy_safehouse')}
                className="p-2 rounded-lg border border-zinc-700 bg-zinc-950 hover:bg-zinc-800 disabled:opacity-40 text-center cursor-pointer"
              >
                <ShieldAlert className="w-4 h-4 mx-auto mb-1 text-emerald-400" />
                <div className="font-bold">{isAr ? 'مخبأ سري' : 'Safe House'}</div>
                <div className="text-[10px] text-zinc-400">
                  {state.gang.hasSafeHouse ? '✓' : `$${GANG_PRICES.safeHouseCost / 1000}K`}
                </div>
              </button>

              <button
                disabled={state.gang.hasFakePassport || totalFunds < GANG_PRICES.fakePassportCost}
                onClick={() => onAction('buy_passport')}
                className="p-2 rounded-lg border border-zinc-700 bg-zinc-950 hover:bg-zinc-800 disabled:opacity-40 text-center cursor-pointer"
              >
                <ShieldAlert className="w-4 h-4 mx-auto mb-1 text-sky-400" />
                <div className="font-bold">{isAr ? 'جواز مزور' : 'Fake Passport'}</div>
                <div className="text-[10px] text-zinc-400">
                  {state.gang.hasFakePassport ? '✓' : `$${GANG_PRICES.fakePassportCost / 1000}K`}
                </div>
              </button>

              <button
                disabled={
                  state.gang.hasEscapeVehicle || totalFunds < GANG_PRICES.escapeVehicleCost
                }
                onClick={() => onAction('buy_vehicle')}
                className="p-2 rounded-lg border border-zinc-700 bg-zinc-950 hover:bg-zinc-800 disabled:opacity-40 text-center cursor-pointer"
              >
                <ShieldAlert className="w-4 h-4 mx-auto mb-1 text-amber-400" />
                <div className="font-bold">{isAr ? 'مركبة هروب' : 'Escape Rig'}</div>
                <div className="text-[10px] text-zinc-400">
                  {state.gang.hasEscapeVehicle ? '✓' : `$${GANG_PRICES.escapeVehicleCost / 1000}K`}
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};