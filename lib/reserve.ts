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
  if (!req.idempotencyKey || req.idempotencyKey.trim() === "") {
    throw new Error("An idempotency key is required");
  }
  if (!Number.isInteger(req.qty) || req.qty <= 0) {
    throw new Error("Checkout quantity must be a positive integer");
  }
 
  const orderId = `ord_${req.idempotencyKey}`;
 
  // Phase 1: reserve stock in one short transaction.
  const conn = await ctx.pool.acquire();
  try {
    await conn.begin();
    const inserted = await conn.insertReservation(req.idempotencyKey, req.sku, req.qty);
    if (!inserted) {
      // Same key already reserved: a retry. Do not reserve or charge again.
      await conn.rollback();
      return { orderId, reserved: true, paymentId: `replay_${req.idempotencyKey}` };
    }
    const updated = await conn.decrementStockIfAvailable(req.sku, req.qty);
    if (!updated) {
      await conn.rollback();
      throw new SoldOut(req.sku);
    }
    await conn.commit();
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    // Connection goes back BEFORE the slow external payment call.
    ctx.pool.release(conn);
  }
 
  // Phase 2: payment, holding no database connection.
  try {
    const payment = await charge(ctx.rt, ctx.rng, req.amountKobo);
    return { orderId, reserved: true, paymentId: payment.id };
  } catch (paymentError) {
    // Phase 3: give the stock back and free the key so a retry can reserve again.
    const c = await ctx.pool.acquire();
    try {
      await c.begin();
      await c.incrementStock(req.sku, req.qty);
      await c.deleteReservation(req.idempotencyKey);
      await c.commit();
    } catch (compErr) {
      await c.rollback().catch(() => {});
      throw new Error("Payment failed and inventory compensation requires recovery: " + String(compErr));
    } finally {
      ctx.pool.release(c);
    }
    throw paymentError;
  }
}
