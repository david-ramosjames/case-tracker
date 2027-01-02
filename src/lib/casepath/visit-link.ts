import { createHash, randomBytes } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const CASEPATH_ORIGIN = "https://casepath.ramosjames.com";
const CASEPATH_URL = /https:\/\/casepath\.ramosjames\.com\/[^\s<]+/gi;
const TOKEN = /^[A-Za-z0-9_-]{8,128}$/;
const TOKEN_PATH = /\/t\/[A-Za-z0-9_-]{8,128}$/;

export function casePathTarget(raw: string | null | undefined) {
  const value = raw?.trim() ?? "";
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== "casepath.ramosjames.com") return null;
  // Shared template links point at a page. Already-minted /r/TOKEN links are not templates.
  if (/^\/r\/[A-Za-z0-9_-]{8,128}\/?$/.test(url.pathname)) return null;
  const path = url.pathname.replace(/\/t\/[A-Za-z0-9_-]{8,128}$/, "") || "/";
  if (!path.startsWith("/") || path.startsWith("//") || path.length > 180) return null;
  return { path, lang: url.searchParams.get("lang") === "es" ? ("es" as const) : ("en" as const) };
}

function casePathOrigin() {
  return process.env.CASEPATH_ORIGIN?.trim().replace(/\/$/, "") || CASEPATH_ORIGIN;
}

export function isMintedCasePathUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.hostname !== "casepath.ramosjames.com") return false;
    const shortLink = /^\/r\/[A-Za-z0-9_-]{8,128}\/?$/.test(url.pathname);
    const tokenInPath = /\/t\/[A-Za-z0-9_-]{8,128}$/.test(url.pathname);
    return shortLink || tokenInPath || url.searchParams.has("rid") || url.searchParams.has("t");
  } catch {
    return false;
  }
}

/** True when an SMS body still has a shared CasePath URL that should be personalized. */
export function casePathTextNeedsMint(text: string) {
  const found = text.match(CASEPATH_URL) ?? [];
  return found.some((raw) => {
    const match = raw.replace(/[>,.;:!?)]+$/, "");
    return Boolean(casePathTarget(match)) && !isMintedCasePathUrl(match);
  });
}

export function withCasePathVisitQuery(path: string, lang: "en" | "es", token: string | null = null) {
  const [pathname, query] = path.split("?");
  const params = new URLSearchParams(query ?? "");
  params.delete("t");
  params.delete("rid");
  const bare = (pathname ?? "/").replace(TOKEN_PATH, "") || "/";
  if (token) params.set("rid", token);
  if (lang === "es") params.set("lang", "es");
  else params.delete("lang");
  const built = params.toString();
  return built ? `${bare}?${built}` : bare;
}

export function buildCasePathVisitUrl(path: string, lang: "en" | "es", token: string) {
  return `${CASEPATH_ORIGIN}${withCasePathVisitQuery(path, lang, token)}`;
}

function cleanVisitPhone(value: string | null | undefined) {
  const phone = value?.trim() ?? "";
  const digits = phone.replace(/\D/g, "");
  if (!phone || phone.length > 40 || digits.length < 10 || digits.length > 15) return null;
  return phone;
}

function newVisitToken() {
  return randomBytes(8).toString("base64url").replace(/=+$/, "").slice(0, 10);
}

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

async function lookupVisitCase(caseNumber: string) {
  const admin = createSupabaseAdminClient();
  if (!admin) return null;
  const { data, error } = await admin
    .from("case_tracker_entries")
    .select("case_id, case_number, client_name_snapshot, client_phone")
    .eq("case_number", caseNumber)
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;

  let lang: "en" | "es" = "en";
  if (data.case_id) {
    const matter = await admin.from("cases").select("preferred_language").eq("id", data.case_id).maybeSingle();
    if (matter.data?.preferred_language === "Spanish") lang = "es";
  }

  return {
    caseId: (data.case_id as string | null) ?? null,
    caseNumber: String(data.case_number ?? caseNumber),
    clientName: (data.client_name_snapshot as string | null) ?? null,
    phone: (data.client_phone as string | null) ?? null,
    lang,
  };
}

/**
 * Mint on the shared docket-flow database. The daily cron's chained fetch to
 * CasePath is rejected by Vercel with HTTP 508 before CasePath sees the request.
 */
async function mintLocally(input: {
  url: string;
  caseNumber: string;
  phone: string;
  lang?: "en" | "es";
}) {
  const target = casePathTarget(input.url);
  const admin = createSupabaseAdminClient();
  if (!target || !admin || !input.caseNumber.trim() || !input.phone.trim()) return null;

  const found = await lookupVisitCase(input.caseNumber.trim());
  const lang = input.lang === "es" || input.lang === "en" ? input.lang : (found?.lang ?? target.lang);
  const phone = cleanVisitPhone(input.phone) ?? cleanVisitPhone(found?.phone) ?? null;
  const caseNumber = found?.caseNumber ?? input.caseNumber.trim();

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const token = newVisitToken();
    if (!TOKEN.test(token)) continue;
    const { error } = await admin.from("casepath_visit_tokens").insert({
      token_hash: tokenHash(token),
      case_id: found?.caseId ?? null,
      case_number: caseNumber,
      client_name: found?.clientName ?? null,
      phone,
      page_path: target.path,
      lang,
    });
    if (!error) {
      const minted = buildCasePathVisitUrl(target.path, lang, token);
      return isMintedCasePathUrl(minted) ? minted : null;
    }
    if (!/duplicate|unique/i.test(error.message)) {
      console.warn("casepath visit link local mint", error.message);
      return null;
    }
  }

  console.warn("casepath visit link local mint", "could not mint a unique visit token");
  return null;
}

async function mintViaHttp(input: { url: string; caseNumber: string; phone: string; lang?: "en" | "es" }) {
  const target = casePathTarget(input.url);
  const secret = process.env.CASEPATH_TOKEN_SECRET?.trim() ?? "";
  if (!target || !secret || !input.caseNumber.trim() || !input.phone.trim()) {
    if (!secret) console.warn("casepath visit link skipped: CASEPATH_TOKEN_SECRET is not set");
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(`${casePathOrigin()}/api/visit-tokens`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        caseNumber: input.caseNumber.trim(),
        path: target.path,
        lang: input.lang ?? target.lang,
        phone: input.phone.trim(),
      }),
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) {
      console.warn("casepath visit link", response.status);
      return null;
    }
    const body = (await response.json().catch(() => null)) as { url?: unknown } | null;
    const minted = typeof body?.url === "string" ? body.url : "";
    return isMintedCasePathUrl(minted) ? minted : null;
  } catch (error) {
    console.warn("casepath visit link", error instanceof Error ? error.message : "request failed");
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function mintOnce(input: { url: string; caseNumber: string; phone: string; lang?: "en" | "es" }) {
  const target = casePathTarget(input.url);
  const secret = process.env.CASEPATH_TOKEN_SECRET?.trim() ?? "";
  if (!target || !secret || !input.caseNumber.trim() || !input.phone.trim()) {
    if (!secret) console.warn("casepath visit link skipped: CASEPATH_TOKEN_SECRET is not set");
    return null;
  }

  const local = await mintLocally(input);
  if (local) return local;
  return mintViaHttp(input);
}

/** Replace a shared CasePath link with one tied to this case and the phone being texted. */
export async function personalizeCasePathLink(input: { url: string | null; caseNumber: string; phone: string }) {
  const shared = input.url?.trim() || null;
  if (!shared) return shared;
  if (isMintedCasePathUrl(shared)) return shared;

  const minted = (await mintOnce({ url: shared, caseNumber: input.caseNumber, phone: input.phone }))
    ?? (await mintOnce({ url: shared, caseNumber: input.caseNumber, phone: input.phone }));
  return minted ?? shared;
}

/**
 * Find every CasePath URL in an SMS body and mint a tracked ?rid= link for each shared one.
 * Used when queueing Slack approvals and again right before Quo send.
 */
export async function personalizeCasePathUrlsInText(input: {
  text: string;
  caseNumber: string;
  phone: string;
  lang?: "en" | "es";
}) {
  const found = input.text.match(CASEPATH_URL) ?? [];
  if (found.length === 0) return input.text;

  let next = input.text;
  const seen = new Set<string>();
  for (const raw of found) {
    const match = raw.replace(/[>,.;:!?)]+$/, "");
    if (seen.has(match)) continue;
    seen.add(match);
    if (isMintedCasePathUrl(match)) continue;
    const minted =
      (await mintOnce({ url: match, caseNumber: input.caseNumber, phone: input.phone, lang: input.lang })) ??
      (await mintOnce({ url: match, caseNumber: input.caseNumber, phone: input.phone, lang: input.lang }));
    if (minted) next = next.split(match).join(minted);
  }
  return next;
}
