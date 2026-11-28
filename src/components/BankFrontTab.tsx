import React, { useState } from 'react';
import { Building2, Landmark, Lock, Package, Shield, Unlock } from 'lucide-react';
import {
  BANK_CONSTANTS,
  CARGO_UPGRADES,
  CD_OPTIONS,
  FRONT_UPGRADES,
} from '../data/upgrades';
import { GameState, Lang } from '../engine/types';

interface Props {
  state: GameState;
  lang: Lang;
  onLaunder: (amount: number) => void;
  onUpgradeFront: () => void;
  onUpgradeCargo: () => void;
  onDepositChecking: (amount: number) => void;
  onWithdrawChecking: (amount: number) => void;
  onOpenCD: (amount: number, termDays: number) => void;
  onBreakCD: (id: string) => void;
  onBuyBond: (kind: 'gov' | 'corp', amount: number) => void;
  onSellBond: (id: string) => void;
  onUnlockOffshore: () => void;
  onDepositOffshore: (amount: number) => void;
  onWithdrawOffshore: (amount: number) => void;
  onEmergencyLoan: () => void;
  onStreetHustle: () => void;
}

export const BankFrontTab: React.FC<Props> = ({
  state,
  lang,
  onLaunder,
  onUpgradeFront,
  onUpgradeCargo,
  onDepositChecking,
  onWithdrawChecking,
  onOpenCD,
  onBreakCD,
  onBuyBond,
  onSellBond,
  onUnlockOffshore,
  onDepositOffshore,
  onWithdrawOffshore,
  onEmergencyLoan,
  onStreetHustle,
}) => {
  const isAr = lang === 'ar';
  const [launderAmt, setLaunderAmt] = useState(5000);
  const [bankAmt, setBankAmt] = useState(5000);
  const [cdTerm, setCdTerm] = useState(30);

  const front = FRONT_UPGRADES[state.frontLevel];
  const nextFront = FRONT_UPGRADES[state.frontLevel + 1];
  const cargo = CARGO_UPGRADES[state.cargoLevel];
  const nextCargo = CARGO_UPGRADES[state.cargoLevel + 1];

  const pocketCash = state.dirtyCash + state.cleanCash;
  const upgradeFunds = pocketCash + state.bank.checking;
  const bankInvestable = state.cleanCash + state.bank.checking;

  return (
    <div className="space-y-4 text-xs">
      {/* Emergency Survival (Loan Shark & Street Hustle) */}
      <div className="bg-rose-950/30 border border-rose-500/30 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-sm text-rose-400">
            {isAr
              ? 'طوارئ السيولة (المرابي وشغلانة الشارع)'
              : 'Emergency Cash (Loan Shark & Hustle)'}
          </h3>
          <p className="text-zinc-400 text-[11px]">
            {isAr
              ? `الدين الحالي: $${state.debt.toLocaleString()} • لو فلوسك صفّرت تقدر ترجع للسوق من هنا.`
              : `Current Debt: $${state.debt.toLocaleString()} • Never get soft-locked at $0.`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            disabled={state.difficulty === 'legendary'}
            onClick={onEmergencyLoan}
            className="bg-rose-600 hover:bg-rose-500 disabled:opacity-30 text-white px-3 py-1.5 rounded-lg font-bold cursor-pointer"
          >
            {isAr ? 'قرض طوارئ (+$3,000)' : 'Loan Shark (+$3,000)'}
          </button>
          <button
            disabled={
              state.difficulty === 'hard' ||
              state.difficulty === 'legendary' ||
              state.hustledToday ||
              pocketCash >= 500 ||
              Object.keys(state.inventory).length > 0
            }
            onClick={onStreetHustle}
            className="bg-amber-600 hover:bg-amber-500 disabled:opacity-30 text-zinc-950 px-3 py-1.5 rounded-lg font-bold cursor-pointer"
          >
            {isAr
              ? 'شغلانة شارع (+$1,000 / +15% Heat)'
              : 'Street Hustle (+$1,000 / +15% Heat)'}
          </button>
        </div>
      </div>

      {/* Laundering & Front Empire */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-emerald-400 flex items-center gap-1.5">
              <Building2 className="w-4 h-4" />
              {isAr ? 'غسيل الأموال والواجهة الشرعية' : 'Money Laundering & Front'}
            </h3>
            <span className="font-mono text-zinc-400">Lv.{front.level + 1}/6</span>
          </div>

          <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 space-y-1">
            <div className="font-bold text-zinc-100">
              {isAr ? front.nameAr : front.nameEn}
            </div>
            <div className="text-zinc-400">{isAr ? front.descAr : front.descEn}</div>
            <div className="flex flex-wrap gap-3 pt-1 font-mono text-[11px] text-zinc-300">
              <span>
                {isAr ? 'الحد الآمن اليومي:' : 'Safe Cap:'} $
                {state.launderedToday.toLocaleString()} / $
                {front.dailyCap.toLocaleString()}
              </span>
              <span>
                {isAr ? 'العمولة:' : 'Fee:'} {Math.round(front.feeRate * 100)}%
              </span>
              <span>
                {isAr ? 'دخل سلبي:' : 'Passive:'} +$
                {front.passiveIncome.toLocaleString()}/d
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              min={100}
              step={1000}
              value={launderAmt}
              onChange={(e) => setLaunderAmt(Math.max(0, Number(e.target.value)))}
              className="bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 font-mono text-zinc-100 w-32"
            />
            <button
              disabled={state.dirtyCash <= 0}
              onClick={() => onLaunder(Math.min(launderAmt, state.dirtyCash))}
              className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white px-3 py-1.5 rounded-lg font-semibold cursor-pointer"
            >
              {isAr ? 'غسيل المبلغ' : 'Launder'}
            </button>
            <button
              disabled={state.dirtyCash <= 0}
              onClick={() =>
                onLaunder(
                  Math.min(
                    state.dirtyCash,
                    Math.max(0, front.dailyCap - state.launderedToday)
                  )
                )
              }
              className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-emerald-300 border border-emerald-500/30 px-2.5 py-1.5 rounded-lg cursor-pointer"
            >
              {isAr ? 'الحد الآمن' : 'Safe Max'}
            </button>
          </div>

          {nextFront ? (
            <div className="pt-2 border-t border-zinc-800 flex items-center justify-between gap-2">
              <div>
                <div className="text-zinc-300 font-semibold">
                  {isAr ? `الترقية: ${nextFront.nameAr}` : `Next: ${nextFront.nameEn}`}
                </div>
                <div className="text-[11px] text-zinc-500">
                  {isAr
                    ? `حد $${nextFront.dailyCap.toLocaleString()} • عمولة ${Math.round(
                        nextFront.feeRate * 100
                      )}%`
                    : `Cap $${nextFront.dailyCap.toLocaleString()} • Fee ${Math.round(
                        nextFront.feeRate * 100
                      )}%`}
                </div>
              </div>
              <button
                disabled={upgradeFunds < nextFront.cost}
                onClick={onUpgradeFront}
                className="bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white px-3 py-1.5 rounded-lg font-mono font-bold cursor-pointer"
              >
                ${nextFront.cost.toLocaleString()}
              </button>
            </div>
          ) : (
            <div className="text-emerald-400 font-bold pt-1">
              {isAr ? 'وصلت لأقصى مستوى للواجهات الشرعية!' : 'Max Front Tier Reached!'}
            </div>
          )}
        </div>

        {/* Cargo & Logistics */}
        <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-amber-400 flex items-center gap-1.5">
              <Package className="w-4 h-4" />
              {isAr ? 'اللوجستيات وسعة الشحن (Cargo)' : 'Logistics & Cargo Fleet'}
            </h3>
            <span className="font-mono text-zinc-400">Lv.{cargo.level + 1}/6</span>
          </div>

          <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 space-y-1">
            <div className="font-bold text-zinc-100">
              {isAr ? cargo.nameAr : cargo.nameEn}
            </div>
            <div className="text-zinc-400">{isAr ? cargo.descAr : cargo.descEn}</div>
            <div className="flex flex-wrap gap-3 pt-1 font-mono text-[11px] text-zinc-300">
              <span>
                {isAr ? 'السعة:' : 'Cap:'} {cargo.capacity.toLocaleString()}w
              </span>
              <span>
                {isAr ? 'تخفيض جمارك:' : 'Customs:'} -
                {Math.round(cargo.customsReduction * 100)}%
              </span>
              <span>
                {isAr ? 'مصاريف:' : 'Upkeep:'} ${cargo.dailyUpkeep.toLocaleString()}/d
              </span>
            </div>
          </div>

          {nextCargo ? (
            <div className="pt-2 border-t border-zinc-800 flex items-center justify-between gap-2">
              <div>
                <div className="text-zinc-300 font-semibold">
                  {isAr ? `الترقية: ${nextCargo.nameAr}` : `Next: ${nextCargo.nameEn}`}
                </div>
                <div className="text-[11px] text-zinc-500">
                  {isAr
                    ? `سعة ${nextCargo.capacity.toLocaleString()}w • جمارك -${Math.round(
                        nextCargo.customsReduction * 100
                      )}%`
                    : `${nextCargo.capacity.toLocaleString()}w • -${Math.round(
                        nextCargo.customsReduction * 100
                      )}% customs`}
                </div>
              </div>
              <button
                disabled={upgradeFunds < nextCargo.cost}
                onClick={onUpgradeCargo}
                className="bg-amber-600 hover:bg-amber-500 disabled:opacity-30 text-zinc-950 px-3 py-1.5 rounded-lg font-mono font-bold cursor-pointer"
              >
                ${nextCargo.cost.toLocaleString()}
              </button>
            </div>
          ) : (
            <div className="text-amber-400 font-bold pt-1">
              {isAr ? 'وصلت لأقصى مستوى للأسطول اللوجستي!' : 'Max Logistics Tier Reached!'}
            </div>
          )}
        </div>
      </div>

      {/* Bank Section */}
      <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
          <div>
            <h3 className="font-bold text-sm text-sky-400 flex items-center gap-1.5">
              <Landmark className="w-4 h-4" />
              {isAr
                ? 'البنك والاستثمار (العوائد تُودَع تلقائيًا في حسابك الجاري)'
                : 'Bank & Investments (Payouts deposit safely into Checking)'}
            </h3>
            <p className="text-zinc-400 text-[11px]">
              {isAr
                ? `المتاح للاستثمار (نضيف + جاري): $${bankInvestable.toLocaleString()}`
                : `Investable (Clean + Checking): $${bankInvestable.toLocaleString()}`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-zinc-400">{isAr ? 'المبلغ:' : 'Amount:'}</span>
            <input
              type="number"
              min={500}
              step={1000}
              value={bankAmt}
              onChange={(e) => setBankAmt(Math.max(0, Number(e.target.value)))}
              className="bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1 font-mono text-zinc-100 w-32"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Checking & Offshore */}
          <div className="space-y-3">
            <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 space-y-2">
              <div className="flex justify-between font-bold">
                <span className="text-zinc-200">
                  {isAr ? 'الحساب الجاري (يُستخدم للكفالات والترقيات)' : 'Checking Account'}
                </span>
                <span className="font-mono text-sky-300">
                  ${state.bank.checking.toLocaleString()}
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  disabled={state.cleanCash <= 0}
                  onClick={() => onDepositChecking(bankAmt)}
                  className="bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white px-3 py-1 rounded-lg cursor-pointer"
                >
                  {isAr ? 'إيداع' : 'Deposit'}
                </button>
                <button
                  disabled={state.bank.checking <= 0}
                  onClick={() => onWithdrawChecking(bankAmt)}
                  className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-zinc-200 px-3 py-1 rounded-lg cursor-pointer"
                >
                  {isAr ? 'سحب' : 'Withdraw'}
                </button>
              </div>
            </div>

            <div className="bg-zinc-950 border border-emerald-900/60 rounded-lg p-3 space-y-2">
              <div className="flex justify-between items-center font-bold">
                <span className="text-emerald-400 flex items-center gap-1">
                  <Shield className="w-3.5 h-3.5" />
                  {isAr ? 'حساب أوفشور (محصّن ضد الـ FBI)' : 'Offshore Account (FBI-Proof)'}
                </span>
                <span className="font-mono text-emerald-300">
                  ${state.bank.offshore.toLocaleString()}
                </span>
              </div>
              {!state.bank.offshoreUnlocked ? (
                <button
                  disabled={bankInvestable < BANK_CONSTANTS.offshoreUnlockCost}
                  onClick={onUnlockOffshore}
                  className="w-full flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white py-1.5 rounded-lg font-semibold cursor-pointer"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  {isAr
                    ? `فتح حساب أوفشور ($${BANK_CONSTANTS.offshoreUnlockCost.toLocaleString()})`
                    : `Unlock Offshore ($${BANK_CONSTANTS.offshoreUnlockCost.toLocaleString()})`}
                </button>
              ) : (
                <div className="flex gap-2">
                  <button
                    disabled={bankInvestable < 1000}
                    onClick={() => onDepositOffshore(bankAmt)}
                    className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white px-3 py-1 rounded-lg cursor-pointer"
                  >
                    {isAr ? 'تحويل (-15% رسوم)' : 'Transfer (-15% fee)'}
                  </button>
                  <button
                    disabled={state.bank.offshore <= 0}
                    onClick={() => onWithdrawOffshore(bankAmt)}
                    className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-zinc-200 px-3 py-1 rounded-lg cursor-pointer"
                  >
                    {isAr ? 'سحب' : 'Withdraw'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* CDs & Bonds */}
          <div className="space-y-3">
            <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 space-y-2">
              <div className="font-bold text-zinc-200">
                {isAr ? 'ودائع لأجل (CDs) — كسرها يخصم 10%' : 'Term CDs — Early break: -10%'}
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  value={cdTerm}
                  onChange={(e) => setCdTerm(Number(e.target.value))}
                  className="bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1 text-zinc-200"
                >
                  {CD_OPTIONS.map((o) => (
                    <option key={o.termDays} value={o.termDays}>
                      {isAr ? o.labelAr : o.labelEn}
                    </option>
                  ))}
                </select>
                <button
                  disabled={bankInvestable < 1000}
                  onClick={() => onOpenCD(bankAmt, cdTerm)}
                  className="bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white px-3 py-1 rounded-lg font-semibold cursor-pointer"
                >
                  {isAr ? 'ربط وديعة' : 'Open CD'}
                </button>
              </div>
              {state.bank.cds.length > 0 && (
                <div className="space-y-1 pt-1">
                  {state.bank.cds.map((cd) => (
                    <div
                      key={cd.id}
                      className="flex items-center justify-between bg-zinc-900 px-2 py-1 rounded text-[11px]"
                    >
                      <span className="font-mono">
                        ${cd.principal.toLocaleString()} (+{Math.round(cd.rate * 100)}%) •{' '}
                        {isAr ? `ينتهي يوم ${cd.maturityDay}` : `Due D${cd.maturityDay}`}
                      </span>
                      <button
                        onClick={() => onBreakCD(cd.id)}
                        className="text-rose-400 hover:underline cursor-pointer"
                      >
                        {isAr ? 'كسر (-10%)' : 'Break (-10%)'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 space-y-2">
              <div className="font-bold text-zinc-200 flex items-center gap-1">
                <Lock className="w-3.5 h-3.5 text-amber-400" />
                {isAr
                  ? 'السندات (عائد شهري • بيع مبكر -12%)'
                  : 'Bonds (Monthly Coupon • Early -12%)'}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  disabled={bankInvestable < 2500}
                  onClick={() => onBuyBond('gov', bankAmt)}
                  className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-emerald-300 border border-emerald-500/30 px-2.5 py-1 rounded-lg cursor-pointer"
                >
                  {isAr ? 'سند حكومي (1.2%/شهر)' : 'Gov Bond (1.2%/mo)'}
                </button>
                <button
                  disabled={bankInvestable < 2500}
                  onClick={() => onBuyBond('corp', bankAmt)}
                  className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-amber-300 border border-amber-500/30 px-2.5 py-1 rounded-lg cursor-pointer"
                >
                  {isAr ? 'سند شركات (2.8%/شهر)' : 'Corp Bond (2.8%/mo)'}
                </button>
              </div>
              {state.bank.bonds.length > 0 && (
                <div className="space-y-1 pt-1">
                  {state.bank.bonds.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between bg-zinc-900 px-2 py-1 rounded text-[11px]"
                    >
                      <span className="font-mono">
                        {b.kind === 'gov'
                          ? isAr
                            ? 'حكومي'
                            : 'Gov'
                          : isAr
                          ? 'شركات'
                          : 'Corp'}{' '}
                        ${b.principal.toLocaleString()} • D{b.maturityDay}
                      </span>
                      <button
                        onClick={() => onSellBond(b.id)}
                        className="text-rose-400 hover:underline cursor-pointer"
                      >
                        {isAr ? 'بيع (-12%)' : 'Sell (-12%)'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};