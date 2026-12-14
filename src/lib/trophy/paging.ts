// Page by a stable id. The shared one-shot queries can truncate a long span at 1,000 rows.
export async function pages<T>(load: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await load(rows.length, rows.length + 499);
    if (error || !data) throw error ?? new Error("Missing activity data");
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}