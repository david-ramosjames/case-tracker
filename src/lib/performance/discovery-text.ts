/** Normalize discovery notes/excerpts for duplicate matching. Safe for client bundles. */
export function normalizeDiscoveryText(value: string | null | undefined) {
  return (value ?? "")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
