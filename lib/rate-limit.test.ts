import { describe, expect, test } from "vitest";
import { createRateLimiter } from "./rate-limit.ts";

describe("createRateLimiter", () => {
  test("allows up to the limit in a window, then refuses", () => {
    const limit = createRateLimiter({ limit: 2, windowMs: 1000 });
    expect(limit("a", 0).allowed).toBe(true);
    expect(limit("a", 10).allowed).toBe(true);
    const third = limit("a", 20);
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSeconds).toBe(1);
  });

  test("counts each key separately", () => {
    const limit = createRateLimiter({ limit: 1, windowMs: 1000 });
    expect(limit("a", 0).allowed).toBe(true);
    expect(limit("b", 0).allowed).toBe(true);
  });

  test("starts a fresh window once the old one has passed", () => {
    const limit = createRateLimiter({ limit: 1, windowMs: 1000 });
    limit("a", 0);
    expect(limit("a", 500).allowed).toBe(false);
    expect(limit("a", 1000).allowed).toBe(true);
  });

  test("forgets old keys so memory stays bounded", () => {
    const limit = createRateLimiter({ limit: 1, windowMs: 1000, maxKeys: 2 });
    limit("a", 0);
    limit("b", 0);
    limit("c", 0);
    expect(limit("a", 1).allowed).toBe(true);
  });
});
