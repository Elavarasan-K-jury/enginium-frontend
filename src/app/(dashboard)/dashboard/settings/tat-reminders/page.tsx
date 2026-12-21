'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { useAuthStore } from '@/store/authStore'
import {
  createTatRule,
  deleteTatRule,
  getPlantOptions,
  getTatRecipientOptions,
  getTatRules,
  getTatRuns,
  getTatSources,
  runTatEvaluationNow,
  updateTatRule,
} from '@/lib/api'
import type { Plant, TatRecipientOptions, TatReminderRule, TatReminderRun, TatReminderSource, TatReminderStep } from '@/types'
import {
  BellRing,
  CheckCircle2,
  Clock3,
  Edit3,
  Loader2,
  Play,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react'

type DueMode = 'date' | 'duration'

interface FormState {
  name: string
  description: string
  sourceKey: string
  plantId: string
  dueMode: DueMode
  dueField: string
  startField: string
  durationValue: string
  durationUnit: 'days' | 'weeks' | 'months'
  openStatuses: string
  closedStatuses: string
  lookaheadDays: string
  lookbackDays: string
  reminderSteps: TatReminderStep[]
  roleRecipients: string[]
  userRecipients: string[]
  includeAssignee: boolean
  channels: ('in_app' | 'email')[]
  subjectTemplate: string
  bodyTemplate: string
  isActive: boolean
}

const BASE_STEPS: TatReminderStep[] = [
  { key: 'before_7d', label: '7 days before due', timing: 'before', days: 7, severity: 'warning' },
  { key: 'due_today', label: 'Due today', timing: 'on', days: 0, severity: 'warning' },
  { key: 'overdue_1d', label: '1 day overdue', timing: 'after', days: 1, severity: 'critical' },
  { key: 'overdue_7d', label: '7 days overdue', timing: 'after', days: 7, severity: 'critical' },
]

const QUALITY_STEPS: TatReminderStep[] = [
  { key: 'before_30d', label: '30 days before due', timing: 'before', days: 30, severity: 'info' },
  { key: 'before_7d', label: '7 days before due', timing: 'before', days: 7, severity: 'warning' },
  { key: 'due_today', label: 'Due today', timing: 'on', days: 0, severity: 'warning' },
  { key: 'overdue_7d', label: '7 days overdue', timing: 'after', days: 7, severity: 'critical' },
]

const TRAINING_STEPS: TatReminderStep[] = [
  { key: 'before_7d', label: '7 days before due', timing: 'before', days: 7, severity: 'info' },
  { key: 'due_today', label: 'Due today', timing: 'on', days: 0, severity: 'warning' },
  { key: 'overdue_1d', label: '1 day overdue', timing: 'after', days: 1, severity: 'critical' },
]

const TIMING_OPTIONS = [
  { value: 'before', label: 'Before due' },
  { value: 'on', label: 'On due date' },
  { value: 'after', label: 'After due' },
]

const SEVERITY_OPTIONS = [
  { value: 'info', label: 'Info' },
  { value: 'warning', label: 'Warning' },
  { value: 'critical', label: 'Critical' },
]

const UNIT_OPTIONS = [
  { value: 'days', label: 'Days' },
  { value: 'weeks', label: 'Weeks' },
  { value: 'months', label: 'Months' },
]

function stepsFor(sourceKey: string) {
  if (sourceKey.startsWith('quality.')) return QUALITY_STEPS.map((step) => ({ ...step }))
  if (sourceKey.startsWith('training.')) return TRAINING_STEPS.map((step) => ({ ...step }))
  return BASE_STEPS.map((step) => ({ ...step }))
}

function defaultForm(source: TatReminderSource | null, rule?: TatReminderRule | null): FormState {
  if (rule) {
    return {
      name: rule.name,
      description: rule.description || '',
      sourceKey: rule.sourceKey,
      plantId: rule.plantId || '',
      dueMode: rule.dueField ? 'date' : 'duration',
      dueField: rule.dueField || '',
      startField: rule.startField || '',
      durationValue: rule.durationValue === null || rule.durationValue === undefined ? '' : String(rule.durationValue),
      durationUnit: rule.durationUnit || 'days',
      openStatuses: (rule.openStatuses || []).join(', '),
      closedStatuses: (rule.closedStatuses || []).join(', '),
      lookaheadDays: String(rule.lookaheadDays ?? 30),
      lookbackDays: String(rule.lookbackDays ?? 90),
      reminderSteps: (rule.reminderSteps || []).map((step) => ({ ...step })),
      roleRecipients: rule.recipients?.roles || [],
      userRecipients: rule.recipients?.users || [],
      includeAssignee: rule.recipients?.includeAssignee ?? false,
      channels: (rule.channels || ['in_app']) as ('in_app' | 'email')[],
      subjectTemplate: rule.subjectTemplate || '',
      bodyTemplate: rule.bodyTemplate || '',
      isActive: rule.isActive,
    }
  }
  if (!source) {
    return {
      name: '',
      description: '',
      sourceKey: '',
      plantId: '',
      dueMode: 'date',
      dueField: '',
      startField: '',
      durationValue: '',
      durationUnit: 'days',
      openStatuses: '',
      closedStatuses: '',
      lookaheadDays: '30',
      lookbackDays: '90',
      reminderSteps: [],
      roleRecipients: [],
      userRecipients: [],
      includeAssignee: false,
      channels: ['in_app', 'email'],
      subjectTemplate: '{{stepLabel}}: {{recordLabel}}',
      bodyTemplate: '{{recordLabel}} is {{stepLabelLower}} (due {{dueDate}}). Please take action.',
      isActive: true,
    }
  }
  return {
    name: `${source.label} TAT`,
    description: `Automatic reminders for ${source.label.toLowerCase()} records approaching or past their due date.`,
    sourceKey: source.key,
    plantId: '',
    dueMode: 'date',
    dueField: source.defaultDueField || '',
    startField: source.defaultStartField || '',
    durationValue: '',
    durationUnit: 'days',
    openStatuses: source.openStatuses.join(', '),
    closedStatuses: source.closedStatuses.join(', '),
    lookaheadDays: '30',
    lookbackDays: '90',
    reminderSteps: stepsFor(source.key),
    roleRecipients: [...new Set([source.roleHint, 'system-admin'].filter(Boolean) as string[])],
    userRecipients: [],
    includeAssignee: source.supportsAssignee,
    channels: ['in_app', 'email'],
    subjectTemplate: '{{stepLabel}}: {{recordLabel}}',
    bodyTemplate: '{{recordLabel}} is {{stepLabelLower}} (due {{dueDate}}). Please take action.',
    isActive: true,
  }
}

function splitStatuses(value: string) {
  return [...new Set(value.split(',').map((item) => item.trim()).filter(Boolean))]
}

function slug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'step'
}

function errorMessage(err: unknown, fallback: string) {
  const message = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
  return message || fallback
}

function formatDateTime(value: string | null) {
  if (!value) return '-'
  return new Date(value).toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export default function TatRemindersPage() {
  const can = useAuthStore((state) => state.can)
  const canCreate = can('TAT_REMINDER_CREATE')
  const canEdit = can('TAT_REMINDER_EDIT')
  const canDelete = can('TAT_REMINDER_DELETE')
  const canManageRules = canCreate || canEdit || can('TAT_REMINDER_VIEW_ALL')

  const [rules, setRules] = useState<TatReminderRule[]>([])
  const [sources, setSources] = useState<TatReminderSource[]>([])
  const [recipientOptions, setRecipientOptions] = useState<TatRecipientOptions>({ roles: [], users: [] })
  const [plants, setPlants] = useState<Plant[]>([])
  const [lastRun, setLastRun] = useState<TatReminderRun | null>(null)
  const [loading, setLoading] = useState(true)
  const [runningId, setRunningId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [editing, setEditing] = useState<TatReminderRule | null | undefined>(undefined)
  const [search, setSearch] = useState('')
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const sourceMap = useMemo(() => new Map(sources.map((source) => [source.key, source])), [sources])
  const plantMap = useMemo(() => new Map(plants.map((plant) => [plant.id, plant.name])), [plants])

  const load = useCallback(async () => {
    if (!canManageRules) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const [ruleList, sourceList, plantResponse, runs] = await Promise.all([
        getTatRules(),
        getTatSources(),
        getPlantOptions().catch(() => [] as Plant[]),
        getTatRuns(1).catch(() => [] as TatReminderRun[]),
      ])
      setRules(ruleList)
      setSources(sourceList)
      setPlants(plantResponse)
      setLastRun(runs[0] || null)
      if (canCreate || canEdit) {
        getTatRecipientOptions().then(setRecipientOptions).catch(() => undefined)
      }
    } catch (err) {
      setMessage({ type: 'error', text: errorMessage(err, 'Failed to load TAT reminder rules') })
    } finally {
      setLoading(false)
    }
  }, [canCreate, canEdit, canManageRules])

  useEffect(() => {
    const timer = setTimeout(() => { void load() }, 0)
    return () => clearTimeout(timer)
  }, [load])

  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(null), 6000)
    return () => clearTimeout(timer)
  }, [message])

  const filteredRules = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return rules
    return rules.filter((rule) =>
      rule.name.toLowerCase().includes(query) ||
      rule.module.toLowerCase().includes(query) ||
      (sourceMap.get(rule.sourceKey)?.label || '').toLowerCase().includes(query)
    )
  }, [rules, search, sourceMap])

  async function handleDelete(rule: TatReminderRule) {
    if (!window.confirm(`Delete "${rule.name}"? This removes the rule; historical alerts are kept.`)) return
    setDeletingId(rule.id)
    try {
      await deleteTatRule(rule.id)
      setMessage({ type: 'success', text: 'TAT reminder rule deleted' })
      await load()
    } catch (err) {
      setMessage({ type: 'error', text: errorMessage(err, 'Failed to delete TAT rule') })
    } finally {
      setDeletingId(null)
    }
  }

  async function handleRun(rule: TatReminderRule) {
    setRunningId(rule.id)
    try {
      const result = await runTatEvaluationNow(rule.id)
      setMessage({ type: 'success', text: `Rule evaluated: ${result.eventsCreated} created, ${result.eventsSent} sent, ${result.eventsResolved} resolved.` })
      await load()
    } catch (err) {
      setMessage({ type: 'error', text: errorMessage(err, 'Failed to run TAT rule') })
    } finally {
      setRunningId(null)
    }
  }

  if (!canManageRules) {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-base font-bold text-text-primary">TAT Reminders</h2>
          <p className="mt-1 text-sm text-text-muted">You do not have permission to configure TAT reminder rules.</p>
        </div>
        <Card>
          <CardContent className="py-8 text-center text-sm text-text-muted">Ask an administrator for TAT reminder create or edit access.</CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-text-primary">TAT Reminders</h2>
          <p className="mt-1 text-sm text-text-muted">Configure reminder timelines, recipients, and delivery channels by module.</p>
        </div>
        {canCreate && (
          <Button size="sm" onClick={() => setEditing(null)}><Plus className="mr-2 h-4 w-4" /> New rule</Button>
        )}
      </div>

      {message && (
        <div className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm ${message.type === 'success' ? 'border-success/30 bg-success/10 text-success' : 'border-error/30 bg-error/10 text-error'}`}>
          <span>{message.text}</span>
          <button onClick={() => setMessage(null)} aria-label="Dismiss message"><X className="h-4 w-4" /></button>
        </div>
      )}

      {lastRun && (
        <Card>
          <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3 text-xs">
            <span className="flex items-center gap-1.5 font-medium text-text-primary"><Clock3 className="h-4 w-4 text-primary" /> Last scheduler run</span>
            <span className="text-text-muted">{formatDateTime(lastRun.startedAt)}</span>
            <span className="text-text-muted">{lastRun.rulesEvaluated} rules · {lastRun.eventsCreated} created · {lastRun.eventsSent} sent · {lastRun.eventsResolved} resolved</span>
            <Badge variant={lastRun.status === 'completed' ? 'success' : lastRun.status === 'failed' ? 'danger' : 'warning'}>{lastRun.status}</Badge>
            <span className="text-text-muted">{lastRun.durationMs ? `${lastRun.durationMs} ms` : ''}</span>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="space-y-3 py-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-[9px] h-4 w-4 text-text-muted" />
              <Input placeholder="Search rules, modules or sources" value={search} onChange={(event) => setSearch(event.target.value)} className="pl-9" />
            </div>
            <p className="text-xs text-text-muted">{filteredRules.length} of {rules.length} rules</p>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border text-xs uppercase tracking-wide text-text-muted">
                <tr>
                  <th className="px-2 py-2 font-medium">Rule</th>
                  <th className="px-2 py-2 font-medium">Source</th>
                  <th className="px-2 py-2 font-medium">Plant</th>
                  <th className="px-2 py-2 font-medium">Steps</th>
                  <th className="px-2 py-2 font-medium">Recipients</th>
                  <th className="px-2 py-2 font-medium">Alerts</th>
                  <th className="px-2 py-2 font-medium">Status</th>
                  <th className="px-2 py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading ? (
                  <tr><td colSpan={8} className="py-10 text-center text-text-muted"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></td></tr>
                ) : filteredRules.length === 0 ? (
                  <tr><td colSpan={8} className="py-10 text-center text-text-muted">No TAT reminder rules found.</td></tr>
                ) : filteredRules.map((rule) => (
                  <tr key={rule.id} className="hover:bg-sidebar-hover/40">
                    <td className="max-w-sm px-2 py-3">
                      <p className="font-medium text-text-primary">{rule.name}</p>
                      {rule.description && <p className="mt-0.5 line-clamp-1 text-xs text-text-muted">{rule.description}</p>}
                    </td>
                    <td className="px-2 py-3">
                      <p className="text-text-primary">{sourceMap.get(rule.sourceKey)?.label || rule.sourceKey}</p>
                      <p className="text-xs text-text-muted">{rule.module}</p>
                    </td>
                    <td className="px-2 py-3 text-text-muted">{rule.plantId ? plantMap.get(rule.plantId) || 'Plant' : 'All plants'}</td>
                    <td className="px-2 py-3 text-text-muted">{rule.reminderSteps?.length || 0}</td>
                    <td className="px-2 py-3">
                      <span className="inline-flex items-center gap-1 text-text-muted"><Users className="h-3.5 w-3.5" /> {(rule.recipients?.roles?.length || 0) + (rule.recipients?.users?.length || 0)}</span>
                      {(rule.recipients?.includeAssignee) && <span className="ml-1 text-xs text-text-muted">+ assignee</span>}
                    </td>
                    <td className="px-2 py-3 text-text-muted">{rule.counts?.open ?? 0} open</td>
                    <td className="px-2 py-3"><Badge variant={rule.isActive ? 'success' : 'default'}>{rule.isActive ? 'Active' : 'Paused'}</Badge></td>
                    <td className="px-2 py-3">
                      <div className="flex items-center justify-end gap-1">
                        {canEdit && <Button variant="ghost" size="sm" onClick={() => handleRun(rule)} loading={runningId === rule.id} title="Run now"><Play className="h-4 w-4" /></Button>}
                        {canEdit && <Button variant="ghost" size="sm" onClick={() => setEditing(rule)} title="Edit"><Edit3 className="h-4 w-4" /></Button>}
                        {canDelete && <Button variant="ghost" size="sm" onClick={() => handleDelete(rule)} loading={deletingId === rule.id} title="Delete"><Trash2 className="h-4 w-4 text-error" /></Button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {editing !== undefined && (
        <RuleForm
          key={editing?.id || 'new'}
          initial={editing}
          sources={sources}
          recipientOptions={recipientOptions}
          plants={plants}
          onCancel={() => setEditing(undefined)}
          onSaved={async (text) => {
            setEditing(undefined)
            setMessage({ type: 'success', text })
            await load()
          }}
          onError={(text) => setMessage({ type: 'error', text })}
        />
      )}
    </div>
  )
}

function RuleForm({
  initial,
  sources,
  recipientOptions,
  plants,
  onCancel,
  onSaved,
  onError,
}: {
  initial: TatReminderRule | null
  sources: TatReminderSource[]
  recipientOptions: TatRecipientOptions
  plants: Plant[]
  onCancel: () => void
  onSaved: (message: string) => void
  onError: (message: string) => void
}) {
  const initialSource = initial ? sources.find((source) => source.key === initial.sourceKey) || null : null
  const [form, setForm] = useState<FormState>(() => defaultForm(initialSource, initial))
  const [saving, setSaving] = useState(false)
  const [userSearch, setUserSearch] = useState('')

  const source = sources.find((item) => item.key === form.sourceKey) || null
  const dueFields = source?.dueFields || []
  const startFields = source?.startFields || []

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function selectSource(sourceKey: string) {
    const nextSource = sources.find((item) => item.key === sourceKey) || null
    setForm((current) => {
      const next = defaultForm(nextSource)
      return {
        ...next,
        name: current.name && current.sourceKey ? next.name : next.name,
        description: next.description,
        plantId: current.plantId,
      }
    })
  }

  function updateStep(index: number, patch: Partial<TatReminderStep>) {
    setForm((current) => ({
      ...current,
      reminderSteps: current.reminderSteps.map((step, stepIndex) => stepIndex === index ? { ...step, ...patch } : step),
    }))
  }

  function addStep() {
    const key = `step_${Date.now()}`
    setForm((current) => ({
      ...current,
      reminderSteps: [...current.reminderSteps, { key, label: 'New reminder', timing: 'before', days: 3, severity: 'warning' }],
    }))
  }

  function removeStep(index: number) {
    setForm((current) => ({ ...current, reminderSteps: current.reminderSteps.filter((_, stepIndex) => stepIndex !== index) }))
  }

  function toggleRole(slugValue: string) {
    setForm((current) => ({
      ...current,
      roleRecipients: current.roleRecipients.includes(slugValue)
        ? current.roleRecipients.filter((role) => role !== slugValue)
        : [...current.roleRecipients, slugValue],
    }))
  }

  function toggleUser(id: string) {
    setForm((current) => ({
      ...current,
      userRecipients: current.userRecipients.includes(id)
        ? current.userRecipients.filter((userId) => userId !== id)
        : [...current.userRecipients, id],
    }))
  }

  function toggleChannel(channel: 'in_app' | 'email') {
    setForm((current) => {
      const channels = current.channels.includes(channel)
        ? current.channels.filter((item) => item !== channel)
        : [...current.channels, channel]
      return { ...current, channels: channels.length ? channels : ['in_app'] }
    })
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!source) {
      onError('Select a source before saving the rule')
      return
    }
    if (form.reminderSteps.length === 0) {
      onError('Add at least one reminder step')
      return
    }
    if (form.dueMode === 'date' && !form.dueField) {
      onError('Select a due date field')
      return
    }
    if (form.dueMode === 'duration' && (!form.startField || !form.durationValue)) {
      onError('Duration rules require a start field and duration value')
      return
    }

    const keys = new Set<string>()
    const reminderSteps = form.reminderSteps.map((step, index) => {
      let key = step.key || slug(step.label)
      while (keys.has(key)) key = `${key}_${index + 1}`
      keys.add(key)
      return { ...step, key }
    })

    const payload: Partial<TatReminderRule> = {
      name: form.name.trim(),
      description: form.description.trim() || null,
      sourceKey: form.sourceKey,
      plantId: form.plantId || null,
      dueField: form.dueMode === 'date' ? form.dueField : null,
      startField: form.dueMode === 'duration' ? form.startField : (form.startField || null),
      durationValue: form.dueMode === 'duration' ? Number(form.durationValue) : null,
      durationUnit: form.dueMode === 'duration' ? form.durationUnit : null,
      openStatuses: splitStatuses(form.openStatuses),
      closedStatuses: splitStatuses(form.closedStatuses),
      lookaheadDays: Number(form.lookaheadDays) || 30,
      lookbackDays: Number(form.lookbackDays) || 90,
      reminderSteps,
      recipients: {
        roles: form.roleRecipients,
        users: form.userRecipients,
        includeAssignee: form.includeAssignee,
      },
      channels: form.channels,
      subjectTemplate: form.subjectTemplate.trim() || null,
      bodyTemplate: form.bodyTemplate.trim() || null,
      isActive: form.isActive,
    }

    setSaving(true)
    try {
      if (initial) await updateTatRule(initial.id, payload)
      else await createTatRule(payload)
      onSaved(initial ? 'TAT reminder rule updated' : 'TAT reminder rule created')
    } catch (err) {
      onError(errorMessage(err, 'Failed to save TAT reminder rule'))
    } finally {
      setSaving(false)
    }
  }

  const selectedUsers = recipientOptions.users.filter((user) => form.userRecipients.includes(user.id))
  const visibleUsers = [...selectedUsers, ...recipientOptions.users.filter((user) => {
    if (form.userRecipients.includes(user.id)) return false
    if (!userSearch.trim()) return true
    const query = userSearch.trim().toLowerCase()
    return user.email.toLowerCase().includes(query) || (user.roleName || '').toLowerCase().includes(query)
  })].slice(0, 60)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel() }}>
      <form onSubmit={handleSubmit} className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-xl">
        <div className="flex items-start justify-between border-b border-border px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-text-primary">{initial ? 'Edit TAT reminder rule' : 'New TAT reminder rule'}</h3>
            <p className="mt-1 text-xs text-text-muted">Rules are evaluated by the notification-service scheduler every five minutes.</p>
          </div>
          <button type="button" onClick={onCancel} className="rounded-md p-1 text-text-muted hover:bg-sidebar-hover" aria-label="Close"><X className="h-5 w-5" /></button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Select
              label="Source"
              value={form.sourceKey}
              options={sources.map((item) => ({ value: item.key, label: item.label }))}
              placeholder="Select a source"
              disabled={Boolean(initial)}
              onChange={(event) => selectSource(event.target.value)}
            />
            <Select
              label="Plant"
              value={form.plantId}
              options={[{ value: '', label: 'All plants' }, ...plants.map((plant) => ({ value: plant.id, label: plant.name }))]}
              onChange={(event) => update('plantId', event.target.value)}
            />
            <Input label="Rule name" value={form.name} onChange={(event) => update('name', event.target.value)} required />
            <Input label="Description" value={form.description} onChange={(event) => update('description', event.target.value)} />
          </section>

          {source && (
            <div className="rounded-lg border border-border bg-background px-3 py-2 text-xs text-text-muted">
              Module: <span className="font-medium text-text-primary">{source.module}</span> · Source permission: <span className="font-medium text-text-primary">{source.permissionSlug}</span>
              {source.supportsAssignee ? ' · Assignee reminders supported' : ''}
            </div>
          )}

          <section>
            <h4 className="mb-2 text-sm font-semibold text-text-primary">Due-date source</h4>
            <div className="flex flex-wrap gap-4 rounded-lg border border-border px-3 py-2">
              <label className="flex items-center gap-2 text-sm text-text-primary"><input type="radio" checked={form.dueMode === 'date'} onChange={() => update('dueMode', 'date')} /> Use a due-date column</label>
              <label className="flex items-center gap-2 text-sm text-text-primary"><input type="radio" checked={form.dueMode === 'duration'} onChange={() => update('dueMode', 'duration')} /> Calculate from a start date</label>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
              {form.dueMode === 'date' ? (
                <Select
                  label="Due date field"
                  value={form.dueField}
                  options={dueFields.map((field) => ({ value: field.column, label: field.label }))}
                  placeholder="Select due field"
                  disabled={!source}
                  onChange={(event) => update('dueField', event.target.value)}
                />
              ) : (
                <>
                  <Select
                    label="Start date field"
                    value={form.startField}
                    options={startFields.map((field) => ({ value: field.column, label: field.label }))}
                    placeholder="Select start field"
                    disabled={!source}
                    onChange={(event) => update('startField', event.target.value)}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <Input label="TAT duration" type="number" value={form.durationValue} onChange={(event) => update('durationValue', event.target.value)} />
                    <Select label="Unit" value={form.durationUnit} options={UNIT_OPTIONS} onChange={(event) => update('durationUnit', event.target.value as FormState['durationUnit'])} />
                  </div>
                </>
              )}
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
              <Input label="Open statuses (comma separated)" value={form.openStatuses} onChange={(event) => update('openStatuses', event.target.value)} disabled={!source} />
              <Input label="Closed statuses (comma separated)" value={form.closedStatuses} onChange={(event) => update('closedStatuses', event.target.value)} disabled={!source} />
              <Input label="Look ahead days" type="number" min={1} max={365} value={form.lookaheadDays} onChange={(event) => update('lookaheadDays', event.target.value)} />
              <Input label="Look back days" type="number" min={0} max={730} value={form.lookbackDays} onChange={(event) => update('lookbackDays', event.target.value)} />
            </div>
          </section>

          <section>
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-sm font-semibold text-text-primary">Reminder steps</h4>
              <Button type="button" variant="secondary" size="sm" onClick={addStep}><Plus className="mr-1.5 h-3.5 w-3.5" /> Add step</Button>
            </div>
            <div className="space-y-2">
              {form.reminderSteps.length === 0 && <p className="rounded-lg border border-dashed border-border px-3 py-5 text-center text-xs text-text-muted">Select a source to load default steps, or add a step manually.</p>}
              {form.reminderSteps.map((step, index) => (
                <div key={step.key || index} className="grid grid-cols-1 gap-2 rounded-lg border border-border p-2 sm:grid-cols-[minmax(0,1fr)_130px_100px_130px_36px] sm:items-end">
                  <Input label="Label" value={step.label} onChange={(event) => updateStep(index, { label: event.target.value })} />
                  <Select label="Timing" value={step.timing} options={TIMING_OPTIONS} onChange={(event) => updateStep(index, { timing: event.target.value as TatReminderStep['timing'] })} />
                  <Input label="Days" type="number" min={0} max={3650} value={step.days} onChange={(event) => updateStep(index, { days: Number(event.target.value) || 0 })} />
                  <Select label="Severity" value={step.severity} options={SEVERITY_OPTIONS} onChange={(event) => updateStep(index, { severity: event.target.value as TatReminderStep['severity'] })} />
                  <Button type="button" variant="ghost" size="sm" onClick={() => removeStep(index)} title="Remove step"><Trash2 className="h-4 w-4 text-error" /></Button>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h4 className="mb-2 text-sm font-semibold text-text-primary">Recipients</h4>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div className="rounded-lg border border-border">
                <p className="border-b border-border px-3 py-2 text-xs font-medium text-text-primary">Roles</p>
                <div className="max-h-44 space-y-1 overflow-y-auto p-2">
                  {recipientOptions.roles.map((role) => (
                    <label key={role.slug} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-sidebar-hover/60">
                      <input type="checkbox" checked={form.roleRecipients.includes(role.slug)} onChange={() => toggleRole(role.slug)} />
                      <span className="text-text-primary">{role.name}</span>
                      <span className="ml-auto font-mono text-[10px] text-text-muted">{role.slug}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="rounded-lg border border-border">
                <div className="flex items-center justify-between border-b border-border px-3 py-1.5">
                  <p className="text-xs font-medium text-text-primary">Specific users</p>
                  <span className="text-[10px] text-text-muted">{form.userRecipients.length} selected</span>
                </div>
                <div className="p-2">
                  <Input placeholder="Search users by email or role" value={userSearch} onChange={(event) => setUserSearch(event.target.value)} />
                  <div className="mt-2 max-h-32 space-y-1 overflow-y-auto">
                    {visibleUsers.map((user) => (
                      <label key={user.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-sidebar-hover/60">
                        <input type="checkbox" checked={form.userRecipients.includes(user.id)} onChange={() => toggleUser(user.id)} />
                        <span className="truncate text-text-primary">{user.email}</span>
                        <span className="ml-auto shrink-0 text-[10px] text-text-muted">{user.roleSlug || ''}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <label className={`mt-2 flex items-center gap-2 text-sm ${source?.supportsAssignee ? 'text-text-primary' : 'text-text-muted'}`}>
              <input type="checkbox" checked={form.includeAssignee} disabled={!source?.supportsAssignee} onChange={(event) => update('includeAssignee', event.target.checked)} />
              Also notify the record assignee when available
            </label>
          </section>

          <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <p className="mb-2 text-sm font-semibold text-text-primary">Channels</p>
              <div className="flex flex-wrap gap-4 rounded-lg border border-border px-3 py-2">
                <label className="flex items-center gap-2 text-sm text-text-primary"><input type="checkbox" checked={form.channels.includes('in_app')} onChange={() => toggleChannel('in_app')} /> In-app</label>
                <label className="flex items-center gap-2 text-sm text-text-primary"><input type="checkbox" checked={form.channels.includes('email')} onChange={() => toggleChannel('email')} /> Email</label>
              </div>
            </div>
            <label className="mt-6 flex items-center gap-2 text-sm text-text-primary">
              <input type="checkbox" checked={form.isActive} onChange={(event) => update('isActive', event.target.checked)} /> Rule is active
            </label>
            <Input label="Subject template" value={form.subjectTemplate} onChange={(event) => update('subjectTemplate', event.target.value)} helperText="Supports {{stepLabel}}, {{recordLabel}}, {{dueDate}}, {{module}}" />
            <Input label="Body template" value={form.bodyTemplate} onChange={(event) => update('bodyTemplate', event.target.value)} helperText="Supports {{stepLabelLower}}, {{recordLabel}}, {{dueDate}}, {{link}}" />
          </section>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3">
          <p className="text-xs text-text-muted"><CheckCircle2 className="mr-1 inline h-3.5 w-3.5" /> Historical alerts remain after rule deletion.</p>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={onCancel}>Cancel</Button>
            <Button type="submit" size="sm" loading={saving}><BellRing className="mr-2 h-4 w-4" /> {initial ? 'Save changes' : 'Create rule'}</Button>
          </div>
        </div>
      </form>
    </div>
  )
}
