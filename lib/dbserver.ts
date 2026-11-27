// lib/dbserver.ts - simulated Postgres server. It enforces the application's
// connection budget and returns a real error when the budget is exceeded.
import { Runtime, Rng } from "./runtime";

export class TooManyConnections extends Error {
  code = "53300";
  constructor() {
    super("FATAL: remaining connection slots are reserved");
  }
}
export class StatementTimeout extends Error {
  code = "57014";
  constructor() {
    super("canceling statement due to statement timeout");
  }
}

export interface ServerOpts {
  maxConnections: number;
  rttMs: number; // round trip between the function region and the database
  initialStock: Record<string, number>;
}

export class DbServer {
  open = 0;
  peakOpen = 0;
  refusals = 0;
  stock = new Map<string, number>();
  reservations = new Map<string, { sku: string; qty: number }>();

  constructor(
    readonly rt: Runtime,
    readonly rng: Rng,
    readonly opts: ServerOpts
  ) {
    for (const [sku, n] of Object.entries(opts.initialStock)) this.stock.set(sku, n);
  }

  async connect(): Promise<Conn> {
    await this.rt.sleep(20 + this.opts.rttMs * 3); // TCP + TLS + auth
    if (this.open >= this.opts.maxConnections) {
      this.refusals++;
      throw new TooManyConnections();
    }
    this.open++;
    this.peakOpen = Math.max(this.peakOpen, this.open);
    return new Conn(this);
  }

  /** Units sold beyond what was in stock (stock below zero). */
  oversold(): number {
    let n = 0;
    for (const v of this.stock.values()) if (v < 0) n += -v;
    return n;
  }
}

export class Conn {
  /** 0 = no limit. Set by whoever hands the connection out. */
  statementTimeoutMs = 0;
  private undo: (() => void)[] | null = null;

  constructor(private s: DbServer) {}

  private async roundTrip() {
    const { rt, rng, opts } = this.s;
    let ms = 6 + opts.rttMs;
    if (rng.next() < 0.005) ms += 600; // rare lock wait
    if (this.statementTimeoutMs > 0 && ms > this.statementTimeoutMs) {
      await rt.sleep(this.statementTimeoutMs);
      throw new StatementTimeout();
    }
    await rt.sleep(ms);
  }

  async begin() {
    await this.roundTrip();
    this.undo = [];
  }
  async commit() {
    await this.roundTrip();
    this.undo = null;
  }
  async rollback() {
    await this.roundTrip();
    if (this.undo) for (const u of this.undo.reverse()) u();
    this.undo = null;
  }

  async getStock(sku: string): Promise<number> {
    await this.roundTrip();
    return this.s.stock.get(sku) ?? 0;
  }

  /** UPDATE stock SET n = n - qty  (no guard: can go below zero) */
  async decrementStock(sku: string, qty: number) {
    await this.roundTrip();
    const cur = this.s.stock.get(sku) ?? 0;
    this.s.stock.set(sku, cur - qty);
    this.undo?.push(() => this.s.stock.set(sku, (this.s.stock.get(sku) ?? 0) + qty));
  }

  /** UPDATE stock SET n = n - qty WHERE n >= qty  -> true if a row changed */
  async decrementStockIfAvailable(sku: string, qty: number): Promise<boolean> {
    await this.roundTrip();
    const cur = this.s.stock.get(sku) ?? 0;
    if (cur < qty) return false;
    this.s.stock.set(sku, cur - qty);
    this.undo?.push(() => this.s.stock.set(sku, (this.s.stock.get(sku) ?? 0) + qty));
    return true;
  }

  /** UPDATE stock SET n = n + qty  (used to compensate) */
  async incrementStock(sku: string, qty: number) {
    await this.roundTrip();
    this.s.stock.set(sku, (this.s.stock.get(sku) ?? 0) + qty);
    this.undo?.push(() => this.s.stock.set(sku, (this.s.stock.get(sku) ?? 0) - qty));
  }

  /** INSERT ... ON CONFLICT (key) DO NOTHING  -> true if a new row was inserted */
  async insertReservation(key: string, sku: string, qty: number): Promise<boolean> {
    await this.roundTrip();
    if (this.s.reservations.has(key)) return false;
    this.s.reservations.set(key, { sku, qty });
    this.undo?.push(() => this.s.reservations.delete(key));
    return true;
  }

  async deleteReservation(key: string) {
    await this.roundTrip();
    const r = this.s.reservations.get(key);
    this.s.reservations.delete(key);
    if (r) this.undo?.push(() => this.s.reservations.set(key, r));
  }
}
