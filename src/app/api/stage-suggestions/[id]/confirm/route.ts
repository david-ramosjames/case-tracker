import { NextResponse } from "next/server";
import { unauthorizedResponse, requireApiSession } from "@/lib/auth/api";
import { findContactForSession } from "@/lib/auth/access";
import { isDisengagementReason } from "@/lib/disengagement";
import { getUsers } from "@/lib/supabase/services";
import { confirmStageSuggestionById } from "@/lib/supabase/stage-suggestions";
import { type CaseStage } from "@/lib/types";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const sessionUser = await requireApiSession();
    if (!sessionUser) return unauthorizedResponse();

    const { id } = await params;
    const input = (await request.json().catch(() => ({}))) as {
      stage?: CaseStage;
      disengagementReason?: string;
      writtenNoticeSent?: boolean;
    };

    let disengagement: { reason: string; noticeConfirmedAt: string; confirmedBy?: string } | undefined;
    if (input.writtenNoticeSent || input.disengagementReason) {
      if (!isDisengagementReason(input.disengagementReason)) {
        return NextResponse.json(
          { error: "Select a disengagement reason before confirming Disengaged." },
          { status: 400 },
        );
      }
      if (input.writtenNoticeSent !== true) {
        return NextResponse.json(
          { error: "Confirm that written disengagement notice was sent before confirming Disengaged." },
          { status: 400 },
        );
      }
      // confirmed_by references contacts(id), not the auth user id.
      const contact = findContactForSession(await getUsers(), sessionUser);
      disengagement = {
        reason: input.disengagementReason,
        noticeConfirmedAt: new Date().toISOString(),
        confirmedBy: contact?.id ?? undefined,
      };
    }

    const result = await confirmStageSuggestionById(id, {
      stage: input.stage,
      actorName: sessionUser.name,
      disengagement,
    });

    return NextResponse.json({
      ok: true,
      stage: result.stage,
      clearedSuggestionIds: result.clearedSuggestionIds,
      tracker: result.tracker,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to confirm stage suggestion.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
