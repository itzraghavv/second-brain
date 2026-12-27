import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { toAuthErrorCode } from "@/lib/auth-errors";
import { safeNext } from "@/lib/safe-next";
import { createSessionClient } from "@/server/supabase";

/** GitHub and magic links both come back here with a one-time code, or an error. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");

  if (!code) {
    const reason = toAuthErrorCode({
      code: params.get("error_code"),
      message: params.get("error_description"),
    });
    redirect(`/login?error=${reason}`);
  }

  const supabase = await createSessionClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) redirect(`/login?error=${toAuthErrorCode(error)}`);

  redirect(safeNext(params.get("next")));
}
