import { filterRecordsForViewer, filterRecordsReadableByViewer, isActivePipelineCase } from "@/lib/auth/access";
import { getEventAttorneyCaseIds } from "@/lib/auth/event-attorney";
import {
  ATTORNEY_SOURCED_FIELDS,
  getAttorneyFieldLastReviewedLabel,
  getAttorneySourcedFieldStatus,
  type AttorneySourcedFieldId,
} from "@/lib/attorney-sourced-fields";
import { getOpenStageSuggestions } from "@/lib/calculations";
import {
  CASE_STAGE_OPTIONS,
  EXPECTED_LITIGATION_OPTIONS,
  LIABILITY_OPTIONS,
  formatExpectedLitigationLabel,
  getTargetPeriodSelectOptions,
  toStandardTargetPeriodLabel,
} from "@/lib/case-options";
import { matchesCaseSearch, sortCaseSearchResults } from "@/lib/case-search";
import { caseRequiresOngoingUpdates } from "@/lib/case-status";
import { cleanCaseNumber } from "@/lib/csv/parse";
import { getDocketFlowCaseUrl } from "@/lib/docketflow/links";
import { listEvidencePhotosForCase } from "@/lib/evidence-photos/repository";
import {
  EVIDENCE_PHOTO_CATEGORIES,
  countEvidencePhotos,
  isEvidencePhotoCategory,
  isHiddenNonEvidence,
  type EvidencePhoto,
} from "@/lib/evidence-photos/types";
import { type McpCaller } from "@/lib/mcp/identity";
import { getCaseIntakeSummary } from "@/lib/mcp/intake";
import { policyCoverageCompletenessOk } from "@/lib/policy-coverage";
import { buildPolicyCoverageConfirmPatch } from "@/lib/policy-coverage-actions";
import { getSlackChannelForCaseNumber } from "@/lib/slack/channels";
import { confirmStageSuggestionById, dismissStageSuggestionById } from "@/lib/supabase/stage-suggestions";
import {
  createTrackerComment,
  getAttorneyGoals,
  getCaseActivity,
  getCaseById,
  getCaseComments,
  getCases,
  getNextScheduledDocketFlowEvents,
  getUsers,
  isOrphanTrackerRecord,
  updateTrackerEntry,
} from "@/lib/supabase/services";
import {
  type ActivityLogEntry,
  type CaseRecord,
  type CaseSlackChannel,
  type CaseStage,
  type CommentType,
  type DocketFlowScheduledEvent,
  type ExpectedLitigationStatus,
  type LitigationEventKey,
  type TrackerComment,
  type TrackerUpdateInput,
} from "@/lib/types";

type JsonSchema = Record<string, unknown>;

export type McpToolDefinition = {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema;
  annotations: { readOnlyHint: boolean; destructiveHint?: boolean; idempotentHint?: boolean };
  handler: (args: Record<string, unknown>, caller: McpCaller) => Promise<unknown>;
};

/** Error text is returned to Slackbot as a tool error (shown to the user), not a protocol failure. */
export class McpToolError extends Error {}

const STAGE_LABELS: Record<CaseStage, string> = {
  Onboarding: "Onboarding",
  Txt: "Treatment",
  Dmd: "Demand",
  Lit: "Litigation",
  Settled: "Settled",
  Disengaged: "Disengaged",
  Referred: "Referred",
  Terminated: "Terminated",
};

const STAGE_INPUT_VALUES = CASE_STAGE_OPTIONS.map((stage) => STAGE_LABELS[stage]);

function parseStageInput(value: unknown): CaseStage {
  const raw = typeof value === "string" ? value.trim().toLowerCase() : "";
  const match = CASE_STAGE_OPTIONS.find(
    (stage) => stage.toLowerCase() === raw || STAGE_LABELS[stage].toLowerCase() === raw,
  );
  if (!match) throw new McpToolError(`Unknown stage "${String(value)}". Use one of: ${STAGE_INPUT_VALUES.join(", ")}.`);
  return match;
}

function caseUrl(record: CaseRecord) {
  const base = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "");
  return base ? `${base}/cases/${record.shared.id}` : null;
}

function actorFor(caller: McpCaller) {
  return { userId: caller.authUserId ?? undefined, userName: `${caller.session.name} (via Slackbot)` };
}

function requireString(args: Record<string, unknown>, key: string) {
  const value = args[key];
  if (typeof value !== "string" || !value.trim()) throw new McpToolError(`"${key}" is required.`);
  return value.trim();
}

/**
 * `records` = cases the caller is assigned to (website visibility); `readable` adds cases where they are
 * an event attorney on a DocketFlow event. Lists and edits use `records`; looking up a case uses `readable`.
 */
async function loadVisibleCases(caller: McpCaller) {
  const [allRecords, users, goals] = await Promise.all([getCases(), getUsers(), getAttorneyGoals()]);
  const eventCaseIds = await getEventAttorneyCaseIds(caller.session, users);
  return {
    records: filterRecordsForViewer(allRecords, caller.session, users, goals),
    readable: filterRecordsReadableByViewer(allRecords, caller.session, users, goals, eventCaseIds),
    eventCaseIds,
    users,
    goals,
  };
}

type CaseAccessMode = "read" | "comment" | "edit";

async function requireVisibleCase(caller: McpCaller, rawCaseNumber: unknown, mode: CaseAccessMode = "edit") {
  const caseNumber = cleanCaseNumber(typeof rawCaseNumber === "string" ? rawCaseNumber : String(rawCaseNumber ?? ""));
  if (!caseNumber) throw new McpToolError('"case_number" is required.');

  const { records, readable } = await loadVisibleCases(caller);
  const matches = (item: CaseRecord) => cleanCaseNumber(item.shared.caseNumber) === caseNumber;
  const assigned = records.find(matches);
  if (assigned) return { record: assigned, access: "assigned" as const };

  const eventOnly = readable.find(matches);
  if (!eventOnly) throw new McpToolError(`Case ${caseNumber} was not found, or you don't have access to it.`);
  if (mode === "edit") {
    throw new McpToolError(
      `You can view case ${caseNumber} because you're an event attorney on it, but only the assigned case team can change it. You can still add a comment.`,
    );
  }
  return { record: eventOnly, access: "event_attorney" as const };
}

function attorneyFieldSummary(record: CaseRecord) {
  const { tracker } = record;
  const values: Record<AttorneySourcedFieldId, unknown> = {
    liability: tracker.liability,
    targetResolutionQuarter: toStandardTargetPeriodLabel(tracker.targetResolutionQuarter) ?? tracker.targetResolutionQuarter,
    minimumValue: tracker.minimumValue,
    referralFee: tracker.referralFee,
    policyLimits: tracker.policyLimits,
    policyInfoSource: tracker.policyInfoSource,
    injuries: tracker.injuries || null,
    caseDescription: tracker.caseDescription || null,
  };
  return ATTORNEY_SOURCED_FIELDS.map((field) => ({
    field: FIELD_INPUT_KEY_BY_ID[field.id],
    label: field.label,
    value: values[field.id] ?? null,
    status: getAttorneySourcedFieldStatus(record, field.id),
    lastReviewed: getAttorneyFieldLastReviewedLabel(record, field.id),
  }));
}

function fieldsNeedingUpdate(record: CaseRecord) {
  if (!caseRequiresOngoingUpdates(record)) return [];
  return attorneyFieldSummary(record)
    .filter((field) => field.status !== "current")
    .map((field) => `${field.label} (${field.status})`);
}

function caseRow(record: CaseRecord) {
  return {
    caseNumber: record.shared.caseNumber,
    client: record.shared.clientName,
    attorney: record.attorney.name,
    stage: STAGE_LABELS[record.tracker.caseStage],
    expectedLitigation: formatExpectedLitigationLabel(record.tracker.expectedLitigation),
    minimumValue: record.tracker.minimumValue,
    expectedDisbursementQuarter: toStandardTargetPeriodLabel(record.tracker.targetResolutionQuarter),
  };
}

const LITIGATION_EVENT_LABELS: Record<LitigationEventKey, string> = {
  plaintiffDeposition: "Plaintiff deposition",
  defendantDeposition: "Defendant deposition",
  mediation: "Mediation",
  trial: "Trial",
};

type CaseDetailExtras = {
  comments: TrackerComment[];
  activity: ActivityLogEntry[];
  upcomingEvents: DocketFlowScheduledEvent[];
  slackChannel: CaseSlackChannel | null;
  intake: Record<string, unknown> | null;
  photos: EvidencePhoto[];
};

async function loadCaseDetailExtras(record: CaseRecord): Promise<CaseDetailExtras> {
  const linked = !isOrphanTrackerRecord(record);
  const [comments, activity, upcomingEvents, slackChannel, intake, photos] = await Promise.all([
    getCaseComments(record.shared.id),
    getCaseActivity(record.shared.id),
    linked ? getNextScheduledDocketFlowEvents(record.shared.id, 5) : Promise.resolve([]),
    getSlackChannelForCaseNumber(record.shared.caseNumber),
    linked ? getCaseIntakeSummary(record.shared.id) : Promise.resolve(null),
    listEvidencePhotosForCase(record.shared.caseNumber).catch((error) => {
      console.warn("MCP case photos load failed", { caseNumber: record.shared.caseNumber, error });
      return [] as EvidencePhoto[];
    }),
  ]);
  return { comments, activity, upcomingEvents, slackChannel, intake, photos };
}

const PHOTO_GUARDRAIL_NOTE =
  "AI-generated descriptions of visual evidence (staff-edited where verifiedByStaff is true). They describe only what is visible, not fault, liability, causation, injury severity, or diagnosis. Phrase findings as 'Case photos show…'.";
const GET_CASE_PHOTO_PREVIEW = 15;

/** Photos the file-sorter flagged as non-evidence (logos, signatures, notifications…) are left out for Slackbot. */
function evidencePhotosOnly(photos: EvidencePhoto[]) {
  return photos.filter((photo) => !isHiddenNonEvidence(photo));
}

function describedPhotos(photos: EvidencePhoto[]) {
  return evidencePhotosOnly(photos).filter(
    (photo) => photo.status === "complete" && (photo.title || photo.description),
  );
}

function photoRow(photo: EvidencePhoto) {
  return {
    title: photo.title,
    category: photo.category,
    description: photo.description,
    filename: photo.originalFilename,
    dropboxLink: photo.dropboxPermalink,
    verifiedByStaff: photo.humanEdited,
  };
}

const PHOTO_PREVIEW_CATEGORY_ORDER = [
  "Vehicle Damage",
  "Injury",
  "Accident Scene",
  "Property Damage",
  "Medical",
  "Other",
  "Document",
];

function photoPreviewRank(photo: EvidencePhoto) {
  const index = photo.category ? PHOTO_PREVIEW_CATEGORY_ORDER.indexOf(photo.category) : -1;
  return index === -1 ? PHOTO_PREVIEW_CATEGORY_ORDER.length : index;
}

function photoCategoryCounts(photos: EvidencePhoto[]) {
  const counts: Record<string, number> = {};
  for (const photo of photos) {
    const key = photo.category ?? "Uncategorized";
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

/** Stored descriptions only; photos are never re-analyzed for Slackbot. Large cases are previewed — see get_case_photos. */
function casePhotosSummary(photos: EvidencePhoto[]) {
  if (photos.length === 0) return null;
  const visible = evidencePhotosOnly(photos);
  const counts = countEvidencePhotos(visible);
  const described = describedPhotos(photos);
  return {
    note: PHOTO_GUARDRAIL_NOTE,
    total: counts.total,
    described: counts.ready,
    stillAnalyzing: counts.analyzing,
    hiddenNonEvidence: photos.length - visible.length,
    byCategory: photoCategoryCounts(described),
    photos: [...described]
      .sort((a, b) => photoPreviewRank(a) - photoPreviewRank(b))
      .slice(0, GET_CASE_PHOTO_PREVIEW)
      .map(photoRow),
    ...(described.length > GET_CASE_PHOTO_PREVIEW
      ? {
          morePhotos: `Showing ${GET_CASE_PHOTO_PREVIEW} of ${described.length}. Call get_case_photos (filter by category or text) for the rest.`,
        }
      : {}),
  };
}

function caseDetail(record: CaseRecord, activePipeline: boolean, extras: CaseDetailExtras) {
  const { shared, tracker } = record;
  const result = tracker.result;
  const slackWorkspace = process.env.NEXT_PUBLIC_SLACK_WORKSPACE_URL?.trim().replace(/\/$/, "");
  return {
    caseNumber: shared.caseNumber,
    client: shared.clientName,
    url: caseUrl(record),
    docketFlowUrl: isOrphanTrackerRecord(record) ? null : getDocketFlowCaseUrl(shared.id),
    slackChannel: extras.slackChannel
      ? {
          name: extras.slackChannel.slackChannelName,
          url:
            slackWorkspace && extras.slackChannel.slackChannelId
              ? `${slackWorkspace}/archives/${extras.slackChannel.slackChannelId}`
              : null,
        }
      : null,
    stage: STAGE_LABELS[tracker.caseStage],
    expectedLitigation: formatExpectedLitigationLabel(tracker.expectedLitigation),
    activePipeline,
    caseType: shared.caseType || null,
    dateSigned: shared.dateSigned || null,
    dateOfIncident: shared.dateOfIncident,
    languages: { primary: shared.preferredLanguage, secondary: shared.secondaryLanguage },
    team: {
      attorney: record.attorney.name,
      paralegal: record.paralegal.name,
      legalAssistant: record.legalAssistant?.name ?? null,
    },
    clientContacts:
      tracker.quoContacts.length > 0
        ? tracker.quoContacts.map((contact) => ({
            name: contact.displayName,
            phone: contact.phone,
            smsEnabled: contact.smsEnabled,
          }))
        : tracker.clientPhone
          ? [{ name: shared.clientName, phone: tracker.clientPhone, smsEnabled: true }]
          : [],
    attorneyFields: attorneyFieldSummary(record),
    forecast: {
      caseSize: tracker.caseSize,
      estimatedSettlementValue: tracker.estimatedSettlementValue,
      estimatedFeeValue: tracker.estimatedFeeValue,
      confidence: tracker.confidenceLevel,
      sourceOfEstimate: tracker.sourceOfEstimate,
      referralFeeArrangement: tracker.referralFeeArrangement,
      balanceCtaInfo: tracker.balanceCtaInfo,
      forecastNotes: tracker.forecastNotes || null,
    },
    statusNotes: tracker.statusNotes || null,
    sources: tracker.sources || null,
    litigationEvents: (Object.keys(LITIGATION_EVENT_LABELS) as LitigationEventKey[])
      .map((key) => ({ event: LITIGATION_EVENT_LABELS[key], ...tracker.litigationEvents[key] }))
      .filter((event) => event.date || event.status),
    upcomingDocketFlowEvents: extras.upcomingEvents.map((event) => ({
      title: event.title,
      date: event.startDateTime ?? event.date,
      endDate: event.endDateTime ?? event.deadlineEndDate,
      kind: event.scheduleKind,
      category: event.category,
    })),
    intake: extras.intake,
    casePhotos: casePhotosSummary(extras.photos),
    openStageSuggestions: getOpenStageSuggestions(record).map((signal) => ({
      id: signal.id,
      suggestedStage: STAGE_LABELS[signal.suggestedStage],
      confidence: signal.confidence,
      excerpt: signal.excerpt,
      detectedAt: signal.detectedAt,
      slackPost: signal.sourceUrl,
    })),
    settlement:
      result.settlementAmount != null || tracker.caseStage === "Settled"
        ? {
            settlementDate: result.settlementDate,
            settlementAmount: result.settlementAmount,
            attorneyFees: result.attorneyFees,
            release: result.releaseStatus,
            closing: result.closingStatus,
            check: result.checkStatus,
            reductions: result.reductionsStatus,
            disbursed: result.disbursedStatus,
            disburseDate: result.disburseDate,
          }
        : null,
    disbursementParties:
      tracker.disbursements.length > 1
        ? tracker.disbursements.map((party) => ({
            party: party.partyLabel,
            settlementAmount: party.settlementAmount,
            attorneyFees: party.attorneyFees,
            settlementDate: party.settlementDate,
            disburseDate: party.disburseDate,
            pending: party.pendingRemaining,
          }))
        : undefined,
    recentComments: extras.comments.slice(0, 10).map((comment) => ({
      author: comment.authorName,
      type: comment.type,
      body: comment.body,
      createdAt: comment.createdAt,
    })),
    recentActivity: extras.activity.slice(0, 10).map((entry) => ({
      action: entry.action,
      description: entry.description,
      by: entry.userName,
      at: entry.createdAt,
    })),
    lastUpdatedAt: tracker.updatedAt,
  };
}

/** Input keys Slackbot uses for attorney fields (snake_case, matching the tool schema). */
const FIELD_INPUT_KEY_BY_ID: Record<AttorneySourcedFieldId, string> = {
  liability: "liability",
  targetResolutionQuarter: "expected_disbursement_quarter",
  minimumValue: "minimum_value",
  referralFee: "referral_fee",
  policyLimits: "policy_limits",
  policyInfoSource: "policy_source",
  injuries: "injuries",
  caseDescription: "case_description",
};

const VALIDATION_INPUT_KEYS = ["liability", "expected_disbursement_quarter", "minimum_value", "policy_limits"] as const;

function parseMoney(key: string, value: unknown): number | null {
  if (value === null) return null;
  const parsed = typeof value === "number" ? value : Number(String(value).replace(/[$,\s]/g, ""));
  if (!Number.isFinite(parsed) || parsed < 0) throw new McpToolError(`"${key}" must be a dollar amount of 0 or more.`);
  return Math.round(parsed * 100) / 100;
}

function parseQuarter(value: unknown): string | null {
  if (value === null) return null;
  const standard = toStandardTargetPeriodLabel(String(value));
  const allowed = getTargetPeriodSelectOptions(null);
  if (!standard || !allowed.includes(standard)) {
    throw new McpToolError(
      `"expected_disbursement_quarter" must be the current quarter or later, formatted like ${allowed[0]}. Allowed: ${allowed.join(", ")}.`,
    );
  }
  return standard;
}

/** Build a tracker patch from Slackbot's snake_case field input. Unknown keys are ignored. */
function buildFieldPatch(args: Record<string, unknown>): TrackerUpdateInput {
  const patch: TrackerUpdateInput = {};
  const has = (key: string) => Object.prototype.hasOwnProperty.call(args, key) && args[key] !== undefined;

  if (has("liability")) {
    const value = args.liability;
    if (value !== null && !LIABILITY_OPTIONS.includes(String(value) as (typeof LIABILITY_OPTIONS)[number])) {
      throw new McpToolError(`"liability" must be one of: ${LIABILITY_OPTIONS.join(", ")}.`);
    }
    patch.liability = value === null ? null : String(value);
  }
  if (has("expected_disbursement_quarter")) patch.targetResolutionQuarter = parseQuarter(args.expected_disbursement_quarter);
  if (has("minimum_value")) patch.minimumValue = parseMoney("minimum_value", args.minimum_value);
  if (has("policy_limits")) patch.policyLimits = parseMoney("policy_limits", args.policy_limits);
  if (has("referral_fee")) {
    const value = args.referral_fee === null ? null : Number(args.referral_fee);
    if (value !== null && (!Number.isFinite(value) || value < 0 || value > 100)) {
      throw new McpToolError('"referral_fee" is a percent between 0 and 100.');
    }
    patch.referralFee = value;
  }
  if (has("policy_source")) patch.policyInfoSource = args.policy_source === null ? null : String(args.policy_source).trim() || null;
  if (has("injuries")) patch.injuries = String(args.injuries ?? "").trim();
  if (has("case_description")) patch.caseDescription = String(args.case_description ?? "").trim();
  if (has("status_notes")) patch.statusNotes = String(args.status_notes ?? "").trim();
  if (has("expected_litigation")) {
    const value = args.expected_litigation;
    if (value !== null && !EXPECTED_LITIGATION_OPTIONS.includes(value as ExpectedLitigationStatus)) {
      throw new McpToolError(`"expected_litigation" must be one of: ${EXPECTED_LITIGATION_OPTIONS.join(", ")}.`);
    }
    patch.expectedLitigation = (value as ExpectedLitigationStatus | null) ?? null;
  }
  return patch;
}

async function saveTrackerPatch(caller: McpCaller, record: CaseRecord, patch: TrackerUpdateInput) {
  await updateTrackerEntry(record.shared.id, patch, {
    actor: actorFor(caller),
    markReviewed: true,
    changeInput: patch,
  });
  const refreshed = await getCaseById(record.shared.id);
  return refreshed ?? record;
}

const caseNumberProperty = {
  type: "string",
  description: "Firm case number, e.g. 1720 (a leading # is fine).",
};

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: "whoami",
    title: "Who am I in Case Tracker",
    description: "Shows which Case Tracker user and role the current Slack user maps to, and what cases they can see.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    handler: async (_args, caller) => {
      const { records, readable } = await loadVisibleCases(caller);
      return {
        name: caller.session.name,
        email: caller.session.email,
        role: caller.session.role ?? "pending (no access)",
        assignedCases: records.length,
        eventAttorneyCases: readable.length - records.length,
      };
    },
  },
  {
    name: "find_cases",
    title: "Find cases",
    description:
      "Search and list cases the user can see in Case Tracker (DocketFlow cases plus tracker status): their assigned cases plus cases where they are an event attorney on a DocketFlow event (marked access: event_attorney). Filter by client name or case number text, attorney, stage, or pipeline. Returns a compact list; use get_case for full detail.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Client name or case number text to match." },
        attorney: { type: "string", description: "Attorney name (partial match), e.g. Kody." },
        stage: { type: "string", enum: STAGE_INPUT_VALUES, description: "Only cases in this stage." },
        pipeline: {
          type: "string",
          enum: ["active", "all"],
          description: "active (default) = the Cases page Active pipeline; all = include closed/historical.",
        },
        needs_update: {
          type: "boolean",
          description: "Only cases with missing or 90-day-stale attorney fields.",
        },
        limit: { type: "integer", minimum: 1, maximum: 50, description: "Max rows (default 25)." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    handler: async (args, caller) => {
      const { readable: records, records: assigned, goals } = await loadVisibleCases(caller);
      const assignedIds = new Set(assigned.map((record) => record.shared.id));
      const query = typeof args.query === "string" ? args.query.trim() : "";
      const attorney = typeof args.attorney === "string" ? args.attorney.trim().toLowerCase() : "";
      const stage = args.stage ? parseStageInput(args.stage) : null;
      const activeOnly = args.pipeline !== "all";
      const limit = Math.min(50, Math.max(1, Number(args.limit) || 25));

      let matches = records.filter((record) => {
        if (activeOnly && !isActivePipelineCase(record, goals)) return false;
        if (stage && record.tracker.caseStage !== stage) return false;
        if (attorney && !record.attorney.name.toLowerCase().includes(attorney)) return false;
        if (query && !matchesCaseSearch(record, query)) return false;
        if (args.needs_update === true && fieldsNeedingUpdate(record).length === 0) return false;
        return true;
      });
      matches = query ? sortCaseSearchResults(matches, query) : matches;

      return {
        total: matches.length,
        showing: Math.min(limit, matches.length),
        cases: matches.slice(0, limit).map((record) => ({
          ...caseRow(record),
          ...(assignedIds.has(record.shared.id) ? {} : { access: "event_attorney" }),
          ...(args.needs_update === true ? { needsUpdate: fieldsNeedingUpdate(record) } : {}),
        })),
      };
    },
  },
  {
    name: "get_case",
    title: "Get case status",
    description:
      "Everything on the case page for one case: stage, team, client contacts, attorney fields (liability, policy limits, policy source incl. claim numbers/adjuster notes, injuries, description) with missing/stale status, forecast, notes, sources, litigation events, upcoming DocketFlow events, settlement/disbursement progress, recent comments and activity, plus the DocketFlow intake (accident narrative, police report, vehicle, client and third-party insurance with policy/claim numbers, treatment, employment), plus casePhotos: photo counts by category and a preview of AI descriptions of the case's Dropbox photos (use get_case_photos for all of them). Present photo findings as 'Case photos show…' and never infer fault, liability, causation, injury severity, or diagnosis from them.",
    inputSchema: {
      type: "object",
      properties: { case_number: caseNumberProperty },
      required: ["case_number"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    handler: async (args, caller) => {
      const { record, access } = await requireVisibleCase(caller, args.case_number, "read");
      const [goals, extras] = await Promise.all([getAttorneyGoals(), loadCaseDetailExtras(record)]);
      return {
        ...(access === "event_attorney"
          ? { access: "event_attorney (view and comment only; the assigned team makes edits)" }
          : {}),
        ...caseDetail(record, isActivePipelineCase(record, goals), extras),
      };
    },
  },
  {
    name: "get_case_photos",
    title: "Get case photo descriptions",
    description:
      "AI-generated descriptions of a case's photos from Dropbox (vehicle damage, injuries, accident scene, property damage, medical, documents), with title, category, original filename, and Dropbox link. Filter by category and/or text in the title, description, or filename; page with offset. Descriptions cover only what is visible: present them as 'Case photos show…' and never infer fault, liability, causation, injury severity, or diagnosis.",
    inputSchema: {
      type: "object",
      properties: {
        case_number: caseNumberProperty,
        category: { type: "string", enum: [...EVIDENCE_PHOTO_CATEGORIES] },
        contains: {
          type: "string",
          description: "Only photos whose title, description, or filename contains this text (case-insensitive).",
        },
        limit: { type: "number", minimum: 1, maximum: 100, description: "Photos per page (default 50)." },
        offset: { type: "number", minimum: 0, description: "Photos to skip for paging (default 0)." },
      },
      required: ["case_number"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    handler: async (args, caller) => {
      const { record } = await requireVisibleCase(caller, args.case_number, "read");
      const category = args.category;
      if (category != null && !isEvidencePhotoCategory(category)) {
        throw new McpToolError(`Unknown category. Use one of: ${EVIDENCE_PHOTO_CATEGORIES.join(", ")}.`);
      }
      const contains = typeof args.contains === "string" ? args.contains.trim().toLowerCase() : "";
      const limit = Math.min(Math.max(Math.floor(Number(args.limit ?? 50)) || 50, 1), 100);
      const offset = Math.max(Math.floor(Number(args.offset ?? 0)) || 0, 0);

      const photos = await listEvidencePhotosForCase(record.shared.caseNumber);
      const counts = countEvidencePhotos(evidencePhotosOnly(photos));
      const matching = describedPhotos(photos).filter(
        (photo) =>
          (!category || photo.category === category) &&
          (!contains ||
            [photo.title, photo.description, photo.originalFilename].some((value) =>
              value?.toLowerCase().includes(contains),
            )),
      );
      const page = matching.slice(offset, offset + limit);
      return {
        caseNumber: record.shared.caseNumber,
        client: record.shared.clientName,
        note: PHOTO_GUARDRAIL_NOTE,
        totalPhotos: counts.total,
        stillAnalyzing: counts.analyzing,
        failedAnalysis: counts.failed,
        hiddenNonEvidence: photos.length - counts.total,
        byCategory: photoCategoryCounts(describedPhotos(photos)),
        matching: matching.length,
        offset,
        returned: page.length,
        ...(offset + page.length < matching.length ? { nextOffset: offset + page.length } : {}),
        photos: page.map(photoRow),
      };
    },
  },
  {
    name: "cases_needing_updates",
    title: "Cases needing attorney updates",
    description:
      "Active cases where attorney fields (liability, expected disbursement quarter, minimum value, policy limits, policy source, etc.) are missing or past the 90-day confirmation window.",
    inputSchema: {
      type: "object",
      properties: {
        attorney: { type: "string", description: "Attorney name filter (admins/managers). Defaults to all visible cases." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    handler: async (args, caller) => {
      const { records, goals } = await loadVisibleCases(caller);
      const attorney = typeof args.attorney === "string" ? args.attorney.trim().toLowerCase() : "";
      const rows = records
        .filter((record) => isActivePipelineCase(record, goals))
        .filter((record) => !attorney || record.attorney.name.toLowerCase().includes(attorney))
        .map((record) => ({ record, needs: fieldsNeedingUpdate(record) }))
        .filter((item) => item.needs.length > 0);
      return {
        total: rows.length,
        cases: rows.slice(0, 60).map(({ record, needs }) => ({
          caseNumber: record.shared.caseNumber,
          client: record.shared.clientName,
          attorney: record.attorney.name,
          needsUpdate: needs,
        })),
      };
    },
  },
  {
    name: "update_case_fields",
    title: "Update case fields",
    description:
      "Update the attorney-maintained fields on a case. Only include fields being changed. Saving liability, expected disbursement quarter, minimum value, or policy limits also marks them confirmed for the 90-day check. Text fields (injuries, case_description, policy_source, status_notes) REPLACE the existing text, so include the full desired text. Confirm the change with the user before calling.",
    inputSchema: {
      type: "object",
      properties: {
        case_number: caseNumberProperty,
        liability: { type: ["string", "null"], enum: [...LIABILITY_OPTIONS, null] },
        expected_disbursement_quarter: {
          type: ["string", "null"],
          description: "Quarter the case is expected to disburse, formatted Q#-YY (e.g. Q1-27). Current quarter or later.",
        },
        minimum_value: { type: ["number", "null"], minimum: 0, description: "Minimum case value in dollars." },
        policy_limits: { type: ["number", "null"], minimum: 0, description: "Policy limits in dollars (0 = no coverage)." },
        policy_source: { type: ["string", "null"], description: "Where the policy info came from (dec page, adjuster, etc.)." },
        referral_fee: { type: ["number", "null"], minimum: 0, maximum: 100, description: "Referral fee percent." },
        injuries: { type: "string", description: "Injuries and treatment summary (replaces existing)." },
        case_description: { type: "string", description: "Case description (replaces existing)." },
        status_notes: { type: "string", description: "Case status notes (replaces existing)." },
        expected_litigation: {
          type: ["string", "null"],
          enum: [...EXPECTED_LITIGATION_OPTIONS, null],
          description: "Pre = pre-litigation, Expect = litigation expected, Lit = in litigation.",
        },
      },
      required: ["case_number"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    handler: async (args, caller) => {
      const { record } = await requireVisibleCase(caller, args.case_number);
      const patch = buildFieldPatch(args);
      if (Object.keys(patch).length === 0) throw new McpToolError("No fields to update were provided.");

      const before = attorneyFieldSummary(record);
      const refreshed = await saveTrackerPatch(caller, record, patch);
      const after = attorneyFieldSummary(refreshed);
      const changedKeys = new Set(Object.keys(args).filter((key) => key !== "case_number"));

      return {
        saved: true,
        caseNumber: refreshed.shared.caseNumber,
        url: caseUrl(refreshed),
        fields: after
          .filter((field) => changedKeys.has(field.field))
          .map((field) => ({
            ...field,
            previousValue: before.find((item) => item.field === field.field)?.value ?? null,
          })),
        ...(patch.expectedLitigation !== undefined
          ? { expectedLitigation: formatExpectedLitigationLabel(refreshed.tracker.expectedLitigation) }
          : {}),
        ...(patch.statusNotes !== undefined ? { statusNotes: refreshed.tracker.statusNotes } : {}),
      };
    },
  },
  {
    name: "confirm_fields_current",
    title: "Confirm fields are still current",
    description:
      "Re-confirm that liability, expected disbursement quarter, minimum value, and/or policy limits are still accurate without changing them. Clears the 90-day stale alert for those fields.",
    inputSchema: {
      type: "object",
      properties: {
        case_number: caseNumberProperty,
        fields: {
          type: "array",
          items: { type: "string", enum: [...VALIDATION_INPUT_KEYS] },
          minItems: 1,
          description: "Each field the user confirmed is still accurate.",
        },
      },
      required: ["case_number", "fields"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    handler: async (args, caller) => {
      const { record } = await requireVisibleCase(caller, args.case_number);
      const fields = Array.isArray(args.fields) ? args.fields.map(String) : [];
      const { tracker } = record;
      const patch: TrackerUpdateInput = {};
      const missing: string[] = [];

      for (const field of fields) {
        if (field === "liability") {
          if (tracker.liability?.trim()) patch.liability = tracker.liability;
          else missing.push("liability");
        } else if (field === "expected_disbursement_quarter") {
          if (tracker.targetResolutionQuarter?.trim()) patch.targetResolutionQuarter = tracker.targetResolutionQuarter;
          else missing.push("expected_disbursement_quarter");
        } else if (field === "minimum_value") {
          if (tracker.minimumValue != null) patch.minimumValue = tracker.minimumValue;
          else missing.push("minimum_value");
        } else if (field === "policy_limits") {
          if (!policyCoverageCompletenessOk(tracker) && tracker.policyLimits == null) {
            missing.push("policy_limits");
          } else {
            Object.assign(
              patch,
              buildPolicyCoverageConfirmPatch({
                status: tracker.policyCoverage,
                actorContactId: null,
                notes: tracker.policyVerificationNotes,
              }),
            );
          }
        } else {
          throw new McpToolError(`Unknown field "${field}". Use: ${VALIDATION_INPUT_KEYS.join(", ")}.`);
        }
      }

      if (missing.length > 0) {
        throw new McpToolError(
          `These fields have no value to confirm yet: ${missing.join(", ")}. Set them with update_case_fields instead.`,
        );
      }
      if (Object.keys(patch).length === 0) throw new McpToolError("No fields to confirm were provided.");

      const refreshed = await saveTrackerPatch(caller, record, patch);
      return {
        confirmed: true,
        caseNumber: refreshed.shared.caseNumber,
        fields: attorneyFieldSummary(refreshed).filter((field) => fields.includes(field.field)),
      };
    },
  },
  {
    name: "set_case_stage",
    title: "Set case stage",
    description:
      "Move a case to a new stage (Onboarding, Treatment, Demand, Litigation, Settled, Disengaged, Referred). Confirm with the user first; closing stages remove the case from the active pipeline. Client termination is a Disengaged reason (Client Termination), not a stage. Disengaged also requires disengagement_reason and written_notice_sent=true (notice must already have been sent, not merely drafted).",
    inputSchema: {
      type: "object",
      properties: {
        case_number: caseNumberProperty,
        stage: { type: "string", enum: STAGE_INPUT_VALUES },
        disengagement_reason: {
          type: "string",
          enum: [
            "Client Termination",
            "Client Unresponsive",
            "Client Non-compliance",
            "No treatment or injuries",
            "No Liability",
            "No Source of Recovery",
          ],
          description: "Required when stage is Disengaged.",
        },
        written_notice_sent: {
          type: "boolean",
          description:
            "Required true when stage is Disengaged. Affirms written disengagement notice was actually sent (email/text/mail), not only drafted.",
        },
      },
      required: ["case_number", "stage"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    handler: async (args, caller) => {
      const { record } = await requireVisibleCase(caller, args.case_number);
      const stage = parseStageInput(args.stage);
      const previousStage = record.tracker.caseStage;
      if (previousStage === stage) {
        return { saved: false, caseNumber: record.shared.caseNumber, stage: STAGE_LABELS[stage], note: "Already at this stage." };
      }

      const patch: Parameters<typeof saveTrackerPatch>[2] = { caseStage: stage };
      if (stage === "Disengaged") {
        const { isDisengagementReason } = await import("@/lib/disengagement");
        const reason = typeof args.disengagement_reason === "string" ? args.disengagement_reason : "";
        if (!isDisengagementReason(reason)) {
          throw new Error(
            "Disengaged requires disengagement_reason (Client Termination, Client Unresponsive, Client Non-compliance, No treatment or injuries, No Liability, or No Source of Recovery).",
          );
        }
        if (args.written_notice_sent !== true) {
          throw new Error(
            "Disengaged requires written_notice_sent=true — confirm written notice was actually sent before disengaging.",
          );
        }
        patch.disengagementReason = reason;
        patch.disengagementNoticeConfirmedAt = new Date().toISOString();
      }

      const refreshed = await saveTrackerPatch(caller, record, patch);
      return {
        saved: true,
        caseNumber: refreshed.shared.caseNumber,
        previousStage: STAGE_LABELS[previousStage],
        stage: STAGE_LABELS[refreshed.tracker.caseStage],
        disengagementReason: refreshed.tracker.disengagementReason,
        expectedLitigation: formatExpectedLitigationLabel(refreshed.tracker.expectedLitigation),
        url: caseUrl(refreshed),
      };
    },
  },
  {
    name: "resolve_stage_suggestion",
    title: "Confirm or dismiss a stage suggestion",
    description:
      "Confirm (applies the suggested stage) or dismiss an open stage suggestion on a case, e.g. from the daily pulse. Use get_case to see open suggestions and their ids.",
    inputSchema: {
      type: "object",
      properties: {
        case_number: caseNumberProperty,
        action: { type: "string", enum: ["confirm", "dismiss"] },
        suggestion_id: {
          type: "string",
          description: "Required only when the case has more than one open suggestion.",
        },
      },
      required: ["case_number", "action"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    handler: async (args, caller) => {
      const { record } = await requireVisibleCase(caller, args.case_number);
      const open = getOpenStageSuggestions(record);
      if (open.length === 0) throw new McpToolError(`Case ${record.shared.caseNumber} has no open stage suggestions.`);

      const requestedId = typeof args.suggestion_id === "string" ? args.suggestion_id.trim() : "";
      const suggestion = requestedId ? open.find((item) => item.id === requestedId) : open.length === 1 ? open[0] : null;
      if (!suggestion) {
        throw new McpToolError(
          requestedId
            ? `Suggestion ${requestedId} is not open on case ${record.shared.caseNumber}.`
            : `Case ${record.shared.caseNumber} has ${open.length} open suggestions; pass suggestion_id (${open.map((item) => `${item.id} = ${STAGE_LABELS[item.suggestedStage]}`).join("; ")}).`,
        );
      }

      const actorName = actorFor(caller).userName;
      if (args.action === "dismiss") {
        await dismissStageSuggestionById(suggestion.id, actorName);
        return { dismissed: true, caseNumber: record.shared.caseNumber, suggestedStage: STAGE_LABELS[suggestion.suggestedStage] };
      }
      if (args.action !== "confirm") throw new McpToolError('"action" must be confirm or dismiss.');

      const result = await confirmStageSuggestionById(suggestion.id, { actorName });
      return { confirmed: true, caseNumber: record.shared.caseNumber, stage: STAGE_LABELS[result.stage] };
    },
  },
  {
    name: "add_case_comment",
    title: "Add case comment",
    description:
      "Add a comment to a case's Case Tracker timeline (also posted to the case Slack channel like comments from the website).",
    inputSchema: {
      type: "object",
      properties: {
        case_number: caseNumberProperty,
        body: { type: "string", description: "Comment text." },
        type: {
          type: "string",
          enum: ["attorney_update", "general_note", "risk_flag"],
          description: "Defaults to attorney_update.",
        },
      },
      required: ["case_number", "body"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    handler: async (args, caller) => {
      const { record } = await requireVisibleCase(caller, args.case_number, "comment");
      const body = requireString(args, "body");
      const type = (["attorney_update", "general_note", "risk_flag"].includes(String(args.type))
        ? args.type
        : "attorney_update") as CommentType;

      const { comment } = await createTrackerComment({
        caseId: record.shared.id,
        authorId: caller.authUserId ?? "",
        authorName: actorFor(caller).userName,
        type,
        body,
      });
      return { saved: true, caseNumber: record.shared.caseNumber, commentId: comment.id, type, url: caseUrl(record) };
    },
  },
];

export const MCP_TOOLS_BY_NAME = new Map(MCP_TOOLS.map((tool) => [tool.name, tool]));
