/**
 * DocketFlow "Import document with dates" filenames that mean an ASO was filed.
 * Extracted calendar rows are usually trial/discovery dates — the *document name*
 * is the ASO complete signal, not those event titles.
 */
export function documentLooksLikeAsoImport(fileName: string | null | undefined) {
  const name = (fileName ?? "").trim();
  if (!name) return false;
  return /\b(aso|agreed\s+scheduling(\s+order)?)\b|a\.s\.o\./i.test(name);
}
