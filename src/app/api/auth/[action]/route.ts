import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  authenticateAccount,
  createAccount,
  createSession,
  deleteSession,
} from "../../../../lib/accountStore";

export const runtime = "nodejs";

const SESSION_COOKIE = "roamora_session";

function publicAccount(account: {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  favorites: string[];
  savedSearches: unknown[];
  createdAt: string;
}) {
  return {
    id: account.id,
    firstName: account.firstName,
    lastName: account.lastName,
    email: account.email,
    favorites: account.favorites,
    savedSearches: account.savedSearches,
    createdAt: account.createdAt,
  };
}

function isCredentialInput(
  value: unknown,
): value is { email: string; password: string } {
  if (!value || typeof value !== "object") return false;
  const input = value as Record<string, unknown>;
  return (
    typeof input.email === "string" &&
    typeof input.password === "string" &&
    input.password.length >= 8
  );
}

export async function POST(
  request: Request,
  context: { params: Promise<{ action: string }> },
) {
  const { action } = await context.params;
  const cookieStore = await cookies();

  if (action === "logout") {
    await deleteSession(cookieStore.get(SESSION_COOKIE)?.value);
    cookieStore.delete(SESSION_COOKIE);
    return NextResponse.json({ success: true });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The request contains invalid JSON." },
      { status: 400 },
    );
  }

  if (!isCredentialInput(input)) {
    return NextResponse.json(
      { error: "A valid email and password of at least 8 characters are required." },
      { status: 400 },
    );
  }

  if (action === "register") {
    const registerInput = input as Record<string, unknown>;
    if (
      typeof registerInput.firstName !== "string" ||
      typeof registerInput.lastName !== "string" ||
      registerInput.firstName.trim().length === 0 ||
      registerInput.lastName.trim().length === 0
    ) {
      return NextResponse.json(
        { error: "First and last name are required." },
        { status: 400 },
      );
    }

    const account = await createAccount({
      firstName: registerInput.firstName,
      lastName: registerInput.lastName,
      email: input.email,
      password: input.password,
    });
    if (!account) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 },
      );
    }

    const session = await createSession(account.id);
    cookieStore.set(SESSION_COOKIE, session.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: request.url.startsWith("https://"),
      expires: new Date(session.expiresAt),
      path: "/",
    });
    return NextResponse.json({ account: publicAccount(account) }, { status: 201 });
  }

  if (action === "login") {
    const account = await authenticateAccount(input.email, input.password);
    if (!account) {
      return NextResponse.json(
        { error: "Email or password is incorrect." },
        { status: 401 },
      );
    }

    const session = await createSession(account.id);
    cookieStore.set(SESSION_COOKIE, session.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: request.url.startsWith("https://"),
      expires: new Date(session.expiresAt),
      path: "/",
    });
    return NextResponse.json({ account: publicAccount(account) });
  }

  return NextResponse.json(
    { error: "Unsupported authentication action." },
    { status: 404 },
  );
}
