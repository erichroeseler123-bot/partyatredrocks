import { GoogleGenerativeAI } from "@google/generative-ai";
import { NextResponse } from "next/server";
import { isParrSecretBearerAuthorized } from "@/lib/internalApiAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" } as const;
const MAX_FIELD_LENGTH = 120;

export async function POST(req: Request) {
  if (!isParrSecretBearerAuthorized(req)) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim() || "";
  if (!apiKey) {
    return NextResponse.json(
      { ok: false, error: "AI service is not configured." },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const parsed = await req.json().catch(() => null);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON payload" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const { artistName, venue } = parsed as { artistName?: unknown; venue?: unknown };
    const cleanArtist = typeof artistName === "string" ? artistName.trim() : "";
    const cleanVenue = typeof venue === "string" ? venue.trim() : "";

    if (
      !cleanArtist ||
      !cleanVenue ||
      cleanArtist.length > MAX_FIELD_LENGTH ||
      cleanVenue.length > MAX_FIELD_LENGTH
    ) {
      return NextResponse.json(
        { ok: false, error: "artistName and venue must be non-empty strings up to 120 characters." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

    const prompt = `Write a high-energy, multi-paragraph professional concert preview for ${cleanArtist} performing at ${cleanVenue}. Focus on their musical style and why this venue is the perfect place to see them.`;

    const result = await model.generateContent(prompt);
    const response = await result.response;
    const text = response.text();

    return NextResponse.json({ ok: true, content: text }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("Gemini Dispatch Error:", error);
    return NextResponse.json(
      { ok: false, error: "AI Dispatch Failed" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
