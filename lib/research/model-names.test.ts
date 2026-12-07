import { describe, expect, test } from "vitest";
import { failureWhy, modelName } from "./model-names.ts";

describe("modelName", () => {
  test("names the chain's models the way their makers do, and strips the vendor prefix from others", () => {
    expect(modelName("nvidia/nemotron-3-ultra-550b-a55b")).toBe("Nemotron 3 Ultra");
    expect(modelName("gemini-3.5-flash-lite")).toBe("Gemini 3.5 Flash Lite");
    expect(modelName("mistralai/mistral-large-4-1t-a52b")).toBe("mistral-large-4-1t-a52b");
  });

  test("says why a model handed its call on, with a safe default", () => {
    expect(failureWhy("rate_limited")).toBe("hit its free quota");
    expect(failureWhy("something new")).toBe("didn't answer");
  });
});
