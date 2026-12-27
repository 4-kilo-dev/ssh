import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { authenticateSession } from "@/lib/auth/require-auth";
import { issueAdminPasswordResetLink } from "@/lib/services/password-reset-service";
import { resolveRequestOrigin } from "@/lib/server/url";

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
