import "server-only";
import type { ErrorCode, ErrorResponse } from "@sb/shared";
import { z } from "zod";
import { resolveAuth, type Auth } from "./auth";

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400,
  unauthorized: 401,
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

/** Runs an API route for a signed-in caller and turns errors into JSON responses. */
export async function withAuth(
  handler: (auth: Auth) => Promise<Response>,
): Promise<Response> {
  try {
    const auth = await resolveAuth();
    if (!auth) throw new RequestError("unauthorized", "Sign in first.");
    return await handler(auth);
  } catch (error) {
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

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new RequestError("bad_request", "The request body isn't JSON.");
  }
}

function errorResponse(code: ErrorCode, message: string) {
  const body: ErrorResponse = { error: { code, message } };
  return Response.json(body, { status: STATUS[code] });
}
