"use client";

import { useState } from "react";
import type { ProbeResult } from "@/lib/probe.ts";

type State = { status: "idle" } | { status: "checking" } | { status: "done"; result: ProbeResult } | { status: "error"; message: string };

/**
 * Reads a provider's published OAuth metadata (RFC 9728 / RFC 8414 / OpenID discovery)
 * through /api/probe. Read-only: it never registers a client or sends credentials.
 */
export function ProbePanel({ defaultUrl = "" }: { defaultUrl?: string }) {
  const [url, setUrl] = useState(defaultUrl);
  const [state, setState] = useState<State>({ status: "idle" });

  async function check(event: React.FormEvent) {
    event.preventDefault();
    setState({ status: "checking" });
    try {
      const res = await fetch(`/api/probe?url=${encodeURIComponent(url)}`);
      const body = await res.json();
      if (!res.ok) setState({ status: "error", message: body.error ?? `Check failed (${res.status})` });
      else setState({ status: "done", result: body as ProbeResult });
    } catch {
      setState({ status: "error", message: "Couldn't reach the check. Try again in a moment." });
    }
  }

  return (
    <div>
      <form onSubmit={check} className="flex max-w-xl gap-2">
        <label htmlFor="probe-url" className="sr-only">
          Provider URL
        </label>
        <input
          id="probe-url"
          type="url"
          required
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://mcp.example.com/mcp"
          className="min-w-0 flex-1 rounded-sm border border-rule bg-surface px-3 py-2 font-mono text-sm"
        />
        <button
          type="submit"
          disabled={state.status === "checking"}
          className="rounded-sm border border-ink px-4 py-2 text-sm font-medium hover:bg-ink hover:text-paper disabled:opacity-60"
        >
          {state.status === "checking" ? "Checking…" : "Check metadata"}
        </button>
      </form>
      <div aria-live="polite" className="mt-4 text-sm">
        {state.status === "error" && <p className="text-[var(--v-unknown)]">{state.message}</p>}
        {state.status === "done" && <ProbeSummary result={state.result} />}
      </div>
    </div>
  );
}

function ProbeSummary({ result }: { result: ProbeResult }) {
  if (result.error) return <p className="text-[var(--v-unknown)]">{result.error}</p>;
  if (!result.found) {
    return (
      <p className="max-w-prose text-muted">
        No OAuth metadata is published at {new URL(result.url).origin}. That doesn&apos;t mean the provider has no OAuth;
        it means it doesn&apos;t advertise it, so its setup has to come from its developer docs.
      </p>
    );
  }
  const rows: [string, string][] = [
    ["Self-registration (DCR)", result.supportsDcr ? `Yes, at ${result.registrationEndpoint}` : "No"],
    ["Client ID Metadata Documents", result.supportsCimd ? "Yes" : "Not advertised"],
    ["Authorization server", result.authorizationServer ?? ""],
    ["Read from", result.documentUrl ?? ""],
    ["Scopes", result.scopes.join(", ") || "Not listed"],
    ["Checked", new Date(result.checkedAt).toUTCString()],
  ];
  return (
    <dl className="grid max-w-3xl grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-2">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="font-mono text-xs leading-5 break-all">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
