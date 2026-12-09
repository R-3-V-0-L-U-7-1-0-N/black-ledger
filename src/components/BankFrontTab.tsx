import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowLeftRight,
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
import { getIndustrialSynergies } from '../data/assets';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { GameState, Lang } from '../engine/types';
import { getLoanSharkStatus } from '../engine/loanShark';
import { isLayingLow } from '../engine/heatOps';
import { CITY_MAP } from '../data/cities';
import {
  getActiveCityEvent,
  getEffectiveCityOffshoreFeeRate,
  getEffectiveDailyLaunderCap,
  getEffectiveOffshoreRepatriationRate,
} from '../engine/worldEvents';
import { getCargoDowngradeStatus, getFrontDowngradeStatus } from '../engine/turnProcessor';
import { subscribeNestedBack } from '../utils/nativeBridge';
import { BankAccountId, BankTransferModal } from './BankTransferModal';

interface Props {
  state: GameState;
  lang: Lang;
  onLaunder: (amount: number) => void;
  onUpgradeFront: () => void;
  onDowngradeFront: () => void;
  onUpgradeCargo: () => void;
  onDowngradeCargo: () => void;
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
const OFFSHORE_UNLOCK_COST = BANK_CONSTANTS.offshoreUnlockCost;

export const BankFrontTab: React.FC<Props> = React.memo(({
  state,
  lang,
  onLaunder,
  onUpgradeFront,
  onDowngradeFront,
  onUpgradeCargo,
  onDowngradeCargo,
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
  const [investInput, setInvestInput] = useState<string>('2500');
  const [cdTerm, setCdTerm] = useState<number>(30);

  // Clean Transfer Modal Trigger (Zero cluttered inline buttons!)
  const [transferModalFrom, setTransferModalFrom] = useState<BankAccountId | null>(null);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmKey) return;
    const t = setTimeout(() => setConfirmKey(null), 4000);
    return () => clearTimeout(t);
  }, [confirmKey]);

  useEffect(() => {
    if (transferModalFrom === null) return;
    return subscribeNestedBack(() => setTransferModalFrom(null));
  }, [transferModalFrom]);

  const frontDown = getFrontDowngradeStatus(state);
  const cargoDown = getCargoDowngradeStatus(state);

  const front = FRONT_UPGRADES[state.frontLevel];
  const nextFront = FRONT_UPGRADES[state.frontLevel + 1];
  const cargo = CARGO_UPGRADES[state.cargoLevel];
  const nextCargo = CARGO_UPGRADES[state.cargoLevel + 1];
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];

  const isCrisis =
    state.gameOver ||
    Boolean(state.activeRaid) ||
    Boolean(state.activeTrial) ||
    Boolean(state.council?.electionPending);
  const totalAllFunds = state.dirtyCash + state.cleanCash + state.bank.checking;
  const bankInvestable = state.cleanCash + state.bank.checking;

  const effectiveDailyCap = getEffectiveDailyLaunderCap(state);
  const launderAmt = Math.max(0, Math.floor(Number(launderInput) || 0));
  const safeRemaining = Math.max(0, effectiveDailyCap - state.launderedToday);
  const safeMaxLaunder = Math.min(state.dirtyCash, safeRemaining);

  const investAmt = Math.max(0, Math.floor(Number(investInput) || 0));
  const canOpenCD = !isCrisis && investAmt >= MIN_CD_AMOUNT && investAmt <= bankInvestable;
  const canBuyBond = !isCrisis && investAmt >= MIN_BOND_AMOUNT && investAmt <= bankInvestable;

  const offshoreWirePct = Math.round(getEffectiveCityOffshoreFeeRate(state) * 100);
  const offshoreRepatPct = Math.round(getEffectiveOffshoreRepatriationRate(state) * 100);

  const curCity = CITY_MAP[state.cityId];
  const curTraits = curCity?.traits;
  const activeCityEvent = getActiveCityEvent(state.mapEvents, state.cityId);
  const hasShadowEvent = activeCityEvent?.kind === 'shadow_amnesty';
  const pharmaSynergy = getIndustrialSynergies(state.assets);
  const hasFinanceModifier = Boolean(
    hasShadowEvent ||
      pharmaSynergy.pharmaTier > 0 ||
      curTraits?.offshoreFeeDelta ||
      curTraits?.offshoreWithdrawDelta ||
      curTraits?.launderCapMult ||
      curTraits?.launderSuspMult ||
      curTraits?.suspicionDecayMult
  );
  const isFinanceWarningOnly = Boolean(
    !hasShadowEvent &&
      pharmaSynergy.pharmaTier === 0 &&
      curTraits?.launderSuspMult &&
      !curTraits?.offshoreFeeDelta &&
      !curTraits?.launderCapMult
  );

  const loanStatus = getLoanSharkStatus(state);
  const hasStashStock = Object.values(state.stashHouses || {}).some((h) =>
    Object.values(h?.items || {}).some((it) => it && it.qty > 0)
  );
  const canStreetHustle =
    !isCrisis &&
    !isLayingLow(state) &&
    diff.allowStreetHustle &&
    !state.hustledToday &&
    state.dirtyCash + state.cleanCash + (state.bank.checking || 0) + (state.bank.offshore || 0) < 500 &&
    Object.keys(state.inventory).length === 0 &&
    (state.assets?.length ?? 0) === 0 &&
    !hasStashStock;

  const totalBankingAssets =
    state.cleanCash +
    state.bank.checking +
    state.bank.offshore +
    state.bank.cds.reduce((s, c) => s + c.principal, 0) +
    state.bank.bonds.reduce((s, b) => s + b.principal, 0);

  return (
    <div className="space-y-4 text-xs">
      {/* ================= LUXURY NOIR SHADOW TREASURY HERO ================= */}
      <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-zinc-950 shadow-[0_12px_40px_rgba(0,0,0,0.55)]">
        <div
          className={`pointer-events-none absolute inset-0 ${
            state.suspicion >= 60
              ? 'bg-[radial-gradient(ellipse_at_top_right,_rgba(168,85,247,0.16),_transparent_58%)]'
              : hasFinanceModifier && !isFinanceWarningOnly
              ? 'bg-[radial-gradient(ellipse_at_top_right,_rgba(20,184,166,0.15),_transparent_58%)]'
              : 'bg-[radial-gradient(ellipse_at_top_right,_rgba(14,165,233,0.13),_transparent_58%)]'
          }`}
        />

        <div className="relative p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/35 text-sky-300 flex items-center justify-center shrink-0">
                <Landmark className="w-5 h-5" />
              </div>
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-zinc-400">
                  {isAr ? 'الخزينة السرية والغسيل واللوجستيات' : 'SHADOW TREASURY // BANK & FRONT'}
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-0.5">
                  <h2 className="font-black text-base text-zinc-100">
                    {isAr ? front.nameAr : front.nameEn}
                  </h2>
                  <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300">
                    Front Lv.{state.frontLevel + 1}/{FRONT_UPGRADES.length}
                  </span>
                  <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/35 text-amber-300">
                    Cargo Lv.{state.cargoLevel + 1}/{CARGO_UPGRADES.length}
                  </span>
                </div>
              </div>
            </div>

            <span className="font-mono text-[10px] px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-zinc-300">
              {isAr
                ? `أوفشور: إيداع ${offshoreWirePct}% • سحب ${offshoreRepatPct}%`
                : `Offshore: In ${offshoreWirePct}% • Out ${offshoreRepatPct}%`}
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 font-mono">
            <div className="bg-zinc-900/75 border border-white/[0.06] rounded-xl p-2.5">
              <div className="text-[10px] text-zinc-400 font-sans">
                {isAr ? 'سقف الغسيل الآمن اليوم' : 'Safe Launder Left'}
              </div>
              <div className="text-sm font-black text-emerald-400 mt-0.5">
                ${safeRemaining.toLocaleString()}
              </div>
              <div className="text-[10px] text-zinc-500">
                / ${effectiveDailyCap.toLocaleString()}
              </div>
            </div>

            <div className="bg-zinc-900/75 border border-white/[0.06] rounded-xl p-2.5">
              <div className="text-[10px] text-zinc-400 font-sans">
                {isAr ? 'إجمالي الأصول النظيفة' : 'Clean & Bank Equity'}
              </div>
              <div className="text-sm font-black text-sky-300 mt-0.5">
                ${totalBankingAssets.toLocaleString()}
              </div>
            </div>

            <div className="bg-zinc-900/75 border border-white/[0.06] rounded-xl p-2.5">
              <div className="text-[10px] text-zinc-400 font-sans">
                {isAr ? 'خزنة الأوفشور' : 'Offshore Vault'}
              </div>
              <div className="text-sm font-black text-teal-300 mt-0.5">
                {state.bank.offshoreUnlocked
                  ? `$${state.bank.offshore.toLocaleString()}`
                  : isAr
                  ? 'مغلق'
                  : 'LOCKED'}
              </div>
            </div>

            <div className="bg-zinc-900/75 border border-white/[0.06] rounded-xl p-2.5">
              <div className="text-[10px] text-zinc-400 font-sans">
                {isAr ? 'مؤشر التدقيق المالي' : 'Audit Suspicion'}
              </div>
              {(() => {
                const auditMin = diff.auditThreshold;
                const severeAudit = Math.min(95, auditMin + 20);
                return (
                  <div
                    className={`text-sm font-black mt-0.5 ${
                      state.suspicion >= severeAudit
                        ? 'text-rose-400 animate-pulse'
                        : state.suspicion >= auditMin
                        ? 'text-rose-400'
                        : state.suspicion >= Math.max(25, auditMin - 20)
                        ? 'text-purple-300'
                        : 'text-emerald-400'
                    }`}
                  >
                    {Math.round(state.suspicion)}%
                    {state.suspicion >= auditMin && (
                      <span className="ms-1 text-[10px] font-mono text-rose-300">
                        ({state.suspicion >= severeAudit ? '45%/d' : '25%/d'})
                      </span>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>

          {hasFinanceModifier && curCity && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] ${
                isFinanceWarningOnly
                  ? 'bg-amber-950/40 border-amber-500/45 text-amber-200'
                  : 'bg-teal-950/35 border-teal-500/40 text-teal-100'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Landmark className="w-3.5 h-3.5 shrink-0" />
                <span className="font-bold">
                  {isAr
                    ? `ميزة ${curCity.nameAr} المالية:`
                    : `${curCity.nameEn} Finance Modifier:`}
                </span>
                <span className="opacity-95">
                  {[
                    curTraits?.badgeAr && curTraits?.badgeEn
                      ? isAr
                        ? curTraits.badgeAr
                        : curTraits.badgeEn
                      : null,
                    hasShadowEvent
                      ? isAr
                        ? 'نافذة تمويل ظل (-2% أوفشور • +30% سقف غسيل)'
                        : 'Shadow Finance Window (-2% Offshore • +30% Launder Cap)'
                      : null,
                    pharmaSynergy.pharmaTier > 0
                      ? isAr
                        ? `تآزر الفارما T${pharmaSynergy.pharmaTier} (+${Math.round(pharmaSynergy.launderCapBonusPct * 100)}% سقف غسيل)`
                        : `Pharma Synergy T${pharmaSynergy.pharmaTier} (+${Math.round(pharmaSynergy.launderCapBonusPct * 100)}% Launder Cap)`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' • ')}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Top Row: Front & Cargo Upgrades */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Money Laundering & Legal Front */}
        <div data-tour="bank-front-card" className="bg-zinc-950/90 border border-white/[0.08] rounded-2xl p-4 space-y-3 shadow-[0_8px_28px_rgba(0,0,0,0.4)]">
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
                {effectiveDailyCap.toLocaleString()}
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
              aria-label={isAr ? 'مبلغ الغسيل' : 'Laundering amount'}
              inputMode="numeric"
              min={0}
              value={launderInput}
              onChange={(e) => setLaunderInput(e.target.value)}
              className="flex-1 min-w-[110px] min-h-[42px] md:min-h-0 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1.5 font-mono text-base md:text-xs text-zinc-100"
            />
            <button
              type="button"
              disabled={isCrisis || launderAmt <= 0 || launderAmt > state.dirtyCash}
              onClick={() => onLaunder(launderAmt)}
              className="min-h-[44px] md:min-h-[36px] bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] disabled:opacity-30 text-zinc-950 px-4 py-1.5 rounded-xl font-black cursor-pointer transition"
            >
              {isAr ? 'غسيل' : 'Launder'}
            </button>
            <button
              type="button"
              disabled={isCrisis || safeMaxLaunder <= 0}
              onClick={() => onLaunder(safeMaxLaunder)}
              className="min-h-[42px] md:min-h-0 bg-emerald-600/20 hover:bg-emerald-600/40 disabled:opacity-30 text-emerald-300 border border-emerald-500/40 px-3 py-1.5 rounded-lg font-bold cursor-pointer"
            >
              {isAr ? 'الحد الآمن' : 'Safe Max'}
            </button>
          </div>

          {nextFront ? (
            <button
              type="button"
              data-tour="bank-upgrade-front"
              disabled={isCrisis || totalAllFunds < nextFront.cost}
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

          {state.frontLevel > 0 && (
            <div className="space-y-1">
              <button
                type="button"
                disabled={!frontDown.eligible}
                title={isAr ? frontDown.reasonAr : frontDown.reasonEn}
                onClick={() => {
                  if (confirmKey === 'down_front') {
                    setConfirmKey(null);
                    onDowngradeFront();
                  } else {
                    setConfirmKey('down_front');
                  }
                }}
                className={`w-full min-h-[38px] md:min-h-0 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl md:rounded-lg border font-bold cursor-pointer transition disabled:opacity-35 disabled:cursor-not-allowed ${
                  confirmKey === 'down_front'
                    ? 'bg-amber-500 text-zinc-950 border-amber-400'
                    : 'bg-zinc-950 hover:bg-rose-950/40 text-zinc-300 hover:text-rose-200 border-zinc-800 hover:border-rose-500/40'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <ArrowDownCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {confirmKey === 'down_front'
                      ? isAr
                        ? `تأكيد بيع الواجهة إلى Lv.${frontDown.targetLevel + 1}؟`
                        : `Confirm Downgrade to Lv.${frontDown.targetLevel + 1}?`
                      : isAr
                      ? `بيع/تخفيض إلى Lv.${frontDown.targetLevel + 1} (55% نضيف)`
                      : `Downgrade to Lv.${frontDown.targetLevel + 1} (55% Clean)`}
                  </span>
                </span>
                <span className="font-mono text-emerald-400 shrink-0">
                  +${frontDown.refund.toLocaleString()}
                </span>
              </button>
              {!frontDown.eligible && frontDown.reasonEn && (
                <div className="text-[10px] text-amber-400/90 px-0.5 leading-snug">
                  {isAr ? frontDown.reasonAr : frontDown.reasonEn}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Logistics & Cargo Fleet */}
        <div className="bg-zinc-950/90 border border-white/[0.08] rounded-2xl p-4 space-y-3 shadow-[0_8px_28px_rgba(0,0,0,0.4)]">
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
              type="button"
              disabled={isCrisis || totalAllFunds < nextCargo.cost}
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

          {state.cargoLevel > 0 && (
            <div className="space-y-1">
              <button
                type="button"
                disabled={!cargoDown.eligible}
                title={isAr ? cargoDown.reasonAr : cargoDown.reasonEn}
                onClick={() => {
                  if (confirmKey === 'down_cargo') {
                    setConfirmKey(null);
                    onDowngradeCargo();
                  } else {
                    setConfirmKey('down_cargo');
                  }
                }}
                className={`w-full min-h-[38px] md:min-h-0 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl md:rounded-lg border font-bold cursor-pointer transition disabled:opacity-35 disabled:cursor-not-allowed ${
                  confirmKey === 'down_cargo'
                    ? 'bg-amber-500 text-zinc-950 border-amber-400'
                    : 'bg-zinc-950 hover:bg-rose-950/40 text-zinc-300 hover:text-rose-200 border-zinc-800 hover:border-rose-500/40'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <ArrowDownCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {confirmKey === 'down_cargo'
                      ? isAr
                        ? `تأكيد بيع الأسطول إلى Lv.${cargoDown.targetLevel + 1}؟`
                        : `Confirm Downgrade to Lv.${cargoDown.targetLevel + 1}?`
                      : isAr
                      ? `بيع/تخفيض إلى Lv.${cargoDown.targetLevel + 1} (55%)`
                      : `Downgrade to Lv.${cargoDown.targetLevel + 1} (55%)`}
                  </span>
                </span>
                <span className="font-mono text-emerald-400 shrink-0">
                  +${cargoDown.refund.toLocaleString()}
                </span>
              </button>
              {!cargoDown.eligible && cargoDown.reasonEn && (
                <div className="text-[10px] text-amber-400/90 px-0.5 leading-snug">
                  {isAr ? cargoDown.reasonAr : cargoDown.reasonEn}
                </div>
              )}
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
                type="button"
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
                type="button"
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

      {/* ================= PRIVATE BANKING ACCOUNTS (ULTRA-CLEAN + DEDICATED TRANSFER MODAL) ================= */}
      <div className="bg-zinc-950/90 border border-white/[0.08] rounded-2xl p-4 space-y-3 shadow-[0_8px_28px_rgba(0,0,0,0.4)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm text-sky-400 flex items-center gap-1.5">
              <Landmark className="w-4 h-4" />
              {isAr ? 'الحسابات المصرفية والأوفشور' : 'Private Banking & Offshore Accounts'}
            </h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              {isAr
                ? 'اضغط «تحويل» بجانب أي حساب لاختيار الوجهة ومعاينة العمولة (كاش نضيف ↔ جاري ↔ أوفشور).'
                : 'Tap Transfer on any account to choose destination & preview fees (Clean ↔ Checking ↔ Offshore).'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Account 1: Clean Cash */}
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 flex items-center justify-center shrink-0">
                  <Wallet className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-zinc-100">
                    {isAr ? 'الكاش النظيف' : 'Clean Cash'}
                  </div>
                  <div className="text-[10px] text-zinc-500">
                    {isAr ? 'إيداع للبنك 0%' : '0% bank deposit'}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-end justify-between gap-2 pt-1 border-t border-zinc-900">
              <div className="font-mono text-lg font-black text-emerald-400">
                ${state.cleanCash.toLocaleString()}
              </div>
              <button
                type="button"
                disabled={isCrisis || state.cleanCash <= 0}
                onClick={() => setTransferModalFrom('clean')}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 disabled:opacity-30 disabled:cursor-not-allowed text-emerald-300 border border-emerald-500/40 font-bold cursor-pointer shrink-0 transition"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>{isAr ? 'تحويل' : 'Transfer'}</span>
              </button>
            </div>
          </div>

          {/* Account 2: Checking Account */}
          <div className="bg-zinc-950 border border-sky-500/30 rounded-xl p-3.5 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-sky-500/15 border border-sky-500/35 text-sky-400 flex items-center justify-center shrink-0">
                  <Landmark className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-zinc-100">
                    {isAr ? 'الحساب الجاري' : 'Checking'}
                  </div>
                  <div className="text-[10px] text-zinc-500">
                    {isAr ? 'سحب 0% • بوابة الأوفشور' : '0% withdraw • Offshore hub'}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-end justify-between gap-2 pt-1 border-t border-zinc-900">
              <div className="font-mono text-lg font-black text-sky-300">
                ${state.bank.checking.toLocaleString()}
              </div>
              <button
                type="button"
                disabled={isCrisis || state.bank.checking <= 0}
                onClick={() => setTransferModalFrom('checking')}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 disabled:opacity-30 disabled:cursor-not-allowed text-sky-300 border border-sky-500/40 font-bold cursor-pointer shrink-0 transition"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>{isAr ? 'تحويل' : 'Transfer'}</span>
              </button>
            </div>
          </div>

          {/* Account 3: Offshore Account */}
          <div data-tour="bank-offshore-card" className="bg-zinc-950 border border-teal-500/35 rounded-xl p-3.5 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-teal-500/15 border border-teal-500/35 text-teal-300 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-teal-300 flex items-center gap-1.5">
                    <span>{isAr ? 'الأوفشور السري' : 'Offshore'}</span>
                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-teal-950/70 border border-teal-500/40 text-teal-200">
                      FBI-PROOF
                    </span>
                  </div>
                  <div className="text-[10px] text-zinc-500 font-mono">
                    {state.bank.offshoreUnlocked
                      ? isAr
                        ? `إيداع ${offshoreWirePct}% • سحب ${offshoreRepatPct}% • +0.2%/ش`
                        : `In ${offshoreWirePct}% • Out ${offshoreRepatPct}% • 0.2%/m`
                      : isAr
                      ? 'درع ضد تجميد الـ FBI'
                      : 'FBI freeze protection'}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-end justify-between gap-2 pt-1 border-t border-zinc-900">
              {!state.bank.offshoreUnlocked ? (
                <button
                  type="button"
                  disabled={isCrisis || bankInvestable < OFFSHORE_UNLOCK_COST}
                  onClick={onUnlockOffshore}
                  className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 disabled:opacity-30 disabled:cursor-not-allowed text-white font-bold cursor-pointer transition"
                >
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {isAr
                      ? `فتح الحساب ($${OFFSHORE_UNLOCK_COST.toLocaleString()})`
                      : `Unlock ($${OFFSHORE_UNLOCK_COST.toLocaleString()})`}
                  </span>
                </button>
              ) : (
                <>
                  <div className="font-mono text-lg font-black text-teal-300">
                    ${state.bank.offshore.toLocaleString()}
                  </div>
                  <button
                    type="button"
                    disabled={isCrisis || state.bank.offshore <= 0}
                    onClick={() => setTransferModalFrom('offshore')}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-teal-600/20 hover:bg-teal-600/35 disabled:opacity-30 disabled:cursor-not-allowed text-teal-200 border border-teal-500/40 font-bold cursor-pointer shrink-0 transition"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    <span>{isAr ? 'تحويل' : 'Transfer'}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ================= INVESTMENTS PANEL (TERM CDs & BONDS) ================= */}
      <div className="bg-zinc-950/90 border border-white/[0.08] rounded-2xl p-4 space-y-4 shadow-[0_8px_28px_rgba(0,0,0,0.4)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-sm text-emerald-400 flex items-center gap-1.5">
              <Landmark className="w-4 h-4" />
              {isAr
                ? 'الاستثمارات البنكية (الشهادات والسندات)'
                : 'Bank Investments (Term CDs & Bonds)'}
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
          <div data-tour="bank-cd-card" className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 space-y-2">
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
                className="w-full sm:flex-1 min-w-0 min-h-[44px] md:min-h-[36px] bg-zinc-900 border border-zinc-700 rounded-xl px-2.5 py-2 md:py-1.5 text-base md:text-xs text-zinc-100"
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
                      ${cd.principal.toLocaleString()} (+{Number((cd.rate * 100).toFixed(1))}%) •{' '}
                      {isAr ? `استحقاق ي${cd.maturityDay}` : `Due D${cd.maturityDay}`}
                    </span>
                    <button
                      type="button"
                      disabled={isCrisis}
                      onClick={() => {
                        const key = `cd_${cd.id}`;
                        if (confirmKey === key) {
                          setConfirmKey(null);
                          onBreakCD(cd.id);
                        } else {
                          setConfirmKey(key);
                        }
                      }}
                      className={`min-h-[38px] sm:min-h-[30px] px-3 py-1.5 rounded-lg border font-bold cursor-pointer disabled:opacity-35 transition active:scale-95 ${
                        confirmKey === `cd_${cd.id}`
                          ? 'bg-rose-600 text-white border-rose-300'
                          : 'bg-rose-950/35 border-rose-500/35 text-rose-300 hover:bg-rose-950/60'
                      }`}
                    >
                      {confirmKey === `cd_${cd.id}`
                        ? isAr
                          ? 'تأكيد الكسر؟'
                          : 'Confirm Break?'
                        : isAr
                        ? 'كسر (-10%)'
                        : 'Break (-10%)'}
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
                {isAr ? 'حكومية (1.2%/ش)' : 'Gov (1.2%/m)'}
              </button>
              <button
                type="button"
                disabled={!canBuyBond}
                onClick={() => onBuyBond('corp', investAmt)}
                className="min-h-[42px] md:min-h-0 bg-amber-600 hover:bg-amber-500 disabled:opacity-30 text-zinc-950 py-1.5 px-2 rounded-lg font-bold cursor-pointer"
              >
                {isAr ? 'شركات (2.8%/ش)' : 'Corp (2.8%/m)'}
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
                      disabled={isCrisis}
                      onClick={() => {
                        const key = `bond_${b.id}`;
                        if (confirmKey === key) {
                          setConfirmKey(null);
                          onSellBond(b.id);
                        } else {
                          setConfirmKey(key);
                        }
                      }}
                      className={`min-h-[38px] sm:min-h-[30px] px-3 py-1.5 rounded-lg border font-bold cursor-pointer disabled:opacity-35 transition active:scale-95 ${
                        confirmKey === `bond_${b.id}`
                          ? 'bg-rose-600 text-white border-rose-300'
                          : 'bg-rose-950/35 border-rose-500/35 text-rose-300 hover:bg-rose-950/60'
                      }`}
                    >
                      {confirmKey === `bond_${b.id}`
                        ? isAr
                          ? 'تأكيد البيع؟'
                          : 'Confirm Sell?'
                        : isAr
                        ? 'بيع (-12%)'
                        : 'Sell (-12%)'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Dedicated Sleek Private Banking Transfer Modal */}
      {transferModalFrom !== null && (
        <BankTransferModal
          key={transferModalFrom}
          open
          initialFrom={transferModalFrom}
          state={state}
          lang={lang}
          onClose={() => setTransferModalFrom(null)}
          onDepositChecking={onDepositChecking}
          onWithdrawChecking={onWithdrawChecking}
          onDepositOffshore={onDepositOffshore}
          onWithdrawOffshore={onWithdrawOffshore}
        />
      )}
    </div>
  );
});
