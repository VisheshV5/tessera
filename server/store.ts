/**
 * Tiny key-value store for live rooms. Uses Upstash Redis over REST when configured
 * (Vercel Marketplace sets KV_REST_API_URL / KV_REST_API_TOKEN), else process memory,
 * which only works for local development on a single server process.
 */
export interface Store {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttl: number): Promise<void>;
  /** Sets a hash field only if it is empty. Returns true when this call claimed it. */
  hsetnx(key: string, field: string, value: string, ttl: number): Promise<boolean>;
  hset(key: string, field: string, value: string): Promise<void>;
  hgetall(key: string): Promise<Record<string, string>>;
}

function redis(url: string, token: string): Store {
  const call = async (command: (string | number)[]) => {
    const response = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(command) });
    if (!response.ok) throw new Error(`Room store error ${response.status}`);
    return (await response.json() as { result: unknown }).result;
  };
  return {
    get: async (key) => await call(["GET", key]) as string | null,
    set: async (key, value, ttl) => { await call(["SET", key, value, "EX", ttl]); },
    hsetnx: async (key, field, value, ttl) => {
      const claimed = await call(["HSETNX", key, field, value]) === 1;
      await call(["EXPIRE", key, ttl]);
      return claimed;
    },
    hset: async (key, field, value) => { await call(["HSET", key, field, value]); },
    hgetall: async (key) => {
      const flat = (await call(["HGETALL", key]) ?? []) as string[];
      const out: Record<string, string> = {};
      for (let i = 0; i < flat.length; i += 2) out[flat[i]] = flat[i + 1];
      return out;
    },
  };
}

function memory(): Store {
  const values = new Map<string, { value: string; expires: number }>();
  const hashes = new Map<string, Map<string, string>>();
  return {
    get: async (key) => {
      const entry = values.get(key);
      return entry && entry.expires > Date.now() ? entry.value : null;
    },
    set: async (key, value, ttl) => { values.set(key, { value, expires: Date.now() + ttl * 1000 }); },
    hsetnx: async (key, field, value) => {
      const hash = hashes.get(key) ?? new Map<string, string>();
      hashes.set(key, hash);
      if (hash.has(field)) return false;
      hash.set(field, value);
      return true;
    },
    hset: async (key, field, value) => {
      const hash = hashes.get(key) ?? new Map<string, string>();
      hashes.set(key, hash);
      hash.set(field, value);
    },
    hgetall: async (key) => Object.fromEntries(hashes.get(key) ?? []),
  };
}

let store: Store | undefined;
export function getStore(): Store {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return store ??= redis(url, token);
  if (process.env.VERCEL) throw new Error("Live rooms need a Redis store. Connect Upstash Redis to this Vercel project.");
  return store ??= memory();
}
