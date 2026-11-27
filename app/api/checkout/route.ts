import { NextResponse } from "next/server";
import { resolvePoolSettings } from "../../../lib/db";
import { singleCheckout } from "../../../lib/workload";
import { functionRegion } from "../../../lib/build-info";

export const dynamic = "force-dynamic";

export async function GET() {
  const pool = resolvePoolSettings(process.env);
  return NextResponse.json(await singleCheckout(pool, functionRegion()));
}
