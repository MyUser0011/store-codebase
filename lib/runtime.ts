// lib/runtime.ts - clock + random source. In the simulator time is virtual, so
// every await on sleep() advances a simulated clock instead of real time.
export interface Runtime {
  now(): number;
  sleep(ms: number): Promise<void>;
  after(ms: number, fn: () => void): () => void; // returns a cancel function
}

type Ev = { t: number; seq: number; fn: () => void; live: boolean };
const settle = () => new Promise<void>((r) => setImmediate(r));

export class VirtualRuntime implements Runtime {
  private t = 0;
  private seq = 0;
  private q: Ev[] = [];

  now() {
    return this.t;
  }

  after(ms: number, fn: () => void) {
    const e: Ev = { t: this.t + Math.max(0, ms), seq: this.seq++, fn, live: true };
    let lo = 0;
    let hi = this.q.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const m = this.q[mid];
      if (m.t < e.t || (m.t === e.t && m.seq < e.seq)) lo = mid + 1;
      else hi = mid;
    }
    this.q.splice(lo, 0, e);
    return () => {
      e.live = false;
    };
  }

  sleep(ms: number) {
    return new Promise<void>((res) => {
      this.after(ms, res);
    });
  }

  async run() {
    for (;;) {
      await settle();
      const e = this.q.shift();
      if (!e) break;
      if (!e.live) continue;
      this.t = e.t;
      e.fn();
    }
  }
}

export class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  next() {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  normal() {
    const u = 1 - this.next();
    const v = this.next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  lognormal(median: number, sigma: number) {
    return median * Math.exp(sigma * this.normal());
  }
  int() {
    return Math.floor(this.next() * 1e9);
  }
}
