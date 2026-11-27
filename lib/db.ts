// lib/db.ts - connection pool for the checkout service.
import { Runtime } from "./runtime";
import { DbServer, Conn } from "./dbserver";

export interface PoolSettings {
  max: number;
  source: string;
  raw: string | undefined;
}

export function resolvePoolSettings(env: Record<string, string | undefined>): PoolSettings {
  const raw = env.DB_CONNS_PER_INSTANCE;
  const max = Number(raw ?? 2);
  return { max, source: raw === undefined ? "default" : "env:DB_CONNS_PER_INSTANCE", raw };
}

export class Pool {
  private idle: Conn[] = [];
  private open = 0;
  private waiters: { resolve: (c: Conn) => void; reject: (e: Error) => void }[] = [];

  constructor(
    private rt: Runtime,
    private server: DbServer,
    private settings: PoolSettings
  ) {}

  async acquire(): Promise<Conn> {
    const idle = this.idle.pop();
    if (idle) return idle;
    if (this.open < this.settings.max) {
      this.open++;
      try {
        return await this.server.connect();
      } catch (e) {
        this.open--;
        throw e;
      }
    }
    return new Promise<Conn>((resolve, reject) => {
      this.waiters.push({ resolve, reject });
    });
  }

  release(conn: Conn) {
    const w = this.waiters.shift();
    if (w) w.resolve(conn);
    else this.idle.push(conn);
  }
}
