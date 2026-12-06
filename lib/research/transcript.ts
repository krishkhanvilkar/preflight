/**
 * Reads what the research call did from its content blocks: what it searched for, which pages
 * it actually got back, and its notes. Only successful results count as retrieved.
 */
export interface Transcript {
  searches: string[];
  fetched: string[];
  retrievedUrls: string[];
  notes: string;
}

type Block = { readonly type: string };
const fields = (b: Block) => b as unknown as Record<string, unknown>;

const asRecord = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

export function searchQueryOf(block: Block): string | null {
  const b = fields(block);
  if (b.type !== "server_tool_use" || b.name !== "web_search") return null;
  const q = asRecord(b.input)?.query;
  return typeof q === "string" ? q : null;
}

export function fetchUrlOf(block: Block): string | null {
  const b = fields(block);
  if (b.type !== "server_tool_use" || b.name !== "web_fetch") return null;
  const url = asRecord(b.input)?.url;
  return typeof url === "string" ? url : null;
}

export function readTranscript(blocks: readonly Block[]): Transcript {
  const searches: string[] = [];
  const fetched: string[] = [];
  const retrieved = new Set<string>();
  const notes: string[] = [];

  for (const block of blocks) {
    const b = fields(block);
    const query = searchQueryOf(block);
    if (query) searches.push(query);

    if (b.type === "web_search_tool_result" && Array.isArray(b.content)) {
      for (const r of b.content) {
        const url = asRecord(r)?.url;
        if (typeof url === "string") retrieved.add(url);
      }
    }
    if (b.type === "web_fetch_tool_result") {
      const result = asRecord(b.content);
      if (result?.type === "web_fetch_result" && typeof result.url === "string") {
        fetched.push(result.url);
        retrieved.add(result.url);
      }
    }
    if (b.type === "text" && typeof b.text === "string") notes.push(b.text);
  }

  return { searches, fetched, retrievedUrls: [...retrieved], notes: notes.join("").trim() };
}
