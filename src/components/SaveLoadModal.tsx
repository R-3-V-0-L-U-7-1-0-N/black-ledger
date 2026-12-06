import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FolderOpen,
  HardDrive,
  Lock,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import { CITY_MAP } from '../data/cities';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import {
  MAX_MANUAL_SLOTS,
  RunIntegrity,
  SaveEnvelope,
  buildExportFilename,
  buildSaveEnvelope,
  deleteManualSlot,
  isCrisisLocked,
  isIronmanDifficulty,
  loadFromManualSlot,
  parseAndValidateSaveFile,
  readAutoSave,
  readManualSlots,
  saveToManualSlot,
  serializeSaveFile,
} from '../utils/saveManager';
import { GameState, Lang } from '../engine/types';
import { RankEmblem } from './RankEmblem';
import { formatMoney } from '../utils/format';
import { exportSaveFileSmart } from '../utils/nativeBridge';

interface Props {
  open: boolean;
  state: GameState;
  lang: Lang;
  isOnline: boolean;
  sandboxUsed: boolean;
  onClose: () => void;
  onLoadSave: (envelope: SaveEnvelope) => void;
}

function formatSavedTime(ts: number, isAr: boolean): string {
  try {
    return new Date(ts).toLocaleString(isAr ? 'ar-EG' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function integrityBadge(integrity: RunIntegrity, isAr: boolean) {
  if (integrity === 'ironman') {
    return {
      cls: 'bg-amber-950/70 text-amber-300 border-amber-500/50',
      text: isAr ? 'IRONMAN' : 'IRONMAN',
    };
  }
  if (integrity === 'sandbox') {
    return {
      cls: 'bg-fuchsia-950/70 text-fuchsia-300 border-fuchsia-500/50',
      text: 'SANDBOX',
    };
  }
  return {
    cls: 'bg-emerald-950/60 text-emerald-300 border-emerald-500/40',
    text: isAr ? 'قياسي' : 'STANDARD',
  };
}

async function triggerSmartExport(envelope: SaveEnvelope, isAr: boolean) {
  const filename = buildExportFilename(envelope.meta);
  const content = serializeSaveFile(envelope);
  const title = isAr
    ? `ملف حفظ Black Ledger (${envelope.meta.label})`
    : `Black Ledger Save (${envelope.meta.label})`;
  return exportSaveFileSmart(filename, content, title);
}

export const SaveLoadModal: React.FC<Props> = ({
  open,
  state,
  lang,
  isOnline,
  sandboxUsed,
  onClose,
  onLoadSave,
}) => {
  const isAr = lang === 'ar';
  const [slots, setSlots] = useState<(SaveEnvelope | null)[]>(() => readManualSlots());
  const [autoSave] = useState<SaveEnvelope | null>(() => readAutoSave());
  const [customLabel, setCustomLabel] = useState(() => {
    const city = CITY_MAP[state.cityId];
    return `${city ? (isAr ? city.nameAr : city.nameEn) : state.cityId} — D${state.day}`;
  });
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const crisisLocked = isCrisisLocked(state);
  const ironmanLocked = isIronmanDifficulty(state.difficulty) && !sandboxUsed;
  const manualSaveBlocked = isOnline || crisisLocked || ironmanLocked;

  const handleSaveSlot = (idx: number) => {
    const existing = slots[idx];
    const key = `overwrite-${idx}`;
    if (existing && confirmKey !== key) {
      setConfirmKey(key);
      return;
    }
    setConfirmKey(null);
    const res = saveToManualSlot(idx, state, customLabel, sandboxUsed);
    if (!res.ok) {
      setFeedback({ type: 'err', text: (isAr ? res.errorAr : res.errorEn) || 'Error' });
      return;
    }
    if (res.slots) setSlots(res.slots);
    setFeedback({
      type: 'ok',
      text: isAr
        ? `تم الحفظ بنجاح في الخانة #${idx + 1}.`
        : `Saved cleanly to Slot #${idx + 1}.`,
    });
  };

  const handleQuickSave = () => {
    const firstEmpty = slots.findIndex((s) => s === null);
    if (firstEmpty === -1) {
      setFeedback({
        type: 'err',
        text: isAr
          ? 'جميع الخانات الخمس ممتلئة — اضغط Overwrite على أي خانة لاستبدالها.'
          : 'All 5 slots are full — click Overwrite on any slot below.',
      });
      return;
    }
    handleSaveSlot(firstEmpty);
  };

  const handleLoadSlot = (idx: number) => {
    const key = `load-${idx}`;
    if (confirmKey !== key) {
      setConfirmKey(key);
      return;
    }
    setConfirmKey(null);
    const res = loadFromManualSlot(idx);
    if (!res.ok || !res.envelope) {
      setFeedback({ type: 'err', text: (isAr ? res.errorAr : res.errorEn) || 'Error' });
      return;
    }
    onLoadSave(res.envelope);
    onClose();
  };

  const handleDeleteSlot = (idx: number) => {
    const key = `delete-${idx}`;
    if (confirmKey !== key) {
      setConfirmKey(key);
      return;
    }
    setConfirmKey(null);
    setSlots(deleteManualSlot(idx));
    setFeedback({
      type: 'ok',
      text: isAr ? `تم مسح الخانة #${idx + 1}.` : `Deleted Slot #${idx + 1}.`,
    });
  };

  const handleExportEnvelope = async (env: SaveEnvelope) => {
    const res = await triggerSmartExport(env, isAr);
    if (res.method === 'cancelled') return;
    if (!res.ok) {
      setFeedback({
        type: 'err',
        text: isAr
          ? 'تعذّر تصدير ملف الحفظ على هذا الجهاز.'
          : 'Failed to export save file on this device.',
      });
      return;
    }
    if (res.method === 'native_share' || res.method === 'web_share') {
      setFeedback({
        type: 'ok',
        text: isAr
          ? 'تم تجهيز ملف الحفظ (.blsave.json) للمشاركة أو الحفظ على الجهاز.'
          : 'Save file (.blsave.json) shared / saved via native share sheet.',
      });
    } else if (res.method === 'native_file') {
      setFeedback({
        type: 'ok',
        text: isAr
          ? `تم حفظ ملف النسخة الاحتياطية على الجهاز: ${res.savedPath || 'Documents/BlackLedger'}`
          : `Saved backup file on device: ${res.savedPath || 'Documents/BlackLedger'}`,
      });
    } else if (res.method === 'clipboard') {
      setFeedback({
        type: 'ok',
        text: isAr
          ? `تم نسخ بيانات الحفظ إلى الحافظة (Clipboard)${res.detail ? ` — (${res.detail})` : '.'}`
          : `Save JSON copied to clipboard${res.detail ? ` — (${res.detail})` : '.'}`,
      });
    } else {
      setFeedback({
        type: 'ok',
        text: isAr
          ? 'تم تنزيل ملف الحفظ (.blsave) — يمكنك نقله لأي جهاز آخر.'
          : 'Downloaded .blsave file — transfer it to any device.',
      });
    }
  };

  const handleExportCurrent = () => {
    if (crisisLocked) {
      setFeedback({
        type: 'err',
        text: isAr
          ? 'التصدير مغلق أثناء المداهمات والمحاكمات والانتخابات.'
          : 'Export is locked during active Raids, Trials, or Elections.',
      });
      return;
    }
    const env = buildSaveEnvelope(state, 'export', customLabel, sandboxUsed);
    void handleExportEnvelope(env);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (crisisLocked) {
      setFeedback({
        type: 'err',
        text: isAr
          ? 'الاستيراد مغلق أثناء المداهمات والمحاكمات والانتخابات.'
          : 'Import is locked during active Raids, Trials, or Elections.',
      });
      return;
    }
    if (file.size > 2_000_000) {
      setFeedback({
        type: 'err',
        text: isAr
          ? 'حجم الملف يتجاوز الحد المسموح (2MB).'
          : 'File exceeds the 2MB save size limit.',
      });
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => {
      setFeedback({
        type: 'err',
        text: isAr ? 'تعذّر قراءة الملف من جهازك.' : 'Failed to read file from disk.',
      });
    };
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const res = parseAndValidateSaveFile(text);
      if (!res.ok || !res.envelope) {
        setFeedback({
          type: 'err',
          text: (isAr ? res.errorAr : res.errorEn) || 'Invalid save file.',
        });
        return;
      }
      onLoadSave(res.envelope);
      onClose();
    };
    reader.readAsText(file);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/85 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-zinc-950 border-t sm:border border-zinc-800 rounded-t-2xl sm:rounded-2xl max-w-2xl w-full max-h-[92dvh] flex flex-col shadow-2xl pb-safe-modal text-xs overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 bg-zinc-900/80 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/35 text-sky-400 flex items-center justify-center shrink-0">
              <HardDrive className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-black text-sm text-zinc-100">
                {isAr ? 'إدارة الحفظ والتحميل (Save & Load)' : 'Save & Load Manager'}
              </h2>
              <p className="text-[11px] text-zinc-400">
                {isAr
                  ? `حفظ تلقائي + ${MAX_MANUAL_SLOTS} خانات يدوية + نقل عبر ملفات .blsave`
                  : `Auto-Save + ${MAX_MANUAL_SLOTS} Manual Slots + Portable .blsave Transfer`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-4">
          {isOnline ? (
            <div className="bg-sky-950/40 border border-sky-500/40 text-sky-200 rounded-xl p-4 flex items-start gap-2.5">
              <Wifi className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold text-sm text-sky-300">
                  {isAr ? 'أنت داخل غرفة أونلاين الآن' : 'You are currently in an Online Room'}
                </div>
                <p className="text-[11px] leading-relaxed text-zinc-300">
                  {isAr
                    ? 'غرف اللعب الجماعي تُحفظ تلقائيًا على السيرفر (Neon PostgreSQL) وتُستعاد عند إعادة الاتصال. خانات الحفظ المحلية مخصصة لطور اللعب الفردي (Singleplayer) فقط.'
                    : 'Online rooms are automatically persisted on the backend server (Neon PostgreSQL). Local Save & Load slots apply to Solo Singleplayer runs only.'}
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Strict Integrity Notices */}
              {ironmanLocked && (
                <div className="flex items-start gap-2 bg-amber-950/40 border border-amber-500/45 text-amber-200 rounded-xl p-3 text-[11px] leading-relaxed">
                  <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    {isAr
                      ? 'وضع Ironman الصارم مفعّل (Legendary): الحفظ اليدوي مقفول للحفاظ على نزاهة التحدي. الحفظ التلقائي يحميك دائمًا عند إغلاق الجهاز، ويمكنك تصدير ملف .blsave لنقل الجولة لجهاز آخر.'
                      : 'Ironman Mode Active (Legendary): Manual save checkpoints are locked to preserve challenge integrity. Auto-Save protects against shutdowns, and Export .blsave transfers your run across devices.'}
                  </span>
                </div>
              )}

              {!ironmanLocked && crisisLocked && (
                <div className="flex items-start gap-2 bg-rose-950/40 border border-rose-500/45 text-rose-200 rounded-xl p-3 text-[11px] leading-relaxed">
                  <Lock className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>
                    {isAr
                      ? 'قفل الأزمات (Crisis Lock): الحفظ اليدوي معطّل أثناء المداهمات أو المحاكمات أو الانتخابات لمنع التلاعب بالنتائج. إذا أغلقت الجهاز الآن سيحفظك الـ Auto-Save في نفس اللحظة.'
                      : 'Crisis Lock Active: Manual saving is disabled during Raids, Trials, or Elections. Auto-Save still protects your exact state if you close the browser.'}
                  </span>
                </div>
              )}

              {/* Quick Save & Portable Transfer Bar */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2.5">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    maxLength={48}
                    value={customLabel}
                    onChange={(e) => setCustomLabel(e.target.value)}
                    placeholder={isAr ? 'اسم الحفظ المخصّص...' : 'Custom save label...'}
                    className="flex-1 min-h-[40px] sm:min-h-0 bg-zinc-950 border border-zinc-700 focus:border-emerald-500 focus:outline-none rounded-lg px-3 py-1.5 text-sm sm:text-xs text-zinc-100"
                  />
                  <button
                    type="button"
                    disabled={manualSaveBlocked}
                    onClick={handleQuickSave}
                    className="min-h-[40px] sm:min-h-0 flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 text-white px-3.5 py-1.5 rounded-lg font-bold cursor-pointer shrink-0"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {isAr ? 'حفظ سريع' : 'Quick Save'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={crisisLocked}
                    onClick={handleExportCurrent}
                    className="min-h-[38px] flex items-center justify-center gap-1.5 bg-zinc-950 hover:bg-zinc-800 disabled:opacity-35 disabled:cursor-not-allowed text-sky-300 border border-zinc-700 rounded-lg font-semibold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {isAr ? 'تصدير الجولة (.blsave)' : 'Export Current (.blsave)'}
                  </button>

                  <button
                    type="button"
                    disabled={crisisLocked}
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[38px] flex items-center justify-center gap-1.5 bg-zinc-950 hover:bg-zinc-800 disabled:opacity-35 disabled:cursor-not-allowed text-amber-300 border border-zinc-700 rounded-lg font-semibold cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {isAr ? 'استيراد ملف (.blsave)' : 'Import File (.blsave)'}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".blsave,.json,application/json,text/plain,*/*"
                    onChange={handleImportFile}
                    className="hidden"
                  />
                </div>
              </div>

              {feedback && (
                <div
                  className={`flex items-center gap-2 rounded-xl px-3 py-2 text-[11px] font-semibold border ${
                    feedback.type === 'ok'
                      ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                      : 'bg-rose-950/50 border-rose-500/45 text-rose-300'
                  }`}
                >
                  {feedback.type === 'err' && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
                  <span>{feedback.text}</span>
                </div>
              )}

              {/* Slot 0: Rolling Auto-Save */}
              {autoSave && (
                <div className="bg-zinc-900/70 border border-sky-500/35 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center shrink-0">
                      <RankEmblem
                        rank={autoSave.meta.rank}
                        isSnitch={autoSave.meta.isSnitch}
                        size={22}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-sky-300">
                          {isAr ? 'الحفظ التلقائي (Auto-Save)' : 'Auto-Save (Live)'}
                        </span>
                        <span
                          className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border ${
                            integrityBadge(autoSave.meta.integrity, isAr).cls
                          }`}
                        >
                          {integrityBadge(autoSave.meta.integrity, isAr).text}
                        </span>
                        <span
                          className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border ${
                            (autoSave.meta.gameMode ?? autoSave.state.gameMode) === 'domination'
                              ? 'bg-rose-950/60 text-rose-300 border-rose-500/40'
                              : 'bg-zinc-950 text-emerald-300 border-emerald-500/35'
                          }`}
                        >
                          {(autoSave.meta.gameMode ?? autoSave.state.gameMode) === 'domination'
                            ? isAr
                              ? 'حروب الكارتيلات'
                              : 'CARTEL WAR'
                            : isAr
                            ? 'اقتصادي'
                            : 'TYCOON'}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-zinc-400 truncate">
                        D{autoSave.meta.day}
                        {autoSave.meta.maxDays ? `/${autoSave.meta.maxDays}` : '/∞'} •{' '}
                        {CITY_MAP[autoSave.meta.cityId]
                          ? isAr
                            ? CITY_MAP[autoSave.meta.cityId].nameAr
                            : CITY_MAP[autoSave.meta.cityId].nameEn
                          : autoSave.meta.cityId}{' '}
                        •{' '}
                        <span className="text-sky-300 font-bold">
                          {formatMoney(autoSave.meta.netWorth)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleExportEnvelope(autoSave)}
                    className="flex items-center gap-1 bg-zinc-950 hover:bg-zinc-800 text-zinc-200 border border-zinc-700 px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {isAr ? 'تصدير' : 'Export'}
                  </button>
                </div>
              )}

              {/* 5 Manual Slots */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold text-zinc-400">
                  {isAr
                    ? `الخانات اليدوية (${MAX_MANUAL_SLOTS} خانات)`
                    : `Manual Save Slots (${MAX_MANUAL_SLOTS} Slots)`}
                </div>

                {slots.map((slot, idx) => {
                  if (!slot) {
                    return (
                      <div
                        key={idx}
                        className="bg-zinc-950 border border-dashed border-zinc-800 rounded-xl px-3.5 py-3 flex items-center justify-between gap-2"
                      >
                        <div className="text-zinc-500 font-mono">
                          #{idx + 1} — {isAr ? 'خانة فارغة' : 'Empty Slot'}
                        </div>
                        <button
                          type="button"
                          disabled={manualSaveBlocked}
                          onClick={() => handleSaveSlot(idx)}
                          className="flex items-center gap-1.5 bg-zinc-900 hover:bg-emerald-600/25 hover:text-emerald-300 hover:border-emerald-500/40 disabled:opacity-30 text-zinc-300 border border-zinc-700 px-3 py-1.5 rounded-lg font-bold cursor-pointer transition"
                        >
                          <Save className="w-3.5 h-3.5" />
                          {isAr ? 'حفظ هنا' : 'Save Here'}
                        </button>
                      </div>
                    );
                  }

                  const m = slot.meta;
                  const city = CITY_MAP[m.cityId];
                  const diff = DIFFICULTY_CONFIGS[m.difficulty];
                  const badge = integrityBadge(m.integrity, isAr);

                  return (
                    <div
                      key={idx}
                      className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-3 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center shrink-0">
                            <RankEmblem rank={m.rank} isSnitch={m.isSnitch} size={22} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono text-zinc-500">#{idx + 1}</span>
                              <span className="font-bold text-zinc-100 truncate">
                                {m.label}
                              </span>
                              <span
                                className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border ${badge.cls}`}
                              >
                                {badge.text}
                              </span>
                              <span
                                className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border ${
                                  (m.gameMode ?? slot.state.gameMode) === 'domination'
                                    ? 'bg-rose-950/60 text-rose-300 border-rose-500/40'
                                    : 'bg-zinc-950 text-emerald-300 border-emerald-500/35'
                                }`}
                              >
                                {(m.gameMode ?? slot.state.gameMode) === 'domination'
                                  ? isAr
                                    ? 'حروب الكارتيلات'
                                    : 'CARTEL WAR'
                                  : isAr
                                  ? 'اقتصادي'
                                  : 'TYCOON'}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-zinc-400 flex flex-wrap gap-x-2">
                              <span>
                                D{m.day}
                                {m.maxDays ? `/${m.maxDays}` : '/∞'}
                              </span>
                              <span>• {city ? (isAr ? city.nameAr : city.nameEn) : m.cityId}</span>
                              <span>• {diff ? (isAr ? diff.nameAr : diff.nameEn) : m.difficulty}</span>
                              <span className="text-sky-300 font-bold">
                                • {formatMoney(m.netWorth)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                          {formatSavedTime(m.savedAt, isAr)}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleLoadSlot(idx)}
                          className={`min-h-[36px] flex items-center justify-center gap-1 rounded-lg font-bold cursor-pointer transition ${
                            confirmKey === `load-${idx}`
                              ? 'bg-emerald-500 text-zinc-950'
                              : 'bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/40'
                          }`}
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          {confirmKey === `load-${idx}`
                            ? isAr
                              ? 'تأكيد التحميل؟'
                              : 'Confirm Load?'
                            : isAr
                            ? 'تحميل'
                            : 'Load'}
                        </button>

                        <button
                          type="button"
                          disabled={manualSaveBlocked}
                          onClick={() => handleSaveSlot(idx)}
                          className={`min-h-[36px] flex items-center justify-center gap-1 rounded-lg font-bold cursor-pointer transition disabled:opacity-30 ${
                            confirmKey === `overwrite-${idx}`
                              ? 'bg-amber-500 text-zinc-950'
                              : 'bg-zinc-950 hover:bg-zinc-800 text-amber-300 border border-zinc-700'
                          }`}
                        >
                          <Save className="w-3.5 h-3.5" />
                          {confirmKey === `overwrite-${idx}`
                            ? isAr
                              ? 'استبدال؟'
                              : 'Overwrite?'
                            : isAr
                            ? 'استبدال'
                            : 'Overwrite'}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleExportEnvelope(slot)}
                          className="min-h-[36px] flex items-center justify-center gap-1 bg-zinc-950 hover:bg-zinc-800 text-sky-300 border border-zinc-700 rounded-lg font-semibold cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {isAr ? 'تصدير' : 'Export'}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteSlot(idx)}
                          className={`min-h-[36px] flex items-center justify-center gap-1 rounded-lg font-bold cursor-pointer transition ${
                            confirmKey === `delete-${idx}`
                              ? 'bg-rose-600 text-white'
                              : 'bg-zinc-950 hover:bg-rose-950/60 text-rose-400 border border-zinc-800'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {confirmKey === `delete-${idx}`
                            ? isAr
                              ? 'تأكيد المسح؟'
                              : 'Confirm?'
                            : isAr
                            ? 'مسح'
                            : 'Delete'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
