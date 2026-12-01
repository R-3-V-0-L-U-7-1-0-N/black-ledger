import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Building2,
  Landmark,
  Lock,
  ShieldCheck,
  Truck,
  Wallet,
  Zap,
} from 'lucide-react';
import {
  BANK_CONSTANTS,
  CARGO_UPGRADES,
  CD_OPTIONS,
  FRONT_UPGRADES,
} from '../data/upgrades';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { GameState, Lang } from '../engine/types';
import { getLoanSharkStatus } from '../engine/loanShark';
import {
  getOffshoreRepatriationFeeRate,
  getOffshoreWireFeeRate,
} from '../engine/bank';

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

type WireRoute =
  | 'clean_to_checking'
  | 'checking_to_clean'
  | 'checking_to_offshore'
  | 'offshore_to_checking';

const MIN_CD_AMOUNT = 1000;
const MIN_BOND_AMOUNT = 2500;
const MIN_OFFSHORE_AMOUNT = 1000;
const OFFSHORE_UNLOCK_COST = BANK_CONSTANTS.offshoreUnlockCost;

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

  // Dedicated Wire Transfer Console state (completely decoupled from Investments!)
  const [wireRoute, setWireRoute] = useState<WireRoute>('clean_to_checking');
  const [wireInput, setWireInput] = useState<string>('1000');

  // Dedicated Investments state (CDs & Bonds)
  const [investInput, setInvestInput] = useState<string>('2500');
  const [cdTerm, setCdTerm] = useState<number>(30);

  // If Offshore gets locked (e.g., New Game), reset route safely
  useEffect(() => {
    if (
      !state.bank.offshoreUnlocked &&
      (wireRoute === 'checking_to_offshore' || wireRoute === 'offshore_to_checking')
    ) {
      setWireRoute('clean_to_checking');
    }
  }, [state.bank.offshoreUnlocked, wireRoute]);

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

  // === Realistic Wire Transfer Calculations ===
  const offshoreWireRate = getOffshoreWireFeeRate(state.frontLevel);
  const offshoreRepatRate = getOffshoreRepatriationFeeRate();

  const wireRouteMeta: Record<
    WireRoute,
    {
      fromAr: string;
      fromEn: string;
      toAr: string;
      toEn: string;
      sourceBalance: number;
      minAmount: number;
      feeRate: number;
      locked: boolean;
    }
  > = {
    clean_to_checking: {
      fromAr: 'كاش نضيف',
      fromEn: 'Clean Cash',
      toAr: 'الحساب الجاري',
      toEn: 'Checking',
      sourceBalance: state.cleanCash,
      minAmount: 1,
      feeRate: 0,
      locked: false,
    },
    checking_to_clean: {
      fromAr: 'الحساب الجاري',
      fromEn: 'Checking',
      toAr: 'كاش نضيف',
      toEn: 'Clean Cash',
      sourceBalance: state.bank.checking,
      minAmount: 1,
      feeRate: 0,
      locked: false,
    },
    checking_to_offshore: {
      fromAr: 'الحساب الجاري',
      fromEn: 'Checking',
      toAr: 'الأوفشور السري',
      toEn: 'Offshore',
      sourceBalance: state.bank.checking,
      minAmount: MIN_OFFSHORE_AMOUNT,
      feeRate: offshoreWireRate,
      locked: !state.bank.offshoreUnlocked,
    },
    offshore_to_checking: {
      fromAr: 'الأوفشور السري',
      fromEn: 'Offshore',
      toAr: 'الحساب الجاري',
      toEn: 'Checking',
      sourceBalance: state.bank.offshore,
      minAmount: 1,
      feeRate: offshoreRepatRate,
      locked: !state.bank.offshoreUnlocked,
    },
  };

  const activeWire = wireRouteMeta[wireRoute];
  const rawWireAmt = Math.max(0, Math.floor(Number(wireInput) || 0));
  const effectiveWireAmt = Math.min(rawWireAmt, activeWire.sourceBalance);
  const wireFee = Math.round(effectiveWireAmt * activeWire.feeRate);
  const wireNet = Math.max(0, effectiveWireAmt - wireFee);

  const wireCtrAlert =
    wireRoute === 'clean_to_checking' &&
    effectiveWireAmt >= BANK_CONSTANTS.ctrDepositThreshold;
  const wireHighHeatWithdrawAlert =
    wireRoute === 'checking_to_clean' &&
    state.heat >= 80 &&
    effectiveWireAmt >= BANK_CONSTANTS.highHeatWithdrawThreshold;

  const canExecuteWire =
    !activeWire.locked &&
    effectiveWireAmt >= activeWire.minAmount &&
    activeWire.sourceBalance >= activeWire.minAmount &&
    !state.gameOver &&
    !state.activeRaid &&
    !state.activeTrial;

  const handleSelectWireRoute = (nextRoute: WireRoute) => {
    const meta = wireRouteMeta[nextRoute];
    if (meta.locked) return;
    setWireRoute(nextRoute);
    const currentVal = Math.max(0, Math.floor(Number(wireInput) || 0));
    if (currentVal > meta.sourceBalance || currentVal === 0) {
      setWireInput(String(meta.sourceBalance));
    }
  };

  const handleApplyWirePct = (pct: number) => {
    const target =
      pct === 100
        ? activeWire.sourceBalance
        : Math.floor((activeWire.sourceBalance * pct) / 100);
    setWireInput(String(target));
  };

  const handleExecuteWire = () => {
    if (!canExecuteWire) return;
    if (wireRoute === 'clean_to_checking') onDepositChecking(effectiveWireAmt);
    else if (wireRoute === 'checking_to_clean') onWithdrawChecking(effectiveWireAmt);
    else if (wireRoute === 'checking_to_offshore') onDepositOffshore(effectiveWireAmt);
    else if (wireRoute === 'offshore_to_checking') onWithdrawOffshore(effectiveWireAmt);
  };

  // === Investments Calculations (CDs & Bonds) ===
  const investAmt = Math.max(0, Math.floor(Number(investInput) || 0));
  const canOpenCD = investAmt >= MIN_CD_AMOUNT && investAmt <= bankInvestable;
  const canBuyBond = investAmt >= MIN_BOND_AMOUNT && investAmt <= bankInvestable;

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

      {/* ================= REALISTIC BANKING & WIRE TRANSFER DESK ================= */}
      <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm text-sky-400 flex items-center gap-1.5">
              <ArrowLeftRight className="w-4 h-4" />
              {isAr
                ? 'التحويلات المصرفية والأوفشور (Banking Wire Desk)'
                : 'Banking & Offshore Wire Transfer Desk'}
            </h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              {isAr
                ? 'المسار المصرفي: كاش نضيف ↔ الحساب الجاري ↔ الأوفشور (الكاش القذر يجب غسيله أولاً).'
                : 'Banking pipeline: Clean Cash ↔ Checking ↔ Offshore (Dirty Cash must be laundered first).'}
            </p>
          </div>
        </div>

        {/* 3 Account Balance Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 font-mono">
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 flex items-center justify-between gap-2">
            <div>
              <div className="text-[10px] text-zinc-400 font-sans flex items-center gap-1">
                <Wallet className="w-3 h-3 text-emerald-400" />
                {isAr ? 'الكاش النظيف (Clean Cash)' : 'Clean Cash'}
              </div>
              <div className="text-base font-black text-emerald-400 mt-0.5">
                ${state.cleanCash.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="bg-zinc-950 border border-sky-500/30 rounded-xl p-3 flex items-center justify-between gap-2">
            <div>
              <div className="text-[10px] text-zinc-400 font-sans flex items-center gap-1">
                <Landmark className="w-3 h-3 text-sky-400" />
                {isAr ? 'الحساب الجاري (Checking)' : 'Checking Account'}
              </div>
              <div className="text-base font-black text-sky-300 mt-0.5">
                ${state.bank.checking.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="bg-zinc-950 border border-emerald-500/35 rounded-xl p-3 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-1">
              <div>
                <div className="text-[10px] text-emerald-400 font-sans font-bold flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" />
                  {isAr ? 'الأوفشور (FBI-Proof)' : 'Offshore (FBI-Proof)'}
                </div>
                <div className="text-base font-black text-emerald-300 mt-0.5">
                  {state.bank.offshoreUnlocked
                    ? `$${state.bank.offshore.toLocaleString()}`
                    : isAr
                    ? 'مغلق'
                    : 'Locked'}
                </div>
              </div>
              {state.bank.offshoreUnlocked && (
                <span className="text-[9px] text-emerald-300/80 bg-emerald-950/60 border border-emerald-500/35 px-1.5 py-0.5 rounded">
                  {Math.round(offshoreWireRate * 100)}% / 2%
                </span>
              )}
            </div>

            {!state.bank.offshoreUnlocked && (
              <button
                type="button"
                disabled={bankInvestable < OFFSHORE_UNLOCK_COST}
                onClick={onUnlockOffshore}
                className="w-full min-h-[34px] flex items-center justify-center gap-1 bg-emerald-700 hover:bg-emerald-600 disabled:opacity-30 text-white py-1 px-2 rounded-lg font-sans font-bold text-[11px] cursor-pointer"
              >
                <Lock className="w-3 h-3" />
                {isAr
                  ? `فتح ($${OFFSHORE_UNLOCK_COST.toLocaleString()})`
                  : `Unlock ($${OFFSHORE_UNLOCK_COST.toLocaleString()})`}
              </button>
            )}
          </div>
        </div>

        {/* Dedicated From -> To Wire Console */}
        <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 space-y-3">
          {/* 4 Realistic Transfer Routes */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5">
            {(
              [
                {
                  id: 'clean_to_checking' as WireRoute,
                  labelAr: 'نضيف ← جاري',
                  labelEn: 'Clean → Checking',
                  tag: '0%',
                },
                {
                  id: 'checking_to_clean' as WireRoute,
                  labelAr: 'جاري ← نضيف',
                  labelEn: 'Checking → Clean',
                  tag: '0%',
                },
                {
                  id: 'checking_to_offshore' as WireRoute,
                  labelAr: 'جاري ← أوفشور',
                  labelEn: 'Checking → Offshore',
                  tag: `${Math.round(offshoreWireRate * 100)}%`,
                },
                {
                  id: 'offshore_to_checking' as WireRoute,
                  labelAr: 'أوفشور ← جاري',
                  labelEn: 'Offshore → Checking',
                  tag: `${Math.round(offshoreRepatRate * 100)}%`,
                },
              ] as const
            ).map((r) => {
              const meta = wireRouteMeta[r.id];
              const active = wireRoute === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  disabled={meta.locked}
                  onClick={() => handleSelectWireRoute(r.id)}
                  className={`min-h-[40px] px-2.5 py-1.5 rounded-lg border text-start transition flex items-center justify-between gap-1 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                    active
                      ? 'bg-sky-600/20 border-sky-400 text-sky-200 font-bold'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                  }`}
                >
                  <span className="truncate flex items-center gap-1">
                    {meta.locked && <Lock className="w-3 h-3 shrink-0" />}
                    <span className="truncate">{isAr ? r.labelAr : r.labelEn}</span>
                  </span>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-zinc-950/90 border border-zinc-800 shrink-0">
                    {r.tag}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Amount Input + Source-Bound 25/50/75/Max Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="flex-1 flex items-center gap-2">
              <span className="text-[11px] text-zinc-400 shrink-0">
                {isAr ? `من ${activeWire.fromAr}:` : `From ${activeWire.fromEn}:`}
              </span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={activeWire.sourceBalance}
                value={wireInput}
                onChange={(e) => setWireInput(e.target.value)}
                className="flex-1 min-w-[110px] min-h-[42px] md:min-h-0 bg-zinc-900 border border-zinc-700 focus:border-sky-500 focus:outline-none rounded-lg px-2.5 py-1.5 font-mono text-base md:text-xs text-zinc-100"
              />
            </div>

            <div className="grid grid-cols-4 gap-1.5 font-mono shrink-0">
              {[25, 50, 75, 100].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  disabled={activeWire.sourceBalance <= 0}
                  onClick={() => handleApplyWirePct(pct)}
                  className="min-h-[38px] md:min-h-0 px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-30 border border-zinc-700 text-zinc-200 font-bold cursor-pointer"
                >
                  {pct === 100 ? (isAr ? 'الكل' : 'Max') : `${pct}%`}
                </button>
              ))}
            </div>
          </div>

          {/* Live Wire Receipt Preview */}
          <div className="grid grid-cols-3 gap-2 bg-zinc-900/70 border border-zinc-800/90 rounded-lg p-2.5 font-mono text-[11px]">
            <div>
              <span className="text-[10px] text-zinc-500 font-sans block">
                {isAr ? 'المبلغ المُرسل' : 'Gross Transfer'}
              </span>
              <span className="font-bold text-zinc-100">
                ${effectiveWireAmt.toLocaleString()}
              </span>
            </div>
            <div>
              <span className="text-[10px] text-zinc-500 font-sans block">
                {isAr
                  ? `العمولة (${Math.round(activeWire.feeRate * 100)}%)`
                  : `Wire Fee (${Math.round(activeWire.feeRate * 100)}%)`}
              </span>
              <span
                className={`font-bold ${
                  wireFee > 0 ? 'text-amber-300' : 'text-emerald-400'
                }`}
              >
                {wireFee > 0 ? `-$${wireFee.toLocaleString()}` : '$0'}
              </span>
            </div>
            <div className="text-end">
              <span className="text-[10px] text-zinc-500 font-sans block">
                {isAr ? `يصل إلى ${activeWire.toAr}` : `Credited to ${activeWire.toEn}`}
              </span>
              <span className="font-black text-emerald-400">
                +${wireNet.toLocaleString()}
              </span>
            </div>
          </div>

          {/* Realistic Banking Compliance Notices */}
          {wireCtrAlert && (
            <div className="flex items-start gap-1.5 text-[11px] text-amber-200 bg-amber-950/40 border border-amber-500/40 rounded-lg px-2.5 py-2">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <span>
                {isAr
                  ? `تنبيه CTR مصرفي: إيداع نقدي بقيمة $${BANK_CONSTANTS.ctrDepositThreshold.toLocaleString()}+ دفعة واحدة يرفع الشك المالي +${BANK_CONSTANTS.ctrSuspicionBump}% (قسّم إيداعاتك تحت $25K لتفادي التقرير).`
                  : `Bank CTR Notice: Cash deposits of $${BANK_CONSTANTS.ctrDepositThreshold.toLocaleString()}+ trigger a Currency Transaction Report (+${BANK_CONSTANTS.ctrSuspicionBump}% Suspicion). Split under $25K to stay quiet.`}
              </span>
            </div>
          )}

          {wireHighHeatWithdrawAlert && (
            <div className="flex items-start gap-1.5 text-[11px] text-rose-200 bg-rose-950/40 border border-rose-500/40 rounded-lg px-2.5 py-2">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
              <span>
                {isAr
                  ? `رقابة مشددة (Heat 80%+): سحب $10,000+ نقدًا من البنك الآن يرفع الشك المالي +${BANK_CONSTANTS.highHeatWithdrawSuspicion}%.`
                  : `High-Heat Watch (80%+): Withdrawing $10,000+ cash now adds +${BANK_CONSTANTS.highHeatWithdrawSuspicion}% Audit Suspicion.`}
              </span>
            </div>
          )}

          {wireRoute === 'checking_to_offshore' &&
            activeWire.sourceBalance > 0 &&
            effectiveWireAmt < MIN_OFFSHORE_AMOUNT && (
              <div className="text-[10px] text-amber-400 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                {isAr
                  ? `الحد الأدنى للحوالة الدولية إلى الأوفشور $${MIN_OFFSHORE_AMOUNT.toLocaleString()} من الحساب الجاري.`
                  : `Minimum Offshore wire from Checking is $${MIN_OFFSHORE_AMOUNT.toLocaleString()}.`}
              </div>
            )}

          {wireRoute === 'checking_to_offshore' &&
            activeWire.sourceBalance < MIN_OFFSHORE_AMOUNT &&
            state.cleanCash >= MIN_OFFSHORE_AMOUNT && (
              <div className="text-[10px] text-sky-300">
                {isAr
                  ? 'ملاحظة: التحويل للأوفشور يتم من الحساب الجاري فقط — أودع من الكاش النظيف للجاري أولاً (0% عمولة).'
                  : 'Note: Offshore wires originate strictly from Checking — deposit Clean Cash into Checking first (0% fee).'}
              </div>
            )}

          <button
            type="button"
            disabled={!canExecuteWire}
            onClick={handleExecuteWire}
            className="w-full min-h-[42px] md:min-h-0 flex items-center justify-center gap-1.5 bg-sky-600 hover:bg-sky-500 disabled:opacity-30 disabled:cursor-not-allowed text-white py-2 px-4 rounded-xl md:rounded-lg font-black cursor-pointer transition"
          >
            <span>
              {isAr
                ? `تنفيذ التحويل: ${activeWire.fromAr}`
                : `Execute Wire: ${activeWire.fromEn}`}
            </span>
            <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180 shrink-0" />
            <span>
              {isAr ? activeWire.toAr : activeWire.toEn} ($
              {wireNet.toLocaleString()})
            </span>
          </button>
        </div>
      </div>

      {/* ================= INVESTMENTS PANEL (TERM CDs & BONDS) ================= */}
      <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-sm text-emerald-400 flex items-center gap-1.5">
              <Landmark className="w-4 h-4" />
              {isAr
                ? 'الاستثمارات البنكية (الشهادات والسندات — العوائد تنزل في الجاري)'
                : 'Bank Investments (CDs & Bonds — Payouts Credit Checking)'}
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
              value={investInput}
              onChange={(e) => setInvestInput(e.target.value)}
              className="flex-1 sm:w-32 sm:flex-none min-h-[42px] md:min-h-0 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 font-mono text-base md:text-xs text-zinc-100"
            />
            <button
              type="button"
              onClick={() => setInvestInput(String(bankInvestable))}
              className="min-h-[42px] md:min-h-0 px-3 sm:px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold cursor-pointer shrink-0"
            >
              {isAr ? 'الأقصى' : 'Max'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Term CDs */}
          <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-zinc-200">
                {isAr
                  ? 'شهادات الادخار — كسر مبكر: -10%'
                  : 'Term CDs — Early break: -10%'}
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
                type="button"
                disabled={!canOpenCD}
                onClick={() => onOpenCD(investAmt, cdTerm)}
                className="min-h-[42px] md:min-h-0 bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white px-3.5 py-2 md:py-1.5 rounded-lg font-bold cursor-pointer shrink-0"
              >
                {isAr ? 'فتح شهادة' : 'Open CD'}
              </button>
            </div>

            {investAmt > 0 && investAmt < MIN_CD_AMOUNT && (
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
                      type="button"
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
                type="button"
                disabled={!canBuyBond}
                onClick={() => onBuyBond('gov', investAmt)}
                className="min-h-[42px] md:min-h-0 bg-emerald-700 hover:bg-emerald-600 disabled:opacity-30 text-white py-1.5 px-2 rounded-lg font-bold cursor-pointer"
              >
                {isAr ? 'سندات حكومية (1.2%/ش)' : 'Gov Bond (1.2%/m)'}
              </button>
              <button
                type="button"
                disabled={!canBuyBond}
                onClick={() => onBuyBond('corp', investAmt)}
                className="min-h-[42px] md:min-h-0 bg-amber-600 hover:bg-amber-500 disabled:opacity-30 text-zinc-950 py-1.5 px-2 rounded-lg font-bold cursor-pointer"
              >
                {isAr ? 'سندات شركات (2.8%/ش)' : 'Corp Bond (2.8%/m)'}
              </button>
            </div>

            {investAmt > 0 && investAmt < MIN_BOND_AMOUNT && (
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
                      type="button"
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
  );
};
