import type { CatalogToolkit } from "../catalog/types.ts";
import type { ResearchSubject } from "./prompts.ts";

const MAX_NAME_LENGTH = 60;
const NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} .&+'-]*$/u;

export type ParsedRequest = { ok: true; subject: ResearchSubject } | { ok: false; error: string };

/** Body is { slug } for a catalog toolkit, or { name } for an app Composio doesn't list. */
export function parseResearchRequest(
  body: unknown,
  getToolkit: (slug: string) => CatalogToolkit | undefined,
): ParsedRequest {
  const b = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  if (typeof b.slug === "string") {
    const toolkit = getToolkit(b.slug);
    return toolkit ? { ok: true, subject: { kind: "toolkit", toolkit } } : { ok: false, error: `No toolkit called "${b.slug.slice(0, 40)}".` };
  }
  if (typeof b.name === "string") {
    const name = b.name.trim().replace(/[ \t]+/g, " ");
    if (name.length === 0 || name.length > MAX_NAME_LENGTH || !NAME_PATTERN.test(name)) {
      return { ok: false, error: `Enter an app name of up to ${MAX_NAME_LENGTH} letters, numbers and spaces.` };
    }
    return { ok: true, subject: { kind: "name", name } };
  }
  return { ok: false, error: "Send a toolkit slug or an app name." };
}

export const subjectKey = (s: ResearchSubject) =>
  s.kind === "toolkit" ? `toolkit:${s.toolkit.slug}` : `name:${s.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "")}`;

/** Finished results, so the same app isn't paid for twice in a day. Per server instance. */
export function createResultCache<T>({ ttlMs, maxEntries }: { ttlMs: number; maxEntries: number }) {
  const entries = new Map<string, { value: T; at: number }>();
  return {
    get(key: string, now = Date.now()): T | undefined {
      const hit = entries.get(key);
      if (!hit) return undefined;
      if (now - hit.at > ttlMs) {
        entries.delete(key);
        return undefined;
      }
      return hit.value;
    },
    set(key: string, value: T, now = Date.now()) {
      entries.delete(key);
      if (entries.size >= maxEntries) {
        const oldest = entries.keys().next().value;
        if (oldest !== undefined) entries.delete(oldest);
      }
      entries.set(key, { value, at: now });
    },
  };
}

/** One Server-Sent Events frame. */
export const sseFrame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

/** Splits a text buffer into complete SSE frames; returns the frames and the unfinished tail. */
export function parseSseFrames(buffer: string): { frames: { event: string; data: unknown }[]; rest: string } {
  const parts = buffer.split("\n\n");
  const rest = parts.pop() ?? "";
  const frames = parts.flatMap((part) => {
    const event = /^event: (.*)$/m.exec(part)?.[1];
    const data = /^data: (.*)$/m.exec(part)?.[1];
    if (!event || data === undefined) return [];
    try {
      return [{ event, data: JSON.parse(data) as unknown }];
    } catch {
      return [];
    }
  });
  return { frames, rest };
}
