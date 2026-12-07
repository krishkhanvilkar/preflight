/** Display names for the model ids the chain uses; anything else shows its id without the vendor prefix. */
const NAMES: Record<string, string> = {
  "gemini-3.5-flash-lite": "Gemini 3.5 Flash Lite",
  "gemini-3.8-flash": "Gemini 3.8 Flash",
  "nvidia/nemotron-3-ultra-550b-a55b": "Nemotron 3 Ultra",
  "nvidia/nemotron-3.5-lightning-30b-a3b": "Nemotron 3.5 Lightning",
  "minimaxai/minimax-m3.1-flash": "MiniMax M3.1 Flash",
  "moonshotai/kimi-k3.1-pro": "Kimi K3.1 Pro",
};

export const modelName = (id: string) => NAMES[id] ?? id.split("/").pop() ?? id;

/** Why a model handed its call on, as the end of a sentence: "Nemotron 3 Ultra took too long". */
export const FAILURE_WHY: Record<string, string> = {
  unavailable: "is overloaded",
  rate_limited: "hit its free quota",
  auth: "refused this deployment's key",
  timeout: "took too long",
  invalid_output: "returned a malformed guide",
  no_docs: "didn't recognise the app",
};
export const failureWhy = (reason: string) => FAILURE_WHY[reason] ?? "didn't answer";
