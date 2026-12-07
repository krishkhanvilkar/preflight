import { ImageResponse } from "next/og";
import { getToolkit } from "@/lib/catalog/load.ts";
import { computeVerdict, type VerdictKind } from "@/lib/verdict.ts";

/** The preview a shared guide link shows in Slack or a ticket: the app, and the verdict in its colour. */
export const alt = "Preflight verdict";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Same values as the --v-* variables in globals.css; the image renderer can't read CSS variables. */
const COLOR: Record<VerdictKind, { ink: string; tint: string }> = {
  nothing_to_register: { ink: "#1e7a4f", tint: "#dcefe4" },
  ship_on_managed: { ink: "#1c6e7d", tint: "#d8ecef" },
  register_app: { ink: "#9a5a00", tint: "#f5e6c6" },
  machine_to_machine: { ink: "#3a55b8", tint: "#dfe5f7" },
  no_oauth: { ink: "#586473", tint: "#e3e7ec" },
  unknown: { ink: "#8a3f3f", tint: "#f1dfdf" },
};

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const t = getToolkit((await params).slug);
  if (!t) return new Response(null, { status: 404 });
  const v = computeVerdict(t);
  const c = COLOR[v.kind];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#eef1f4", color: "#17202b", padding: 72 }}>
        <div style={{ display: "flex", fontSize: 32, fontWeight: 600, color: "#586473" }}>Preflight</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <div style={{ display: "flex", fontSize: 96, fontWeight: 700, letterSpacing: -2 }}>{t.name}</div>
          <div style={{ display: "flex", alignSelf: "flex-start", borderLeft: `12px solid ${c.ink}`, background: c.tint, color: c.ink, fontSize: 48, fontWeight: 600, padding: "14px 28px" }}>
            {v.title}
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 28, color: "#586473" }}>OAuth setup for apps on Composio, from Composio&apos;s catalog and the vendor&apos;s own docs</div>
      </div>
    ),
    size,
  );
}
