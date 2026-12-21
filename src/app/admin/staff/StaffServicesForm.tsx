'use client'

import { useState, useTransition } from 'react'
import { saveStaffServices } from './actions'

/**
 * Imports only the one action it calls. The action RETURNS `{ ok } | { error }`
 * — nothing is caught here, because a thrown server-action error arrives as
 * a digest only in a production build (see `AdminForm`).
 */
export function StaffServicesForm({
  staffId,
  services,
  assignedServiceIds,
}: {
  staffId: string
  services: { id: string; name: string }[]
  assignedServiceIds: string[]
}) {
  const [checked, setChecked] = useState<Set<string>>(() => new Set(assignedServiceIds))
  const [isPending, startTransition] = useTransition()
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function toggle(id: string) {
    setSaved(false)
    setChecked((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function submit() {
    startTransition(async () => {
      const result = await saveStaffServices(staffId, Array.from(checked))
      setError(result.error ?? null)
      setSaved(Boolean(result.ok))
    })
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-2">
      <p className="text-sm font-medium text-ink">سرویس‌هایی که انجام می‌دهد</p>
      <div className="flex w-full min-w-0 flex-wrap gap-x-4 gap-y-2">
        {services.map((s) => (
          <label key={s.id} className="flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={checked.has(s.id)}
              onChange={() => toggle(s.id)}
              className="h-4 w-4 accent-[var(--accent)] outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            />
            {s.name}
          </label>
        ))}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={submit}
          disabled={isPending}
          className="self-start rounded-card border border-line bg-ground px-4 py-2 text-sm text-ink outline-offset-2 hover:bg-panel focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
        >
          {isPending ? 'در حال ذخیره…' : 'ذخیره سرویس‌ها'}
        </button>
        {saved && !isPending && <span className="text-sm text-soft">ذخیره شد</span>}
      </div>
      {error && !isPending && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  )
}
