import React, { useEffect, useState } from 'react';
import { AlertTriangle, Crosshair, DollarSign, Footprints, UserMinus } from 'lucide-react';
import { GameState, Lang } from '../engine/types';
import { COMBAT_CONSTANTS, computeCombatDeployment, evaluateFallGuy } from '../engine/combat';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { getTotalArsenalWeapons, normalizeGangState } from '../data/upgrades';
import { getNetWorth } from '../engine/market';
import { formatMoney } from '../utils/format';
import { ModalShell } from './ui';

interface Props {
  state: GameState;
  lang: Lang;
  myActorId?: string;
  onChoice: (choice: 'escape' | 'firefight' | 'fallguy' | 'bribe') => void;
}

export const RaidModal: React.FC<Props> = ({
  state,
  lang,
  myActorId = 'player',
  onChoice,
}) => {
  const raid = state.activeRaid;
  const [confirmAction, setConfirmAction] = useState<'firefight' | 'fallguy' | null>(null);

  useEffect(() => {
    if (!confirmAction) return;
    const t = setTimeout(() => setConfirmAction(null), 4000);
    return () => clearTimeout(t);
  }, [confirmAction]);

  if (!raid || state.gameOver) return null;

  const isAr = lang === 'ar';
  const totalFunds = state.dirtyCash + state.cleanCash + state.bank.checking;
  const deployment = computeCombatDeployment(state);
  const fallGuy = evaluateFallGuy(state, raid, myActorId);
  const diff = DIFFICULTY_CONFIGS[state.difficulty || 'medium'];
  const netWorth = getNetWorth(state, myActorId);
  const totalWeapons = getTotalArsenalWeapons(normalizeGangState(state.gang).arsenal);
  const spareWeapons = Math.max(
    0,
    totalWeapons -
      deployment.armedFighters -
      deployment.unloadedWeapons -
      deployment.jammedWeapons -
      deployment.hqLockedWeapons
  );
  const canFight = deployment.totalFighters > 0 && raid.firefightChance > 0;
  const normGang = normalizeGangState(state.gang);
  const escCfg = COMBAT_CONSTANTS.escape;
  const escapeCashLossRate =
    normGang.hasDriver && normGang.hasEscapeVehicle
      ? escCfg.cashLossFullKit
      : normGang.hasDriver || normGang.hasEscapeVehicle
      ? escCfg.cashLossPartialKit
      : escCfg.cashLossNoKit;
  const escapeCashLossPct = Math.round(escapeCashLossRate * 100);
  const escapeDirtyLost = Math.round(Math.max(0, state.dirtyCash) * escapeCashLossRate);

  return (
    <ModalShell
      open={true}
      dismissible={false}
      variant="dialog"
      size="md"
      tone="crimson"
      eyebrow={
        raid.agency === 'fbi'
          ? isAr
            ? 'إنذار فيدرالي أحمر // FEDERAL RAID'
            : 'CODE RED // FEDERAL INTERVENTION'
          : isAr
          ? 'إنذار أمني // PRECINCT RAID'
          : 'SECURITY BREACH // PRECINCT RAID'
      }
      title={
        raid.agency === 'fbi'
          ? isAr
            ? 'مداهمة FBI فورية!'
            : 'IMMEDIATE FBI RAID!'
          : isAr
          ? 'مداهمة شرطة!'
          : 'POLICE RAID!'
      }
      subtitle={isAr ? raid.reasonAr : raid.reasonEn}
      icon={<AlertTriangle className="w-6 h-6 animate-pulse" />}
    >

        <div className="bg-zinc-900/80 border border-zinc-800 rounded-lg px-3 py-2 space-y-1 text-[11px] font-mono text-zinc-300">
          <div className="flex flex-wrap justify-between gap-2">
            <span>
              {isAr ? 'قوتك النارية:' : 'Your Power:'}{' '}
              <strong
                className={
                  deployment.totalFirepower >= raid.requiredFirepower
                    ? 'text-emerald-400'
                    : 'text-rose-400'
                }
              >
                {deployment.totalFirepower.toLocaleString()}
              </strong>{' '}
              / {raid.requiredFirepower.toLocaleString()}
            </span>
            <span>
              {isAr ? 'الرصيد المتاح (كاش + بنك):' : 'Funds (Cash + Bank):'}{' '}
              <strong className="text-emerald-400">${totalFunds.toLocaleString()}</strong>
            </span>
          </div>
          <div className="text-[10px] text-zinc-400 flex flex-wrap justify-between gap-x-3 gap-y-0.5 border-t border-zinc-800/80 pt-1">
            <span>
              {isAr
                ? `مقاتلون مسلّحون: ${deployment.armedFighters}/${deployment.totalFighters}${
                    spareWeapons > 0
                      ? ` • ${spareWeapons} سلاح احتياطي بالمخزن`
                      : ''
                  }`
                : `Armed Fighters: ${deployment.armedFighters}/${deployment.totalFighters}${
                    spareWeapons > 0
                      ? ` • ${spareWeapons} spare gun(s) in armory`
                      : ''
                  }`}
            </span>
            <span>
              {isAr
                ? `حجم الفرقة حسب ثروة ${formatMoney(netWorth)} (${diff.nameAr} ${diff.raidPowerMult}×)`
                : `Squad scaled to ${formatMoney(netWorth)} NW (${diff.nameEn} ${diff.raidPowerMult}×)`}
            </span>
          </div>
        </div>

        {(deployment.unloadedWeapons > 0 ||
          deployment.jammedWeapons > 0 ||
          deployment.hqLockedWeapons > 0) && (
          <div className="bg-amber-950/40 border border-amber-500/40 text-amber-200 rounded-lg px-3 py-1.5 text-[11px] space-y-0.5">
            {deployment.hqLockedWeapons > 0 && (
              <div>
                {isAr
                  ? `تنبيه سفر دولي: ${deployment.hqLockedWeapons} سلاح ثقيل متروك في المقر المحلي (يتطلب شحن Cargo Lv.4+ لنقله معك دوليًا).`
                  : `International Notice: ${deployment.hqLockedWeapons} heavy weapon(s) left behind at HQ (requires Cargo Lv.4+ for international deployment).`}
              </div>
            )}
            {(deployment.unloadedWeapons > 0 || deployment.jammedWeapons > 0) && (
              <div>
                {isAr
                  ? `ملاحظة تكتيكية: ${deployment.unloadedWeapons} سلاح بدون ذخيرة و${deployment.jammedWeapons} سلاح متعطل لم يدخلوا حساب القوة.`
                  : `Tactical Note: ${deployment.unloadedWeapons} unloaded & ${deployment.jammedWeapons} jammed weapon(s) excluded from firepower.`}
              </div>
            )}
          </div>
        )}

        <div data-tour="raid-options" className="grid grid-cols-1 gap-2.5 text-xs">
          <button
            onClick={() => onChoice('escape')}
            className="min-h-[54px] flex items-center justify-between p-3 rounded-xl bg-emerald-950/50 hover:bg-emerald-900/60 border border-emerald-600/50 text-start cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <Footprints className="w-5 h-5 text-emerald-400 shrink-0" />
              <div>
                <div className="font-bold text-emerald-300">
                  {isAr ? '1. الهروب التكتيكي (Escape)' : '1. Tactical Escape'}
                </div>
                <div className="text-zinc-400 text-[11px]">
                  {isAr
                    ? `تنجو وتحتفظ بالبنك والأوفشور، لكن تخسر بضاعة جيبك و${escapeCashLossPct}% من الكاش القذر (${formatMoney(escapeDirtyLost)}). الفشل = اعتقال ومحاكمة.`
                    : `Keep Bank & Offshore; lose pocket cargo & ${escapeCashLossPct}% Dirty Cash (${formatMoney(escapeDirtyLost)}). Failure = Arrest & Trial.`}
                </div>
              </div>
            </div>
            <div className="text-end font-mono shrink-0 ms-2">
              <div className="font-bold text-emerald-400 text-sm">{raid.escapeChance}%</div>
              {escapeDirtyLost > 0 && (
                <div className="text-[10px] font-bold text-amber-300">
                  -{formatMoney(escapeDirtyLost)} ({escapeCashLossPct}%)
                </div>
              )}
            </div>
          </button>

          <button
            disabled={!canFight}
            onClick={() => {
              if (confirmAction === 'firefight') {
                setConfirmAction(null);
                onChoice('firefight');
              } else {
                setConfirmAction('firefight');
              }
            }}
            className={`min-h-[54px] flex items-center justify-between p-3 rounded-xl disabled:opacity-35 disabled:cursor-not-allowed border text-start cursor-pointer transition ${
              confirmAction === 'firefight'
                ? 'bg-rose-600/80 hover:bg-rose-600 border-rose-300 ring-2 ring-rose-400/60'
                : 'bg-rose-950/50 hover:bg-rose-900/60 border-rose-600/50'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Crosshair className="w-5 h-5 text-rose-400 shrink-0" />
              <div>
                <div className="font-bold text-rose-300">
                  {confirmAction === 'firefight'
                    ? isAr
                      ? 'اضغط مرة أخرى لتأكيد الاشتباك المسلح!'
                      : 'Tap again to CONFIRM Armed Firefight!'
                    : isAr
                    ? '2. اشتباك مسلح (Firefight)'
                    : '2. Armed Firefight'}
                </div>
                <div className="text-zinc-400 text-[11px]">
                  {!canFight
                    ? isAr
                      ? 'لا يوجد مقاتلون لخوض اشتباك مسلح — جنّد مقاتلين من تبويب العصابة أولاً.'
                      : 'No combat fighters available — recruit fighters in the Gang tab first.'
                    : raid.agency === 'fbi'
                    ? isAr
                      ? 'تحمي كامل بضاعتك؛ تستهلك ذخيرة وتتآكل الأسلحة مع خطر خسائر وتكسر الاختفاء (ترفع Heat إلى 88–100%).'
                      : 'Keep all cargo; consumes ammo, wears guns, breaks Go Dark cover & risks casualties (raises Heat to 88–100%).'
                    : isAr
                    ? 'تحمي كامل بضاعتك؛ تستهلك ذخيرة وتتآكل الأسلحة (الفوز يرفع Heat +18% بحد أقصى 82%).'
                    : 'Keep all cargo; consumes ammo & wears weapons (Police win adds +18% Heat, max 82%).'}
                </div>
              </div>
            </div>
            <span className="font-mono font-bold text-rose-400 text-sm shrink-0 ms-2">
              {raid.firefightChance}%
            </span>
          </button>

          <button
            disabled={!fallGuy.eligible}
            onClick={() => {
              if (confirmAction === 'fallguy') {
                setConfirmAction(null);
                onChoice('fallguy');
              } else {
                setConfirmAction('fallguy');
              }
            }}
            className={`min-h-[54px] flex items-center justify-between p-3 rounded-xl disabled:opacity-35 border text-start cursor-pointer transition ${
              confirmAction === 'fallguy'
                ? 'bg-amber-600/75 hover:bg-amber-600 border-amber-300 ring-2 ring-amber-400/60'
                : 'bg-amber-950/40 hover:bg-amber-900/50 border-amber-600/50'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <UserMinus className="w-5 h-5 text-amber-400 shrink-0" />
              <div>
                <div className="font-bold text-amber-300">
                  {confirmAction === 'fallguy'
                    ? isAr
                      ? 'اضغط مرة أخرى لتأكيد التضحية بكبش الفداء!'
                      : 'Tap again to CONFIRM Fall Guy sacrifice!'
                    : isAr
                    ? '3. كبش فداء متناسب + تسوية (100%)'
                    : '3. Proportional Fall Guy (100%)'}
                </div>
                <div className="text-zinc-400 text-[11px]">
                  {fallGuy.eligible
                    ? isAr
                      ? fallGuy.summaryAr
                      : fallGuy.summaryEn
                    : isAr
                    ? fallGuy.reasonIfLockedAr
                    : fallGuy.reasonIfLockedEn}
                </div>
              </div>
            </div>
            <span className="font-mono font-bold text-amber-300 shrink-0 ms-2">
              ${fallGuy.cost.toLocaleString()}
            </span>
          </button>

          <button
            disabled={totalFunds < raid.bribeCost}
            onClick={() => onChoice('bribe')}
            className="min-h-[54px] flex items-center justify-between p-3 rounded-xl bg-sky-950/40 hover:bg-sky-900/50 disabled:opacity-35 border border-sky-600/50 text-start cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <DollarSign className="w-5 h-5 text-sky-400 shrink-0" />
              <div>
                <div className="font-bold text-sky-300">
                  {isAr ? '4. رشوة طارئة' : '4. Emergency Bribe'}
                </div>
                <div className="text-zinc-400 text-[11px]">
                  {isAr
                    ? `نسبة القبول ${raid.bribeChance ?? (raid.agency === 'fbi' ? 60 : 88)}% — لو رُفضت تتحوّل لقسم الشرطة/المحاكمة.`
                    : `${raid.bribeChance ?? (raid.agency === 'fbi' ? 60 : 88)}% acceptance — rejection sends you to Custody/Trial.`}
                </div>
              </div>
            </div>
            <div className="text-end font-mono shrink-0 ms-2">
              <div className="font-bold text-sky-300">
                ${raid.bribeCost.toLocaleString()}
              </div>
              <div className="text-[10px] text-sky-400">
                {raid.bribeChance ?? (raid.agency === 'fbi' ? 60 : 88)}%
              </div>
            </div>
          </button>
        </div>
    </ModalShell>
  );
};