import React from 'react';
import { Crosshair, HeartHandshake, ShieldAlert, Users } from 'lucide-react';
import { CARGO_UPGRADES, GANG_PRICES } from '../data/upgrades';
import { GameState, Lang } from '../engine/types';
import { getActiveFirepower, getEscapeChance } from '../engine/combat';

interface Props {
  state: GameState;
  lang: Lang;
  onAction: (
    action:
      | 'hire_runner'
      | 'hire_enforcer'
      | 'hire_driver'
      | 'hire_lawyer'
      | 'pay_bonus'
      | 'buy_light'
      | 'buy_medium'
      | 'buy_heavy'
      | 'buy_safehouse'
      | 'buy_passport'
      | 'buy_vehicle'
  ) => void;
}

export const GangTab: React.FC<Props> = ({ state, lang, onAction }) => {
  const isAr = lang === 'ar';
  const totalCash = state.dirtyCash + state.cleanCash;
  const firepower = getActiveFirepower(state);
  const escapeOdds = getEscapeChance(state, true);
  const heavyTransit = CARGO_UPGRADES[state.cargoLevel]?.allowsHeavyWeaponTransit;
  const bonusCost =
    Math.max(1, state.gang.runners + state.gang.enforcers) *
    GANG_PRICES.bonusCostPerMember;

  return (
    <div className="space-y-4 text-xs">
      {/* Gang Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3">
          <div className="text-zinc-400">{isAr ? 'القوة النارية المتاحة' : 'Active Firepower'}</div>
          <div className="text-lg font-mono font-bold text-rose-400">{firepower}</div>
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
          <div className={`text-sm font-bold mt-1 ${heavyTransit ? 'text-emerald-400' : 'text-zinc-500'}`}>
            {heavyTransit ? (isAr ? 'مفعّل' : 'Unlocked') : isAr ? 'محصور في المقر (HQ)' : 'HQ Only'}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Roster */}
        <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-zinc-100 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-sky-400" />
              {isAr ? 'تشكيل العصابة' : 'Gang Roster'}
            </h3>
            <button
              disabled={totalCash < bonusCost}
              onClick={() => onAction('pay_bonus')}
              className="flex items-center gap-1 bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-30 text-amber-300 border border-amber-500/30 px-2.5 py-1 rounded-lg cursor-pointer"
            >
              <HeartHandshake className="w-3.5 h-3.5" />
              {isAr ? `مكافأة ولاء ($${bonusCost.toLocaleString()})` : `Bonus ($${bonusCost.toLocaleString()})`}
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 p-2.5 rounded-lg">
              <div>
                <div className="font-bold text-zinc-200">
                  {isAr ? `موزّعون (Runners): ${state.gang.runners}` : `Runners: ${state.gang.runners}`}
                </div>
                <div className="text-zinc-500">+40 Cargo • ${GANG_PRICES.runnerDailyWage}/d</div>
              </div>
              <button
                disabled={totalCash < GANG_PRICES.runnerHire}
                onClick={() => onAction('hire_runner')}
                className="bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white px-3 py-1 rounded-lg font-mono cursor-pointer"
              >
                +${GANG_PRICES.runnerHire.toLocaleString()}
              </button>
            </div>

            <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 p-2.5 rounded-lg">
              <div>
                <div className="font-bold text-zinc-200">
                  {isAr ? `حراس مسلحون (Enforcers): ${state.gang.enforcers}` : `Enforcers: ${state.gang.enforcers}`}
                </div>
                <div className="text-zinc-500">+12 Firepower • ${GANG_PRICES.enforcerDailyWage}/d</div>
              </div>
              <button
                disabled={totalCash < GANG_PRICES.enforcerHire}
                onClick={() => onAction('hire_enforcer')}
                className="bg-rose-600 hover:bg-rose-500 disabled:opacity-30 text-white px-3 py-1 rounded-lg font-mono cursor-pointer"
              >
                +${GANG_PRICES.enforcerHire.toLocaleString()}
              </button>
            </div>

            <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 p-2.5 rounded-lg">
              <div>
                <div className="font-bold text-zinc-200">
                  {isAr ? 'سائق هروب محترف' : 'Getaway Driver'}
                </div>
                <div className="text-zinc-500">+25% Escape • ${GANG_PRICES.driverDailyWage}/d</div>
              </div>
              {state.gang.hasDriver ? (
                <span className="text-emerald-400 font-bold">{isAr ? 'معيّن' : 'Hired'}</span>
              ) : (
                <button
                  disabled={totalCash < GANG_PRICES.driverHire}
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
                <div className="text-zinc-500">-35% Bribes/Bail & Heat Cool • ${GANG_PRICES.lawyerDailyWage}/d</div>
              </div>
              {state.gang.hasLawyer ? (
                <span className="text-emerald-400 font-bold">{isAr ? 'معيّن' : 'Hired'}</span>
              ) : (
                <button
                  disabled={totalCash < GANG_PRICES.lawyerHire}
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
          <h3 className="font-bold text-sm text-zinc-100 flex items-center gap-1.5">
            <Crosshair className="w-4 h-4 text-rose-400" />
            {isAr ? 'ترسانة الأسلحة ومعدات الهروب' : 'Arsenal & Escape Gear'}
          </h3>

          <div className="space-y-2">
            <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 p-2.5 rounded-lg">
              <div>
                <div className="font-bold text-zinc-200">
                  {isAr ? `مسدسات 9mm (محمولة): ${state.gang.lightWeapons}` : `9mm Pistols (Portable): ${state.gang.lightWeapons}`}
                </div>
                <div className="text-zinc-500">+4 Firepower</div>
              </div>
              <button
                disabled={totalCash < GANG_PRICES.lightWeaponCost}
                onClick={() => onAction('buy_light')}
                className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-zinc-100 px-3 py-1 rounded-lg font-mono cursor-pointer"
              >
                ${GANG_PRICES.lightWeaponCost.toLocaleString()}
              </button>
            </div>

            <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 p-2.5 rounded-lg">
              <div>
                <div className="font-bold text-zinc-200">
                  {isAr ? `رشاشات SMG (مقر HQ): ${state.gang.mediumWeapons}` : `SMGs / Shotguns (HQ): ${state.gang.mediumWeapons}`}
                </div>
                <div className="text-zinc-500">+12 Firepower</div>
              </div>
              <button
                disabled={totalCash < GANG_PRICES.mediumWeaponCost}
                onClick={() => onAction('buy_medium')}
                className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-zinc-100 px-3 py-1 rounded-lg font-mono cursor-pointer"
              >
                ${GANG_PRICES.mediumWeaponCost.toLocaleString()}
              </button>
            </div>

            <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 p-2.5 rounded-lg">
              <div>
                <div className="font-bold text-zinc-200">
                  {isAr ? `بنادق ثقيلة + دروع (HQ): ${state.gang.heavyWeapons}` : `Assault Rifles + Kevlar (HQ): ${state.gang.heavyWeapons}`}
                </div>
                <div className="text-zinc-500">+28 Firepower</div>
              </div>
              <button
                disabled={totalCash < GANG_PRICES.heavyWeaponCost}
                onClick={() => onAction('buy_heavy')}
                className="bg-rose-700 hover:bg-rose-600 disabled:opacity-30 text-white px-3 py-1 rounded-lg font-mono cursor-pointer"
              >
                ${GANG_PRICES.heavyWeaponCost.toLocaleString()}
              </button>
            </div>

            <div className="pt-2 border-t border-zinc-800 grid grid-cols-3 gap-2">
              <button
                disabled={state.gang.hasSafeHouse || totalCash < GANG_PRICES.safeHouseCost}
                onClick={() => onAction('buy_safehouse')}
                className="p-2 rounded-lg border border-zinc-700 bg-zinc-950 hover:bg-zinc-800 disabled:opacity-40 text-center cursor-pointer"
              >
                <ShieldAlert className="w-4 h-4 mx-auto mb-1 text-emerald-400" />
                <div className="font-bold">{isAr ? 'مخبأ سري' : 'Safe House'}</div>
                <div className="text-[10px] text-zinc-400">
                  {state.gang.hasSafeHouse ? '✓' : `$${(GANG_PRICES.safeHouseCost / 1000)}K`}
                </div>
              </button>

              <button
                disabled={state.gang.hasFakePassport || totalCash < GANG_PRICES.fakePassportCost}
                onClick={() => onAction('buy_passport')}
                className="p-2 rounded-lg border border-zinc-700 bg-zinc-950 hover:bg-zinc-800 disabled:opacity-40 text-center cursor-pointer"
              >
                <ShieldAlert className="w-4 h-4 mx-auto mb-1 text-sky-400" />
                <div className="font-bold">{isAr ? 'جواز مزور' : 'Fake Passport'}</div>
                <div className="text-[10px] text-zinc-400">
                  {state.gang.hasFakePassport ? '✓' : `$${(GANG_PRICES.fakePassportCost / 1000)}K`}
                </div>
              </button>

              <button
                disabled={state.gang.hasEscapeVehicle || totalCash < GANG_PRICES.escapeVehicleCost}
                onClick={() => onAction('buy_vehicle')}
                className="p-2 rounded-lg border border-zinc-700 bg-zinc-950 hover:bg-zinc-800 disabled:opacity-40 text-center cursor-pointer"
              >
                <ShieldAlert className="w-4 h-4 mx-auto mb-1 text-amber-400" />
                <div className="font-bold">{isAr ? 'مركبة هروب' : 'Escape Rig'}</div>
                <div className="text-[10px] text-zinc-400">
                  {state.gang.hasEscapeVehicle ? '✓' : `$${(GANG_PRICES.escapeVehicleCost / 1000)}K`}
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};