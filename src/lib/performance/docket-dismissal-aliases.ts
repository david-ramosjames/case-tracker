/** Extra candidate ids that should also stay hidden for a docket-backed dismiss. */
export function docketDismissalAliases(docketEventId: string | null | undefined): string[] {
  const id = docketEventId?.trim();
  if (!id) return [];
  return [
    `docket:${id}`,
    `lit-scheduled:${id}`,
    `lit-completed:${id}`,
    `aso-scheduled:${id}`,
    `aso-completed:${id}`,
  ];
}
