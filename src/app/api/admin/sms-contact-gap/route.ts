import { NextResponse } from "next/server";
import { unauthorizedResponse, requireApiSession } from "@/lib/auth/api";
import {
  getContactGapSettings,
  listContactGapScripts,
  updateContactGapScript,
  updateContactGapSettings,
} from "@/lib/sms/contact-gap-store";

function requireAdmin(sessionUser: Awaited<ReturnType<typeof requireApiSession>>) {
  if (!sessionUser) return unauthorizedResponse();
  if (sessionUser.role !== "admin" && sessionUser.role !== "super_admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }
  return null;
}

export async function GET() {
  const sessionUser = await requireApiSession();
  const denied = requireAdmin(sessionUser);
  if (denied) return denied;

  try {
    const [settings, scripts] = await Promise.all([
      getContactGapSettings(),
      listContactGapScripts(),
    ]);
    return NextResponse.json({ settings, scripts });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load contact-gap settings.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const sessionUser = await requireApiSession();
  const denied = requireAdmin(sessionUser);
  if (denied) return denied;

  try {
    const body = (await request.json()) as Record<string, unknown>;

    if (body.script && typeof body.script === "object") {
      const script = body.script as Record<string, unknown>;
      const step = Number(script.step);
      if (!Number.isFinite(step)) {
        return NextResponse.json({ error: "Script step is required." }, { status: 400 });
      }
      const updated = await updateContactGapScript({
        step,
        enabled: typeof script.enabled === "boolean" ? script.enabled : undefined,
        messageEn: typeof script.messageEn === "string" ? script.messageEn : undefined,
        messageEs: typeof script.messageEs === "string" ? script.messageEs : undefined,
        youtubeUrlEn:
          script.youtubeUrlEn === undefined
            ? undefined
            : script.youtubeUrlEn === null
              ? null
              : String(script.youtubeUrlEn),
        youtubeUrlEs:
          script.youtubeUrlEs === undefined
            ? undefined
            : script.youtubeUrlEs === null
              ? null
              : String(script.youtubeUrlEs),
      });
      return NextResponse.json({ script: updated });
    }

    const checkpointDays =
      body.checkpointDays === undefined ? undefined : Number(body.checkpointDays);
    const minCaseAgeDays =
      body.minCaseAgeDays === undefined ? undefined : Number(body.minCaseAgeDays);
    const excludedAttorneyContactIds = Array.isArray(body.excludedAttorneyContactIds)
      ? body.excludedAttorneyContactIds.filter((id): id is string => typeof id === "string")
      : undefined;

    const settings = await updateContactGapSettings({
      enabled: typeof body.enabled === "boolean" ? body.enabled : undefined,
      checkpointDays,
      minCaseAgeDays,
      excludedAttorneyContactIds,
    });
    return NextResponse.json({ settings });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to save contact-gap settings.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
