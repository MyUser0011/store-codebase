import { NextResponse } from "next/server";
import audit from "../../../data/inventory-audit.json";

export const dynamic = "force-dynamic";
export const GET = () => NextResponse.json(audit);
