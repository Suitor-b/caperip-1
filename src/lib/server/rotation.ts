import { and, eq, gt, lt, sql } from "drizzle-orm";
import { db } from "./db";
import { codes } from "./db/schema";
import type { Code } from "./db/schema";

const IMPRESSION_CAP = 10;
const REPORT_CAP = 10;
const CLAIM_CAP = 5;

export async function pickCode(excludeId?: number): Promise<Code | null> {
  const active = and(eq(codes.status, "active"), gt(codes.expiresAt, new Date()));
  const rows = await db.select().from(codes).where(active);

  // Weighted random without PostgreSQL's ln()/random(): the original sampled
  // key = -ln(U) * weight, where a lower key wins. Reproduce it in JS, which
  // also keeps the query simple for D1.
  let best: Code | null = null;
  let bestKey = Number.POSITIVE_INFINITY;
  for (const row of rows) {
    if (excludeId != null && row.id === excludeId) continue;
    const weight =
      (Math.min(row.impressions, IMPRESSION_CAP) + 1) *
      (Math.min(row.reportCount, REPORT_CAP) + 1) *
      (Math.min(row.claimedCount, CLAIM_CAP) + 1);
    const u = Math.random() || Number.EPSILON;
    const key = -Math.log(u) * weight;
    if (key < bestKey) {
      bestKey = key;
      best = row;
    }
  }
  return best;
}

export async function poolStats(): Promise<{
  count: number;
  updatedAt: string | null;
}> {
  const rows = await db
    .select({
      count: sql<number>`count(*)`,
      updatedAt: sql<
        string | null
      >`strftime('%Y-%m-%dT%H:%M:%SZ', max(${codes.submittedAt}) / 1000, 'unixepoch')`,
    })
    .from(codes)
    .where(and(eq(codes.status, "active"), gt(codes.expiresAt, new Date())));
  return { count: rows[0]?.count ?? 0, updatedAt: rows[0]?.updatedAt ?? null };
}

export async function bumpImpression(codeId: number): Promise<void> {
  await db
    .update(codes)
    .set({ impressions: sql`${codes.impressions} + 1` })
    .where(eq(codes.id, codeId));
}

export async function bumpClaim(codeId: number): Promise<void> {
  await db
    .update(codes)
    .set({ claimedCount: sql`${codes.claimedCount} + 1` })
    .where(eq(codes.id, codeId));
}

export async function sweepExpired(): Promise<void> {
  await db.delete(codes).where(lt(codes.expiresAt, new Date()));
}
