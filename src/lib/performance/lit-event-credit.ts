import { hasContactRole } from "@/lib/contacts/roles";
import { type PerformanceDeliverableType } from "@/lib/performance/types";
import { type AppUser, type DocketFlowScheduledEvent } from "@/lib/types";

/** Attorney attendance credit: the person who completed the appearance. */
export const LIT_ATTENDANCE_TYPES: PerformanceDeliverableType[] = [
  "deposition",
  "mediation",
  "hearing",
  "hearing_trial",
];

export function isLitAttendanceType(type: string | null | undefined): type is PerformanceDeliverableType {
  return LIT_ATTENDANCE_TYPES.includes(type as PerformanceDeliverableType);
}

/** DocketFlow titles use initials the stored name itself does not produce. */
const TITLE_INITIAL_OVERRIDES: Record<string, string[]> = {
  erin: ["EH"],
  "erin hamilton": ["EH"],
  mike: ["MT"],
  matt: ["MR"],
  "matt ray": ["MR"],
};

function titleInitialOverrides(name: string) {
  const key = name.trim().toLowerCase();
  const first = key.split(/\s+/)[0] ?? "";
  return [
    ...(TITLE_INITIAL_OVERRIDES[key] ?? []),
    ...(first && first !== key ? TITLE_INITIAL_OVERRIDES[first] ?? [] : []),
  ];
}

export function attorneyHasLeftFirm(user: Pick<AppUser, "listed" | "role" | "roles">) {
  return user.listed === false && hasContactRole(user, "attorney");
}

export function departedAttorneyIds(users: Array<Pick<AppUser, "id" | "listed" | "role" | "roles">>) {
  return new Set(users.filter(attorneyHasLeftFirm).map((user) => user.id));
}

export function titleAttorneySuffix(title: string | null | undefined) {
  const match = (title ?? "").trim().match(/\s[-–—]\s*([A-Za-z]{2,3})\s*$/);
  return match?.[1]?.toUpperCase() ?? null;
}

function nameTitleInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 3) return [parts.map((part) => part[0] ?? "").join("").toUpperCase()];
  if (parts.length === 2) return [`${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase()];
  return [];
}

/** Current attorneys only. A suffix shared by two people is left unmapped. */
export function currentAttorneyIdsByTitleInitials(
  users: Array<Pick<AppUser, "id" | "name" | "listed" | "role" | "roles">>,
) {
  const owners = new Map<string, string[]>();
  for (const user of users) {
    if (!hasContactRole(user, "attorney") || user.listed === false) continue;
    const initials = [
      ...nameTitleInitials(user.name),
      ...titleInitialOverrides(user.name),
    ];
    for (const initial of new Set(initials)) {
      const list = owners.get(initial) ?? [];
      list.push(user.id);
      owners.set(initial, list);
    }
  }
  const unique = new Map<string, string>();
  for (const [initial, ids] of owners) {
    if (ids.length === 1) unique.set(initial, ids[0]!);
  }
  return unique;
}

export function departedAttorneyInitials(
  users: Array<Pick<AppUser, "id" | "name" | "listed" | "role" | "roles">>,
) {
  const initials = new Set<string>();
  for (const user of users) {
    if (!attorneyHasLeftFirm(user)) continue;
    for (const initial of nameTitleInitials(user.name)) initials.add(initial);
    for (const initial of titleInitialOverrides(user.name)) initials.add(initial);
  }
  return initials;
}

/**
 * Lit-event credit for a case whose assigned attorney has left and has not been reassigned.
 * DocketFlow title initials are the source of truth (EH, RT, MT). Extra attendees are used
 * only when the title has no attorney suffix. A suffix that still names the departed attorney
 * stays with that attorney until the calendar is updated.
 * Settlements and disbursements stay on the assigned attorney.
 */
export function coveringAttorneyForLitEvent(input: {
  assignedAttorneyId: string | null | undefined;
  departedAttorneyIds: Set<string>;
  departedInitials: Set<string>;
  currentAttorneyIdsByInitials: Map<string, string>;
  currentAttorneyIds: Set<string>;
  event: Pick<DocketFlowScheduledEvent, "title" | "extraInternalContactIds">;
}): string | null {
  const assigned = input.assignedAttorneyId?.trim() || null;
  if (!assigned || !input.departedAttorneyIds.has(assigned)) return assigned;

  const suffix = titleAttorneySuffix(input.event.title);
  if (suffix) {
    const current = input.currentAttorneyIdsByInitials.get(suffix);
    if (current) return current;
    if (input.departedInitials.has(suffix)) return assigned;
  }

  const extras = [...new Set(input.event.extraInternalContactIds ?? [])].filter(
    (id) => id !== assigned && input.currentAttorneyIds.has(id),
  );
  if (!suffix && extras.length === 1) return extras[0]!;
  return assigned;
}

export function litCreditContext(users: AppUser[]) {
  return {
    departedAttorneyIds: departedAttorneyIds(users),
    departedInitials: departedAttorneyInitials(users),
    currentAttorneyIdsByInitials: currentAttorneyIdsByTitleInitials(users),
    currentAttorneyIds: new Set(
      users.filter((user) => hasContactRole(user, "attorney") && user.listed !== false).map((user) => user.id),
    ),
  };
}

export function litEventCreditAttorneyId(input: {
  assignedAttorneyId: string | null | undefined;
  users: AppUser[];
  event: Pick<DocketFlowScheduledEvent, "title" | "extraInternalContactIds"> | null;
}) {
  if (!input.event) return input.assignedAttorneyId ?? null;
  const currentAttorneyIds = new Set(
    input.users.filter((user) => hasContactRole(user, "attorney") && user.listed !== false).map((user) => user.id),
  );
  return coveringAttorneyForLitEvent({
    assignedAttorneyId: input.assignedAttorneyId,
    departedAttorneyIds: departedAttorneyIds(input.users),
    departedInitials: departedAttorneyInitials(input.users),
    currentAttorneyIdsByInitials: currentAttorneyIdsByTitleInitials(input.users),
    currentAttorneyIds,
    event: input.event,
  });
}
