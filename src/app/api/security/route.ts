import { NextResponse } from "next/server";
import {
  getPendingIdentityVerifications,
  reviewIdentityVerification,
} from "../../../lib/identityStore";
import {
  getPendingFraudSignals,
  reviewFraudSignal,
} from "../../../lib/fraudStore";
import { FraudDecision, FraudStatus } from "../../../types/trust";

export const runtime = "nodejs";

function hasModerationKey(request: Request) {
  const secret = process.env.MODERATION_SECRET;
  return (
    !!secret &&
    request.headers.get("x-moderation-key") === secret
  );
}

export async function GET(request: Request) {
  if (!hasModerationKey(request)) {
    return NextResponse.json(
      { error: "A valid moderation key is required." },
      { status: 401 },
    );
  }

  const [identities, fraudSignals] = await Promise.all([
    getPendingIdentityVerifications(),
    getPendingFraudSignals(),
  ]);

  return NextResponse.json({ identities, fraudSignals });
}

export async function PATCH(request: Request) {
  if (!hasModerationKey(request)) {
    return NextResponse.json(
      { error: "A valid moderation key is required." },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The security review request contains invalid JSON." },
      { status: 400 },
    );
  }

  const input =
    body && typeof body === "object"
      ? (body as Record<string, unknown>)
      : undefined;

  if (input?.type === "identity") {
    if (
      typeof input.accountId !== "string" ||
      (input.status !== "verified" && input.status !== "rejected") ||
      typeof input.notes !== "string"
    ) {
      return NextResponse.json(
        { error: "Identity review fields are invalid." },
        { status: 400 },
      );
    }

    const verification = await reviewIdentityVerification(
      input.accountId,
      input.status,
      input.notes.trim(),
    );
    if (!verification) {
      return NextResponse.json(
        { error: "Pending identity verification not found." },
        { status: 404 },
      );
    }
    return NextResponse.json({ verification });
  }

  if (input?.type === "fraud") {
    if (
      typeof input.id !== "string" ||
      (input.status !== "resolved" && input.status !== "dismissed") ||
      (input.decision !== "allow" &&
        input.decision !== "review" &&
        input.decision !== "block")
    ) {
      return NextResponse.json(
        { error: "Fraud review fields are invalid." },
        { status: 400 },
      );
    }

    const signal = await reviewFraudSignal(
      input.id,
      input.status as Exclude<FraudStatus, "pending">,
      input.decision as FraudDecision,
    );
    if (!signal) {
      return NextResponse.json(
        { error: "Pending fraud signal not found." },
        { status: 404 },
      );
    }
    return NextResponse.json({ signal });
  }

  return NextResponse.json(
    { error: "Unsupported security review type." },
    { status: 400 },
  );
}
