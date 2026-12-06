import Form from "next/form";

/**
 * A plain GET form, so search works before JavaScript loads and every result has a URL.
 * `sentence` renders the hero version, where the input sits inside the question.
 */
export function SearchForm({ defaultValue = "", sentence = false }: { defaultValue?: string; sentence?: boolean }) {
  if (sentence) {
    return (
      <Form action="/search" className="max-w-4xl">
        <label htmlFor="q" className="block text-4xl leading-[1.15] font-semibold tracking-tight md:text-6xl">
          Do I need my own OAuth app for
        </label>
        <div className="mt-3 flex flex-wrap items-end gap-4">
          <input
            id="q"
            name="q"
            required
            defaultValue={defaultValue}
            placeholder="Gmail, Attio MCP, vercel.com…"
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1 border-b-2 border-ink bg-transparent pb-1 text-4xl font-semibold tracking-tight placeholder:text-muted/50 focus:outline-none focus-visible:border-[var(--focus)] md:text-6xl"
          />
          <button type="submit" className="rounded-sm bg-ink px-5 py-3 text-base font-medium text-paper hover:bg-ink/85">
            Check
          </button>
        </div>
      </Form>
    );
  }
  return (
    <Form action="/search" className="flex max-w-xl gap-2">
      <label htmlFor="q" className="sr-only">
        App name or URL
      </label>
      <input
        id="q"
        name="q"
        required
        defaultValue={defaultValue}
        placeholder="App name or URL"
        autoComplete="off"
        className="min-w-0 flex-1 rounded-sm border border-rule bg-surface px-3 py-2"
      />
      <button type="submit" className="rounded-sm bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-ink/85">
        Check
      </button>
    </Form>
  );
}
