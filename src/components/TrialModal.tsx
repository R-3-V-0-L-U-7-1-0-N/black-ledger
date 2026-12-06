import React, { useEffect, useState } from 'react';
import { Gavel, Handshake, Scale, ShieldAlert, ShieldCheck, UserX } from 'lucide-react';
import { GameState, Lang } from '../engine/types';

interface Props {
  state: GameState;
  lang: Lang;
  onChoice: (
    choice: 'bail' | 'acquittal' | 'detention' | 'defense' | 'plea' | 'flip',
    targetRivalId?: string
  ) => void;
}

export const TrialModal: React.FC<Props> = ({ state, lang, onChoice }) => {
  const trial = state.activeTrial;
  const [flipTarget, setFlipTarget] = useState(state.rivals[0]?.id || '');
  const [confirmChoice, setConfirmChoice] = useState<'defense' | 'flip' | null>(null);

  useEffect(() => {
    if (!confirmChoice) return;
    const t = setTimeout(() => setConfirmChoice(null), 4000);
    return () => clearTimeout(t);
  }, [confirmChoice]);
  const effectiveFlipTarget = state.rivals.some((r) => r.id === flipTarget) ? flipTarget : (state.rivals[0]?.id || '');

  if (!trial || state.gameOver) return null;

  const isAr = lang === 'ar';
  const isFBI = trial.agency === 'fbi';
  const totalFunds = state.dirtyCash + state.cleanCash + state.bank.checking;
  const hasOffshoreSafety = state.bank.offshore >= 10000;
  const canAffordPlea = totalFunds >= trial.pleaFine;
  const defenseShortfall = Math.max(0, trial.defenseLegalFee - totalFunds);
  const flipFine = Math.round(trial.pleaFine * 0.25);
  const flipShortfall = Math.max(0, flipFine - totalFunds);

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        className={`bg-zinc-950 border-t-2 sm:border-2 rounded-t-2xl sm:rounded-2xl max-w-xl w-full p-5 sm:p-6 pb-safe-modal space-y-4 shadow-2xl max-h-[92dvh] overflow-y-auto overscroll-contain ${
          isFBI ? 'border-rose-600' : 'border-amber-500'
        }`}
      >
        {/* Header */}
        <div className="flex items-start gap-3">
          <div
            className={`p-2.5 rounded-xl shrink-0 ${
              isFBI ? 'bg-rose-500/20 text-rose-400' : 'bg-amber-500/20 text-amber-400'
            }`}
          >
            {isFBI ? <Gavel className="w-6 h-6" /> : <Scale className="w-6 h-6" />}
          </div>
          <div className="space-y-1">
            <h2
              className={`text-lg font-black ${
                isFBI ? 'text-rose-400' : 'text-amber-400'
              }`}
            >
              {isFBI
                ? isAr
                  ? 'المحكمة الفيدرالية (FBI Federal Trial)'
                  : 'FBI FEDERAL TRIAL'
                : isAr
                ? 'احتجاز قسم الشرطة (Police Custody)'
                : 'POLICE PRECINCT CUSTODY'}
            </h2>
            <p className="text-xs text-zinc-300">
              {isAr ? trial.reasonAr : trial.reasonEn}
            </p>
          </div>
        </div>

        {/* Evidence & Asset Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs bg-zinc-900/80 border border-zinc-800 rounded-xl p-3">
          <div>
            <div className="text-[10px] text-zinc-400">
              {isAr ? 'قوة أدلة الاتهام' : 'Prosecution Case'}
            </div>
            <div
              className={`font-mono font-bold text-sm ${
                trial.caseStrength >= 70
                  ? 'text-rose-400'
                  : trial.caseStrength >= 45
                  ? 'text-amber-300'
                  : 'text-emerald-400'
              }`}
            >
              {trial.caseStrength}%
            </div>
          </div>
          <div>
            <div className="text-[10px] text-zinc-400">
              {isAr ? 'المضبوطات' : 'Seized Assets'}
            </div>
            <div className="font-mono font-bold text-rose-300">
              ${(trial.seizedCargoValue + trial.seizedDirtyCash).toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-zinc-400">
              {isAr ? 'المحامي الفاسد' : 'Corrupt Lawyer'}
            </div>
            <div
              className={`font-bold ${
                state.gang.hasLawyer ? 'text-emerald-400' : 'text-zinc-500'
              }`}
            >
              {state.gang.hasLawyer
                ? isAr
                  ? '✓ يدافع عنك'
                  : '✓ Active Defense'
                : isAr
                ? 'غير متاح'
                : 'None'}
            </div>
          </div>
        </div>

        {/* Offshore Safety Notice for FBI */}
        {isFBI && (
          <div
            className={`flex items-center gap-2 p-2.5 rounded-xl border text-[11px] ${
              hasOffshoreSafety
                ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-300'
                : 'bg-rose-950/40 border-rose-500/40 text-rose-300'
            }`}
          >
            {hasOffshoreSafety ? (
              <ShieldCheck className="w-4 h-4 shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0" />
            )}
            <span>
              {hasOffshoreSafety
                ? isAr
                  ? `شبكة أمان الأوفشور مفعّلة ($${state.bank.offshore.toLocaleString()}): حتى لو خسرت الدفاع القانوني ستنجو بعد 10 أيام سجن.`
                  : `Offshore Backup Active ($${state.bank.offshore.toLocaleString()}): Even if Legal Defense fails, you survive after 10 days.`
                : canAffordPlea
                ? isAr
                  ? 'تحذير: لا تملك $10,000+ في الأوفشور! خسارة الدفاع القانوني = Game Over. صفقة الإقرار بالذنب أو الوشاية تضمن نجاتك.'
                  : 'WARNING: No $10,000+ Offshore backup! Losing Legal Defense = Game Over. Plea Deal or Flipping guarantees survival.'
                : isAr
                ? 'تحذير حرج: لا تملك $10,000+ في الأوفشور ولا رصيدًا يكفي لصفقة الإقرار بالذنب! خسارة المرافعة = Game Over — الوشاية بمنافس هي مخرج النجاة المضمون الوحيد الآن.'
                : 'CRITICAL: No $10,000+ Offshore backup & insufficient funds for Plea Deal! Losing Defense = Game Over — Flipping on a rival is your only guaranteed survival path.'}
            </span>
          </div>
        )}

        {/* POLICE CUSTODY CHOICES */}
        {!isFBI && (
          <div className="space-y-2.5 text-xs">
            <button
              disabled={totalFunds < trial.bailCost}
              onClick={() => onChoice('bail')}
              className="w-full min-h-[54px] flex items-center justify-between p-3 rounded-xl bg-sky-950/40 hover:bg-sky-900/50 disabled:opacity-35 border border-sky-600/50 text-start cursor-pointer"
            >
              <div>
                <div className="font-bold text-sky-300">
                  {isAr ? '1. دفع كفالة فورية (Bail)' : '1. Post Immediate Bail'}
                </div>
                <div className="text-[11px] text-zinc-400">
                  {isAr
                    ? 'تخرج فورًا بدون سجن (يُخصم من الكاش أو الحساب الجاري بالبنك).'
                    : 'Walk out immediately with no jail time (uses Cash or Checking).'}
                </div>
              </div>
              <span className="font-mono font-bold text-sky-300 shrink-0 ms-2">
                ${trial.bailCost.toLocaleString()}
              </span>
            </button>

            <button
              onClick={() => onChoice('acquittal')}
              className="w-full min-h-[54px] flex items-center justify-between p-3 rounded-xl bg-emerald-950/40 hover:bg-emerald-900/50 border border-emerald-600/50 text-start cursor-pointer"
            >
              <div>
                <div className="font-bold text-emerald-300">
                  {isAr
                    ? '2. طعن وبراءة لعدم ثبوت التهمة'
                    : '2. Motion for Acquittal (Insufficient Evidence)'}
                </div>
                <div className="text-[11px] text-zinc-400">
                  {isAr
                    ? 'لو نجحت: تخرج براءة بدون غرامة أو حبس. لو فشلت: 3 أيام حبس وغرامة بسيطة.'
                    : 'Success: walk free with zero fine. Failure: 3 days custody + minor fine.'}
                </div>
              </div>
              <span className="font-mono font-bold text-emerald-400 text-sm shrink-0 ms-2">
                {trial.acquittalChance}%
              </span>
            </button>

            <button
              onClick={() => onChoice('detention')}
              className="w-full min-h-[54px] flex items-center justify-between p-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-start cursor-pointer"
            >
              <div>
                <div className="font-bold text-zinc-200">
                  {isAr ? '3. قضاء 3 أيام احتجاز بدون كفالة' : '3. Serve 3-Day Short Detention'}
                </div>
                <div className="text-[11px] text-zinc-400">
                  {isAr
                    ? 'تخسر 3 أيام وتحتفظ بكامل أموالك في البنك والأوفشور (لا يوجد Game Over).'
                    : 'Lose 3 days while keeping Bank & Offshore completely safe.'}
                </div>
              </div>
              <span className="font-mono font-bold text-zinc-400 shrink-0 ms-2">3d</span>
            </button>
          </div>
        )}

        {/* FBI FEDERAL TRIAL CHOICES */}
        {isFBI && (
          <div className="space-y-2.5 text-xs">
            <button
              onClick={() => {
                if (confirmChoice === 'defense') {
                  setConfirmChoice(null);
                  onChoice('defense');
                } else {
                  setConfirmChoice('defense');
                }
              }}
              className={`w-full min-h-[54px] flex items-center justify-between p-3 rounded-xl border text-start cursor-pointer transition ${
                confirmChoice === 'defense'
                  ? 'bg-emerald-700/80 hover:bg-emerald-700 border-emerald-300 ring-2 ring-emerald-400/60'
                  : 'bg-emerald-950/40 hover:bg-emerald-900/50 border-emerald-600/50'
              }`}
            >
              <div>
                <div className="font-bold text-emerald-300">
                  {confirmChoice === 'defense'
                    ? isAr
                      ? 'اضغط مرة أخرى لتأكيد المخاطرة بالمرافعة الفيدرالية!'
                      : 'Tap again to CONFIRM Federal Defense gamble!'
                    : isAr
                    ? '1. مرافعة ودفاع قانوني كامل'
                    : '1. Fight Charges (Full Legal Defense)'}
                </div>
                <div className="text-[11px] text-zinc-400">
                  {isAr
                    ? `الفوز = براءة كاملة مقابل أتعاب $${trial.defenseLegalFee.toLocaleString()}${defenseShortfall > 0 ? ` (يُرحّل $${defenseShortfall.toLocaleString()} كدين)` : ''}. الخسارة = تجميد الجاري والشهادات والسندات المحلية (أو Game Over بلا أوفشور $10K+).`
                    : `Win = Federal Acquittal ($${trial.defenseLegalFee.toLocaleString()} fee${defenseShortfall > 0 ? `, $${defenseShortfall.toLocaleString()} added to Debt` : ''}). Loss = Checking, CDs & Bonds frozen (or Game Over without $10K+ Offshore).`}
                </div>
              </div>
              <span className="font-mono font-bold text-emerald-400 text-sm shrink-0 ms-2">
                {trial.defenseWinChance}%
              </span>
            </button>

            <button
              type="button"
              disabled={!canAffordPlea}
              onClick={() => onChoice('plea')}
              className="w-full min-h-[54px] flex items-center justify-between p-3 rounded-xl bg-amber-950/40 hover:bg-amber-900/50 disabled:opacity-35 disabled:cursor-not-allowed border border-amber-600/50 text-start cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Handshake className="w-5 h-5 text-amber-400 shrink-0" />
                <div>
                  <div className="font-bold text-amber-300">
                    {isAr
                      ? '2. صفقة إقرار بالذنب (Plea Deal — نجاة مضمونة)'
                      : '2. Federal Plea Deal (Guaranteed Survival)'}
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    {canAffordPlea
                      ? isAr
                        ? '5 أيام سجن + تسوية نقدية كاملة من الكاش/الجاري، مع حماية الأوفشور.'
                        : '5 days prison + full settlement fine from Cash/Checking, keeping Offshore safe.'
                      : isAr
                      ? `مغلق — يتطلب $${trial.pleaFine.toLocaleString()} في الكاش/الجاري (المتاح: $${totalFunds.toLocaleString()}).`
                      : `Locked — requires $${trial.pleaFine.toLocaleString()} in Cash/Checking (Available: $${totalFunds.toLocaleString()}).`}
                  </div>
                </div>
              </div>
              <span className={`font-mono font-bold shrink-0 ms-2 ${canAffordPlea ? 'text-amber-300' : 'text-rose-400'}`}>
                ${trial.pleaFine.toLocaleString()}
              </span>
            </button>

            <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-600/40 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <UserX className="w-5 h-5 text-rose-400 shrink-0" />
                  <div>
                    <div className="font-bold text-rose-300">
                      {isAr
                        ? '3. الوشاية بمنافس (Flip / Informant)'
                        : '3. Flip on a Council Rival (Informant Deal)'}
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {isAr
                        ? `يومان سجن فقط وغرامة مخففة ($${flipFine.toLocaleString()}${flipShortfall > 0 ? ` — يُرحّل $${flipShortfall.toLocaleString()} كدين` : ''})، لكن ينهار ولاء العصابة (-35) ويكرهك المجلس وتُوسم كوشّاي 15 يومًا.`
                        : `Only 2 days + reduced fine ($${flipFine.toLocaleString()}${flipShortfall > 0 ? ` — $${flipShortfall.toLocaleString()} added to Debt` : ''}), but Gang Loyalty drops -35, Council turns hostile & Snitch mark (15d).`}
                    </div>
                  </div>
                </div>
              </div>

              {state.rivals.length === 0 ? (
                <div className="text-[11px] text-zinc-400 bg-zinc-900/80 border border-zinc-800 rounded-lg px-2.5 py-2">
                  {isAr
                    ? 'لا يوجد منافسون أحياء في المجلس للوشاية بهم.'
                    : 'No active Council rivals remaining to flip on.'}
                </div>
              ) : (
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <select
                  value={effectiveFlipTarget}
                  onChange={(e) => setFlipTarget(e.target.value)}
                  className="flex-1 min-h-[42px] sm:min-h-0 bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-2 sm:py-1.5 text-sm sm:text-xs text-zinc-200"
                >
                  {state.rivals.map((r) => (
                    <option key={r.id} value={r.id}>
                      {isAr ? r.nameAr : r.nameEn}
                    </option>
                  ))}
                </select>
                <button
                  disabled={!effectiveFlipTarget}
                  onClick={() => {
                    if (confirmChoice === 'flip') {
                      setConfirmChoice(null);
                      onChoice('flip', effectiveFlipTarget);
                    } else {
                      setConfirmChoice('flip');
                    }
                  }}
                  className={`min-h-[42px] sm:min-h-0 text-white px-3.5 py-2 sm:py-1.5 rounded-lg font-bold cursor-pointer transition ${
                    confirmChoice === 'flip'
                      ? 'bg-rose-500 ring-2 ring-rose-300'
                      : 'bg-rose-600 hover:bg-rose-500'
                  }`}
                >
                  {confirmChoice === 'flip'
                    ? isAr
                      ? 'تأكيد الوشاية (وشّاي 15 يوم)'
                      : 'Confirm Flip (15d Snitch)'
                    : isAr
                    ? 'تسليم الملف'
                    : 'Flip Rival'}
                </button>
              </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};