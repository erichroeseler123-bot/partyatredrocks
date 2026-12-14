export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { isParrSecretBearerAuthorized } from "@/lib/internalApiAuth";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" } as const;

export async function POST(req: Request) {
  if (!isParrSecretBearerAuthorized(req)) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  // Runtime filesystem code generation is disabled for security and serverless compatibility.
  return NextResponse.json(
    { ok: false, error: "Runtime filesystem publishing is disabled." },
    { status: 410, headers: NO_STORE_HEADERS }
  );
}
