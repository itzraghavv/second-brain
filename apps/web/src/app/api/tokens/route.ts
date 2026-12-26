import { createTokenSchema } from "@sb/shared";
import type { NextRequest } from "next/server";
import { parseRequest, readJson, withAuth } from "@/server/api";
import { createToken, listTokens } from "@/server/tokens";

// Extension tokens don't work here, so a leaked one can't be used to make more.

export function GET(request: NextRequest) {
  return withAuth(request, async (auth) =>
    Response.json(await listTokens(auth)),
  );
}

export function POST(request: NextRequest) {
  return withAuth(request, async (auth) => {
    const input = parseRequest(createTokenSchema, await readJson(request));
    return Response.json(await createToken(auth, input), { status: 201 });
  });
}
