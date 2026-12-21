'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { useAuthStore } from '@/store/authStore'
import {
  acknowledgeTatEvent,
  dismissTatEvent,
  exportTatEvents,
  getTatEvents,
  getTatSources,
  getTatSummary,
  runTatEvaluationNow,
} from '@/lib/api'
import type { TatReminderEvent, TatReminderSource, TatReminderSummary } from '@/types'
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'

const PAGE_SIZE = 25

const STATUS_OPTIONS = [
  { value: 'open', label: 'Open alerts' },
  { value: 'all', label: 'All statuses' },
  { value: 'sent', label: 'Sent' },
  { value: 'acknowledged', label: 'Acknowledged' },
  { value: 'failed', label: 'Delivery failed' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
]

const SEVERITY_OPTIONS = [
  { value: '', label: 'All severities' },
  { value: 'critical', label: 'Critical' },
  { value: 'warning', label: 'Warning' },
  { value: 'info', label: 'Info' },
]

const statusVariant = (status: TatReminderEvent['status']) => {
  if (status === 'resolved') return 'success' as const
  if (status === 'dismissed') return 'default' as const
  if (status === 'acknowledged') return 'info' as const
  if (status === 'failed') return 'danger' as const
  return 'warning' as const
}

const severityVariant = (severity: TatReminderEvent['severity']) => {
  if (severity === 'critical') return 'danger' as const
  if (severity === 'warning') return 'warning' as const
  return 'info' as const
}

function formatDate(value: string | null) {
  if (!value) return '-'
  return new Date(value).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })
}

function formatDateTime(value: string | null) {
  if (!value) return '-'
  return new Date(value).toLocaleString(undefined, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function dueLabel(value: string) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const due = new Date(value)
  due.setHours(0, 0, 0, 0)
  const days = Math.round((due.getTime() - today.getTime()) / 86400000)
  if (days < -1) return `${Math.abs(days)} days overdue`
  if (days === -1) return '1 day overdue'
  if (days === 0) return 'Due today'
  if (days === 1) return 'Due tomorrow'
  return `Due in ${days} days`
}

function errorMessage(err: unknown, fallback: string) {
  const message = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
  return message || fallback
}

export default function TatAlertsPage() {
  const can = useAuthStore((state) => state.can)
  const canAcknowledge = can('TAT_REMINDER_ACKNOWLEDGE') || can('TAT_REMINDER_VIEW_ALL')
  const canDismiss = can('TAT_REMINDER_DISMISS') || can('TAT_REMINDER_VIEW_ALL')
  const canExport = can('TAT_REMINDER_EXPORT') || can('TAT_REMINDER_VIEW_ALL')
  const canRun = can('TAT_REMINDER_EDIT')

  const [events, setEvents] = useState<TatReminderEvent[]>([])
  const [sources, setSources] = useState<TatReminderSource[]>([])
  const [summary, setSummary] = useState<TatReminderSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [running, setRunning] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [selected, setSelected] = useState<TatReminderEvent | null>(null)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const [status, setStatus] = useState('open')
  const [module, setModule] = useState('')
  const [severity, setSeverity] = useState('')
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)

  const sourceMap = useMemo(() => new Map(sources.map((source) => [source.key, source])), [sources])
  const moduleOptions = useMemo(() => {
    const values = [...new Set(sources.map((source) => source.module))].sort()
    return [{ value: '', label: 'All modules' }, ...values.map((value) => ({ value, label: value }))]
  }, [sources])

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 350)
    return () => clearTimeout(timer)
  }, [searchInput])

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true)
    else setRefreshing(true)
    try {
      const params: Record<string, string | number> = { page, limit: PAGE_SIZE }
      if (status && status !== 'all') params.status = status
      if (status === 'all') params.status = 'all'
      if (module) params.module = module
      if (severity) params.severity = severity
      if (search) params.search = search
      const [eventResponse, summaryResponse] = await Promise.all([getTatEvents(params), getTatSummary()])
      setEvents(eventResponse.data)
      setTotal(eventResponse.total)
      setSummary(summaryResponse)
      setSelected((current) => current ? eventResponse.data.find((event) => event.id === current.id) || current : null)
    } catch (err) {
      setMessage({ type: 'error', text: errorMessage(err, 'Failed to load TAT alerts') })
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [module, page, search, severity, status])

  useEffect(() => {
    getTatSources().then(setSources).catch(() => setSources([]))
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => { void load() }, 0)
    return () => clearTimeout(timer)
  }, [load])

  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(null), 5000)
    return () => clearTimeout(timer)
  }, [message])

  async function handleAcknowledge(event: TatReminderEvent) {
    setBusyId(event.id)
    try {
      const updated = await acknowledgeTatEvent(event.id)
      setMessage({ type: 'success', text: 'Alert acknowledged' })
      setSelected((current) => current?.id === updated.id ? { ...current, ...updated } : current)
      await load(true)
    } catch (err) {
      setMessage({ type: 'error', text: errorMessage(err, 'Failed to acknowledge alert') })
    } finally {
      setBusyId(null)
    }
  }

  async function handleDismiss(event: TatReminderEvent) {
    const reason = window.prompt('Reason for dismissing this alert (optional):') ?? undefined
    setBusyId(event.id)
    try {
      const updated = await dismissTatEvent(event.id, reason)
      setMessage({ type: 'success', text: 'Alert dismissed' })
      setSelected((current) => current?.id === updated.id ? { ...current, ...updated } : current)
      await load(true)
    } catch (err) {
      setMessage({ type: 'error', text: errorMessage(err, 'Failed to dismiss alert') })
    } finally {
      setBusyId(null)
    }
  }

  async function handleRun() {
    setRunning(true)
    try {
      const result = await runTatEvaluationNow()
      setMessage({ type: 'success', text: `TAT run complete: ${result.eventsCreated} created, ${result.eventsSent} sent, ${result.eventsResolved} resolved.` })
      await load(true)
    } catch (err) {
      setMessage({ type: 'error', text: errorMessage(err, 'TAT evaluation failed') })
    } finally {
      setRunning(false)
    }
  }

  async function handleExport() {
    setExporting(true)
    try {
      const params: Record<string, string | number> = {}
      if (status && status !== 'all') params.status = status
      if (status === 'all') params.status = 'all'
      if (module) params.module = module
      if (severity) params.severity = severity
      if (search) params.search = search
      const blob = await exportTatEvents(params)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `tat-alerts-${new Date().toISOString().slice(0, 10)}.csv`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
    } catch (err) {
      setMessage({ type: 'error', text: errorMessage(err, 'Failed to export TAT alerts') })
    } finally {
      setExporting(false)
    }
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-text-primary">TAT Alerts</h2>
          <p className="mt-1 text-sm text-text-muted">Track overdue and upcoming turnaround-time commitments across modules.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => load(true)} loading={refreshing}>
            <RefreshCw className="mr-2 h-4 w-4" /> Refresh
          </Button>
          {canExport && (
            <Button variant="secondary" size="sm" onClick={handleExport} loading={exporting}>
              <Download className="mr-2 h-4 w-4" /> Export CSV
            </Button>
          )}
          {canRun && (
            <Button size="sm" onClick={handleRun} loading={running}>
              {running ? <Loader2 className="mr-2 hidden h-4 w-4" /> : <BellRing className="mr-2 h-4 w-4" />} Run now
            </Button>
          )}
        </div>
      </div>

      {message && (
        <div className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm ${message.type === 'success' ? 'border-success/30 bg-success/10 text-success' : 'border-error/30 bg-error/10 text-error'}`}>
          <span>{message.text}</span>
          <button onClick={() => setMessage(null)} aria-label="Dismiss message"><X className="h-4 w-4" /></button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Open alerts', value: summary?.total ?? 0, icon: BellRing, color: 'text-primary bg-primary/10' },
          { label: 'Overdue', value: summary?.overdue ?? 0, icon: AlertTriangle, color: 'text-error bg-error/10' },
          { label: 'Due in 7 days', value: summary?.dueSoon ?? 0, icon: Clock3, color: 'text-warning bg-warning/10' },
          { label: 'Critical', value: summary?.critical ?? 0, icon: AlertTriangle, color: 'text-error bg-error/10' },
        ].map((item) => {
          const Icon = item.icon
          return (
            <Card key={item.label}>
              <CardContent className="flex items-center gap-3 py-3">
                <div className={`rounded-lg p-2.5 ${item.color}`}><Icon className="h-4 w-4" /></div>
                <div>
                  <p className="text-xs text-text-muted">{item.label}</p>
                  <p className="text-base font-bold text-text-primary">{item.value}</p>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      <Card>
        <CardContent className="space-y-3 py-3">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-[34px] h-4 w-4 text-text-muted" />
              <Input label="Search" placeholder="Record, reference or alert text" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} className="pl-9" />
            </div>
            <Select label="Status" value={status} options={STATUS_OPTIONS} onChange={(event) => { setStatus(event.target.value); setPage(1) }} />
            <Select label="Module" value={module} options={moduleOptions} onChange={(event) => { setModule(event.target.value); setPage(1) }} />
            <Select label="Severity" value={severity} options={SEVERITY_OPTIONS} onChange={(event) => { setSeverity(event.target.value); setPage(1) }} />
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border text-xs uppercase tracking-wide text-text-muted">
                <tr>
                  <th className="px-2 py-2 font-medium">Alert</th>
                  <th className="px-2 py-2 font-medium">Module</th>
                  <th className="px-2 py-2 font-medium">Due</th>
                  <th className="px-2 py-2 font-medium">Severity</th>
                  <th className="px-2 py-2 font-medium">Status</th>
                  <th className="px-2 py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading ? (
                  <tr><td colSpan={6} className="py-10 text-center text-text-muted"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></td></tr>
                ) : events.length === 0 ? (
                  <tr><td colSpan={6} className="py-10 text-center text-text-muted"><CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-success" />No TAT alerts match the current filters.</td></tr>
                ) : events.map((event) => (
                  <tr key={event.id} className="cursor-pointer transition-colors hover:bg-sidebar-hover/50" onClick={() => setSelected(event)}>
                    <td className="max-w-md px-2 py-3">
                      <p className="truncate font-medium text-text-primary">{event.title}</p>
                      <p className="mt-0.5 text-xs text-text-muted">{event.recordLabel || sourceMap.get(event.sourceKey)?.label || event.sourceKey}</p>
                    </td>
                    <td className="px-2 py-3 text-text-muted">{event.module}</td>
                    <td className="px-2 py-3">
                      <p className="text-text-primary">{formatDate(event.dueAt)}</p>
                      <p className={`text-xs ${new Date(event.dueAt) < new Date() ? 'text-error' : 'text-text-muted'}`}>{dueLabel(event.dueAt)}</p>
                    </td>
                    <td className="px-2 py-3"><Badge variant={severityVariant(event.severity)}>{event.severity}</Badge></td>
                    <td className="px-2 py-3"><Badge variant={statusVariant(event.status)}>{event.status}</Badge></td>
                    <td className="px-2 py-3">
                      <div className="flex items-center justify-end gap-1" onClick={(clickEvent) => clickEvent.stopPropagation()}>
                        {canAcknowledge && ['pending', 'sent', 'failed'].includes(event.status) && (
                          <Button variant="ghost" size="sm" onClick={() => handleAcknowledge(event)} loading={busyId === event.id}>Acknowledge</Button>
                        )}
                        {canDismiss && ['pending', 'sent', 'failed', 'acknowledged'].includes(event.status) && (
                          <Button variant="ghost" size="sm" onClick={() => handleDismiss(event)} loading={busyId === event.id}>Dismiss</Button>
                        )}
                        {event.link && (
                          <Link href={event.link} className="rounded-md p-1.5 text-text-muted hover:bg-sidebar-hover hover:text-primary" aria-label="Open source record">
                            <ExternalLink className="h-4 w-4" />
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-xs text-text-muted">
            <span>{total} alert{total === 1 ? '' : 's'}</span>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft className="h-4 w-4" /></Button>
              <span>Page {page} of {pages}</span>
              <Button variant="ghost" size="sm" disabled={page >= pages} onClick={() => setPage((value) => Math.min(pages, value + 1))}><ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setSelected(null)}>
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-border bg-surface shadow-xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between border-b border-border px-5 py-4">
              <div>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Badge variant={severityVariant(selected.severity)}>{selected.severity}</Badge>
                  <Badge variant={statusVariant(selected.status)}>{selected.status}</Badge>
                  <span className="text-xs text-text-muted">{selected.module}</span>
                </div>
                <h3 className="text-base font-semibold text-text-primary">{selected.title}</h3>
                <p className="mt-1 text-xs text-text-muted">{selected.recordLabel} · {sourceMap.get(selected.sourceKey)?.label || selected.sourceKey}</p>
              </div>
              <button onClick={() => setSelected(null)} className="rounded-md p-1 text-text-muted hover:bg-sidebar-hover" aria-label="Close"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-4 px-5 py-4">
              {selected.body && <p className="whitespace-pre-line text-sm text-text-primary">{selected.body}</p>}
              <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div><p className="text-xs text-text-muted">Due date</p><p className="font-medium text-text-primary">{formatDate(selected.dueAt)} ({dueLabel(selected.dueAt)})</p></div>
                <div><p className="text-xs text-text-muted">Reminder step</p><p className="font-medium text-text-primary">{selected.stepLabel || selected.stepKey}</p></div>
                <div><p className="text-xs text-text-muted">Alert created</p><p className="font-medium text-text-primary">{formatDateTime(selected.createdAt)}</p></div>
                <div><p className="text-xs text-text-muted">Last sent</p><p className="font-medium text-text-primary">{formatDateTime(selected.sentAt)}</p></div>
                <div><p className="text-xs text-text-muted">Channels</p><p className="font-medium text-text-primary">{(selected.channels || []).join(', ') || '-'}</p></div>
                <div><p className="text-xs text-text-muted">Acknowledged</p><p className="font-medium text-text-primary">{formatDateTime(selected.acknowledgedAt)}</p></div>
                {selected.resolvedAt && <div><p className="text-xs text-text-muted">Resolved</p><p className="font-medium text-text-primary">{formatDateTime(selected.resolvedAt)}</p></div>}
                {selected.resolutionReason && <div><p className="text-xs text-text-muted">Resolution</p><p className="font-medium text-text-primary">{selected.resolutionReason}</p></div>}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3">
              {selected.link && <Button variant="secondary" size="sm" onClick={() => window.location.assign(selected.link as string)}><ExternalLink className="mr-2 h-4 w-4" /> Open source</Button>}
              {canDismiss && ['pending', 'sent', 'failed', 'acknowledged'].includes(selected.status) && <Button variant="secondary" size="sm" onClick={() => handleDismiss(selected)} loading={busyId === selected.id}>Dismiss</Button>}
              {canAcknowledge && ['pending', 'sent', 'failed'].includes(selected.status) && <Button size="sm" onClick={() => handleAcknowledge(selected)} loading={busyId === selected.id}>Acknowledge</Button>}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
