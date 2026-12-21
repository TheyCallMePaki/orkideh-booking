'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { serviceExists } from './actions'
import { clearDraft, readDraft, safeStorage } from './draft'

/**
 * On `/nobat`, a fresh draft means the person was mid-flow on a service and
 * came back to the list — send them to that service. The server decides
 * whether the slug is still offered (Spec A's "slug no longer active"
 * rule); if not, the draft is discarded here so it cannot bounce them again.
 * Renders nothing.
 */
export function DraftRestorer() {
  const router = useRouter()
  useEffect(() => {
    const store = safeStorage()
    if (!store) return
    const draft = readDraft(store, Date.now())
    if (!draft) return
    let cancelled = false
    serviceExists(draft.serviceSlug).then((r) => {
      if (cancelled) return
      if (r.ok && r.data) router.replace(`/nobat/${draft.serviceSlug}`)
      else clearDraft(store)
    }).catch(() => {
      // A transport failure is not a verdict on the draft: keep it, do nothing, and
      // never let an unhandled rejection reach the console. (`settle` turns a rejection
      // into a line to show; this call shows nothing either way.)
    })
    return () => { cancelled = true }
  }, [router])
  return null
}
