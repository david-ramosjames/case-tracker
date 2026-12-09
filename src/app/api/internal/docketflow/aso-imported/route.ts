import { NextResponse } from "next/server";
import { authorizeDocketFlowInternalRequest } from "@/lib/docketflow/internal-auth";
import { documentLooksLikeAsoImport } from "@/lib/performance/aso-document";
import {
  completeDeliverable,
  listOpenDeliverablesForCase,
} from "@/lib/performance/deliverables";
import { chicagoTodayYmd } from "@/lib/performance/weeks";
import { getCaseById } from "@/lib/supabase/services";
import { errorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

type AsoImportedBody = {
  caseId?: string;
  caseNumber?: string;
  documentName?: string | null;
  /** ISO or YYYY-MM-DD — credit day for the ASO completion. */
  importedAt?: string | null;
  source?: string;
  actorUserId?: string | null;
};

/**
 * DocketFlow → Case Tracker: an ASO / Agreed Scheduling Order document was imported
 * via "Import document with dates". Complete open ASO deliverables on the case
 * (the upload is the complete signal — extracted deadlines are usually not titled ASO).
 *
 * POST /api/internal/docketflow/aso-imported
 * Authorization: Bearer $DOCKETFLOW_INTERNAL_API_SECRET (or CRON_SECRET)
 */
export async function POST(request: Request) {
  const auth = authorizeDocketFlowInternalRequest(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: AsoImportedBody = {};
  try {
    body = (await request.json()) as AsoImportedBody;
  } catch {
    body = {};
  }

  const caseId = body.caseId?.trim() || "";
  const documentName = body.documentName?.trim() || "";
  if (!caseId) {
    return NextResponse.json({ error: "caseId is required." }, { status: 400 });
  }
  if (!documentLooksLikeAsoImport(documentName)) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      reason: "document_name_not_aso",
      documentName: documentName || null,
    });
  }

  try {
    const record = await getCaseById(caseId);
    if (!record) {
      return NextResponse.json({ error: "Case not found.", caseId }, { status: 404 });
    }

    const openAsos = await listOpenDeliverablesForCase({
      caseId: record.shared.id,
      deliverableTypes: ["aso"],
    });

    const importedDay =
      (body.importedAt?.trim().match(/^(\d{4}-\d{2}-\d{2})/)?.[1] ?? null) || chicagoTodayYmd();
    const completedAt = `${importedDay}T18:00:00.000Z`;
    const actorUserId = body.actorUserId?.trim() || null;

    const completed: Array<{ id: string; caseNumber: string }> = [];
    for (const item of openAsos) {
      await completeDeliverable({
        deliverableId: item.id,
        actorUserId,
        completionSource: "confirmed_event",
        completedAt,
      });
      completed.push({ id: item.id, caseNumber: item.caseNumber || record.shared.caseNumber });
    }

    return NextResponse.json({
      ok: true,
      skipped: false,
      caseId: record.shared.id,
      caseNumber: record.shared.caseNumber,
      documentName,
      importedDay,
      completedCount: completed.length,
      completed,
      source: body.source ?? "docketflow",
    });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}
