import { VIEWER_COOKIE, viewerKey } from "@/lib/viewerKey";
import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { papers } from "@/db/schema/papers";
import { modules } from "@/db/schema/modules";
import { getCanonicalFile } from "@/lib/papers/canonical";
import { serveStoredFile } from "@/lib/r2/serve";
import { downloadFilename } from "@/lib/papers/format";
import { getClientIp, isUuid, jsonError } from "@/lib/http";
import { rateLimitShared } from "@/lib/security/rateLimit";
import { hashIp } from "@/lib/security/sanitize";
import { handleMissingFile } from "@/lib/papers/moderation";

function wantsHtml(req: NextRequest) {
  return (req.headers.get("accept") || "").includes("text/html") && !req.headers.get("range");
}

/** Unknown paper: browsers land on the site's 404 page instead of raw JSON. */
function notFoundResponse(req: NextRequest, id: string) {
  if (wantsHtml(req)) return NextResponse.redirect(new URL(isUuid(id) ? `/papers/${id}` : "/not-found", req.url), 303);
  return jsonError("NOT_FOUND", "Paper not found.", 404);
}

/** Browsers get sent back to the paper page with an explanation; API clients get JSON. */
function missingResponse(req: NextRequest, id: string) {
  if ((req.headers.get("accept") || "").includes("text/html") && !req.headers.get("range")) {
    return NextResponse.redirect(new URL(`/papers/${id}?missing=1`, req.url), 303);
  }
  return jsonError("FILE_MISSING", "This paper's file is missing from storage. It has been hidden until someone re-uploads it.", 404);
}

export const dynamic = "force-dynamic";

// GET /api/papers/[id]/download — streams the PDF as an attachment with a clean filename (Spec 88).
// Counts one download per browser per hour; range continuations (resumed downloads) are not re-counted.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return notFoundResponse(req, id);
  try {
    const db = getDb();
    const rows = await db
      .select({ status: papers.status, academicYear: papers.academicYear, semester: papers.semester, assessmentType: papers.assessmentType, assessmentNumber: papers.assessmentNumber, moduleCode: modules.code })
      .from(papers)
      .innerJoin(modules, eq(papers.moduleId, modules.id))
      .where(eq(papers.id, id))
      .limit(1);
    const p = rows[0];
    if (!p) return notFoundResponse(req, id);
    if (p.status === "deleted") return wantsHtml(req) ? NextResponse.redirect(new URL(`/papers/${id}`, req.url), 303) : jsonError("PAPER_DELETED", "This paper is no longer available.", 410);
    if (p.status !== "active") return missingResponse(req, id);
    const file = await getCanonicalFile(id);
    if (!file) return missingResponse(req, id);

    const range = req.headers.get("range");
    const isContinuation = !!range && !/^bytes=0-/.test(range);

    const name = req.nextUrl.searchParams.get("name") === "original" ? file.originalFilename : downloadFilename(p);
    const res = await serveStoredFile(req, file.r2ObjectKey, { disposition: "attachment", filename: name, cacheControl: "private, no-cache" });
    if (res.status === 404) {
      await handleMissingFile(id).catch(() => {});
      return missingResponse(req, id);
    }
    // Count only real, successful downloads; repeats by the same person/device within an hour count once.
    // De-duplicated server-side (no per-paper cookies piling up in the browser).
    if (!isContinuation && (res.status === 200 || res.status === 206)) {
      const who = await viewerKey(req);
      const first = await rateLimitShared({ key: `dl:${who.key}:${id}`, limit: 1, windowMs: 60 * 60 * 1000 });
      if (who.newCookie) res.headers.append("Set-Cookie", `${VIEWER_COOKIE}=${who.newCookie}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`);
      if (first.allowed) await db.update(papers).set({ downloads: sql`${papers.downloads} + 1` }).where(eq(papers.id, id));
    }
    return res;
  } catch (e) {
    console.error("[api/papers/[id]/download]", e);
    return jsonError("DB_ERROR", "Could not prepare download.", 500);
  }
}
