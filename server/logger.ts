/**
 * Structured JSON Server Logger (Phase 2A — L3 Pattern).
 * Emits single-line JSON log records to stdout/stderr with ISO timestamps, severity levels,
 * component scopes, and safe Error serialization (zero raw `console.log` leakage).
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export interface LogRecord {
  ts: string;
  level: LogLevel;
  service: string;
  scope: string;
  msg: string;
  meta?: Record<string, unknown>;
}

function getConfiguredMinLevel(): LogLevel {
  const raw = (process.env.LOG_LEVEL || '').trim().toLowerCase();
  if (raw === 'debug' || raw === 'info' || raw === 'warn' || raw === 'error') {
    return raw;
  }
  return process.env.NODE_ENV === 'production' ? 'info' : 'info';
}

export function serializeError(err: unknown): Record<string, unknown> {
  if (err instanceof Error) {
    return {
      name: err.name,
      message: err.message,
      ...(process.env.NODE_ENV !== 'production' && err.stack
        ? { stack: err.stack.split('\n').slice(0, 6).join('\n') }
        : {}),
    };
  }
  if (typeof err === 'string') return { message: err };
  return { message: String(err) };
}

function sanitizeMeta(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(meta)) {
    if (val === undefined) continue;
    if (val instanceof Error) {
      out[key] = serializeError(val);
    } else {
      out[key] = val;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export interface StructuredLogger {
  debug(msg: string, meta?: Record<string, unknown>): void;
  info(msg: string, meta?: Record<string, unknown>): void;
  warn(msg: string, meta?: Record<string, unknown>): void;
  error(msg: string, meta?: Record<string, unknown>): void;
  child(scope: string): StructuredLogger;
}

export function createLogger(
  scope: string = 'server',
  sink?: (level: LogLevel, line: string) => void
): StructuredLogger {
  const emit = (level: LogLevel, msg: string, meta?: Record<string, unknown>): void => {
    if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[getConfiguredMinLevel()]) return;
    const record: LogRecord = {
      ts: new Date().toISOString(),
      level,
      service: 'black-ledger-server',
      scope,
      msg,
      ...(meta ? { meta: sanitizeMeta(meta) } : {}),
    };
    const line = `${JSON.stringify(record)}\n`;
    if (sink) {
      sink(level, line);
      return;
    }
    if (level === 'warn' || level === 'error') {
      process.stderr.write(line);
    } else {
      process.stdout.write(line);
    }
  };

  return {
    debug: (msg, meta) => emit('debug', msg, meta),
    info: (msg, meta) => emit('info', msg, meta),
    warn: (msg, meta) => emit('warn', msg, meta),
    error: (msg, meta) => emit('error', msg, meta),
    child: (childScope) => createLogger(`${scope}:${childScope}`, sink),
  };
}

export const serverLogger = createLogger('server');
