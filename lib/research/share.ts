import { createHmac, timingSafeEqual } from "node:crypto";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import type { ResearchResult } from "./pipeline.ts";
import { subjectName, type ResearchSubject } from "./prompts.ts";

/** Longest token accepted, which keeps share links well inside common URL limits. */
const MAX_TOKEN_LENGTH = 12_000;

/**
 * A researched guide travels inside its own share link: compressed, then signed with a server
 * secret so nobody can hand out a doctored guide under Preflight's name. No database needed.
 */
const sign = (body: string, secret: string) => createHmac("sha256", secret).update(body).digest("base64url");

export function signShare(payload: unknown, secret: string): string {
  const body = deflateRawSync(Buffer.from(JSON.stringify(payload)), { level: 9 }).toString("base64url");
  return `${body}.${sign(body, secret)}`;
}

/** What a share link carries: the subject's name and slug, and the finished research. */
export interface SharedResearch {
  slug: string | null;
  name: string;
  result: ResearchResult;
}

/** The link to a researched guide, or null when no signing secret is configured. */
export function sharePath(subject: ResearchSubject, result: ResearchResult, secret: string | undefined): string | null {
  if (!secret) return null;
  const slug = subject.kind === "toolkit" ? subject.toolkit.slug : null;
  const payload: SharedResearch = { slug, name: subjectName(subject), result };
  const token = signShare(payload, secret);
  if (token.length > MAX_TOKEN_LENGTH) return null;
  return slug ? `/g/${slug}?r=${token}` : `/s?r=${token}`;
}

/** A share token's research, if the token is ours and unedited. */
export function readSharedResearch(token: string | undefined, secret: string | undefined): SharedResearch | null {
  if (!token || !secret) return null;
  const shared = verifyShare<SharedResearch>(token, secret);
  const ok =
    shared &&
    typeof shared.name === "string" &&
    (shared.slug === null || typeof shared.slug === "string") &&
    typeof shared.result?.guide?.summary === "string";
  return ok ? shared : null;
}

export function verifyShare<T = unknown>(token: string, secret: string): T | null {
  if (token.length > MAX_TOKEN_LENGTH) return null;
  const [body, sig, extra] = token.split(".");
  if (!body || !sig || extra !== undefined) return null;
  const expected = Buffer.from(sign(body, secret));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    return JSON.parse(inflateRawSync(Buffer.from(body, "base64url"), { maxOutputLength: 200_000 }).toString()) as T;
  } catch {
    return null;
  }
}
