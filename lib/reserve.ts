// lib/reserve.ts - checkout (stable release: no inventory reservation).
import { Runtime, Rng } from "./runtime";
import { Pool } from "./db";
import { charge } from "./payments";

export const RESERVATION_ENABLED = false;

export interface CheckoutRequest {
  idempotencyKey: string;
  sku: string;
  qty: number;
  amountKobo: number;
}
export interface CheckoutResult {
  orderId: string;
  reserved: boolean;
  paymentId: string;
}
export class SoldOut extends Error {}

export async function checkout(
  ctx: { rt: Runtime; rng: Rng; pool: Pool },
  req: CheckoutRequest
): Promise<CheckoutResult> {
  const orderId = `ord_${ctx.rng.int().toString(36)}`;
  const payment = await charge(ctx.rt, ctx.rng, req.amountKobo);
  return { orderId, reserved: false, paymentId: payment.id };
}
