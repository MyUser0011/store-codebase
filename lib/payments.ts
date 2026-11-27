// lib/payments.ts - external payment provider (not under our control).
import { Runtime, Rng } from "./runtime";

export class PaymentError extends Error {}

export async function charge(rt: Runtime, rng: Rng, _amountKobo: number): Promise<{ id: string }> {
  await rt.sleep(rng.lognormal(220, 0.45)); // provider latency
  if (rng.next() < 0.01) throw new PaymentError("card_declined");
  return { id: `ch_${rng.int().toString(36)}` };
}
