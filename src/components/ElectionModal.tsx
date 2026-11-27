import React from 'react';
import { Crown, Vote } from 'lucide-react';
import { GameState, Lang } from '../engine/types';

interface Props {
  state: GameState;
  lang: Lang;
  onVote: (candidateId: string) => void;
}

export const ElectionModal: React.FC<Props> = ({ state, lang, onVote }) => {
  if (!state.council?.electionPending || state.gameOver || state.activeRaid) {
    return null;
  }

  const isAr = lang === 'ar';
  const assuredVotes =
    1 + state.rivals.filter((r) => r.bribedForElection || r.relation >= 45).length;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
      <div className="bg-zinc-950 border border-amber-500/50 rounded-2xl max-w-lg w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="text-center space-y-1">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-amber-500/20 text-amber-400">
            <Crown className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-black text-amber-400">
            {isAr ? 'انتخابات مجلس العرّاب!' : 'Godfather Council Election!'}
          </h2>
          <p className="text-xs text-zinc-400">
            {isAr
              ? `اليوم ${state.day} — اختر مرشحك لمنصب العرّاب (أصواتك المضمونة حاليًا: ${assuredVotes}/8).`
              : `Day ${state.day} — Cast your vote for Godfather (Your secured votes: ${assuredVotes}/8).`}
          </p>
        </div>

        <div className="space-y-2 text-xs">
          {/* Vote for Yourself */}
          <button
            onClick={() => onVote('player')}
            className="w-full flex items-center justify-between bg-emerald-950/40 hover:bg-emerald-900/50 border border-emerald-500/50 rounded-xl p-3 cursor-pointer transition"
          >
            <div className="text-start">
              <div className="font-bold text-emerald-300 text-sm">
                {isAr ? 'صوّت لنفسك (أنت الزعيم)' : 'Vote for Yourself (You)'}
              </div>
              <div className="text-[11px] text-zinc-400">
                {isAr
                  ? `أصوات مضمونة: ${assuredVotes} من 8`
                  : `Secured votes: ${assuredVotes} / 8`}
              </div>
            </div>
            <span className="flex items-center gap-1 bg-emerald-600 text-white px-3 py-1.5 rounded-lg font-bold">
              <Vote className="w-3.5 h-3.5" />
              {isAr ? 'تصويت' : 'Vote'}
            </span>
          </button>

          {/* Or Vote for a Rival */}
          <div className="text-[11px] text-zinc-500 pt-1">
            {isAr
              ? 'أو صوّت لمنافس آخر (يرفع علاقتك به +25):'
              : 'Or vote for a rival (+25 relation with them):'}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {state.rivals.map((r) => (
              <button
                key={r.id}
                onClick={() => onVote(r.id)}
                className="flex items-center justify-between bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg p-2.5 text-start cursor-pointer transition"
              >
                <div>
                  <div className="font-bold text-zinc-100">
                    {isAr ? r.nameAr : r.nameEn}
                  </div>
                  <div className="text-[10px] text-zinc-400 font-mono">
                    ${r.netWorth.toLocaleString()}
                  </div>
                </div>
                <span className="text-[11px] text-amber-400 font-bold">
                  {isAr ? 'صوّت' : 'Vote'}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};