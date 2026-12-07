import type { Metadata } from "next";
import Link from "next/link";
import { Instrument_Sans, JetBrains_Mono } from "next/font/google";
import { syncedDate } from "@/lib/catalog/load.ts";
import "./globals.css";

const instrument = Instrument_Sans({ variable: "--font-instrument", subsets: ["latin"] });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Preflight: OAuth setup for every Composio app", template: "%s · Preflight" },
  description:
    "Find out whether an app on Composio needs your own OAuth app, and get the steps to set it up. Built from Composio's public catalog.",
};

const NAV = [
  { href: "/library", label: "Library" },
  { href: "/supply", label: "Supply" },
  { href: "/evals", label: "Evals" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${instrument.variable} ${jetbrains.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="border-b border-rule">
          <nav className="mx-auto flex max-w-5xl items-baseline gap-8 px-6 py-4">
            <Link href="/" className="text-lg font-semibold tracking-tight">
              Preflight
            </Link>
            <ul className="flex gap-5 text-sm text-muted">
              {NAV.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="hover:text-ink hover:underline">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">{children}</main>
        <footer className="border-t border-rule">
          <p className="mx-auto max-w-5xl px-6 py-5 text-sm text-muted">
            Data from Composio&apos;s public docs, synced {syncedDate}. Preflight is an independent take-home
            project, not a Composio product.
          </p>
        </footer>
      </body>
    </html>
  );
}
