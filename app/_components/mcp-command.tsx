"use client";

import { useSyncExternalStore } from "react";
import { CopyButton } from "./copy-button.tsx";

const noSubscribe = () => () => {};

/** The command to add this site's MCP server to Claude Code, with this site's own address in it. */
export function McpCommand() {
  // The address is only known in the browser; the server render shows the path alone.
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  const command = `claude mcp add --transport http preflight ${origin}/api/mcp`;
  return (
    <div className="flex max-w-3xl items-center gap-2">
      <code className="min-w-0 flex-1 overflow-x-auto rounded-sm border border-rule bg-surface px-3 py-2 font-mono text-sm whitespace-nowrap">
        {command}
      </code>
      <CopyButton text={command} />
    </div>
  );
}
