import React, { useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { CODEX_PAGES } from '../data/codex';
import { Lang } from '../engine/types';

interface Props {
  open: boolean;
  lang: Lang;
  onClose: () => void;
}

export const CodexModal: React.FC<Props> = ({ open, lang, onClose }) => {
  const [pageIdx, setPageIdx] = useState(0);
  if (!open) return null;

  const isAr = lang === 'ar';
  const page = CODEX_PAGES[pageIdx];

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-zinc-950 border border-zinc-700 rounded-2xl max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-800 bg-zinc-900/80">
          <div className="flex items-center gap-2 text-emerald-400 font-bold">
            <BookOpen className="w-5 h-5" />
            <span>
              {isAr ? 'دليل Black Ledger المفصّل' : 'The Black Ledger Codex'}
            </span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
          {/* Sidebar Chapters */}
          <div className="md:w-60 border-b md:border-b-0 md:border-e border-zinc-800 bg-zinc-900/40 p-2.5 overflow-y-auto space-y-1">
            {CODEX_PAGES.map((p, idx) => (
              <button
                key={p.id}
                onClick={() => setPageIdx(idx)}
                className={`w-full text-start px-3 py-2 rounded-lg text-xs font-medium cursor-pointer transition ${
                  idx === pageIdx
                    ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
                    : 'text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200'
                }`}
              >
                <span className="font-mono opacity-60 me-1.5">{p.pageNumber}.</span>
                {isAr ? p.titleAr : p.titleEn}
              </button>
            ))}
          </div>

          {/* Active Page Content */}
          <div className="flex-1 p-5 overflow-y-auto space-y-4">
            <div>
              <div className="text-xs font-mono text-emerald-400">
                {isAr
                  ? `صفحة ${page.pageNumber} من ${CODEX_PAGES.length}`
                  : `Page ${page.pageNumber} of ${CODEX_PAGES.length}`}
              </div>
              <h2 className="text-xl font-black text-zinc-100 mt-0.5">
                {isAr ? page.titleAr : page.titleEn}
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                {isAr ? page.subtitleAr : page.subtitleEn}
              </p>
            </div>

            <div className="space-y-3">
              {page.sections.map((sec, i) => (
                <div
                  key={i}
                  className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-4 space-y-1.5"
                >
                  <h3 className="text-sm font-bold text-amber-300">
                    {isAr ? sec.headingAr : sec.headingEn}
                  </h3>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    {isAr ? sec.bodyAr : sec.bodyEn}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Pagination */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-zinc-800 bg-zinc-900/80 text-xs">
          <button
            disabled={pageIdx === 0}
            onClick={() => setPageIdx((i) => Math.max(0, i - 1))}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-zinc-200 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4 rtl:rotate-0 ltr:rotate-180" />
            {isAr ? 'السابق' : 'Previous'}
          </button>

          <span className="font-mono text-zinc-400">
            {pageIdx + 1} / {CODEX_PAGES.length}
          </span>

          <button
            disabled={pageIdx === CODEX_PAGES.length - 1}
            onClick={() => setPageIdx((i) => Math.min(CODEX_PAGES.length - 1, i + 1))}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white font-semibold cursor-pointer"
          >
            {isAr ? 'التالي' : 'Next'}
            <ChevronLeft className="w-4 h-4 rtl:rotate-0 ltr:rotate-180" />
          </button>
        </div>
      </div>
    </div>
  );
};