import Link from "next/link";
import { SearchForm } from "./_components/search-form.tsx";

/** A slug that isn't in Composio's catalog, or a share link that doesn't check out. */
export default function NotFound() {
  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-4xl font-semibold tracking-tight">Nothing here</h1>
      <p className="text-lg leading-relaxed text-muted">
        That app isn&apos;t in Composio&apos;s catalog under this address, or the share link was changed after it was made.
        Search by name or paste the app&apos;s URL: an app Composio doesn&apos;t list can still be researched from its own
        docs.
      </p>
      <SearchForm />
      <p>
        <Link href="/library" className="underline">
          Browse the 100-app library
        </Link>
      </p>
    </div>
  );
}
