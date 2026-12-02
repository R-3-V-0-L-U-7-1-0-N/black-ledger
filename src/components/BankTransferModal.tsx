import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeftRight,
  Check,
  Landmark,
  Lock,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { BANK_CONSTANTS } from '../data/upgrades';
import {
  getEffectiveCityOffshoreFeeRate,
  getEffectiveOffshoreRepatriationRate,
} from '../engine/worldEvents';
import { GameState, Lang } from '../engine/types';

export type BankAccountId = 'clean' | 'checking' | 'offshore';

interface Props {
  open: boolean;
  initialFrom: BankAccountId;
  state: GameState;
  lang: Lang;
  onClose: () => void;
  onDepositChecking: (amount: number) => void;
  onWithdrawChecking: (amount: number) => void;
  onDepositOffshore: (amount: number) => void;
  onWithdrawOffshore: (amount: number) => void;
}

const MIN_OFFSHORE_WIRE = 1000;

function getDefaultDestination(
  from: BankAccountId,
  offshoreUnlocked: boolean
): BankAccountId {
  if (from === 'clean') return 'checking';
  if (from === 'offshore') return 'checking';
  // From Checking: default to Offshore if unlocked, else Clean Cash
  return offshoreUnlocked ? 'offshore' : 'clean';
}

export const BankTransferModal: React.FC<Props> = ({
  open,
  initialFrom,
  state,
  lang,
  onClose,
  onDepositChecking,
  onWithdrawChecking,
  onDepositOffshore,
  onWithdrawOffshore,
}) => {
  const isAr = lang === 'ar';
  const [fromAcc, setFromAcc] = useState<BankAccountId>(initialFrom);
  const [toAcc, setToAcc] = useState<BankAccountId>(
    getDefaultDestination(initialFrom, state.bank.offshoreUnlocked)
  );
  const [amountInput, setAmountInput] = useState<string>('');

  const getBalance = (acc: BankAccountId): number => {
    if (acc === 'clean') return state.cleanCash;
    if (acc === 'checking') return state.bank.checking;
    return state.bank.offshore;
  };

  // UI-26: Reset direction & amount ONLY when modal opens or initialFrom changes (not on background MP balance ticks!)
  useEffect(() => {
    if (!open) return;
    const dest = getDefaultDestination(initialFrom, state.bank.offshoreUnlocked);
    setFromAcc(initialFrom);
    setToAcc(dest);
    const bal =
      initialFrom === 'clean'
        ? state.cleanCash
        : initialFrom === 'checking'
        ? state.bank.checking
        : state.bank.offshore;
    setAmountInput(bal > 0 ? String(bal) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFrom]);

  // Close on Escape or if a crisis interrupts
  useEffect(() => {
    if (!open) return;
    if (state.gameOver || state.activeRaid || state.activeTrial) {
      onClose();
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, state.gameOver, state.activeRaid, state.activeTrial, onClose]);

  if (!open) return null;

  const offshoreWireRate = getEffectiveCityOffshoreFeeRate(state);
  const offshoreRepatRate = getEffectiveOffshoreRepatriationRate(state);

  const accountMeta: Record<
    BankAccountId,
    {
      nameAr: string;
      nameEn: string;
      subAr: string;
      subEn: string;
      balance: number;
      accentText: string;
      accentBg: string;
      accentBorder: string;
      icon: typeof Wallet;
    }
  > = {
    clean: {
      nameAr: 'الكاش النظيف',
      nameEn: 'Clean Cash',
      subAr: 'نقد مغسول جاهز للبنك',
      subEn: 'Laundered cash on hand',
      balance: state.cleanCash,
      accentText: 'text-emerald-400',
      accentBg: 'bg-emerald-500/15',
      accentBorder: 'border-emerald-500/40',
      icon: Wallet,
    },
    checking: {
      nameAr: 'الحساب الجاري',
      nameEn: 'Checking Account',
      subAr: 'مركز التحويل والاستثمار',
      subEn: 'Wire & investment hub',
      balance: state.bank.checking,
      accentText: 'text-sky-300',
      accentBg: 'bg-sky-500/15',
      accentBorder: 'border-sky-500/40',
      icon: Landmark,
    },
    offshore: {
      nameAr: 'حساب الأوفشور',
      nameEn: 'Offshore Account',
      subAr: 'محصّن 100% ضد الـ FBI',
      subEn: '100% FBI-proof reserve',
      balance: state.bank.offshore,
      accentText: 'text-teal-300',
      accentBg: 'bg-teal-500/15',
      accentBorder: 'border-teal-500/40',
      icon: ShieldCheck,
    },
  };

  // Valid destinations strictly follow the realistic banking pipeline: Clean <-> Checking <-> Offshore
  const destinations: {
    id: BankAccountId;
    feeRate: number;
    minAmount: number;
    locked: boolean;
    noteAr: string;
    noteEn: string;
  }[] =
    fromAcc === 'clean'
      ? [
          {
            id: 'checking',
            feeRate: 0,
            minAmount: 1,
            locked: false,
            noteAr: 'إيداع بنكي فوري • 0% عمولة',
            noteEn: 'Instant bank deposit • 0% fee',
          },
        ]
      : fromAcc === 'offshore'
      ? [
          {
            id: 'checking',
            feeRate: offshoreRepatRate,
            minAmount: 1,
            locked: false,
            noteAr: `إعادة توطين للحساب الجاري • ${Math.round(offshoreRepatRate * 100)}% رسوم`,
            noteEn: `Repatriate to Checking • ${Math.round(offshoreRepatRate * 100)}% fee`,
          },
        ]
      : [
          {
            id: 'clean',
            feeRate: 0,
            minAmount: 1,
            locked: false,
            noteAr: 'سحب نقدي فوري • 0% عمولة',
            noteEn: 'Instant cash withdrawal • 0% fee',
          },
          {
            id: 'offshore',
            feeRate: offshoreWireRate,
            minAmount: MIN_OFFSHORE_WIRE,
            locked: !state.bank.offshoreUnlocked,
            noteAr: state.bank.offshoreUnlocked
              ? `حوالة سرية • ${Math.round(offshoreWireRate * 100)}% رسوم (أدنى $1,000)`
              : 'مغلق — افتح الأوفشور أولاً ($50,000)',
            noteEn: state.bank.offshoreUnlocked
              ? `Shell wire • ${Math.round(offshoreWireRate * 100)}% fee (Min $1,000)`
              : 'Locked — unlock Offshore first ($50,000)',
          },
        ];

  const activeDest =
    destinations.find((d) => d.id === toAcc && !d.locked) ||
    destinations.find((d) => !d.locked) ||
    destinations[0];

  const fromMeta = accountMeta[fromAcc];
  const toMeta = accountMeta[activeDest.id];
  const FromIcon = fromMeta.icon;

  const sourceBalance = fromMeta.balance;
  const rawAmt = Math.max(0, Math.floor(Number(amountInput) || 0));
  const clampedAmt = Math.min(rawAmt, sourceBalance);
  const feeAmt = Math.round(clampedAmt * activeDest.feeRate);
  const netAmt = Math.max(0, clampedAmt - feeAmt);

  const ctrWarning =
    fromAcc === 'clean' &&
    activeDest.id === 'checking' &&
    clampedAmt >= BANK_CONSTANTS.ctrDepositThreshold;

  const highHeatWithdrawWarning =
    fromAcc === 'checking' &&
    activeDest.id === 'clean' &&
    state.heat >= 80 &&
    clampedAmt >= BANK_CONSTANTS.highHeatWithdrawThreshold;

  const belowMinWarning =
    activeDest.minAmount > 1 &&
    clampedAmt > 0 &&
    clampedAmt < activeDest.minAmount;

  const canSwap =
    !activeDest.locked &&
    (activeDest.id !== 'offshore' || state.bank.offshoreUnlocked);

  const handleSwapDirection = () => {
    if (!canSwap) return;
    const nextFrom = activeDest.id;
    const nextTo = fromAcc;
    setFromAcc(nextFrom);
    setToAcc(nextTo);
    const nextBal = getBalance(nextFrom);
    setAmountInput(nextBal > 0 ? String(nextBal) : '');
  };

  const handleApplyPct = (pct: number) => {
    const val =
      pct === 100 ? sourceBalance : Math.floor((sourceBalance * pct) / 100);
    setAmountInput(val > 0 ? String(val) : '');
  };

  const canSubmit =
    !activeDest.locked &&
    clampedAmt >= activeDest.minAmount &&
    sourceBalance >= activeDest.minAmount;

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    if (fromAcc === 'clean' && activeDest.id === 'checking') {
      onDepositChecking(clampedAmt);
    } else if (fromAcc === 'checking' && activeDest.id === 'clean') {
      onWithdrawChecking(clampedAmt);
    } else if (fromAcc === 'checking' && activeDest.id === 'offshore') {
      onDepositOffshore(clampedAmt);
    } else if (fromAcc === 'offshore' && activeDest.id === 'checking') {
      onWithdrawOffshore(clampedAmt);
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleConfirm}
        className="bg-zinc-950 border-t sm:border border-zinc-800 rounded-t-2xl sm:rounded-2xl max-w-md w-full max-h-[92dvh] flex flex-col shadow-2xl text-xs overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 bg-zinc-900 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/35 text-sky-400 flex items-center justify-center shrink-0">
              <ArrowLeftRight className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-black text-sm text-zinc-100">
                {isAr ? 'تحويل مصرفي (Wire Transfer)' : 'Private Bank Transfer'}
              </h2>
              <p className="text-[11px] text-zinc-400">
                {isAr
                  ? 'اختر الوجهة والمبلغ لمعاينة الإيصال قبل التنفيذ'
                  : 'Select destination & amount to preview receipt'}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label={isAr ? 'إغلاق' : 'Close'}
            onClick={onClose}
            className="w-9 h-9 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 pb-safe-modal space-y-3.5">
          {/* FROM Account Card */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              {isAr ? 'من الحساب (المصدر)' : 'From Account'}
            </div>
            <div
              className={`rounded-xl border p-3 bg-zinc-900/90 flex items-center justify-between gap-3 ${fromMeta.accentBorder}`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${fromMeta.accentBg} ${fromMeta.accentText}`}
                >
                  <FromIcon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-sm text-zinc-100">
                    {isAr ? fromMeta.nameAr : fromMeta.nameEn}
                  </div>
                  <div className="text-[10px] text-zinc-400">
                    {isAr ? fromMeta.subAr : fromMeta.subEn}
                  </div>
                </div>
              </div>
              <div className="text-end font-mono shrink-0">
                <div className="text-[9px] text-zinc-500 font-sans">
                  {isAr ? 'المتاح' : 'Available'}
                </div>
                <div className={`text-sm font-black ${fromMeta.accentText}`}>
                  ${sourceBalance.toLocaleString()}
                </div>
              </div>
            </div>
          </div>

          {/* Sleek Flow Connector + Swap Button */}
          <div className="flex items-center justify-center gap-2 -my-1">
            <div className="h-px flex-1 bg-zinc-800" />
            <button
              type="button"
              disabled={!canSwap}
              onClick={handleSwapDirection}
              title={isAr ? 'عكس اتجاه التحويل' : 'Swap transfer direction'}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-bold text-zinc-300 hover:text-white cursor-pointer disabled:opacity-35 transition"
            >
              <ArrowDown className="w-3.5 h-3.5 text-sky-400" />
              <span>{isAr ? 'عكس الاتجاه' : 'Swap'}</span>
            </button>
            <div className="h-px flex-1 bg-zinc-800" />
          </div>

          {/* TO Destination Selector Cards */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              {isAr ? 'إلى الحساب (الوجهة)' : 'Transfer To'}
            </div>

            <div className="space-y-2">
              {destinations.map((dest) => {
                const meta = accountMeta[dest.id];
                const DestIcon = meta.icon;
                const selected = activeDest.id === dest.id && !dest.locked;
                return (
                  <button
                    key={dest.id}
                    type="button"
                    disabled={dest.locked}
                    onClick={() => setToAcc(dest.id)}
                    className={`w-full rounded-xl border p-3 text-start transition flex items-center justify-between gap-3 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      selected
                        ? 'bg-sky-950/35 border-sky-400 ring-1 ring-sky-400/40'
                        : 'bg-zinc-900/70 border-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                          dest.locked
                            ? 'bg-zinc-800 text-zinc-500'
                            : `${meta.accentBg} ${meta.accentText}`
                        }`}
                      >
                        {dest.locked ? (
                          <Lock className="w-4 h-4" />
                        ) : (
                          <DestIcon className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-zinc-100 flex items-center gap-1.5">
                          <span>{isAr ? meta.nameAr : meta.nameEn}</span>
                          {selected && (
                            <Check className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-400 leading-snug mt-0.5">
                          {isAr ? dest.noteAr : dest.noteEn}
                        </div>
                      </div>
                    </div>

                    <div className="text-end font-mono shrink-0">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          dest.feeRate === 0
                            ? 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40'
                            : 'bg-amber-950/60 text-amber-300 border-amber-500/40'
                        }`}
                      >
                        {dest.feeRate === 0
                          ? isAr
                            ? 'مجاني'
                            : '0% Fee'
                          : `${Math.round(dest.feeRate * 100)}%`}
                      </span>
                      {!dest.locked && (
                        <div className="text-[10px] text-zinc-500 mt-1">
                          ${meta.balance.toLocaleString()}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {fromAcc === 'clean' && state.bank.offshoreUnlocked && (
              <div className="text-[10px] text-zinc-500 px-0.5">
                {isAr
                  ? 'للتحويل إلى الأوفشور: أودِع الكاش النظيف في الحساب الجاري أولاً (0%) ثم حوّله للأوفشور.'
                  : 'To wire funds to Offshore, deposit Clean Cash into Checking first (0% fee).'}
              </div>
            )}
          </div>

          {/* Amount Input + Quick Percentage Pills */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-[11px]">
              <label className="font-bold text-zinc-300">
                {isAr ? 'مبلغ التحويل ($)' : 'Transfer Amount ($)'}
              </label>
              <span className="font-mono text-zinc-500">
                {isAr ? 'الحد الأقصى:' : 'Max:'} ${sourceBalance.toLocaleString()}
              </span>
            </div>

            <div className="relative">
              <span className="font-mono font-black text-zinc-500 text-base absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none">
                $
              </span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={sourceBalance}
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="0"
                className="w-full min-h-[46px] ps-8 pe-3 py-2 bg-zinc-900 border border-zinc-700 focus:border-sky-500 focus:outline-none rounded-xl font-mono text-base font-black text-zinc-100"
              />
            </div>

            <div className="grid grid-cols-4 gap-1.5 font-mono">
              {[25, 50, 75, 100].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  disabled={sourceBalance <= 0}
                  onClick={() => handleApplyPct(pct)}
                  className="min-h-[38px] rounded-xl bg-zinc-900 hover:bg-zinc-800 disabled:opacity-30 border border-zinc-700 text-zinc-200 font-bold cursor-pointer transition"
                >
                  {pct === 100 ? (isAr ? 'الكل' : 'Max') : `${pct}%`}
                </button>
              ))}
            </div>
          </div>

          {/* Clean Live Transfer Receipt */}
          <div className="bg-zinc-900/80 border border-zinc-800 rounded-xl p-3 space-y-1.5 font-mono text-[11px]">
            <div className="flex justify-between text-zinc-400">
              <span className="font-sans">
                {isAr ? 'المبلغ المُرسل:' : 'Transfer Amount:'}
              </span>
              <span className="text-zinc-200 font-bold">
                ${clampedAmt.toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between text-zinc-400">
              <span className="font-sans">
                {isAr
                  ? `الرسوم المصرفية (${Math.round(activeDest.feeRate * 100)}%):`
                  : `Wire Fee (${Math.round(activeDest.feeRate * 100)}%):`}
              </span>
              <span className={feeAmt > 0 ? 'text-amber-300 font-bold' : 'text-emerald-400'}>
                {feeAmt > 0 ? `-$${feeAmt.toLocaleString()}` : '$0'}
              </span>
            </div>
            <div className="h-px bg-zinc-800 my-1" />
            <div className="flex justify-between items-center text-xs">
              <span className="font-sans font-bold text-zinc-200">
                {isAr ? `يصل إلى ${toMeta.nameAr}:` : `Credited to ${toMeta.nameEn}:`}
              </span>
              <span className="text-emerald-400 font-black text-sm">
                {netAmt > 0 ? `+$${netAmt.toLocaleString()}` : '$0'}
              </span>
            </div>
          </div>

          {/* Compliance Warnings (Only shown when triggered) */}
          {ctrWarning && (
            <div className="flex items-start gap-2 bg-amber-950/45 border border-amber-500/45 text-amber-200 rounded-xl p-2.5 text-[11px] leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                {isAr
                  ? `تقرير CTR مصرفي: إيداع $${BANK_CONSTANTS.ctrDepositThreshold.toLocaleString()}+ نقدًا دفعة واحدة يرفع الشك المالي +${BANK_CONSTANTS.ctrSuspicionBump}% (قسّم الإيداع تحت $25K لتفاديه).`
                  : `Bank CTR Alert: Cash deposits of $${BANK_CONSTANTS.ctrDepositThreshold.toLocaleString()}+ add +${BANK_CONSTANTS.ctrSuspicionBump}% Audit Suspicion (split under $25K to avoid).`}
              </span>
            </div>
          )}

          {highHeatWithdrawWarning && (
            <div className="flex items-start gap-2 bg-rose-950/45 border border-rose-500/45 text-rose-200 rounded-xl p-2.5 text-[11px] leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>
                {isAr
                  ? `رقابة مشددة (Heat 80%+): سحب $10,000+ نقدًا الآن يضيف +${BANK_CONSTANTS.highHeatWithdrawSuspicion}% شك مالي.`
                  : `High-Heat Watch (80%+): Withdrawing $10,000+ cash adds +${BANK_CONSTANTS.highHeatWithdrawSuspicion}% Suspicion.`}
              </span>
            </div>
          )}

          {belowMinWarning && (
            <div className="flex items-center gap-1.5 text-[11px] text-amber-300 px-0.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isAr
                  ? `الحد الأدنى لهذا التحويل هو $${activeDest.minAmount.toLocaleString()}.`
                  : `Minimum amount for this wire is $${activeDest.minAmount.toLocaleString()}.`}
              </span>
            </div>
          )}

          {/* Crisp Non-Truncated Action Buttons */}
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[44px] rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold cursor-pointer"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="flex-[2] min-h-[44px] rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-30 disabled:cursor-not-allowed text-white font-black font-mono cursor-pointer shadow transition"
            >
              {isAr
                ? `تحويل $${netAmt.toLocaleString()}`
                : `Send $${netAmt.toLocaleString()}`}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
