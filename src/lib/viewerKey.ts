import type { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth/current";
import { getClientIp } from "@/lib/http";
import { hashIp } from "@/lib/security/sanitize";

/** One anonymous, random device id (not per paper) so a whole campus behind one IP isn't counted as one reader. */
export const VIEWER_COOKIE = "nws_vid";

/**
 * Who is reading, for de-duplicating view/download counts: the account when signed in, else this device's
 * random id, else (cookies blocked) the network + browser. Returns a cookie value to set when it's new.
 */
export async function viewerKey(req: NextRequest): Promise<{ key: string; newCookie?: string }> {
  const user = await getUserFromRequest(req).catch(() => null);
  if (user) return { key: `u:${user.id}` };
  const vid = req.cookies.get(VIEWER_COOKIE)?.value;
  if (vid && /^[a-f0-9]{32}$/.test(vid)) return { key: `d:${vid}` };
  const fresh = crypto.randomUUID().replace(/-/g, "");
  const ua = req.headers.get("user-agent") ?? "";
  return { key: `n:${hashIp(getClientIp(req) + "|" + ua).slice(0, 24)}`, newCookie: fresh };
}

export function setViewerCookie(res: NextResponse, value?: string) {
  if (!value) return res;
  res.cookies.set(VIEWER_COOKIE, value, { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 60 * 60 * 24 * 365 });
  return res;
}
