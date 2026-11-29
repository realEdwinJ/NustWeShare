import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { papers } from "@/db/schema/papers";
import { isUuid, jsonError } from "@/lib/http";
import { rateLimitShared } from "@/lib/security/rateLimit";
import { setViewerCookie, shouldCount } from "@/lib/viewerKey";

export const dynamic = "force-dynamic";

// POST /api/papers/[id]/view — count a read; repeat reads by the same person/device within an hour count once (Spec 42).
// De-duplicated server-side so no per-paper cookies accumulate in the browser.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return jsonError("NOT_FOUND", "Paper not found.", 404);
  try {
    const c = await shouldCount(req, "view", id);
    if (!c.count) return setViewerCookie(NextResponse.json({ ok: true, deduped: true }), c.cookie);
    await getDb().update(papers).set({ views: sql`${papers.views} + 1` }).where(and(eq(papers.id, id), eq(papers.status, "active")));
    return setViewerCookie(NextResponse.json({ ok: true, deduped: false }), c.cookie);
  } catch (e) {
    console.error("[api/papers/[id]/view]", e);
    return jsonError("DB_ERROR", "Could not track view.", 500);
  }
}
