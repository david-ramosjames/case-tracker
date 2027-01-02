import { getAppOriginForNotifications } from "@/lib/auth/redirect-url";
import { casePathTextNeedsMint, personalizeCasePathUrlsInText } from "@/lib/casepath/visit-link";
import { cleanCaseNumber } from "@/lib/csv/parse";
import { updateSlackMessage } from "@/lib/slack/client";
import { buildContactGapApprovalSlackMessage } from "@/lib/sms/contact-gap-workflow";
import { buildSmsApprovalSlackMessage } from "@/lib/sms/workflow";
import {
  getSmsAutomationById,
  listPendingSmsApprovals,
  updateSmsPendingApproval,
  type SmsPendingApproval,
} from "@/lib/supabase/sms-automations";

async function slackPreviewForApproval(approval: SmsPendingApproval, appUrl: string) {
  if (approval.contactGapStep != null) {
    return buildContactGapApprovalSlackMessage({ approval, appUrl });
  }

  const automation = approval.automationId ? await getSmsAutomationById(approval.automationId) : null;
  return buildSmsApprovalSlackMessage({
    approval,
    appUrl,
    triggerType: automation?.triggerType,
    automationName: automation?.name,
  });
}

/**
 * Cron queueing used to fall back to the shared CasePath URL after HTTP 508.
 * Remint those pending previews and refresh the Slack approval message.
 */
export async function remintPendingCasePathApprovals(options?: {
  dryRun?: boolean;
  caseNumber?: string;
}) {
  const caseFilter = options?.caseNumber?.trim();
  const caseKey = caseFilter ? cleanCaseNumber(caseFilter) : null;
  const pending = (await listPendingSmsApprovals()).filter((approval) => {
    if (!casePathTextNeedsMint(approval.messageBody)) return false;
    if (caseKey && cleanCaseNumber(approval.caseNumber) !== caseKey) return false;
    return true;
  });

  if (options?.dryRun) {
    return { scanned: pending.length, reminted: 0, slackUpdated: 0, dryRun: true as const };
  }

  const appUrl = getAppOriginForNotifications() ?? "";
  let reminted = 0;
  let slackUpdated = 0;

  for (const approval of pending) {
    const messageBody = await personalizeCasePathUrlsInText({
      text: approval.messageBody,
      caseNumber: approval.caseNumber,
      phone: approval.phone,
      lang: approval.language === "es" ? "es" : "en",
    });
    if (messageBody === approval.messageBody) continue;

    const updated = await updateSmsPendingApproval(approval.id, { messageBody });
    reminted += 1;

    if (!updated.slackChannelId || !updated.slackThreadTs) continue;
    try {
      await updateSlackMessage({
        channel: updated.slackChannelId,
        ts: updated.slackThreadTs,
        text: await slackPreviewForApproval(updated, appUrl),
      });
      slackUpdated += 1;
    } catch (error) {
      console.warn(
        "casepath remint: Slack preview update failed",
        error instanceof Error ? error.message : error,
      );
    }
  }

  return { scanned: pending.length, reminted, slackUpdated };
}
