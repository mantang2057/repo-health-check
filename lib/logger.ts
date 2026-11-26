import { randomUUID } from 'node:crypto';

/** 敏感信息脱敏：日志里绝不出现完整密钥。 */
export function maskSecrets(input: string): string {
  return input
    .replace(/sk-[A-Za-z0-9_-]{6,}/g, (m) => `${m.slice(0, 4)}****${m.slice(-4)}`)
    .replace(/AKIA[0-9A-Z]{12,}/g, (m) => `${m.slice(0, 4)}****${m.slice(-4)}`)
    .replace(/AKID[A-Za-z0-9]{8,}/g, (m) => `${m.slice(0, 4)}****${m.slice(-4)}`)
    .replace(/ghp_[A-Za-z0-9]{20,}/g, (m) => `${m.slice(0, 4)}****${m.slice(-4)}`)
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, (m) => `${m.slice(0, 4)}****${m.slice(-4)}`)
    .replace(/Bearer\s+[A-Za-z0-9._-]{8,}/gi, (m) => `${m.slice(0, 7)} ****`)
    .replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----/g, '-----PRIVATE KEY REDACTED-----');
}

const SENSITIVE_FIELD = /(key|token|secret|password|authorization|author|payload)/i;

function sanitize(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[depth limit]';
  if (typeof value === 'string') return maskSecrets(value);
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => sanitize(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SENSITIVE_FIELD.test(k) ? '[REDACTED]' : sanitize(v, depth + 1);
    }
    return out;
  }
  return value;
}

export interface Logger {
  requestId: string;
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
}

export function createLogger(requestId: string = randomUUID()): Logger {
  const emit = (level: string, message: string, meta: Record<string, unknown> = {}) => {
    const line = JSON.stringify({
      ts: new Date().toISOString(),
      level,
      requestId,
      message: maskSecrets(message),
      ...(sanitize(meta) as Record<string, unknown>),
    });
    if (level === 'error') console.error(line);
    else console.log(line);
  };
  return {
    requestId,
    info: (message, meta) => emit('info', message, meta),
    warn: (message, meta) => emit('warn', message, meta),
    error: (message, meta) => emit('error', message, meta),
  };
}

export function requestIdFromHeaders(headers: Headers): string {
  const incoming = headers.get('x-request-id');
  return incoming && /^[A-Za-z0-9_-]{1,64}$/.test(incoming) ? incoming : randomUUID();
}
