import "server-only";
import type { ErrorCode, ErrorResponse } from "@sb/shared";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { resolveAuth, type Auth } from "./auth";

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  internal: 500,
};

/** Ends the request with an error the caller can act on. */
export class RequestError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

/**
 * Runs an API route for a signed-in caller and turns errors into JSON responses.
 * Extension tokens only work on routes that set `tokens`.
 */
export async function withAuth(
  request: Request,
  handler: (auth: Auth) => Promise<Response>,
  { tokens = false }: { tokens?: boolean } = {},
): Promise<Response> {
  try {
    const auth = await resolveAuth(request);
    if (!auth) throw new RequestError("unauthorized", "Sign in first.");
    // Not a 401: the extension takes that to mean its token was revoked.
    if (auth.via === "token" && !tokens) {
      throw new RequestError("forbidden", "Do this in the web app instead.");
    }
    return await handler(auth);
  } catch (error) {
    // Next.js throws to say that a route can't be rendered ahead of time.
    unstable_rethrow(error);
    if (error instanceof RequestError) {
      return errorResponse(error.code, error.message);
    }
    console.error(error);
    return errorResponse("internal", "Something went wrong. Try again.");
  }
}

/** Checks a request against its schema, and names the first problem if it doesn't fit. */
export function parseRequest<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;

  const [issue] = result.error.issues;
  const field = issue?.path.join(".");
  const message = issue?.message ?? "The request isn't valid.";
  throw new RequestError(
    "bad_request",
    // Our own messages stand alone. Zod's ("Invalid input") need the field's name.
    field && /^(Invalid|Too)/.test(message) ? `${field}: ${message}` : message,
  );
}

/** Checks an ID from the address, so that a malformed one is a 404 and not a database error. */
export function parseId(id: string, notFoundMessage: string): string {
  if (z.uuid().safeParse(id).success) return id;
  throw new RequestError("not_found", notFoundMessage);
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new RequestError("bad_request", "The request body isn't JSON.");
  }
}

export function errorResponse(code: ErrorCode, message: string) {
  const body: ErrorResponse = { error: { code, message } };
  return Response.json(body, { status: STATUS[code] });
}
