'use client'

/**
 * The crash-only fallback for /admin.
 *
 * Nothing that a منشی is meant to read arrives here any more: every form
 * action returns its refusal as `{ error }` and `AdminForm` / `ActionButton`
 * render it inline. What still reaches this boundary is a genuine failure —
 * and in a production build React forwards only `error.digest` for a thrown
 * server error, never `error.message`. So this shows a fixed line and the
 * digest, which is the string to match against the server log. The button
 * calls `retry` (refresh, then re-render), never `reset`, which re-renders the
 * same failed payload.
 */
export default function AdminError({
  error,
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  return (
    <div className="flex w-full min-w-0 flex-col items-start gap-3 rounded-card border border-line bg-panel p-4">
      <p className="text-danger">یه مشکلی پیش اومد. دوباره تلاش کن یا به پشتیبانی بگو</p>
      {error.digest && (
        <p className="text-xs text-soft" dir="ltr">
          {error.digest}
        </p>
      )}
      <button
        type="button"
        onClick={() => retry()}
        className="self-start rounded-card border border-line bg-ground px-4 py-2 text-sm text-ink outline-offset-2 hover:bg-ground/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      >
        دوباره امتحان کن
      </button>
    </div>
  )
}
