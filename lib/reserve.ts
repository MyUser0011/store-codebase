// lib/reserve.ts - checkout with inventory reservation.
import { Runtime, Rng } from "./runtime";
import { Pool } from "./db";
import { charge } from "./payments";

export const RESERVATION_ENABLED = true;

export interface CheckoutRequest {
  idempotencyKey: string; // supplied by the client, stable across its retries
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
  const conn = await ctx.pool.acquire();
  try {
    await conn.begin();
    const stock = await conn.getStock(req.sku);
    if (stock < req.qty) {
      await conn.rollback();
      throw new SoldOut(req.sku);
    }
    await conn.decrementStock(req.sku, req.qty);
    const payment = await charge(ctx.rt, ctx.rng, req.amountKobo); // connection still held
    await conn.insertReservation(orderId, req.sku, req.qty);
    await conn.commit();
    return { orderId, reserved: true, paymentId: payment.id };
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    ctx.pool.release(conn);
  }
}
