// lib/db.ts - connection pool for the checkout service.
import { Runtime } from "./runtime";
import { DbServer, Conn } from "./dbserver";
 
export interface PoolSettings {
  max: number;
  source: string;
  raw: string | undefined;
  acquireTimeoutMs: number;
  statementTimeoutMs: number;
}
 
const SAFE_POOL_MAX = 2; // floor(90 budget / 36 instances)
const ACQUIRE_TIMEOUT_MS = 100;
const STATEMENT_TIMEOUT_MS = 250;
 
export function resolvePoolSettings(env: Record<string, string | undefined>): PoolSettings {
  const raw = env.DB_POOL_MAX;
  const trimmed = raw?.trim();
  const parsed = trimmed === undefined || trimmed === "" ? NaN : Number(trimmed);
  const valid = Number.isInteger(parsed) && parsed >= 1;
 
  const max = valid ? Math.min(parsed, SAFE_POOL_MAX) : SAFE_POOL_MAX;
  const source =
    raw === undefined
      ? "default"
      : !valid
        ? "safe-fallback:DB_POOL_MAX"
        : parsed > SAFE_POOL_MAX
          ? "clamped:DB_POOL_MAX"
          : "env:DB_POOL_MAX";
 
  return {
    max,
    source,
    raw,
    acquireTimeoutMs: ACQUIRE_TIMEOUT_MS,
    statementTimeoutMs: STATEMENT_TIMEOUT_MS,
  };
}
 
export class Pool {
  private idle: Conn[] = [];
  private open = 0;
  private waiters: {
    resolve: (c: Conn) => void;
    reject: (e: Error) => void;
    cancelTimeout: () => void;
  }[] = [];
 
  constructor(
    private rt: Runtime,
    private server: DbServer,
    private settings: PoolSettings
  ) {}
 
  async acquire(): Promise<Conn> {
    const idle = this.idle.pop();
    if (idle) {
      idle.statementTimeoutMs = this.settings.statementTimeoutMs;
      return idle;
    }
    if (this.open < this.settings.max) {
      this.open++;
      try {
        const conn = await this.server.connect();
        conn.statementTimeoutMs = this.settings.statementTimeoutMs;
        return conn;
      } catch (e) {
        this.open--;
        throw e;
      }
    }
    return new Promise<Conn>((resolve, reject) => {
      const waiter = { resolve, reject, cancelTimeout: () => {} };
      waiter.cancelTimeout = this.rt.after(this.settings.acquireTimeoutMs, () => {
        const i = this.waiters.indexOf(waiter);
        if (i !== -1) {
          this.waiters.splice(i, 1);
          reject(new Error("Database connection acquisition timed out"));
        }
      });
      this.waiters.push(waiter);
    });
  }
 
  release(conn: Conn) {
    const w = this.waiters.shift();
    if (w) {
      w.cancelTimeout();
      conn.statementTimeoutMs = this.settings.statementTimeoutMs;
      w.resolve(conn);
    } else {
      this.idle.push(conn);
    }
  }
}
