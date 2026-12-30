'use client'

import { useCallback, useEffect, useMemo, useState, type ComponentType } from 'react'
import Link from 'next/link'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Select } from '@/components/ui/Select'
import { useAuthStore } from '@/store/authStore'
import { useCapabilityStore } from '@/store/capabilityStore'
import { useFeatureNames } from '@/hooks/useFeatureNames'
import { getDepartmentOverview } from '@/lib/api'
import { toast } from '@/components/ui/Toast'
import type {
  DepartmentOverviewResponse,
  DepartmentOverviewRow,
  DepartmentOverviewStatus,
  DepartmentOverviewProductionSummary,
} from '@/types'
import {
  Building2, Users, LogIn, UserX, Factory, ClipboardList, Layers, GraduationCap,
  AlertTriangle, CheckCircle2, RefreshCw, Search, ExternalLink, Clock, Activity,
} from 'lucide-react'

function errText(err: unknown, fallback: string) {
  const e = err as { response?: { data?: { message?: string } }; message?: string }
  return e?.response?.data?.message || e?.message || fallback
}

function pct(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, value))
}

function statusBadge(status: DepartmentOverviewStatus) {
  if (status === 'attention') return <Badge variant="warning"><AlertTriangle className="w-3 h-3 mr-1" />Needs attention</Badge>
  if (status === 'on_track') return <Badge variant="success"><CheckCircle2 className="w-3 h-3 mr-1" />On track</Badge>
  return <Badge variant="default">No activity</Badge>
}

function ProgressLine({ value, tone = 'bg-success' }: { value: number; tone?: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
      <div className={`h-full rounded-full transition-all ${tone}`} style={{ width: `${pct(value)}%` }} />
    </div>
  )
}

function TinyStat({ label, value, tone = 'text-text-primary' }: { label: string; value: number | string; tone?: string }) {
  return (
    <div className="rounded-md bg-surface px-2 py-1.5 border border-border/60 min-w-0">
      <p className="text-[10px] text-text-muted truncate">{label}</p>
      <p className={`text-sm font-bold leading-tight tabular-nums ${tone}`}>{value}</p>
    </div>
  )
}

function SummaryTile({ label, value, sub, icon: Icon, color }: {
  label: string
  value: string | number
  sub?: string
  icon: ComponentType<{ className?: string }>
  color: string
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 py-3">
        <div className={`p-2.5 rounded-xl ${color}`}>
          <Icon className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] text-text-muted">{label}</p>
          <p className="text-lg font-bold text-text-primary leading-tight tabular-nums">{value}</p>
          {sub && <p className="text-[10px] text-text-muted truncate">{sub}</p>}
        </div>
      </CardContent>
    </Card>
  )
}

function ProductionPanel({ production, canOpenProcessSteps }: {
  production: DepartmentOverviewProductionSummary
  canOpenProcessSteps: boolean
}) {
  return (
    <section className="rounded-lg border border-border bg-background p-3">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <Factory className="w-3.5 h-3.5 text-primary" />
          <h4 className="text-xs font-semibold text-text-primary">Production</h4>
        </div>
        {canOpenProcessSteps && (
          <Link href="/dashboard/production/department-process-steps" className="text-[10px] font-semibold text-secondary hover:underline inline-flex items-center gap-1">
            Steps <ExternalLink className="w-3 h-3" />
          </Link>
        )}
      </div>
      {production.totalSteps === 0 ? (
        <p className="text-[11px] text-text-muted">No route-card process steps assigned.</p>
      ) : (
        <>
          <div className="flex items-end justify-between gap-3 mb-1.5">
            <div>
              <p className="text-lg font-bold text-text-primary leading-none tabular-nums">{production.activeSteps}</p>
              <p className="text-[10px] text-text-muted mt-0.5">open of {production.totalSteps} steps</p>
            </div>
            <div className="text-right">
              <p className="text-xs font-semibold text-text-primary tabular-nums">{production.completionRate}%</p>
              <p className="text-[10px] text-text-muted">completed</p>
            </div>
          </div>
          <ProgressLine value={production.completionRate} tone="bg-primary" />
          <div className="grid grid-cols-4 gap-1.5 mt-2.5">
            <TinyStat label="Cards" value={production.routeCards} />
            <TinyStat label="Pending" value={production.pending} tone="text-warning" />
            <TinyStat label="In prog." value={production.inProgress} tone="text-primary" />
            <TinyStat label="On hold" value={production.onHold} tone={production.onHold > 0 ? 'text-error' : 'text-text-muted'} />
          </div>
        </>
      )}
    </section>
  )
}

function DepartmentCard({ dept, canOpenProcessSteps }: { dept: DepartmentOverviewRow; canOpenProcessSteps: boolean }) {
  const { users, production, engineering, training } = dept
  return (
    <Card className="overflow-hidden">
      <CardHeader className="py-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-text-primary truncate">{dept.name}</h3>
                {!dept.isActive && <Badge variant="default">Inactive</Badge>}
                {statusBadge(dept.status)}
              </div>
              <p className="text-[11px] text-text-muted mt-0.5 truncate">
                {dept.slug} · {dept.roles} role{dept.roles === 1 ? '' : 's'} · {users.total} active employee{users.total === 1 ? '' : 's'}
              </p>
            </div>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <section className="rounded-lg border border-border bg-background p-3">
            <div className="flex items-center gap-2 mb-2">
              <Users className="w-3.5 h-3.5 text-secondary" />
              <h4 className="text-xs font-semibold text-text-primary">Attendance</h4>
            </div>
            {users.total === 0 ? (
              <p className="text-[11px] text-text-muted">No active employees in this department.</p>
            ) : (
              <>
                <div className="flex items-end justify-between gap-3 mb-1.5">
                  <div>
                    <p className="text-lg font-bold text-text-primary leading-none tabular-nums">{users.loggedInToday}</p>
                    <p className="text-[10px] text-text-muted mt-0.5">logged in today</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-semibold text-text-primary tabular-nums">{users.attendanceRate}%</p>
                    <p className="text-[10px] text-text-muted">of {users.total} active</p>
                  </div>
                </div>
                <ProgressLine value={users.attendanceRate} tone="bg-success" />
                <div className="grid grid-cols-2 gap-1.5 mt-2.5">
                  <TinyStat label="Logged in" value={users.loggedInToday} tone="text-success" />
                  <TinyStat label="Not logged in" value={users.notLoggedInToday} tone={users.notLoggedInToday > 0 ? 'text-warning' : 'text-text-muted'} />
                </div>
              </>
            )}
          </section>

          <ProductionPanel production={production} canOpenProcessSteps={canOpenProcessSteps} />

          <section className="rounded-lg border border-border bg-background p-3">
            <div className="flex items-center gap-2 mb-2">
              <Layers className="w-3.5 h-3.5 text-secondary" />
              <h4 className="text-xs font-semibold text-text-primary">Engineering processes</h4>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <TinyStat label="Process masters" value={engineering.processes} />
              <TinyStat label="Products covered" value={engineering.products} />
            </div>
            {engineering.processes === 0 && (
              <p className="text-[10px] text-text-muted mt-2">No process details assigned to this department.</p>
            )}
          </section>

          <section className="rounded-lg border border-border bg-background p-3">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2">
                <GraduationCap className="w-3.5 h-3.5 text-secondary" />
                <h4 className="text-xs font-semibold text-text-primary">Training</h4>
              </div>
              {training.overdue > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-error/10 px-2 py-0.5 text-[10px] font-semibold text-error">
                  <AlertTriangle className="w-3 h-3" />
                  {training.overdue} overdue
                </span>
              )}
            </div>
            {training.total === 0 ? (
              <p className="text-[11px] text-text-muted">No active training assignments.</p>
            ) : (
              <>
                <div className="flex items-end justify-between gap-3 mb-1.5">
                  <div>
                    <p className="text-lg font-bold text-text-primary leading-none tabular-nums">{training.completed}</p>
                    <p className="text-[10px] text-text-muted mt-0.5">completed of {training.total}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-semibold text-text-primary tabular-nums">{training.completionRate}%</p>
                    <p className="text-[10px] text-text-muted">completion</p>
                  </div>
                </div>
                <ProgressLine value={training.completionRate} tone="bg-secondary" />
                <div className="grid grid-cols-3 gap-1.5 mt-2.5">
                  <TinyStat label="Pending" value={training.pending} tone="text-warning" />
                  <TinyStat label="In progress" value={training.inProgress} tone="text-primary" />
                  <TinyStat label="Overdue" value={training.overdue} tone={training.overdue > 0 ? 'text-error' : 'text-text-muted'} />
                </div>
              </>
            )}
          </section>
        </div>
      </CardContent>
    </Card>
  )
}

export default function DepartmentOverviewPage() {
  const can = useAuthStore((s) => s.can)
  const { getName } = useFeatureNames()
  const canViewAll = can('CENTRALIZED_VIEW_VIEW_ALL')
  const canView = can('CENTRALIZED_VIEW_VIEW') || canViewAll
  const productionDepartmentProcessSteps = useCapabilityStore((s) => s.productionDepartmentProcessSteps)
  const canOpenProcessSteps = productionDepartmentProcessSteps
    && (can('PRODUCTION_DEPARTMENT_PROCESS_STEPS_VIEW') || can('PRODUCTION_DEPARTMENT_PROCESS_STEPS_VIEW_ALL'))

  const [data, setData] = useState<DepartmentOverviewResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  const load = useCallback(async (silent = false) => {
    if (!canView) {
      setLoading(false)
      return
    }
    if (silent) setRefreshing(true)
    else setLoading(true)
    setError('')
    try {
      const res = await getDepartmentOverview()
      setData(res)
    } catch (err: unknown) {
      const message = errText(err, 'Failed to load department overview')
      setError(message)
      toast.error(message)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [canView])

  useEffect(() => {
    const timer = setTimeout(() => { void load() }, 0)
    return () => clearTimeout(timer)
  }, [load])

  const departments = useMemo(() => data?.departments ?? [], [data])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return departments.filter((dept) => {
      if (departmentId && dept.id !== departmentId) return false
      if (statusFilter && dept.status !== statusFilter) return false
      if (!q) return true
      return `${dept.name} ${dept.slug}`.toLowerCase().includes(q)
    })
  }, [departments, departmentId, search, statusFilter])

  const totals = useMemo(() => {
    const unassigned = data?.unassigned
    let activeEmployees = 0
    let loggedInToday = 0
    let notLoggedInToday = 0
    let activeSteps = 0
    let inProgressSteps = 0
    let onHoldSteps = 0
    let processMasters = 0
    let trainingTotal = 0
    let trainingCompleted = 0
    let trainingOverdue = 0
    for (const dept of departments) {
      activeEmployees += dept.users.total
      loggedInToday += dept.users.loggedInToday
      notLoggedInToday += dept.users.notLoggedInToday
      activeSteps += dept.production.activeSteps
      inProgressSteps += dept.production.inProgress
      onHoldSteps += dept.production.onHold
      processMasters += dept.engineering.processes
      trainingTotal += dept.training.total
      trainingCompleted += dept.training.completed
      trainingOverdue += dept.training.overdue
    }
    activeSteps += unassigned?.production.activeSteps || 0
    inProgressSteps += unassigned?.production.inProgress || 0
    onHoldSteps += unassigned?.production.onHold || 0
    processMasters += unassigned?.engineering.processes || 0
    return {
      departments: departments.length,
      activeEmployees,
      loggedInToday,
      notLoggedInToday,
      activeSteps,
      inProgressSteps,
      onHoldSteps,
      processMasters,
      trainingTotal,
      trainingCompleted,
      trainingOverdue,
      attentionDepartments: departments.filter((dept) => dept.status === 'attention').length,
    }
  }, [data, departments])

  const departmentOptions = useMemo(
    () => departments.map((dept) => ({ value: dept.id, label: dept.name })),
    [departments]
  )
  const statusOptions = [
    { value: 'attention', label: 'Needs attention' },
    { value: 'on_track', label: 'On track' },
    { value: 'no_data', label: 'No activity' },
  ]

  if (!canView) {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-base font-bold text-text-primary">{getName('department_overview')}</h2>
        </div>
        <Card>
          <CardContent className="py-10 text-center text-sm text-text-muted">
            You do not have permission to view the centralized department data.
          </CardContent>
        </Card>
      </div>
    )
  }

  const unassigned = data?.unassigned
  const hasUnassigned = (unassigned?.production.totalSteps || 0) > 0 || (unassigned?.engineering.processes || 0) > 0

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs text-text-muted">
        <span>Dashboard</span><span>/</span>
        <span className="text-text-primary font-medium">{getName('department_overview')}</span>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-lg font-bold text-text-primary">{getName('department_overview')}</h1>
              <p className="text-sm text-text-muted mt-0.5">
                All departments on one screen — attendance, production process steps, engineering processes and training
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center rounded-full border border-border bg-surface-muted px-2.5 py-1 text-[11px] font-medium text-text-muted">
                {data?.canViewAll ? 'All Departments' : 'My Department'}
              </span>
              <button
                type="button"
                onClick={() => load(true)}
                disabled={refreshing || loading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-text-primary hover:bg-sidebar-hover disabled:opacity-50 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && data && (
            <div className="flex items-center gap-2 rounded-lg border border-error/30 bg-error/10 px-3 py-2 text-xs text-error">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
            <SummaryTile
              label="Departments"
              value={totals.departments}
              sub={totals.attentionDepartments > 0 ? `${totals.attentionDepartments} need attention` : 'Active department list'}
              icon={Building2}
              color="text-secondary bg-secondary/10"
            />
            <SummaryTile
              label="Active Employees"
              value={totals.activeEmployees}
              sub={`${totals.notLoggedInToday} not logged in today`}
              icon={Users}
              color="text-primary bg-primary/10"
            />
            <SummaryTile
              label="Logged In Today"
              value={totals.loggedInToday}
              sub={totals.activeEmployees > 0 ? `${Math.round((totals.loggedInToday / totals.activeEmployees) * 1000) / 10}% attendance` : 'No active employees'}
              icon={LogIn}
              color="text-success bg-success/10"
            />
            <SummaryTile
              label="Open Process Steps"
              value={totals.activeSteps}
              sub={`${totals.inProgressSteps} in progress · ${totals.onHoldSteps} on hold`}
              icon={ClipboardList}
              color="text-warning bg-warning/10"
            />
            <SummaryTile
              label="Training Overdue"
              value={totals.trainingOverdue}
              sub={`${totals.trainingCompleted}/${totals.trainingTotal} completed`}
              icon={GraduationCap}
              color={totals.trainingOverdue > 0 ? 'text-error bg-error/10' : 'text-secondary bg-secondary/10'}
            />
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search department name or slug..."
                className="w-full rounded-lg border border-border bg-surface py-2 pl-9 pr-3 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
            {data?.canViewAll && (
              <div className="w-full sm:w-56">
                <Select
                  id="overviewDepartment"
                  label="Department"
                  options={departmentOptions}
                  placeholder="All Departments"
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                />
              </div>
            )}
            <div className="w-full sm:w-48">
              <Select
                id="overviewStatus"
                label="Status"
                options={statusOptions}
                placeholder="All Statuses"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              />
            </div>
            <div className="ml-auto flex items-center gap-1.5 text-[11px] text-text-muted pb-2">
              <Activity className="w-3.5 h-3.5" />
              {filtered.length} of {departments.length} department{departments.length === 1 ? '' : 's'}
              {data?.generatedAt && (
                <>
                  <span>·</span>
                  <Clock className="w-3 h-3" />
                  <span>Updated {new Date(data.generatedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span>
                </>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {loading && !data ? (
        <Card>
          <CardContent className="flex items-center justify-center gap-2 py-12 text-sm text-text-muted">
            <RefreshCw className="w-4 h-4 animate-spin" />
            Loading department overview...
          </CardContent>
        </Card>
      ) : error && !data ? (
        <Card>
          <CardContent className="py-10 text-center space-y-3">
            <div className="inline-flex items-center gap-2 text-sm text-error">
              <AlertTriangle className="w-4 h-4" />
              {error}
            </div>
            <div>
              <button
                type="button"
                onClick={() => load()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 transition-opacity"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Try again
              </button>
            </div>
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-text-muted">
            {departments.length === 0
              ? 'No departments found for your visibility scope.'
              : 'No departments match the current filters.'}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-4">
          {filtered.map((dept) => (
            <DepartmentCard key={dept.id} dept={dept} canOpenProcessSteps={canOpenProcessSteps} />
          ))}
        </div>
      )}

      {data?.canViewAll && hasUnassigned && unassigned && (
        <Card>
          <CardHeader className="py-3">
            <div className="flex items-start gap-2.5">
              <div className="p-2 rounded-lg bg-warning/10 text-warning shrink-0">
                <UserX className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-text-primary">Unassigned</h3>
                <p className="text-[11px] text-text-muted mt-0.5">Records without a department or role assignment</p>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <ProductionPanel production={unassigned.production} canOpenProcessSteps={canOpenProcessSteps} />
              <section className="rounded-lg border border-border bg-background p-3">
                <div className="flex items-center gap-2 mb-2">
                  <Layers className="w-3.5 h-3.5 text-secondary" />
                  <h4 className="text-xs font-semibold text-text-primary">Engineering processes</h4>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <TinyStat label="Process masters" value={unassigned.engineering.processes} />
                  <TinyStat label="Products covered" value={unassigned.engineering.products} />
                </div>
              </section>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
