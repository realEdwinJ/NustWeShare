import { createHmac, timingSafeEqual } from "crypto";
import type { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth/current";
import { getClientIp } from "@/lib/http";
import { hashIp } from "@/lib/security/sanitize";
import { rateLimitShared } from "@/lib/security/rateLimit";

/** One anonymous, random device id (not per paper) so a whole campus behind one IP isn't counted as one reader. */
export const VIEWER_COOKIE = "nws_vid";
const MAX_AGE = 60 * 60 * 24 * 365;
/** Most distinct readers one network can add to a paper per hour — caps cookie-cycling inflation. */
const NETWORK_CEILING = 40;

async function secret() {
  const { getEnv } = await import("@/lib/env");
  return getEnv().APP_SECRET;
}
const sign = (id: string, key: string) => createHmac("sha256", key).update(`vid:${id}`).digest("base64url").slice(0, 22);

/** Signed so ids can't be invented client-side: "<32 hex>.<sig>" */
async function verify(value: string | undefined): Promise<string | null> {
  if (!value) return null;
  const [id, sig] = value.split(".");
  if (!id || !sig || !/^[a-f0-9]{32}$/.test(id)) return null;
  const expected = sign(id, await secret());
  const a = Buffer.from(sig), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b) ? id : null;
}

/**
 * Count one read/download per person per paper per hour: by account when signed in, else by this device's signed
 * id. A first visit (no cookie yet) also registers the new device id, so the refresh that follows isn't counted
 * again. Every network is capped at NETWORK_CEILING counted readers per paper per hour.
 * Returns whether to count, and a cookie to set for a new device.
 */
export async function shouldCount(req: NextRequest, kind: "view" | "dl", paperId: string): Promise<{ count: boolean; cookie?: string }> {
  const hour = 60 * 60 * 1000;
  const user = await getUserFromRequest(req).catch(() => null);
  let key: string;
  let cookie: string | undefined;
  let extraKey: string | null = null;
  if (user) key = `u:${user.id}`;
  else {
    const vid = await verify(req.cookies.get(VIEWER_COOKIE)?.value);
    if (vid) key = `d:${vid}`;
    else {
      const fresh = crypto.randomUUID().replace(/-/g, "");
      cookie = `${fresh}.${sign(fresh, await secret())}`;
      // Cookie-less clients: dedupe on network + browser, and pre-register the new id for the next request
      key = `n:${hashIp(getClientIp(req) + "|" + (req.headers.get("user-agent") ?? "")).slice(0, 24)}`;
      extraKey = `d:${fresh}`;
    }
  }
  const first = await rateLimitShared({ key: `${kind}:${key}:${paperId}`, limit: 1, windowMs: hour });
  if (extraKey) await rateLimitShared({ key: `${kind}:${extraKey}:${paperId}`, limit: 1, windowMs: hour });
  if (!first.allowed) return { count: false, cookie };
  const net = await rateLimitShared({ key: `${kind}-net:${hashIp(getClientIp(req)).slice(0, 16)}:${paperId}`, limit: NETWORK_CEILING, windowMs: hour });
  return { count: net.allowed, cookie };
}

export function viewerCookieHeader(value: string) {
  return `${VIEWER_COOKIE}=${value}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Lax`;
}

export function setViewerCookie(res: NextResponse, value?: string) {
  if (value) res.headers.append("Set-Cookie", viewerCookieHeader(value));
  return res;
}
