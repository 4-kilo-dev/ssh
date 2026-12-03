import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { authenticateSession } from "@/lib/auth/require-auth";
import { issueAdminPasswordResetLink } from "@/lib/services/password-reset-service";

function resolveRequestOrigin(req: Request): string {
  const url = new URL(req.url);
  const proto = req.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || url.host;
  return `${proto}://${host}`;
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authenticateSession(req);
    if (!auth.account) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await context.params;
    const result = await issueAdminPasswordResetLink({
      callerId: auth.account.id,
      targetAccountId: id,
    });

    const resetUrl = `${resolveRequestOrigin(req)}${result.resetPath}`;
    return NextResponse.json(
      {
        status: "ok",
        ...result,
        resetUrl,
      },
      { status: 201 }
    );
  } catch (err) {
    return apiErrorResponse(err, "Failed to generate password reset link");
  }
}
