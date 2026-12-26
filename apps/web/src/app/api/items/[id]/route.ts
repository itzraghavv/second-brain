import { updateItemSchema } from "@sb/shared";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { parseRequest, readJson, RequestError, withAuth } from "@/server/api";
import { deleteItem, getItem, updateItem } from "@/server/items";

type Context = RouteContext<"/api/items/[id]">;

export function GET(_request: NextRequest, context: Context) {
  return withAuth(async (auth) =>
    Response.json(await getItem(auth, await itemId(context))),
  );
}

export function PATCH(request: NextRequest, context: Context) {
  return withAuth(async (auth) => {
    const id = await itemId(context);
    const changes = parseRequest(updateItemSchema, await readJson(request));
    return Response.json(await updateItem(auth, id, changes));
  });
}

export function DELETE(_request: NextRequest, context: Context) {
  return withAuth(async (auth) => {
    await deleteItem(auth, await itemId(context));
    return new Response(null, { status: 204 });
  });
}

async function itemId(context: Context): Promise<string> {
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) {
    throw new RequestError("not_found", "That save doesn't exist.");
  }
  return id;
}
