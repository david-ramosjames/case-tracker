import { NextResponse } from "next/server";
import { canViewSubmissionHistory } from "@/lib/trophy/access";
import { submissionHistory } from "@/lib/trophy/repository";
import { olderHistoryQuery } from "@/lib/trophy/submissions";
import { trophyViewer } from "@/lib/trophy/terms-access";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try {
    const user = await trophyViewer();
    if (user instanceof NextResponse) return user;
    if (!canViewSubmissionHistory(user.role)) {
      return NextResponse.json({ error: "Administrator access required." }, { status: 403, headers });
    }
    const query = olderHistoryQuery(new URL(request.url).searchParams);
    if (!query) return NextResponse.json({ error: "Invalid history page." }, { status: 400, headers });
    return NextResponse.json(await submissionHistory(query), { headers });
  } catch {
    return NextResponse.json({ error: "Couldn’t load earlier submissions." }, { status: 503, headers });
  }
}
