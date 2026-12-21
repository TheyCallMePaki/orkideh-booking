'use client'

import {
  startTransition, useActionState, useEffect, useRef, type FormEvent, type ReactNode,
} from 'react'
import type { ActionState } from '@/lib/admin-forms'

/**
 * The one form shell every admin add/save form uses.
 *
 * The action RETURNS its outcome — `{ ok: true }` or `{ error }` — and this
 * renders it under the submit button. It does not catch anything: a thrown
 * server-action error reaches the client as a digest only in a production
 * build (React redacts the message), so a message that has to be read must
 * travel as a return value. See `asActionState` in `src/lib/admin-forms.ts`.
 *
 * Submits through `onSubmit`, not `<form action>`: React resets every
 * uncontrolled field the moment a form action settles, whatever it returned,
 * so a refused submit would wipe seven typed fields along with showing why.
 * Dispatching the `useActionState` action inside `startTransition` keeps the
 * pending flag and the returned state and skips that reset; the form is then
 * reset here, explicitly, only on `ok` — an add form goes blank, an edit form
 * falls back to its (revalidated) defaults. Proven on a production build.
 *
 * Imports only a type from the server side. The action arrives as a prop from
 * the server page, which is the one way a client component may hold one.
 */
export function AdminForm({
  action,
  submitLabel,
  children,
  className,
  cancelHref,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>
  submitLabel: string
  children: ReactNode
  className?: string
  /** Rendered as «انصراف» beside the button — the edit forms use it. */
  cancelHref?: string
}) {
  const formRef = useRef<HTMLFormElement>(null)
  const [state, dispatch, pending] = useActionState(action, {} as ActionState)

  useEffect(() => {
    if (state.ok) formRef.current?.reset()
  }, [state])

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(() => dispatch(fd))
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} className={className ?? 'flex w-full min-w-0 flex-col gap-4'}>
      {children}
      <div className="flex w-full min-w-0 flex-col gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={pending}
            className="self-start rounded-card bg-accent px-5 py-2 font-medium text-on-accent outline-offset-2 hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
          >
            {pending ? 'در حال ذخیره…' : submitLabel}
          </button>
          {cancelHref && (
            <a
              href={cancelHref}
              className="self-start text-sm text-soft outline-offset-2 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              انصراف
            </a>
          )}
          {state.ok && !pending && <span className="text-sm text-soft">ذخیره شد</span>}
        </div>
        {state.error && !pending && (
          <p role="alert" className="text-sm text-danger">{state.error}</p>
        )}
      </div>
    </form>
  )
}
