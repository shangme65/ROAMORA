import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSessionAccount } from "../../../../lib/accountStore";
import { isRecord } from "../../../../lib/supportValidation";

export const runtime = "nodejs";

const requestsByAccount = new Map<string, { start: number; count: number }>();

function responseText(value: unknown) {
  if (!isRecord(value) || !Array.isArray(value.output)) return "";
  return value.output.flatMap((item) => {
    if (!isRecord(item) || !Array.isArray(item.content)) return [];
    return item.content.flatMap((content) =>
      isRecord(content) && content.type === "output_text" && typeof content.text === "string"
        ? [content.text]
        : [],
    );
  }).join("\n").trim();
}

export async function POST(request: Request) {
  const account = await getSessionAccount((await cookies()).get("roamora_session")?.value);
  if (!account) return NextResponse.json({ error: "Sign in to create an AI trip plan." }, { status: 401 });

  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return NextResponse.json({ error: "AI trip planning is not configured yet. Add OPENAI_API_KEY to the server environment." }, { status: 503 });

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Enter valid trip planning details." }, { status: 400 });
  }
  const input = isRecord(body) ? body : undefined;
  const destination = typeof input?.destination === "string" ? input.destination.trim() : "";
  const days = input?.days;
  const budget = input?.budget;
  const pace = input?.pace;
  const interests = input?.interests;
  if (destination.length < 2 || destination.length > 80 || typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > 10 ||
    !["budget", "moderate", "premium"].includes(String(budget)) || !["relaxed", "balanced", "active"].includes(String(pace)) ||
    !Array.isArray(interests) || interests.length > 8 || interests.some((interest) => typeof interest !== "string" || interest.length > 40)) {
    return NextResponse.json({ error: "Enter a destination, 1–10 days, and valid trip preferences." }, { status: 400 });
  }

  const now = Date.now();
  const prior = requestsByAccount.get(account.id);
  if (prior && now - prior.start < 60 * 60 * 1000 && prior.count >= 5) {
    return NextResponse.json({ error: "You’ve reached the trip-planning limit. Try again in an hour." }, { status: 429 });
  }
  requestsByAccount.set(account.id, prior && now - prior.start < 60 * 60 * 1000
    ? { ...prior, count: prior.count + 1 }
    : { start: now, count: 1 });

  const model = process.env.OPENAI_MODEL?.trim() || "gpt-6.1-terra";
  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        max_output_tokens: 1200,
        input: [
          { role: "system", content: "Create a useful, realistic draft travel itinerary from the traveler preferences. Organize by day with morning, afternoon, and evening suggestions. Mention estimated travel pace and include practical transit notes only at a general level. Do not claim current opening hours, exact prices, live availability, or booking confirmations. Tell the traveler to verify current details with the venue or operator. Keep it concise and avoid unsafe or discriminatory recommendations." },
          { role: "user", content: JSON.stringify({ destination, days, budget, pace, interests }) },
        ],
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      const status = response.status === 429 ? 429 : 502;
      return NextResponse.json({ error: response.status === 429 ? "The AI planner is busy. Please try again shortly." : "The AI planner could not create a plan right now." }, { status });
    }
    const result: unknown = await response.json();
    const plan = responseText(result);
    if (!plan) return NextResponse.json({ error: "The AI planner returned an empty plan. Try changing your preferences." }, { status: 502 });
    return NextResponse.json({ plan }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "The AI planner is temporarily unavailable." }, { status: 503 });
  }
}
