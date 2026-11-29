import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { papers } from "@/db/schema/papers";
import { reports } from "@/db/schema/reports";
import { hashIp } from "@/lib/security/sanitize";
import { rateLimitShared, limits } from "@/lib/security/rateLimit";
import { logger } from "@/lib/logger";
import { hideForReview } from "@/lib/papers/moderation";
import { getUserFromRequest } from "@/lib/auth/current";
import { getClientIp } from "@/lib/http";

export const dynamic = "force-dynamic";

const VALID_REASONS = new Set(["duplicate", "wrong_module", "wrong_year", "wrong_assessment_type", "corrupted", "not_paper", "other"]);

// POST /api/papers/[id]/report — one report per reporter per paper; 5 reports hide the paper until a moderator decides
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ip = getClientIp(req);
  const ipHash = hashIp(ip);

  // Signed-in students are limited per account (a whole campus shares one network); guests per network
  const reporter = await getUserFromRequest(req);
  const rl = reporter
    ? await rateLimitShared({ key: `report:u:${reporter.id}`, limit: limits.report.limit, windowMs: limits.report.windowMs })
    : await rateLimitShared({ key: `report:${ipHash.slice(0, 16)}`, limit: limits.report.limit, windowMs: limits.report.windowMs });
  const daily = reporter ? await rateLimitShared({ key: `report-day:u:${reporter.id}`, limit: 30, windowMs: 24 * 60 * 60 * 1000 }) : { allowed: true };
  if (!rl.allowed || !daily.allowed) {
    return NextResponse.json({ error: { code: "RATE_LIMITED", message: "Too many reports. Try again soon." } }, { status: 429 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: { code: "INVALID_REQUEST", message: "Invalid request." } }, { status: 400 });
  }

  const reason = String(body.reason || "").toLowerCase();
  const details = typeof body.details === "string" ? body.details.slice(0, 500) : null;

  if (!VALID_REASONS.has(reason)) {
    return NextResponse.json({ error: { code: "VALIDATION_ERROR", message: "Invalid report reason." } }, { status: 400 });
  }

  const reporterId: string | null = reporter?.id ?? null;

  try {
    const db = getDb();

    // Check paper exists and active
    const pap = await db.select().from(papers).where(eq(papers.id, id)).limit(1);
    if (pap.length === 0) return NextResponse.json({ error: { code: "NOT_FOUND", message: "Paper not found." } }, { status: 404 });
    if (pap[0].status !== "active") return NextResponse.json({ error: { code: "PAPER_DELETED", message: "This paper is no longer available." } }, { status: 410 });

    // Check duplicate report from same reporter (Spec 34) — use DB-level filter, not in-memory
    if (reporterId) {
      const existing = await db.select().from(reports).where(and(eq(reports.paperId, id), eq(reports.reporterId, reporterId))).limit(1);
      if (existing.length > 0) {
        return NextResponse.json({ error: { code: "ALREADY_REPORTED", message: "You've already reported this paper." } }, { status: 409 });
      }
    } else {
      const existing = await db.select().from(reports).where(and(eq(reports.paperId, id), eq(reports.reporterIpHash, ipHash), sql`${reports.reporterId} IS NULL`)).limit(1);
      if (existing.length > 0) {
        return NextResponse.json({ error: { code: "ALREADY_REPORTED", message: "You've already reported this paper." } }, { status: 409 });
      }
    }

    // Insert report — DB unique indexes will also enforce (Spec 34)
    try {
      await db.insert(reports).values({ paperId: id, reason: reason as any, details, reporterId, reporterIpHash: ipHash });
    } catch (e: any) {
      const msg = String(e.message || "") + String((e as any)?.cause?.message || "");
      if (msg.includes("uq_reports") || msg.includes("unique") || msg.includes("duplicate key")) {
        return NextResponse.json({ error: { code: "ALREADY_REPORTED", message: "You've already reported this paper." } }, { status: 409 });
      }
      throw e;
    }

    logger.reportActivity({ paperId: id, reason, reporterId: reporterId ? reporterId.slice(0, 8) : "ghost" });

    // Count people's reports (system notes from the upload check don't count). Only "trusted" reports can hide a
    // paper: guests, or accounts at least a day old — and they must come from at least 3 different networks, so
    // one person with a handful of fresh accounts can't take papers down.
    const cnt = await db.execute(sql`
      SELECT count(*)::int AS total,
             count(*) FILTER (WHERE r.reporter_id IS NULL OR u.created_at < now() - interval '24 hours')::int AS trusted,
             count(DISTINCT r.reporter_ip_hash) FILTER (WHERE r.reporter_id IS NULL OR u.created_at < now() - interval '24 hours')::int AS nets
      FROM reports r LEFT JOIN users u ON u.id = r.reporter_id
      WHERE r.paper_id = ${id} AND coalesce(r.reporter_ip_hash, '') NOT LIKE 'system:%'`);
    const c0 = (cnt.rows as any[])[0] ?? {};
    const reportCount = Number(c0.total ?? 0);
    const shouldHide = Number(c0.trusted ?? 0) >= 5 && Number(c0.nets ?? 0) >= 3;

    // Site-wide brake: at most 10 automatic hides an hour; beyond that reports wait for a moderator
    const brake = shouldHide ? await rateLimitShared({ key: "autohide:site", limit: 10, windowMs: 60 * 60 * 1000 }) : { allowed: false };
    if (shouldHide && !brake.allowed) logger.warn("autohide_brake_engaged", { paperId: id });

    // Hiding keeps the file until a moderator restores or removes it — reports alone never delete
    if (shouldHide && brake.allowed && (await hideForReview(id))) {
      logger.info("paper_hidden_5_reports", { paperId: id, reportCount });
      return NextResponse.json({ ok: true, hidden: true, reportCount, message: "Thanks — enough students reported this paper that it's hidden until a moderator checks it." });
    }

    return NextResponse.json({ ok: true, hidden: false, reportCount, message: "Report received. Thank you." });
  } catch (e) {
    console.error("[api/papers/[id]/report]", e);
    return NextResponse.json({ error: { code: "DB_ERROR", message: "Could not submit report." } }, { status: 500 });
  }
}
