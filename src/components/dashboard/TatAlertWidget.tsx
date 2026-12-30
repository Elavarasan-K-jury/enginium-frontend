'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Badge } from '@/components/ui/Badge'
import { Card, CardContent } from '@/components/ui/Card'
import { getTatSummary } from '@/lib/api'
import { useAuthStore } from '@/store/authStore'
import { useCapabilityStore } from '@/store/capabilityStore'
import type { TatReminderSummary } from '@/types'
import { AlertTriangle, ArrowRight, BellRing, CheckCircle2, Clock3 } from 'lucide-react'

function dueLabel(value: string) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const due = new Date(value)
  due.setHours(0, 0, 0, 0)
  const days = Math.round((due.getTime() - today.getTime()) / 86400000)
  if (days < -1) return `${Math.abs(days)}d overdue`
  if (days === -1) return '1d overdue'
  if (days === 0) return 'Due today'
  if (days === 1) return 'Due tomorrow'
  return `${days}d left`
}

export function TatAlertWidget() {
  const permissions = useAuthStore((s) => s.user?.permissions ?? [])
  const adminTatAlerts = useCapabilityStore((s) => s.adminTatAlerts)
  const canViewTat = adminTatAlerts && (permissions.includes('ALL_ACCESS') || permissions.includes('SYSTEM_ADMIN') || permissions.includes('TAT_REMINDER_VIEW') || permissions.includes('TAT_REMINDER_VIEW_ALL'))
  const [summary, setSummary] = useState<TatReminderSummary | null>(null)
  const [loaded, setLoaded] = useState(!canViewTat)

  useEffect(() => {
    if (!canViewTat) return
    getTatSummary()
      .then((value) => setSummary(value))
      .catch(() => setSummary(null))
      .finally(() => setLoaded(true))
  }, [canViewTat])

  if (!canViewTat || !loaded || !summary) return null

  return (
    <Card>
      <CardContent className="py-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`rounded-lg p-2 ${summary.overdue > 0 ? 'bg-error/10 text-error' : 'bg-primary/10 text-primary'}`}>
              <BellRing className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-xs font-semibold text-text-primary">TAT Alerts</h3>
              <p className="text-xs text-text-muted">
                {summary.total === 0 ? 'No open reminders' : `${summary.total} open across ${summary.byModule.length} module${summary.byModule.length === 1 ? '' : 's'}`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {summary.overdue > 0 && <Badge variant="danger"><AlertTriangle className="mr-1 h-3 w-3" />{summary.overdue} overdue</Badge>}
            {summary.dueSoon > 0 && <Badge variant="warning"><Clock3 className="mr-1 h-3 w-3" />{summary.dueSoon} due soon</Badge>}
            <Link href="/dashboard/tat-alerts" className="flex items-center gap-1 text-xs font-medium text-primary hover:underline">
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {summary.upcoming.length === 0 ? (
          <p className="mt-3 flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs text-text-muted">
            <CheckCircle2 className="h-4 w-4 text-success" /> No open TAT alerts require action.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-3">
            {summary.upcoming.slice(0, 3).map((event) => (
              <Link key={event.id} href="/dashboard/tat-alerts" className="rounded-lg border border-border bg-background px-3 py-2 transition-colors hover:border-primary/40 hover:bg-sidebar-hover/40">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-medium uppercase tracking-wide text-text-muted">{event.module}</span>
                  <Badge variant={event.severity === 'critical' ? 'danger' : event.severity === 'warning' ? 'warning' : 'info'}>{dueLabel(event.dueAt)}</Badge>
                </div>
                <p className="mt-1 truncate text-xs font-medium text-text-primary">{event.title}</p>
                <p className="truncate text-[11px] text-text-muted">{event.recordLabel || event.stepLabel || event.sourceKey}</p>
              </Link>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
