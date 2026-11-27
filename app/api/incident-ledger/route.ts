import { NextResponse } from "next/server";
import ledger from "../../../data/incident-ledger.json";

export const dynamic = "force-dynamic";
export const GET = () => NextResponse.json(ledger);
