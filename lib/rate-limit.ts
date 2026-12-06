/**
 * Fixed-window, in-memory rate limit. Per server instance only: enough to stop casual abuse
 * of a free demo, not a substitute for a shared store in production.
 */
interface Options {
  limit: number;
  windowMs: number;
  maxKeys?: number;
}

interface Decision {
  allowed: boolean;
  retryAfterSeconds: number;
}

const DEFAULT_MAX_KEYS = 5_000;

export function createRateLimiter({ limit, windowMs, maxKeys = DEFAULT_MAX_KEYS }: Options) {
  const windows = new Map<string, { start: number; count: number }>();

  return function check(key: string, now = Date.now()): Decision {
    const current = windows.get(key);
    if (!current || now - current.start >= windowMs) {
      if (!current && windows.size >= maxKeys) {
        const oldest = windows.keys().next().value;
        if (oldest !== undefined) windows.delete(oldest);
      }
      windows.set(key, { start: now, count: 1 });
      return { allowed: true, retryAfterSeconds: 0 };
    }
    if (current.count < limit) {
      windows.set(key, { start: current.start, count: current.count + 1 });
      return { allowed: true, retryAfterSeconds: 0 };
    }
    return { allowed: false, retryAfterSeconds: Math.ceil((current.start + windowMs - now) / 1000) };
  };
}
