export type UserRole =
  | "attorney"
  | "paralegal"
  | "paralegal_manager"
  | "legal_assistant"
  | "manager"
  | "admin"
  | "super_admin";

export type CaseStage =
  | "Lit"
  | "Txt"
  | "Dmd"
  | "Settled"
  | "Onboarding"
  | "Disengaged"
  | "Referred"
  | "Terminated";

export type CaseStatus = "Active" | "Closed";

export type ConfidenceLevel = "Low" | "Medium" | "High";

export type ExpectedLitigationStatus = "Pre" | "Lit" | "Expect";

export type StageSignalSource = "slack" | "workflow" | "matter_update" | "manual" | "pulse" | "sheet";

export type ReleaseStatus =
  | "Not Received"
  | "Pending Edits or Review"
  | "Sent to Client"
  | "Signed by Client"
  | "Returned";
export type ClosingStatus =
  | "Not Drafted"
  | "Drafted"
  | "Approved"
  | "Sent to Client"
  | "Signed";
export type CheckStatus = "Not Issued" | "Issued" | "Mailed" | "Received" | "Deposited";
export type DisbursedStatus = "No" | "Yes";
export type ReductionsStatus =
  | "Not Started"
  | "Gathering Bills"
  | "Reductions Proposed"
  | "Reductions Sent"
  | "Reductions Approved";
/** Results meeting plan bucket for when disbursement is expected to finish. */
export type DisbursementPlan = "This Week" | "Next Week" | "2+ Weeks";

export type LitigationEventStatus = "To Schedule" | "Scheduled" | "Complete";

export type LitigationEventKey = "plaintiffDeposition" | "defendantDeposition" | "mediation" | "trial";

export type LitigationEvent = {
  date: string | null;
  status: LitigationEventStatus | null;
};

export type LitigationEvents = Record<LitigationEventKey, LitigationEvent>;

export type StageSuggestion = {
  id: string;
  source: StageSignalSource;
  suggestedStage: CaseStage;
  suggestedExpectedLitigation: ExpectedLitigationStatus;
  confidence: ConfidenceLevel;
  excerpt: string;
  detectedAt: string;
  confirmedAt: string | null;
  dismissedAt: string | null;
  slackChannelId: string | null;
  slackConfirmationThreadTs: string | null;
  confirmationPostedAt: string | null;
  /** Slack message the suggestion was derived from (pulse permalink). */
  sourceUrl: string | null;
  metadata?: Record<string, unknown>;
};

export type CommentType =
  | "attorney_update"
  | "manager_note"
  | "risk_flag"
  | "value_change"
  | "general_note";

export type AppUser = {
  id: string;
  name: string;
  email: string;
  /** Primary role (contacts.role) for display / login fallback. */
  role: UserRole;
  /** Capability roles from contacts.roles (includes primary). */
  roles?: UserRole[];
  avatarInitials: string;
  active: boolean;
  /** contacts.listed. False means the person has left and is not taking new work. */
  listed?: boolean;
  /** Slack user id (U…) when linked on contacts. */
  slackUserId?: string | null;
  /** Handle used in Slack topics (@Ryan). */
  slackDisplayName?: string | null;
};

export type SharedCase = {
  id: string;
  caseNumber: string;
  clientName: string;
  attorneyId: string;
  paralegalId: string;
  /** DocketFlow assigned_contact_ids legal assistant, typically 3rd on the team. */
  legalAssistantId: string | null;
  status: CaseStatus;
  caseType: string;
  dateSigned: string;
  /**
   * True when dateSigned comes from a real signature (Sign Flow / tracker override),
   * not DocketFlow case created_at alone. Used for “new signed cases” metrics.
   */
  dateSignedFromSignature?: boolean;
  dateOfIncident: string | null;
  preferredLanguage: "en" | "es";
  secondaryLanguage: "en" | "es" | null;
  /** When true, Slack topic includes :eve-logo:. */
  usesEve: boolean;
  createdAt: string;
  updatedAt: string;
};

/** One disbursement party within a case (e.g. minor on a parent case). Shares case # and tracker fields; settlement/disburse differ. */
export type CaseDisbursement = {
  id: string;
  /** Party on the disbursing sheet (column D) — may differ from the firm primary client. */
  partyLabel: string | null;
  disburseDate: string | null;
  settlementDate: string | null;
  settlementAmount: number | null;
  attorneyFees: number | null;
  weight: number;
  /** From sheet column B: non-blank while still waiting to disburse. */
  pendingRemaining: boolean;
  /** Null when entered manually in the tracker (not synced from the disbursing sheet). */
  sheetRowKey: string | null;
  /** When true, sheet import will not overwrite disburse_date for this row. */
  disburseDateLocked: boolean;
  /** When true, sheet import will not overwrite settlement_date for this row. */
  settlementDateLocked: boolean;
  syncedAt: string | null;
  /** Per-client Results workflow. Null means this row still follows the case-level result. */
  releaseStatus?: string | null;
  reductionsStatus?: string | null;
  checkStatus?: string | null;
  closingStatus?: string | null;
  disbursementPlan?: string | null;
  disbursementStatusNote?: string | null;
  releaseSignedAt?: string | null;
  closingSignedAt?: string | null;
  checkDepositedAt?: string | null;
  targetResolutionQuarter?: string | null;
};

/** Save Results workflow for one disbursement party without changing the other clients. */
export type DisbursementPartyWorkflowInput = {
  id: string;
  releaseStatus?: string | null;
  reductionsStatus?: string | null;
  checkStatus?: string | null;
  closingStatus?: string | null;
  disbursementPlan?: string | null;
  disbursementStatusNote?: string | null;
  releaseSignedAt?: string | null;
  closingSignedAt?: string | null;
  checkDepositedAt?: string | null;
  targetResolutionQuarter?: string | null;
};

/** Correct dates on a sheet-linked party without sheet sync overwriting them. */
export type DisbursementPartyOverrideInput = {
  id: string;
  disburseDate?: string | null;
  settlementDate?: string | null;
  pendingRemaining?: boolean;
  disburseDateLocked?: boolean;
  settlementDateLocked?: boolean;
};

/** Backfill disbursement party not on the RJL disbursing sheet — preserved across sheet sync. */
export type ManualDisbursementInput = {
  id?: string;
  partyLabel: string | null;
  settlementDate: string | null;
  disburseDate: string | null;
  settlementAmount: number | null;
  attorneyFees: number | null;
  pendingRemaining?: boolean;
};

export type SettlementResult = {
  settlementDate: string | null;
  settlementAmount: number | null;
  feePercent: number | null;
  attorneyFees: number | null;
  releaseStatus: ReleaseStatus;
  closingStatus: ClosingStatus;
  checkStatus: CheckStatus;
  disbursedStatus: DisbursedStatus;
  reductionsStatus: ReductionsStatus;
  releaseSignedAt: string | null;
  closingSignedAt: string | null;
  checkDepositedAt: string | null;
  checkDisbursedAt: string | null;
  disburseDate: string | null;
  resultQuarter: string | null;
  /** Weekly disbursement meeting plan; new settlements default to 2+ Weeks. */
  disbursementPlan: DisbursementPlan;
  /** Free-form status note for the Results meeting (also posted to Slack). */
  disbursementStatusNote: string | null;
  /** When true, amounts/dates came from CSV financial backfill — sheet sync skips this case. */
  financialBackfillLocked?: boolean;
};

export type TrackerEntry = {
  id: string;
  caseId: string;
  caseStage: CaseStage;
  estimatedSettlementValue: number | null;
  estimatedFeeValue: number | null;
  targetResolutionQuarter: string | null;
  confidenceLevel: ConfidenceLevel | null;
  sourceOfEstimate: string | null;
  liability: string | null;
  caseSize: string | null;
  minimumValue: number | null;
  referralFee: number | null;
  referralFeeArrangement: string | null;
  balanceCtaInfo: string | null;
  policyLimits: number | null;
  /**
   * no_coverage | pending | coverage_exists | limits_confirmed.
   * Null = not yet classified (legacy rows may also set policyCoverageNeedsClassification).
   */
  policyCoverage: "no_coverage" | "pending" | "coverage_exists" | "limits_confirmed" | null;
  policyCoverageValidatedAt: string | null;
  policyCoverageValidatedBy: string | null;
  policyCoverageNextDueAt: string | null;
  policyVerificationNotes: string | null;
  /** Legacy amount present but coverage status not safely inferred. */
  policyCoverageNeedsClassification: boolean;
  policyInfoSource: string | null;
  /** Set when moving to Disengaged (required for that stage transition). */
  disengagementReason: string | null;
  /** When staff affirmed written disengagement notice was actually sent. */
  disengagementNoticeConfirmedAt: string | null;
  /** Contact id of who affirmed written notice (optional). */
  disengagementNoticeConfirmedBy: string | null;
  expectedLitigation: ExpectedLitigationStatus | null;
  sources: string;
  litEventsNeeded: string;
  litEventsTimeline: string;
  litigationEvents: LitigationEvents;
  injuries: string;
  caseDescription: string;
  statusNotes: string;
  gvNotes: string;
  lrjNotes: string;
  result: SettlementResult;
  /** Opt-in: most cases stay single-disbursement (default false). */
  multipleDisbursementsEnabled: boolean;
  expectedDisbursementCount: number;
  disbursements: CaseDisbursement[];
  lastQuarterlyCheckInAt: string | null;
  lastSourcesLitUpdatedAt: string | null;
  lastSlackReminderAt: string | null;
  slackReminderThreadTs: string | null;
  detectedStageSignals: StageSuggestion[];
  forecastNotes: string;
  attorneyNotes: string;
  managerNotes: string;
  lastReviewedAt: string | null;
  liabilityValidatedAt: string | null;
  targetResolutionQuarterValidatedAt: string | null;
  minimumValueValidatedAt: string | null;
  policyLimitsValidatedAt: string | null;
  expectedLitigationValidatedAt: string | null;
  hasEverBeenLitigation: boolean;
  isActive: boolean;
  settledAmount: number | null;
  disbursedAmount: number | null;
  actualFeeValue: number | null;
  clientPhone: string | null;
  quoContactId: string | null;
  quoConversationId: string | null;
  quoPhoneNumberId: string | null;
  quoContacts: CaseQuoContact[];
  /** When status became Closed; null while Active / if never tracked. */
  closedAt: string | null;
  /** When the case entered its current stage. */
  stageEnteredAt: string | null;
  updatedAt: string;
};

export type CaseQuoContact = {
  id: string;
  quoContactId: string;
  displayName: string;
  phone: string | null;
  quoConversationId: string | null;
  quoPhoneNumberId: string | null;
  smsEnabled: boolean;
};

export type CaseSlackChannel = {
  caseNumber: string;
  slackChannelId: string | null;
  slackChannelName: string;
  topicStage: string | null;
  /** When Case Tracker last wrote/confirmed the structured topic. */
  topicSyncedAt: string | null;
  /** Last structured topic text written/confirmed (skip setTopic when unchanged). */
  topicLastWritten: string | null;
  syncedAt: string;
  updatedAt: string;
};

export type SlackReminderReason =
  | "quarterly_review"
  | "missing_quarter"
  | "missing_minimum_value"
  | "sources_lit_stale"
  | "missing_fields"
  | "validation_stale";

export type FieldReminderKey =
  | "liability"
  | "targetResolutionQuarter"
  | "minimumValue"
  | "policyLimits"
  | "expectedLitigation";

export type CaseRecord = {
  shared: SharedCase;
  tracker: TrackerEntry;
  attorney: AppUser;
  paralegal: AppUser;
  legalAssistant: AppUser | null;
};

export type TrackerComment = {
  id: string;
  caseId: string;
  authorId: string;
  authorName: string;
  type: CommentType;
  body: string;
  createdAt: string;
};

export type ActivityLogEntry = {
  id: string;
  caseId: string;
  userId: string;
  userName: string;
  action: string;
  description: string;
  createdAt: string;
};

export type GoalScope = "attorney" | "firm";

export type AttorneyGoal = {
  id: string;
  attorneyId: string;
  goalScope: GoalScope;
  year: number;
  /** Top-down target for gross disbursement dollars in the commission year. */
  annualGrossGoal: number;
  /** Top-down target for RJL attorney fees disbursed in the commission year. */
  annualRjlFeesGoal: number;
  /** RJL attorney fees disbursed must exceed this before commissions are earned. */
  commissionThreshold: number;
  commissionYearStartMonth: number;
  commissionMonthCount: number;
  monthlyGoals: Record<string, number>;
  monthlyFeeGoals: Record<string, number>;
  /** Calendar-year-only monthly targets outside the commission period. */
  calendarPlugGoals: Record<string, number>;
  calendarPlugFeeGoals: Record<string, number>;
  q1Goal: number;
  q2Goal: number;
  q3Goal: number;
  q4Goal: number;
  feeQ1Goal: number;
  feeQ2Goal: number;
  feeQ3Goal: number;
  feeQ4Goal: number;
};

export type CaseCompletionLevel = "complete" | "good" | "attention" | "critical";

export type CaseCompletionScore = {
  percent: number;
  level: CaseCompletionLevel;
  completed: number;
  total: number;
};

export type CaseTrackerSettings = {
  staleReviewThresholdDays: number;
  requiredFields: Array<keyof TrackerEntry>;
  stages: CaseStage[];
  confidenceLevels: ConfidenceLevel[];
  paralegalLimitedEditEnabled: boolean;
  quarterlyReviewThresholdDays: number;
  oneTimeRequiredFields: Array<keyof TrackerEntry | keyof SharedCase>;
  quarterlyRequiredFields: Array<keyof TrackerEntry>;
  expectedLitigationStatuses: ExpectedLitigationStatus[];
  /** Days after date signed before missing-field / field-reminder Slack posts. */
  slackFieldAlertGraceDays: number;
  /** Attorney contact IDs that should not receive Slack field-input alerts on their cases. */
  attorneySlackFieldAlertsDisabled: string[];
  /** Days between scheduled 90-day field-reminder Slack batches (default 7). */
  fieldReminderFrequencyDays: number;
  /** Central-date YYYY-MM-DD — scheduled field reminders stay quiet until this day. */
  fieldReminderNextAllowedOn: string | null;
  /**
   * Attorney contact IDs shown on the Contact scoreboard.
   * Null means the list has not been saved yet, so every attorney is shown.
   */
  contactScoreboardAttorneyIds: string[] | null;
};

export type CaseTrackerSnapshot = {
  id: string;
  quarter: string;
  capturedAt: string;
  capturedBy: string;
  entries: TrackerEntry[];
};

export type CaseBackfillImportResult = {
  totalRows: number;
  matched: number;
  updated: number;
  skipped: number;
  unmatched: string[];
  unlinked: string[];
  failed: Array<{ caseNumber: string; message: string }>;
  preview: Array<{ caseNumber: string; matched: boolean; fieldCount: number }>;
  dryRun: boolean;
};

export type TrackerUpdateInput = Partial<
  Pick<
    TrackerEntry,
    | "caseStage"
    | "estimatedSettlementValue"
    | "estimatedFeeValue"
    | "targetResolutionQuarter"
    | "confidenceLevel"
    | "sourceOfEstimate"
    | "liability"
    | "caseSize"
    | "minimumValue"
    | "referralFee"
    | "referralFeeArrangement"
    | "balanceCtaInfo"
    | "policyLimits"
    | "policyCoverage"
    | "policyCoverageValidatedAt"
    | "policyCoverageValidatedBy"
    | "policyCoverageNextDueAt"
    | "policyVerificationNotes"
    | "policyCoverageNeedsClassification"
    | "policyInfoSource"
    | "disengagementReason"
    | "disengagementNoticeConfirmedAt"
    | "disengagementNoticeConfirmedBy"
    | "expectedLitigation"
    | "sources"
    | "injuries"
    | "caseDescription"
    | "statusNotes"
    | "gvNotes"
    | "lrjNotes"
    | "lastQuarterlyCheckInAt"
    | "lastSourcesLitUpdatedAt"
    | "forecastNotes"
    | "expectedDisbursementCount"
    | "multipleDisbursementsEnabled"
    | "clientPhone"
    | "litigationEvents"
  >
> & {
  quoContactPreferences?: Array<{ id: string; smsEnabled: boolean }>;
};

/** Upcoming row from shared DocketFlow `case_events` (read-only in the tracker). */
export type DocketFlowScheduledEvent = {
  id: string;
  caseId: string;
  title: string;
  date: string;
  deadlineEndDate: string | null;
  startDateTime: string | null;
  endDateTime: string | null;
  category: string | null;
  eventKind: string | null;
  scheduleKind: "deadline" | "meeting";
  included: boolean;
  completed: boolean;
  calendarOrigin: "docketflow" | "google_ics_mirror";
  /** When the calendar row was created in DocketFlow (ISO). */
  createdAt: string | null;
  /** When the calendar row was last edited in DocketFlow (ISO). */
  updatedAt?: string | null;
  /** Other firm contacts invited on the DocketFlow event, including a covering attorney. */
  extraInternalContactIds?: string[];
};

export type DataQualityFlag = {
  id: string;
  label: string;
  severity: "warning" | "danger";
};

export type DashboardMetrics = {
  totalActiveCases: number;
  totalForecastSettlementValue: number;
  totalForecastFeeValue: number;
  settledNotDisbursedAmount: number;
  casesMissingRequiredFields: number;
  casesNotReviewedRecently: number;
  casesNeedingQuarterlyCheckIn: number;
  casesWithOutdatedValidation: number;
  casesNeedingPolicyRevalidation: number;
  stageSuggestionsOpen: number;
};
