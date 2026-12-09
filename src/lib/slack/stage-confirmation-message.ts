/**
 * Slack pulse ping: mentions + link into Stage suggestions.
 * Stage details and ✅ / reply-to-confirm instructions are intentionally omitted —
 * confirm/dismiss happens in Case Tracker (CT questions, etc.).
 */
export function buildStageConfirmationMessage(input: {
  appUrl: string;
  topicMentions?: string;
}) {
  const lines: string[] = [];

  if (input.topicMentions) {
    lines.push(input.topicMentions);
  }

  lines.push(
    "*Pending pulse update — the case tracker has not been changed yet.*",
    "Confirm or dismiss in Case Tracker:",
    `<${input.appUrl}/stage-suggestions|Open Stage suggestions>`,
  );
  return lines.join("\n");
}
