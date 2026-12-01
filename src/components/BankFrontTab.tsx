import React, { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Landmark,
  Lock,
  ShieldCheck,
  Truck,
  Zap,
} from 'lucide-react';
import { CARGO_UPGRADES, CD_OPTIONS, FRONT_UPGRADES } from '../data/upgrades';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { GameState, Lang } from '../engine/types';
import { getLoanSharkStatus } from '../engine/loanShark';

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

const MIN_CD_AMOUNT = 1000;
const MIN_BOND_AMOUNT = 2500;
const MIN_OFFSHORE_AMOUNT = 1000;
const OFFSHORE_UNLOCK_COST = 50000;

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
  const [launderInput, setLaunderInput] = useState<string>('5000');
  const [bankInput, setBankInput] = useState<string>('1000');
  const [cdTerm, setCdTerm] = useState<number>(30);

  const front = FRONT_UPGRADES[state.frontLevel];
  const nextFront = FRONT_UPGRADES[state.frontLevel + 1];
  const cargo = CARGO_UPGRADES[state.cargoLevel];
  const nextCargo = CARGO_UPGRADES[state.cargoLevel + 1];
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];

  const totalAllFunds = state.dirtyCash + state.cleanCash + state.bank.checking;
  const bankInvestable = state.cleanCash + state.bank.checking;

  const launderAmt = Math.max(0, Math.floor(Number(launderInput) || 0));
  const safeRemaining = Math.max(0, front.dailyCap - state.launderedToday);
  const safeMaxLaunder = Math.min(state.dirtyCash, safeRemaining);

  const bankAmt = Math.max(0, Math.floor(Number(bankInput) || 0));
  // Smart capped amounts: pressing Max ($Clean + $Checking) never locks Checking/Offshore buttons!
  const depositCheckingAmt = Math.min(bankAmt, state.cleanCash);
  const withdrawCheckingAmt = Math.min(bankAmt, state.bank.checking);
  const withdrawOffshoreAmt = Math.min(bankAmt, state.bank.offshore);

  const canDepositChecking = depositCheckingAmt > 0;
  const canWithdrawChecking = withdrawCheckingAmt > 0;
  const canOpenCD = bankAmt >= MIN_CD_AMOUNT && bankAmt <= bankInvestable;
  const canBuyBond = bankAmt >= MIN_BOND_AMOUNT && bankAmt <= bankInvestable;
  const canDepositOffshore =
    state.bank.offshoreUnlocked &&
    bankAmt >= MIN_OFFSHORE_AMOUNT &&
    bankAmt <= bankInvestable;
  const canWithdrawOffshore =
    state.bank.offshoreUnlocked && withdrawOffshoreAmt > 0;

  const loanStatus = getLoanSharkStatus(state);
  const canStreetHustle =
    diff.allowStreetHustle &&
    !state.hustledToday &&
    state.dirtyCash + state.cleanCash < 500 &&
    Object.keys(state.inventory).length === 0;

  return (
    <div className="space-y-4 text-xs">
      {/* Top Row: Front & Cargo Upgrades */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Money Laundering & Legal Front */}
        <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-emerald-400 flex items-center gap-1.5">
              <Building2 className="w-4 h-4" />
              {isAr ? 'غسيل الأموال والواجهة الشرعية' : 'Money Laundering & Front'}
            </h3>
            <span className="font-mono text-zinc-400">
              Lv.{state.frontLevel + 1}/{FRONT_UPGRADES.length}
            </span>
          </div>

          <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 space-y-1">
            <div className="font-bold text-zinc-100">
              {isAr ? front.nameAr : front.nameEn}
            </div>
            <div className="text-[11px] font-mono text-zinc-400 flex flex-wrap gap-x-3 gap-y-1">
              <span>
                {isAr ? 'السقف الآمن:' : 'Safe Cap:'} $
                {state.launderedToday.toLocaleString()} / $
                {front.dailyCap.toLocaleString()}
              </span>
              <span>
                {isAr ? 'العمولة:' : 'Fee:'} {Math.round(front.feeRate * 100)}%
              </span>
              {front.passiveIncome > 0 && (
                <span className="text-emerald-400">
                  {isAr ? 'دخل سلبي:' : 'Passive:'} +$
                  {front.passiveIncome.toLocaleString()}/d
                </span>
              )}
              {front.dailyUpkeep > 0 && (
                <span className="text-amber-300">
                  {isAr ? 'تشغيل:' : 'Upkeep:'} ${front.dailyUpkeep.toLocaleString()}/d
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={launderInput}
              onChange={(e) => setLaunderInput(e.target.value)}
              className="flex-1 min-w-[110px] min-h-[42px] md:min-h-0 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 font-mono text-base md:text-xs text-zinc-100"
            />
            <button
              disabled={launderAmt <= 0 || launderAmt > state.dirtyCash}
              onClick={() => onLaunder(launderAmt)}
              className="min-h-[42px] md:min-h-0 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white px-3.5 py-1.5 rounded-lg font-bold cursor-pointer"
            >
              {isAr ? 'غسيل' : 'Launder'}
            </button>
            <button
              disabled={safeMaxLaunder <= 0}
              onClick={() => onLaunder(safeMaxLaunder)}
              className="min-h-[42px] md:min-h-0 bg-emerald-600/20 hover:bg-emerald-600/40 disabled:opacity-30 text-emerald-300 border border-emerald-500/40 px-3 py-1.5 rounded-lg font-bold cursor-pointer"
            >
              {isAr ? 'الحد الآمن' : 'Safe Max'}
            </button>
          </div>

          {nextFront ? (
            <button
              disabled={totalAllFunds < nextFront.cost}
              onClick={onUpgradeFront}
              className="w-full min-h-[44px] md:min-h-0 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-35 border border-zinc-700 text-zinc-100 py-2 rounded-xl md:rounded-lg font-bold cursor-pointer flex items-center justify-between gap-2 px-3"
            >
              <span>
                {isAr
                  ? `ترقية إلى: ${nextFront.nameAr}`
                  : `Upgrade: ${nextFront.nameEn}`}
              </span>
              <span className="font-mono text-emerald-400">
                ${nextFront.cost.toLocaleString()}
              </span>
            </button>
          ) : (
            <div className="text-center text-emerald-400 font-bold py-1">
              {isAr ? 'أقصى مستوى واجهة شرعية' : 'Max Legal Front Reached'}
            </div>
          )}
        </div>

        {/* Logistics & Cargo Fleet */}
        <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-amber-400 flex items-center gap-1.5">
              <Truck className="w-4 h-4" />
              {isAr ? 'اللوجستيات وأسطول الشحن' : 'Logistics & Cargo Fleet'}
            </h3>
            <span className="font-mono text-zinc-400">
              Lv.{state.cargoLevel + 1}/{CARGO_UPGRADES.length}
            </span>
          </div>

          <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 space-y-1">
            <div className="font-bold text-zinc-100">
              {isAr ? cargo.nameAr : cargo.nameEn}
            </div>
            <div className="text-[11px] font-mono text-zinc-400 flex flex-wrap gap-x-3 gap-y-1">
              <span>
                {isAr ? 'السعة:' : 'Cap:'} {cargo.capacity}w
              </span>
              <span>
                {isAr ? 'الجمارك:' : 'Customs:'} -
                {Math.round(cargo.customsReduction * 100)}%
              </span>
              <span>
                {isAr ? 'تشغيل:' : 'Upkeep:'} ${cargo.dailyUpkeep.toLocaleString()}/d
              </span>
            </div>
          </div>

          {nextCargo ? (
            <button
              disabled={totalAllFunds < nextCargo.cost}
              onClick={onUpgradeCargo}
              className="w-full min-h-[44px] md:min-h-0 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-35 border border-zinc-700 text-zinc-100 py-2 rounded-xl md:rounded-lg font-bold cursor-pointer flex items-center justify-between gap-2 px-3"
            >
              <span>
                {isAr
                  ? `ترقية إلى: ${nextCargo.nameAr} (${nextCargo.capacity}w)`
                  : `Upgrade: ${nextCargo.nameEn} (${nextCargo.capacity}w)`}
              </span>
              <span className="font-mono text-amber-300">
                ${nextCargo.cost.toLocaleString()}
              </span>
            </button>
          ) : (
            <div className="text-center text-amber-400 font-bold py-1">
              {isAr ? 'أقصى مستوى شحن' : 'Max Cargo Fleet Reached'}
            </div>
          )}

          {/* Emergency Liquidity Section (Governed Loan Shark + Street Hustle) */}
          <div className="pt-2 border-t border-zinc-800 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
              <span className="text-zinc-400 font-semibold flex items-center gap-1">
                <Zap className="w-3.5 h-3.5 text-rose-400" />
                {isAr ? 'سيولة الطوارئ' : 'Emergency Liquidity'}
              </span>
              {loanStatus.allowed && (
                <span className="font-mono text-[10px] text-zinc-400">
                  {isAr ? 'سقف الدين:' : 'Cap:'} ${state.debt.toLocaleString()}/$
                  {loanStatus.maxDebt.toLocaleString()} • +
                  {Math.round(loanStatus.feeRate * 100)}%
                </span>
              )}
            </div>

            {loanStatus.collectorActive && (
              <div
                className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[11px] font-mono border ${
                  loanStatus.collectorDaysLeft <= 3
                    ? 'bg-rose-950/60 border-rose-500/60 text-rose-200'
                    : 'bg-amber-950/35 border-amber-500/40 text-amber-200'
                }`}
              >
                <span>
                  {isAr
                    ? `مهلة محصّلي المرابي: باقي ${loanStatus.collectorDaysLeft} يوم`
                    : `Loan Shark Collectors due in ${loanStatus.collectorDaysLeft}d`}
                </span>
                <span className="text-[10px] opacity-80">
                  {isAr ? '(سدد $1K+ للتمديد)' : '(Pay $1K+ to extend)'}
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                disabled={!loanStatus.eligible}
                onClick={onEmergencyLoan}
                title={isAr ? loanStatus.lockReasonAr : loanStatus.lockReasonEn}
                className="min-h-[42px] md:min-h-0 bg-rose-950/50 hover:bg-rose-900/60 disabled:opacity-30 border border-rose-500/40 text-rose-200 py-1.5 px-2 rounded-lg font-bold cursor-pointer"
              >
                {isAr
                  ? `قرض مرابي (+$${(loanStatus.loanAmount || 3000).toLocaleString()})`
                  : `Loan Shark (+$${(loanStatus.loanAmount || 3000).toLocaleString()})`}
              </button>
              <button
                disabled={!canStreetHustle}
                onClick={onStreetHustle}
                className="min-h-[42px] md:min-h-0 bg-amber-950/50 hover:bg-amber-900/60 disabled:opacity-30 border border-amber-500/40 text-amber-200 py-1.5 px-2 rounded-lg font-bold cursor-pointer"
              >
                {isAr ? 'شغلانة شارع (+$1,000)' : 'Street Hustle (+$1,000)'}
              </button>
            </div>

            {!loanStatus.eligible && loanStatus.lockReasonEn && (
              <div className="text-[10px] text-zinc-500 leading-snug">
                {isAr ? loanStatus.lockReasonAr : loanStatus.lockReasonEn}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bank & Investments Panel */}
      <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-sm text-sky-400 flex items-center gap-1.5">
              <Landmark className="w-4 h-4" />
              {isAr
                ? 'البنك والاستثمارات (تُودع العوائد بأمان في الحساب الجاري)'
                : 'Bank & Investments (Payouts deposit safely into Checking)'}
            </h3>
            <div className="text-[11px] text-zinc-400 font-mono">
              {isAr ? 'المتاح للاستثمار (نضيف + جاري):' : 'Investable (Clean + Checking):'}{' '}
              <strong className="text-sky-300">
                ${bankInvestable.toLocaleString()}
              </strong>
            </div>
          </div>

          <div className="w-full sm:w-auto flex items-center gap-2">
            <span className="text-zinc-400 shrink-0">{isAr ? 'المبلغ:' : 'Amount:'}</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={bankInput}
              onChange={(e) => setBankInput(e.target.value)}
              className="flex-1 sm:w-32 sm:flex-none min-h-[42px] md:min-h-0 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 font-mono text-base md:text-xs text-zinc-100"
            />
            <button
              onClick={() => setBankInput(String(bankInvestable))}
              className="min-h-[42px] md:min-h-0 px-3 sm:px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold cursor-pointer shrink-0"
            >
              {isAr ? 'الأقصى' : 'Max'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Left: Checking & Offshore */}
          <div className="space-y-3">
            {/* Checking Account */}
            <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-zinc-200 block">
                    {isAr ? 'الحساب الجاري (Checking)' : 'Checking Account'}
                  </span>
                  <span className="text-[10px] font-mono text-zinc-500">
                    {isAr ? 'نضيف متاح للإيداع:' : 'Clean to deposit:'}{' '}
                    <strong className="text-emerald-400">
                      ${state.cleanCash.toLocaleString()}
                    </strong>
                  </span>
                </div>
                <span className="font-mono font-bold text-sky-300">
                  ${state.bank.checking.toLocaleString()}
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  disabled={!canDepositChecking}
                  onClick={() => onDepositChecking(depositCheckingAmt)}
                  className="flex-1 min-h-[42px] md:min-h-0 bg-sky-600 hover:bg-sky-500 disabled:opacity-30 disabled:cursor-not-allowed text-white py-1.5 px-2 rounded-lg font-bold cursor-pointer truncate"
                >
                  {canDepositChecking && depositCheckingAmt < bankAmt
                    ? isAr
                      ? `إيداع ($${depositCheckingAmt.toLocaleString()})`
                      : `Deposit ($${depositCheckingAmt.toLocaleString()})`
                    : isAr
                    ? 'إيداع'
                    : 'Deposit'}
                </button>
                <button
                  disabled={!canWithdrawChecking}
                  onClick={() => onWithdrawChecking(withdrawCheckingAmt)}
                  className="flex-1 min-h-[42px] md:min-h-0 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 disabled:cursor-not-allowed text-zinc-200 py-1.5 px-2 rounded-lg font-bold cursor-pointer truncate"
                >
                  {canWithdrawChecking && withdrawCheckingAmt < bankAmt
                    ? isAr
                      ? `سحب ($${withdrawCheckingAmt.toLocaleString()})`
                      : `Withdraw ($${withdrawCheckingAmt.toLocaleString()})`
                    : isAr
                    ? 'سحب'
                    : 'Withdraw'}
                </button>
              </div>
            </div>

            {/* Offshore Account */}
            <div className="bg-zinc-950 border border-emerald-500/30 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-emerald-400 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  {isAr ? 'حساب الأوفشور (محمي من FBI)' : 'Offshore Account (FBI-Proof)'}
                </span>
                <span className="font-mono font-bold text-emerald-300">
                  ${state.bank.offshore.toLocaleString()}
                </span>
              </div>

              {!state.bank.offshoreUnlocked ? (
                <button
                  disabled={bankInvestable < OFFSHORE_UNLOCK_COST}
                  onClick={onUnlockOffshore}
                  className="w-full flex items-center justify-center gap-1.5 bg-emerald-700 hover:bg-emerald-600 disabled:opacity-30 text-white py-1.5 rounded-lg font-bold cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  {isAr
                    ? `فتح حساب أوفشور ($${OFFSHORE_UNLOCK_COST.toLocaleString()})`
                    : `Unlock Offshore ($${OFFSHORE_UNLOCK_COST.toLocaleString()})`}
                </button>
              ) : (
                <>
                  <div className="text-[10px] text-zinc-400">
                    {isAr
                      ? `الحد الأدنى للتحويل: $${MIN_OFFSHORE_AMOUNT.toLocaleString()}`
                      : `Min deposit: $${MIN_OFFSHORE_AMOUNT.toLocaleString()}`}
                  </div>
                  <div className="flex gap-2">
                    <button
                      disabled={!canDepositOffshore}
                      onClick={() => onDepositOffshore(bankAmt)}
                      className="flex-1 min-h-[42px] md:min-h-0 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white py-1.5 rounded-lg font-bold cursor-pointer"
                    >
                      {isAr ? 'تحويل للأوفشور' : 'Deposit'}
                    </button>
                    <button
                      disabled={!canWithdrawOffshore}
                      onClick={() => onWithdrawOffshore(withdrawOffshoreAmt)}
                      className="flex-1 min-h-[42px] md:min-h-0 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 disabled:cursor-not-allowed text-zinc-200 py-1.5 px-2 rounded-lg font-bold cursor-pointer truncate"
                    >
                      {canWithdrawOffshore && withdrawOffshoreAmt < bankAmt
                        ? isAr
                          ? `سحب ($${withdrawOffshoreAmt.toLocaleString()})`
                          : `Withdraw ($${withdrawOffshoreAmt.toLocaleString()})`
                        : isAr
                        ? 'سحب'
                        : 'Withdraw'}
                    </button>
                  </div>
                  {bankAmt > 0 && bankAmt < MIN_OFFSHORE_AMOUNT && (
                    <div className="text-[10px] text-amber-400 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      {isAr
                        ? `الحد الأدنى للإيداع في الأوفشور $${MIN_OFFSHORE_AMOUNT.toLocaleString()}.`
                        : `Offshore deposit minimum is $${MIN_OFFSHORE_AMOUNT.toLocaleString()}.`}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Right: Term CDs & Bonds */}
          <div className="space-y-3">
            {/* Term CDs */}
            <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-zinc-200">
                  {isAr
                    ? `شهادات الادخار — كسر مبكر: -10%`
                    : `Term CDs — Early break: -10%`}
                </span>
                <span className="text-[10px] font-mono text-amber-300">
                  {isAr
                    ? `أدنى $${MIN_CD_AMOUNT.toLocaleString()}`
                    : `Min $${MIN_CD_AMOUNT.toLocaleString()}`}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={cdTerm}
                  onChange={(e) => setCdTerm(Number(e.target.value))}
                  className="flex-1 min-h-[42px] md:min-h-0 bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-2 md:py-1.5 text-sm md:text-xs text-zinc-100"
                >
                  {CD_OPTIONS.map((opt) => (
                    <option key={opt.termDays} value={opt.termDays}>
                      {isAr ? opt.labelAr : opt.labelEn}
                    </option>
                  ))}
                </select>
                <button
                  disabled={!canOpenCD}
                  onClick={() => onOpenCD(bankAmt, cdTerm)}
                  className="min-h-[42px] md:min-h-0 bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white px-3.5 py-2 md:py-1.5 rounded-lg font-bold cursor-pointer shrink-0"
                >
                  {isAr ? 'فتح شهادة' : 'Open CD'}
                </button>
              </div>

              {bankAmt > 0 && bankAmt < MIN_CD_AMOUNT && (
                <div className="text-[10px] text-amber-400 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  {isAr
                    ? `الحد الأدنى لفتح شهادة ادخار هو $${MIN_CD_AMOUNT.toLocaleString()}.`
                    : `Minimum amount to open a CD is $${MIN_CD_AMOUNT.toLocaleString()}.`}
                </div>
              )}

              {state.bank.cds.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {state.bank.cds.map((cd) => (
                    <div
                      key={cd.id}
                      className="flex items-center justify-between gap-2 bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2 md:py-1 font-mono text-[11px]"
                    >
                      <span className="text-zinc-200">
                        ${cd.principal.toLocaleString()} (+{Math.round(cd.rate * 100)}%) •{' '}
                        {isAr ? `استحقاق ي${cd.maturityDay}` : `Due D${cd.maturityDay}`}
                      </span>
                      <button
                        onClick={() => onBreakCD(cd.id)}
                        className="text-rose-400 hover:text-rose-300 font-semibold cursor-pointer"
                      >
                        {isAr ? 'كسر (-10%)' : 'Break (-10%)'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Bonds */}
            <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-zinc-200">
                  {isAr
                    ? 'السندات (كوبون شهري • بيع مبكر -12%)'
                    : 'Bonds (Monthly Coupon • Early -12%)'}
                </span>
                <span className="text-[10px] font-mono text-amber-300">
                  {isAr
                    ? `أدنى $${MIN_BOND_AMOUNT.toLocaleString()}`
                    : `Min $${MIN_BOND_AMOUNT.toLocaleString()}`}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  disabled={!canBuyBond}
                  onClick={() => onBuyBond('gov', bankAmt)}
                  className="min-h-[42px] md:min-h-0 bg-emerald-700 hover:bg-emerald-600 disabled:opacity-30 text-white py-1.5 px-2 rounded-lg font-bold cursor-pointer"
                >
                  {isAr ? 'سندات حكومية (1.2%/ش)' : 'Gov Bond (1.2%/m)'}
                </button>
                <button
                  disabled={!canBuyBond}
                  onClick={() => onBuyBond('corp', bankAmt)}
                  className="min-h-[42px] md:min-h-0 bg-amber-600 hover:bg-amber-500 disabled:opacity-30 text-zinc-950 py-1.5 px-2 rounded-lg font-bold cursor-pointer"
                >
                  {isAr ? 'سندات شركات (2.8%/ش)' : 'Corp Bond (2.8%/m)'}
                </button>
              </div>

              {bankAmt > 0 && bankAmt < MIN_BOND_AMOUNT && (
                <div className="text-[10px] text-amber-400 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  {isAr
                    ? `الحد الأدنى لشراء السندات هو $${MIN_BOND_AMOUNT.toLocaleString()}.`
                    : `Minimum amount to buy Bonds is $${MIN_BOND_AMOUNT.toLocaleString()}.`}
                </div>
              )}

              {state.bank.bonds.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {state.bank.bonds.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between gap-2 bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2 md:py-1 font-mono text-[11px]"
                    >
                      <span className="text-zinc-200">
                        {b.kind === 'gov'
                          ? isAr
                            ? 'حكومي'
                            : 'Gov'
                          : isAr
                          ? 'شركات'
                          : 'Corp'}{' '}
                        ${b.principal.toLocaleString()} •{' '}
                        {isAr ? `ي${b.maturityDay}` : `D${b.maturityDay}`}
                      </span>
                      <button
                        onClick={() => onSellBond(b.id)}
                        className="text-rose-400 hover:text-rose-300 font-semibold cursor-pointer"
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