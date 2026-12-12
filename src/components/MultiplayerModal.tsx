import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, FlaskConical, Loader2, Lock, Plus, RefreshCw, ShieldAlert, Users, Wifi, WifiOff } from 'lucide-react';
import { DIFFICULTY_CONFIGS } from '../data/difficulty';
import { DifficultyLevel, DurationMode, GameMode, Lang } from '../engine/types';
import { SandboxPolicy } from '../engine/sandbox';
import { getServerUrl } from '../utils/serverConfig';
import { Button, ModalShell } from './ui';

interface Props {
  open: boolean;
  lang: Lang;
  error: string;
  defaultPlayerName?: string;
  onClose: () => void;
  onCreateRoom: (
    playerName: string,
    durationMode: DurationMode,
    difficulty: DifficultyLevel,
    sandbox: boolean,
    sandboxPolicy: SandboxPolicy,
    password?: string,
    gameMode?: GameMode
  ) => void;
  onJoinRoom: (code: string, playerName: string, password?: string) => void;
}

const DURATION_OPTIONS: { id: DurationMode; ar: string; en: string }[] = [
  { id: '30d', ar: '30 يوم', en: '30 Days' },
  { id: '90d', ar: '3 شهور (90 يوم)', en: '3 Months (90d)' },
  { id: '180d', ar: '6 شهور (180 يوم)', en: '6 Months (180d)' },
  { id: '1y', ar: 'سنة (365 يوم)', en: '1 Year (365d)' },
  { id: '5y', ar: '5 سنين (1,825 يوم)', en: '5 Years (1,825d)' },
  { id: '10y', ar: '10 سنين (3,650 يوم)', en: '10 Years (3,650d)' },
  { id: 'endless', ar: 'لانهائي (∞)', en: 'Endless (∞)' },
];

export const MultiplayerModal: React.FC<Props> = ({
  open,
  lang,
  error,
  defaultPlayerName = '',
  onClose,
  onCreateRoom,
  onJoinRoom,
}) => {
  const isAr = lang === 'ar';
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [playerName, setPlayerName] = useState(defaultPlayerName);
  const [durationMode, setDurationMode] = useState<DurationMode>('90d');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('medium');
  const [gameMode, setGameMode] = useState<GameMode>('tycoon');
  const [sandbox, setSandbox] = useState(false);
  const [sandboxPolicy, setSandboxPolicy] = useState<SandboxPolicy>('open');
  const [roomCode, setRoomCode] = useState('');
  const [roomPassword, setRoomPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState('');
  const [serverStatus, setServerStatus] = useState<'checking' | 'online' | 'waking' | 'offline'>('checking');

  const pingSessionRef = useRef<number>(0);
  const activeControllerRef = useRef<AbortController | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (submitTimerRef.current !== null) {
        clearTimeout(submitTimerRef.current);
        submitTimerRef.current = null;
      }
    };
  }, []);

  const cancelPendingPing = useCallback(() => {
    pingSessionRef.current += 1;
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (activeControllerRef.current) {
      activeControllerRef.current.abort();
      activeControllerRef.current = null;
    }
  }, []);

  const pingServer = useCallback(() => {
    cancelPendingPing();
    const sessionId = pingSessionRef.current;
    const baseUrl = getServerUrl().trim().replace(/\/+$/, '');
    const MAX_ATTEMPTS = 4;

    setServerStatus('checking');

    const runAttempt = (attempt: number) => {
      if (pingSessionRef.current !== sessionId) return;

      const controller = new AbortController();
      activeControllerRef.current = controller;

      const slowTimer = setTimeout(() => {
        if (pingSessionRef.current === sessionId) {
          setServerStatus((prev) => (prev === 'checking' ? 'waking' : prev));
        }
      }, 2200);

      const abortTimer = setTimeout(() => controller.abort(), 25000);

      const probe = async (): Promise<boolean> => {
        try {
          const res = await fetch(`${baseUrl}/api/status`, {
            signal: controller.signal,
            cache: 'no-store',
            mode: 'cors',
          });
          if (res.ok) return true;
        } catch {
          if (controller.signal.aborted) throw new Error('aborted');
        }
        // Fallback: probe the exact Socket.IO polling endpoint (immune to /health adblock filters)
        const sockRes = await fetch(`${baseUrl}/socket.io/?EIO=4&transport=polling`, {
          signal: controller.signal,
          cache: 'no-store',
          mode: 'cors',
        });
        return sockRes.ok;
      };

      probe()
        .then((ok) => {
          if (pingSessionRef.current !== sessionId) return;
          if (ok) {
            setServerStatus('online');
            return;
          }
          // Render often returns 502/503/504 briefly while spinning up from sleep
          if (attempt < MAX_ATTEMPTS) {
            setServerStatus('waking');
            retryTimerRef.current = setTimeout(() => runAttempt(attempt + 1), 3500);
          } else {
            setServerStatus('offline');
          }
        })
        .catch(() => {
          // Ignore intentional aborts (StrictMode double-mount, modal close, or new Retry)
          if (pingSessionRef.current !== sessionId) return;
          if (attempt < MAX_ATTEMPTS) {
            setServerStatus('waking');
            retryTimerRef.current = setTimeout(() => runAttempt(attempt + 1), 3500);
          } else {
            setServerStatus('offline');
          }
        })
        .finally(() => {
          clearTimeout(slowTimer);
          clearTimeout(abortTimer);
        });
    };

    runAttempt(1);
    return cancelPendingPing;
  }, [cancelPendingPing]);

  const [submitting, setSubmitting] = useState(false);
  const [errorAtSubmit, setErrorAtSubmit] = useState<string>('');
  const isSubmitting = open && submitting && (!error || error === errorAtSubmit);

  useEffect(() => {
    if (!open) return;
    const startTimer = setTimeout(() => {
      pingServer();
    }, 0);
    return () => {
      clearTimeout(startTimer);
      cancelPendingPing();
    };
  }, [open, pingServer, cancelPendingPing]);

  if (!open) return null;

  const trimmedName = playerName.trim();
  const trimmedCode = roomCode.trim().toUpperCase();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmedName) {
      setLocalError(
        isAr
          ? 'يجب كتابة اسم مستعار (Nickname) قبل المتابعة.'
          : 'A nickname is required before entering a room.'
      );
      return;
    }
    if (mode === 'join' && !trimmedCode) {
      setLocalError(isAr ? 'أدخل كود الغرفة أولاً.' : 'Please enter a room code.');
      return;
    }
    if (isSubmitting) return;
    setLocalError('');
    setErrorAtSubmit(error);
    setSubmitting(true);
    if (submitTimerRef.current !== null) {
      clearTimeout(submitTimerRef.current);
    }
    submitTimerRef.current = setTimeout(() => {
      setSubmitting(false);
      submitTimerRef.current = null;
    }, 3000);
    const trimmedPassword = roomPassword.trim();
    if (mode === 'create') {
      onCreateRoom(
        trimmedName,
        durationMode,
        difficulty,
        sandbox,
        sandboxPolicy,
        trimmedPassword || undefined,
        gameMode
      );
    } else {
      onJoinRoom(trimmedCode, trimmedName, trimmedPassword || undefined);
    }
  };

  const displayError = localError || error;

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      variant="dialog"
      size="sm"
      tone="steel"
      closeLabel={isAr ? 'إغلاق' : 'Close'}
      eyebrow={isAr ? 'الشبكة الحية // MULTIPLAYER' : 'LIVE SYNDICATE NETWORK // ONLINE'}
      title={isAr ? 'غرف اللعب الجماعي' : 'Online Multiplayer Rooms'}
      subtitle={
        isAr
          ? 'أنشئ غرفة محمية بكلمة سر أو انضم لأصدقائك بكود الغرفة.'
          : 'Create a private room or join rivals with a room code.'
      }
      icon={<Wifi className="w-5 h-5" />}
    >

        {/* Live Backend Server Status (Render Cold-Start Helper) */}
        <div
          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-[11px] ${
            serverStatus === 'online'
              ? 'bg-emerald-950/35 border-emerald-500/40 text-emerald-300'
              : serverStatus === 'offline'
              ? 'bg-rose-950/40 border-rose-500/40 text-rose-300'
              : 'bg-amber-950/35 border-amber-500/40 text-amber-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {serverStatus === 'online' ? (
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
            ) : serverStatus === 'offline' ? (
              <WifiOff className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            ) : (
              <Loader2 className="w-3.5 h-3.5 text-amber-300 animate-spin shrink-0" />
            )}
            <span className="truncate font-semibold">
              {serverStatus === 'online'
                ? isAr
                  ? 'السيرفر جاهز ومتصل 🟢'
                  : 'Server online & ready'
                : serverStatus === 'waking'
                ? isAr
                  ? 'جاري إيقاظ السيرفر (20–50 ثانية)...'
                  : 'Waking up server (20–50s)...'
                : serverStatus === 'checking'
                ? isAr
                  ? 'جاري فحص اتصال السيرفر...'
                  : 'Checking server connection...'
                : isAr
                ? 'تعذّر الاتصال بالسيرفر — اضغط إعادة'
                : 'Server unreachable — tap retry'}
            </span>
          </div>
          {serverStatus === 'offline' && (
            <button
              type="button"
              onClick={() => { pingServer(); }}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 font-bold shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              {isAr ? 'إعادة' : 'Retry'}
            </button>
          )}
        </div>

        {/* Mode Switch */}
        <div className="grid grid-cols-2 gap-2 bg-zinc-900 p-1 rounded-xl border border-zinc-800">
          <button
            type="button"
            onClick={() => {
              setMode('create');
              setLocalError('');
            }}
            className={`min-h-[42px] sm:min-h-0 py-2 rounded-lg font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
              mode === 'create'
                ? 'bg-emerald-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Plus className="w-4 h-4" />
            {isAr ? 'إنشاء غرفة' : 'Create Room'}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('join');
              setLocalError('');
            }}
            className={`min-h-[42px] sm:min-h-0 py-2 rounded-lg font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
              mode === 'join'
                ? 'bg-sky-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Users className="w-4 h-4" />
            {isAr ? 'دخول غرفة' : 'Join Room'}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {/* Mandatory Nickname */}
          <div>
            <label className="block text-zinc-300 font-semibold mb-1">
              {isAr ? 'الاسم المستعار (Nickname)' : 'Nickname'}{' '}
              <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              required
              maxLength={24}
              value={playerName}
              onChange={(e) => {
                setPlayerName(e.target.value);
                if (localError) setLocalError('');
              }}
              placeholder={
                isAr
                  ? 'اكتب اسمك المستعار (إجباري)...'
                  : 'Enter your nickname (required)...'
              }
              className="w-full min-h-[44px] sm:min-h-0 bg-zinc-900 border border-zinc-700 focus:border-sky-500 focus:outline-none rounded-lg px-3 py-2 text-base sm:text-xs text-zinc-100"
            />
          </div>

          {mode === 'create' ? (
            <>
              <div>
                <label className="block text-zinc-300 font-semibold mb-1">
                  {isAr ? 'مدة الجولة' : 'Run Duration'}
                </label>
                <select
                  value={durationMode}
                  onChange={(e) => setDurationMode(e.target.value as DurationMode)}
                  className="w-full min-h-[44px] sm:min-h-[38px] bg-zinc-950 border border-white/[0.12] rounded-xl px-3 py-2 text-base sm:text-sm text-zinc-100"
                >
                  {DURATION_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {isAr ? opt.ar : opt.en}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-zinc-300 font-semibold mb-1 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                  {isAr ? 'مستوى صعوبة الغرفة' : 'Room Difficulty'}
                </label>
                <select
                  value={difficulty}
                  onChange={(e) =>
                    setDifficulty(e.target.value as DifficultyLevel)
                  }
                  className="w-full min-h-[44px] sm:min-h-[38px] bg-zinc-950 border border-white/[0.12] rounded-xl px-3 py-2 text-base sm:text-sm text-zinc-100"
                >
                  {(Object.keys(DIFFICULTY_CONFIGS) as DifficultyLevel[]).map((d) => (
                    <option key={d} value={d}>
                      {isAr ? DIFFICULTY_CONFIGS[d].nameAr : DIFFICULTY_CONFIGS[d].nameEn}
                    </option>
                  ))}
                </select>
              </div>

              {/* Game Mode Selector (BUG-003 Fix: Enable Domination / Cartel War in Online Rooms) */}
              <div>
                <label className="block text-zinc-300 font-semibold mb-1">
                  {isAr ? 'نمط اللعب في الغرفة' : 'Room Game Mode'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'tycoon', ar: 'الوضع الاقتصادي', en: 'Syndicate Tycoon' },
                      { id: 'domination', ar: 'حروب الكارتيلات ⚔', en: 'Cartel War ⚔' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setGameMode(opt.id)}
                      className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition ${
                        gameMode === opt.id
                          ? opt.id === 'domination'
                            ? 'bg-rose-600/30 border-rose-400 text-rose-100'
                            : 'bg-emerald-600/25 border-emerald-400 text-emerald-100'
                          : 'bg-zinc-950 border-white/[0.1] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {isAr ? opt.ar : opt.en}
                    </button>
                  ))}
                </div>
              </div>

              {/* Online Sandbox Mode Option */}
              <div className="bg-fuchsia-950/25 border border-fuchsia-500/30 rounded-xl p-3 space-y-2">
                <label className="flex items-center gap-2 cursor-pointer font-bold text-fuchsia-300">
                  <input
                    type="checkbox"
                    checked={sandbox}
                    onChange={(e) => setSandbox(e.target.checked)}
                    className="accent-fuchsia-500 w-4 h-4"
                  />
                  <FlaskConical className="w-4 h-4" />
                  <span>
                    {isAr ? 'تفعيل غرفة Sandbox Mode' : 'Enable Online Sandbox Mode'}
                  </span>
                </label>

                {sandbox && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setSandboxPolicy('open')}
                      className={`p-2 rounded-lg border text-start cursor-pointer ${
                        sandboxPolicy === 'open'
                          ? 'bg-fuchsia-600/30 border-fuchsia-400 text-fuchsia-100'
                          : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                      }`}
                    >
                      <div className="font-bold">
                        {isAr ? 'مختبر مفتوح (Open Lab)' : 'Open Lab'}
                      </div>
                      <div className="text-[10px] opacity-80">
                        {isAr ? 'كل اللاعبين يملكون التحكم' : 'All players control Lab'}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSandboxPolicy('host_gm')}
                      className={`p-2 rounded-lg border text-start cursor-pointer ${
                        sandboxPolicy === 'host_gm'
                          ? 'bg-fuchsia-600/30 border-fuchsia-400 text-fuchsia-100'
                          : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                      }`}
                    >
                      <div className="font-bold">
                        {isAr ? 'مخرج الجيم (Host GM)' : 'Host GM Only'}
                      </div>
                      <div className="text-[10px] opacity-80">
                        {isAr ? 'الهوست فقط يدير المختبر' : 'Only Host runs Lab'}
                      </div>
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div>
              <label className="block text-zinc-300 font-semibold mb-1">
                {isAr ? 'كود الغرفة' : 'Room Code'}{' '}
                <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                placeholder="BL-XXXX"
                className="w-full min-h-[44px] sm:min-h-0 bg-zinc-900 border border-zinc-700 focus:border-sky-500 focus:outline-none rounded-lg px-3 py-2 font-mono uppercase text-base sm:text-xs text-zinc-100"
              />
            </div>
          )}

          <div>
            <label className="block text-zinc-300 font-semibold mb-1 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-amber-400" />
              {mode === 'create'
                ? isAr
                  ? 'كلمة سر الغرفة (اختياري)'
                  : 'Room Password (Optional)'
                : isAr
                ? 'كلمة سر الغرفة (إن وُجدت)'
                : 'Room Password (If Required)'}
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                maxLength={32}
                value={roomPassword}
                onChange={(e) => {
                  setRoomPassword(e.target.value);
                  if (localError) setLocalError('');
                }}
                placeholder={
                  mode === 'create'
                    ? isAr
                      ? 'اتركه فارغًا لغرفة مفتوحة...'
                      : 'Leave empty for an open room...'
                    : isAr
                    ? 'أدخل كلمة السر إذا كانت الغرفة محمية...'
                    : 'Enter password if room is protected...'
                }
                className="w-full min-h-[44px] sm:min-h-0 bg-zinc-900 border border-zinc-700 focus:border-amber-500 focus:outline-none rounded-lg ps-3 pe-10 py-2 text-base sm:text-xs text-zinc-100"
              />
              <button
                type="button"
                aria-label={showPassword ? (isAr ? 'إخفاء كلمة السر' : 'Hide password') : (isAr ? 'إظهار كلمة السر' : 'Show password')}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute end-2 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {displayError && (
            <div className="bg-rose-950/60 border border-rose-500/40 text-rose-300 rounded-lg px-3 py-2 font-semibold">
              {displayError}
            </div>
          )}

          <Button
            type="submit"
            variant="emerald"
            size="lg"
            fullWidth
            disabled={isSubmitting || !trimmedName || (mode === 'join' && !trimmedCode)}
          >
            {mode === 'create'
              ? isAr
                ? 'إنشاء الغرفة والبدء'
                : 'Create & Enter Room'
              : isAr
              ? 'انضمام للغرفة'
              : 'Join Room'}
          </Button>
        </form>
    </ModalShell>
  );
};