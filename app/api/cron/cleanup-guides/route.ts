import { list, del } from "@vercel/blob";
import { NextResponse } from "next/server";
import { isCronSecretBearerAuthorized } from "@/lib/internalApiAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" } as const;

export async function GET(request: Request) {
  if (!isCronSecretBearerAuthorized(request)) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const { blobs } = await list({ prefix: "guides/" });
  const now = new Date();

  for (const blob of blobs) {
    // Fetch the file to check its showDate
    const res = await fetch(blob.url);
    const data = await res.json();

    if (new Date(data.showDate) < now) {
      await del(blob.url); // Delete if the show is over
    }
  }

  return NextResponse.json(
    { ok: true, status: "Cleanup Complete" },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}
