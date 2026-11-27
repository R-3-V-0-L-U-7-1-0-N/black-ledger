import React from 'react';
import { AlertTriangle, Crosshair, DollarSign, Footprints, UserMinus } from 'lucide-react';
import { GameState, Lang } from '../engine/types';

interface Props {
  state: GameState;
  lang: Lang;
  onChoice: (choice: 'escape' | 'firefight' | 'fallguy' | 'bribe') => void;
}

export const RaidModal: React.FC<Props> = ({ state, lang, onChoice }) => {
  const raid = state.activeRaid;
  if (!raid) return null;

  const isAr = lang === 'ar';
  const totalCash = state.dirtyCash + state.cleanCash;
  const hasMember = state.gang.runners > 0 || state.gang.enforcers > 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-zinc-950 border-2 border-rose-600 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl">
        <div className="flex items-center gap-3 text-rose-400">
          <AlertTriangle className="w-7 h-7 shrink-0 animate-pulse" />
          <div>
            <h2 className="text-lg font-black uppercase">
              {raid.agency === 'fbi'
                ? isAr
                  ? 'مداهمة FBI فورية!'
                  : 'IMMEDIATE FBI RAID!'
                : isAr
                  ? 'مداهمة شرطة!'
                  : 'POLICE RAID!'}
            </h2>
            <p className="text-xs text-zinc-300">
              {isAr ? raid.reasonAr : raid.reasonEn}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 text-xs">
          <button
            onClick={() => onChoice('escape')}
            className="flex items-center justify-between p-3 rounded-xl bg-emerald-950/50 hover:bg-emerald-900/60 border border-emerald-600/50 text-start cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <Footprints className="w-5 h-5 text-emerald-400" />
              <div>
                <div className="font-bold text-emerald-300">
                  {isAr ? '1. الهروب التكتيكي (Escape)' : '1. Tactical Escape'}
                </div>
                <div className="text-zinc-400 text-[11px]">
                  {isAr
                    ? 'تنجو وتحتفظ بالبنك والأوفشور، وتخسر بضاعة جيبك فقط.'
                    : 'Survive with Bank & Offshore intact; lose pocket cargo.'}
                </div>
              </div>
            </div>
            <span className="font-mono font-bold text-emerald-400 text-sm">
              {raid.escapeChance}%
            </span>
          </button>

          <button
            onClick={() => onChoice('firefight')}
            className="flex items-center justify-between p-3 rounded-xl bg-rose-950/50 hover:bg-rose-900/60 border border-rose-600/50 text-start cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <Crosshair className="w-5 h-5 text-rose-400" />
              <div>
                <div className="font-bold text-rose-300">
                  {isAr ? '2. اشتباك مسلح (Firefight)' : '2. Armed Firefight'}
                </div>
                <div className="text-zinc-400 text-[11px]">
                  {isAr
                    ? 'تحمي كامل بضاعتك، لكن قد تفقد حراسًا ويصل الـ Heat لـ 100%.'
                    : 'Keep all cargo, risk losing enforcers and maxing Heat.'}
                </div>
              </div>
            </div>
            <span className="font-mono font-bold text-rose-400 text-sm">
              {raid.firefightChance}%
            </span>
          </button>

          <button
            disabled={!hasMember || totalCash < raid.bailCost}
            onClick={() => onChoice('fallguy')}
            className="flex items-center justify-between p-3 rounded-xl bg-amber-950/40 hover:bg-amber-900/50 disabled:opacity-35 border border-amber-600/50 text-start cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <UserMinus className="w-5 h-5 text-amber-400" />
              <div>
                <div className="font-bold text-amber-300">
                  {isAr ? '3. كبش فداء + كفالة' : '3. Fall Guy + Bail'}
                </div>
                <div className="text-zinc-400 text-[11px]">
                  {isAr
                    ? 'تضحّي بأحد رجالك وتدفع الكفالة (-30 ولاء).'
                    : 'Sacrifice 1 gang member and pay bail (-30 loyalty).'}
                </div>
              </div>
            </div>
            <span className="font-mono font-bold text-amber-300">
              ${raid.bailCost.toLocaleString()}
            </span>
          </button>

          <button
            disabled={totalCash < raid.bribeCost}
            onClick={() => onChoice('bribe')}
            className="flex items-center justify-between p-3 rounded-xl bg-sky-950/40 hover:bg-sky-900/50 disabled:opacity-35 border border-sky-600/50 text-start cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <DollarSign className="w-5 h-5 text-sky-400" />
              <div>
                <div className="font-bold text-sky-300">
                  {isAr ? '4. رشوة طارئة' : '4. Emergency Bribe'}
                </div>
                <div className="text-zinc-400 text-[11px]">
                  {isAr
                    ? 'تغلق الملف مؤقتًا وتخفّض الـ Heat بشدة.'
                    : 'Close the file temporarily and slash Heat.'}
                </div>
              </div>
            </div>
            <span className="font-mono font-bold text-sky-300">
              ${raid.bribeCost.toLocaleString()}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};