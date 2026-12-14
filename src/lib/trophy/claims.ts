import type { TrophyWall } from "./wall";
import { winKey } from "./showcase";

export type ClaimRequest = {
  action: "check" | "claim";
  collection: "personal" | "firm";
  keys: string[];
};

export function parseClaimRequest(body: unknown): ClaimRequest | undefined {
  if (body === null || typeof body !== "object") return;
  const { action, collection, keys } = body as Partial<ClaimRequest>;
  if (action !== "check" && action !== "claim") return;
  if (collection !== "personal" && collection !== "firm") return;
  if (!Array.isArray(keys) || !keys.length || keys.length > 100) return;
  if (!keys.every(k => typeof k === "string" && k.length <= 180 &&
    /^[a-z0-9_-]+\/\d{4}-\d{2}-\d{2}\/\d+$/.test(k))) return;
  return { action, collection, keys: [...new Set(keys)] };
}

// Derive eligibility from the viewer's own server-side wall. An administrator's
// ability to inspect another employee's awards never transfers to claims.
export function eligibleClaim(wall: TrophyWall, request: ClaimRequest) {
  if (request.collection === "personal" && wall.person.id !== wall.viewerId) return false;
  const eligible = new Set(wall[request.collection].map(winKey).filter(Boolean));
  return request.keys.every(key => eligible.has(key));
}
