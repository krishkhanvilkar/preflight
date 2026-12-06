/**
 * Claude Opus 5.5 list prices (USD per million tokens) and web search at $10 per 1,000.
 * Web fetch has no charge beyond tokens. Source: platform.claude.com pricing and web tool docs.
 */
const PER_MILLION = { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 } as const;
const PER_SEARCH = 10 / 1000;

export interface UsageLike {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  server_tool_use?: { web_search_requests?: number | null } | null;
}

export function costOf(u: UsageLike): number {
  const tokens =
    u.input_tokens * PER_MILLION.input +
    u.output_tokens * PER_MILLION.output +
    (u.cache_read_input_tokens ?? 0) * PER_MILLION.cacheRead +
    (u.cache_creation_input_tokens ?? 0) * PER_MILLION.cacheWrite;
  return tokens / 1_000_000 + (u.server_tool_use?.web_search_requests ?? 0) * PER_SEARCH;
}

/**
 * A per-instance daily budget. Serverless instances don't share memory, so this is a second
 * line of defence: the hard cap is the spend limit set on the API key in the Claude Console.
 */
export function createSpendTracker(dailyBudgetUsd: number) {
  let day = "";
  let spent = 0;
  let reserved = 0;
  const roll = (now: Date) => {
    const today = now.toISOString().slice(0, 10);
    if (today !== day) {
      day = today;
      spent = 0;
    }
  };
  return {
    /**
     * Holds back a worst-case cost before a run starts, so concurrent runs can't all pass the
     * check. Returns null when the day's budget can't cover it. Each finished model call adds
     * its real cost; a run that doesn't finish is charged at least the reservation.
     */
    reserve(worstCaseUsd: number, now = new Date()) {
      roll(now);
      if (spent + reserved + worstCaseUsd > dailyBudgetUsd) return null;
      reserved += worstCaseUsd;
      let actual = 0;
      let settled = false;
      return {
        add(usd: number) {
          actual += usd;
        },
        settle(completed: boolean, at = new Date()) {
          if (settled) return;
          settled = true;
          reserved -= worstCaseUsd;
          roll(at);
          spent += completed ? actual : Math.max(actual, worstCaseUsd);
        },
      };
    },
  };
}
