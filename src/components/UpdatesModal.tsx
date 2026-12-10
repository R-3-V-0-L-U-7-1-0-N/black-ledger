import React, { useState } from 'react';
import {
  CheckCircle2,
  Sparkles,
  Wrench,
  Zap,
} from 'lucide-react';
import { GAME_UPDATES, LATEST_GAME_UPDATE, UpdateChangeKind } from '../data/updates';
import { Lang } from '../engine/types';
import { Badge, Button, ModalShell } from './ui';

interface Props {
  open: boolean;
  lang: Lang;
  onClose: () => void;
}

type UpdateFilter = 'all' | UpdateChangeKind;

export const UpdatesModal: React.FC<Props> = ({ open, lang, onClose }) => {
  const isAr = lang === 'ar';
  const [filter, setFilter] = useState<UpdateFilter>('all');

  if (!open) return null;

  const KIND_META: Record<
    UpdateChangeKind,
    { labelAr: string; labelEn: string; pillClass: string; Icon: React.FC<{ className?: string }> }
  > = {
    feature: {
      labelAr: 'ميزة جديدة',
      labelEn: 'NEW',
      pillClass: 'bg-emerald-500/15 border-emerald-400/45 text-emerald-300',
      Icon: Sparkles,
    },
    improvement: {
      labelAr: 'تحسين',
      labelEn: 'IMPROVED',
      pillClass: 'bg-amber-500/15 border-amber-400/45 text-amber-300',
      Icon: Zap,
    },
    fix: {
      labelAr: 'إصلاح',
      labelEn: 'FIX',
      pillClass: 'bg-sky-500/15 border-sky-400/45 text-sky-300',
      Icon: Wrench,
    },
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      variant="dialog"
      size="lg"
      tone="gold"
      closeLabel={isAr ? 'إغلاق سجل التحديثات' : 'Close Updates Changelog'}
      eyebrow={isAr ? 'سجل التطوير والإصدارات // RELEASE NOTES' : 'CHANGELOG & RELEASE NOTES'}
      title={
        isAr
          ? `تحديثات Black Ledger (${LATEST_GAME_UPDATE.version})`
          : `Black Ledger Updates (${LATEST_GAME_UPDATE.version})`
      }
      subtitle={
        <div className="flex items-center gap-2 flex-wrap">
          <span>
            {isAr
              ? 'تابع أحدث الإضافات والتحسينات الميكانيكية في كل إصدار من اللعبة.'
              : 'Track every new system, balance upgrade, and gameplay improvement across releases.'}
          </span>
          <Badge tone="gold">{LATEST_GAME_UPDATE.version}</Badge>
        </div>
      }
      icon={<Sparkles className="w-5 h-5" />}
      footer={
        <div className="w-full flex items-center justify-between gap-2">
          <span className="text-[11px] font-mono text-zinc-400">
            {isAr
              ? `${GAME_UPDATES.length} إصدارات موثّقة`
              : `${GAME_UPDATES.length} documented releases`}
          </span>
          <Button variant="secondary" size="md" onClick={onClose}>
            {isAr ? 'إغلاق' : 'Close'}
          </Button>
        </div>
      }
    >
      <div data-updates-modal="true" className="space-y-4 text-xs">
        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', ar: 'الكل', en: 'All Changes' },
              { id: 'feature', ar: 'ميزات جديدة', en: 'New Features' },
              { id: 'improvement', ar: 'تحسينات وتوازن', en: 'Improvements' },
              { id: 'fix', ar: 'إصلاحات', en: 'Fixes' },
            ] as const
          ).map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`min-h-[34px] px-3 py-1 rounded-xl border text-[11px] font-bold cursor-pointer transition ${
                  active
                    ? 'bg-amber-500/20 border-amber-400/55 text-amber-200'
                    : 'bg-zinc-900/80 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {isAr ? f.ar : f.en}
              </button>
            );
          })}
        </div>

        {/* Release Cards */}
        <div className="space-y-3.5">
          {(() => {
            const matchingReleases = GAME_UPDATES.map((rel, idx) => ({
              rel,
              isLatest: idx === 0,
              visibleItems:
                filter === 'all'
                  ? rel.highlights
                  : rel.highlights.filter((h) => h.kind === filter),
            })).filter((entry) => entry.visibleItems.length > 0);

            if (matchingReleases.length === 0) {
              return (
                <div
                  data-updates-empty="true"
                  className="rounded-2xl border border-dashed border-white/[0.14] bg-zinc-900/55 px-4 py-7 text-center space-y-2.5"
                >
                  <p className="text-xs font-bold text-zinc-200">
                    {isAr
                      ? 'لا توجد تغييرات موثّقة ضمن هذا التصنيف حاليًا.'
                      : 'No changes documented under this filter yet.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setFilter('all')}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 font-bold text-[11px] cursor-pointer transition"
                  >
                    {isAr ? 'عرض كل التغييرات' : 'Show All Changes'}
                  </button>
                </div>
              );
            }

            return matchingReleases.map(({ rel, isLatest, visibleItems }) => {
              return (
              <article
                key={rel.version}
                data-update-version={rel.version}
                className={`rounded-2xl border p-4 space-y-3 ${
                  isLatest
                    ? 'bg-gradient-to-b from-amber-950/25 via-zinc-950 to-zinc-950 border-amber-500/45 shadow-[0_0_28px_rgba(245,158,11,0.10)]'
                    : 'bg-zinc-950/90 border-white/[0.08]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-black text-xs px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/50 text-amber-200">
                        {rel.version}
                      </span>
                      <span
                        className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${
                          isLatest
                            ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-300'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                        }`}
                      >
                        {isAr ? rel.badgeAr : rel.badgeEn}
                      </span>
                      <span className="text-[10px] font-mono text-zinc-500">{rel.date}</span>
                    </div>
                    <h3 className="font-black text-sm text-zinc-100">
                      {isAr ? rel.titleAr : rel.titleEn}
                    </h3>
                  </div>
                </div>

                <p className="text-[11px] text-zinc-300 leading-relaxed">
                  {isAr ? rel.summaryAr : rel.summaryEn}
                </p>

                <ul className="space-y-2 pt-1 border-t border-white/[0.06]">
                  {visibleItems.map((item, i) => {
                    const meta = KIND_META[item.kind];
                    const Icon = meta.Icon;
                    return (
                      <li key={i} className="flex items-start gap-2 text-[11px] leading-relaxed">
                        <span
                          className={`mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9px] font-mono font-black shrink-0 ${meta.pillClass}`}
                        >
                          <Icon className="w-2.5 h-2.5" />
                          {isAr ? meta.labelAr : meta.labelEn}
                        </span>
                        <span className="text-zinc-200 flex-1">
                          {isAr ? item.ar : item.en}
                        </span>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500/60 shrink-0 mt-0.5 hidden sm:block" />
                      </li>
                    );
                  })}
                </ul>
              </article>
            );
            });
          })()}
        </div>
      </div>
    </ModalShell>
  );
};
