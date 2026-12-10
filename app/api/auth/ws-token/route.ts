import { NextRequest, NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/auth/http-error";
import { authenticateSession } from "@/lib/auth/require-auth";
import { DEFAULT_WS_TICKET_TTL_MS, signWsTicket } from "@/lib/auth/ws-ticket";
import { getConversationById } from "@/lib/services/inquiry-service";
import { getVendorInquiry, } from "@/lib/services/vendor-inquiry-service";
import { listVendorsByOwner } from "@/lib/services/vendor-service";
import { isPlatformOpsRole, listVenuesForAccount } from "@/lib/services/venue-staff-service";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const allowPublic = searchParams.get("public") === "1";

  const auth = await authenticateSession(req);
  if (!auth.account) {
    if (allowPublic) {
      const exp = Date.now() + DEFAULT_WS_TICKET_TTL_MS;
      const allowedChannels = ["public:catalog"];
      const ticket = signWsTicket({
        accountId: "anon",
        allowedChannels,
        exp,
      });
      return NextResponse.json({
        ticket,
        expiresAt: new Date(exp).toISOString(),
        channels: allowedChannels,
        wsUrl: process.env.NEXT_PUBLIC_WS_URL ?? null,
      });
    }
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const threadKind = searchParams.get("threadKind");
    const threadId = searchParams.get("threadId");

    const channelSet = new Set<string>([
      `user:${auth.account.id}`,
      "public:catalog",
    ]);

    if (isPlatformOpsRole(auth.account.role)) {
      channelSet.add("admin:ops");
    }

    if (auth.account.role === "venue_manager" || isPlatformOpsRole(auth.account.role)) {
      const managedVenues = await listVenuesForAccount(auth.account.id);
      for (const v of managedVenues) {
        channelSet.add(`venue:${v.id}`);
      }
    }

    if (auth.account.role === "vendor") {
      const ownedVendors = await listVendorsByOwner(auth.account.id);
      for (const v of ownedVendors) {
        channelSet.add(`vendor:${v.id}`);
      }
    }

    if (threadId && UUID_RE.test(threadId)) {
      if (threadKind === "venue") {
        const conv = await getConversationById({
          conversationId: threadId,
          callerId: auth.account.id,
        });
        if (!conv) {
          return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
        }
        channelSet.add(`thread:venue:${threadId}`);
      } else if (threadKind === "vendor") {
        const inquiry = await getVendorInquiry({
          id: threadId,
          caller: { id: auth.account.id, role: auth.account.role },
        });
        if (!inquiry) {
          return NextResponse.json({ error: "Inquiry not found" }, { status: 404 });
        }
        channelSet.add(`thread:vendor:${threadId}`);
      }
    }

    const allowedChannels = Array.from(channelSet);
    const exp = Date.now() + DEFAULT_WS_TICKET_TTL_MS;
    const ticket = signWsTicket({
      accountId: auth.account.id,
      allowedChannels,
      exp,
    });

    return NextResponse.json({
      ticket,
      expiresAt: new Date(exp).toISOString(),
      channels: allowedChannels,
      wsUrl: process.env.NEXT_PUBLIC_WS_URL ?? null,
    });
  } catch (err) {
    return apiErrorResponse(err, "Failed to issue WebSocket ticket");
  }
}
