"use client";

/** Shows what actually went wrong instead of the generic screen, and reloads the page from scratch. */
export default function AdminError({ error }: { error: Error & { digest?: string } }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-neutral-950 px-4 text-neutral-100 [font-family:system-ui,sans-serif]">
      <div className="max-w-sm space-y-3 text-center">
        <h1 className="text-lg font-semibold">Admin couldn&apos;t load</h1>
        <p className="break-words text-sm text-red-300">{error.message}{error.digest ? ` (${error.digest})` : ""}</p>
        <a href="/admin" className="inline-block rounded bg-amber-400 px-4 py-2 font-medium text-black">Reload</a>
      </div>
    </main>
  );
}
