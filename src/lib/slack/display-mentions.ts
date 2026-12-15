import type { AppUser } from "@/lib/types";

type Contact = Pick<AppUser, "name" | "slackUserId" | "slackDisplayName">;

// Resolve only actual Slack mention markup. Keep the original evidence and
// message permalinks intact for matching, review and credit calculations.
export function slackMentionFormatter(users: readonly Contact[]) {
  const names = new Map<string, string | null>();
  for (const user of users) {
    const id = user.slackUserId?.trim().toUpperCase();
    const name = (user.name?.trim() || user.slackDisplayName?.trim() || "").replace(/^@+/, "");
    if (!id || !name || name.toUpperCase() === id) continue;
    names.set(id, names.has(id) && names.get(id) !== name ? null : name);
  }
  return (text: string) =>
    text.replace(/(?:<|&lt;)@([UW][A-Z0-9]+)(?:\|([^<>&\n]*))?(?:>|&gt;)/gi, (_, id: string, alias?: string) => {
      const fallback = alias?.trim().replace(/^@+/, "");
      const name = names.get(id.toUpperCase()) ||
        (fallback && fallback.toUpperCase() !== id.toUpperCase() ? fallback : "Slack user");
      return "@" + name;
    });
}
