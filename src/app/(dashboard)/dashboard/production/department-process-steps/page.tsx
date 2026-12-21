'use client'

import { useEffect, useMemo, useState } from 'react'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { Select } from '@/components/ui/Select'
import { FilterBar } from '@/components/ui/FilterBar'
import { Pagination } from '@/components/ui/Pagination'
import { ProcessProgressBar } from '@/components/production/ProcessProgressBar'
import { useAuthStore } from '@/store/authStore'
import { useFeatureNames } from '@/hooks/useFeatureNames'
import { getDepartmentOptions, getDepartmentProcessSteps, getRoleOptions } from '@/lib/api'
import { fmtQty } from '@/lib/utils'
import { toast } from '@/components/ui/Toast'
import type { DepartmentProcessStep, DepartmentProcessStepsMeta } from '@/types'

const statusOptions = [
  { value: 'Pending', label: 'Pending' },
  { value: 'In Progress', label: 'In Progress' },
  { value: 'Completed', label: 'Completed' },
  { value: 'On Hold', label: 'On Hold' },
  { value: 'Delayed', label: 'Delayed' },
]

const assignmentOptions = [
  { value: 'assigned', label: 'Assigned Only' },
  { value: 'unassigned', label: 'Unassigned Only' },
]

export default function DepartmentProcessStepsPage() {
  const user = useAuthStore((s) => s.user)
  const can = useAuthStore((s) => s.can)
  const { getName } = useFeatureNames()
  const canViewAll = can('PRODUCTION_DEPARTMENT_PROCESS_STEPS_VIEW_ALL')
  const [rows, setRows] = useState<DepartmentProcessStep[]>([])
  const [meta, setMeta] = useState<DepartmentProcessStepsMeta | null>(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [scope, setScope] = useState<'my_role' | 'my_department'>('my_role')
  const [departmentId, setDepartmentId] = useState('')
  const [roleId, setRoleId] = useState('')
  const [assignment, setAssignment] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [deptChoices, setDeptChoices] = useState<{ id: string; name: string; slug: string }[]>([])
  const [roleChoices, setRoleChoices] = useState<{ id: string; name: string; slug: string; departmentId: string }[]>([])

  useEffect(() => {
    getDepartmentOptions().then(setDeptChoices).catch(() => {})
    getRoleOptions().then(setRoleChoices).catch(() => {})
  }, [])

  useEffect(() => {
    let active = true
    const loadingTimer = setTimeout(() => { if (active) setLoading(true) }, 0)
    const params: Record<string, string> = {
      page: String(page),
      limit: String(pageSize),
    }
    if (search.trim()) params.search = search.trim()
    if (status) params.status = status
    if (dateFrom) params.dateFrom = dateFrom
    if (dateTo) params.dateTo = dateTo
    if (canViewAll) {
      if (departmentId) params.departmentId = departmentId
      if (roleId) params.roleId = roleId
      if (assignment) params.assignment = assignment
    } else {
      params.scope = scope
      if (scope === 'my_department' && roleId) params.roleId = roleId
    }
    getDepartmentProcessSteps(params)
      .then((res) => {
        if (!active) return
        setRows(Array.isArray(res.data) ? res.data : [])
        setMeta(res.meta || null)
      })
      .catch((err: unknown) => {
        if (!active) return
        setRows([])
        setMeta(null)
        const message = (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message
          || (err as { message?: string })?.message
          || 'Failed to load department process steps'
        toast.error(message)
      })
      .finally(() => {
        clearTimeout(loadingTimer)
        if (active) setLoading(false)
      })
    return () => { active = false; clearTimeout(loadingTimer) }
  }, [search, status, dateFrom, dateTo, scope, departmentId, roleId, assignment, page, pageSize, canViewAll])

  const myDepartmentId = meta?.myDepartmentId || user?.departmentId || ''
  const departmentOpts = useMemo(() => deptChoices.map((d) => ({ value: d.id, label: d.name })), [deptChoices])
  const roleOpts = useMemo(() => {
    const targetDepartment = canViewAll ? departmentId : (scope === 'my_department' ? myDepartmentId : '')
    return roleChoices
      .filter((r) => !targetDepartment || r.departmentId === targetDepartment)
      .map((r) => ({ value: r.id, label: r.name }))
  }, [roleChoices, canViewAll, departmentId, scope, myDepartmentId])

  const scopeLabel = canViewAll
    ? 'All Departments & Roles'
    : scope === 'my_department'
      ? 'My Department'
      : 'My Role'

  const handleDepartmentChange = (value: string) => {
    setDepartmentId(value)
    setRoleId('')
    setPage(1)
  }

  const handleScopeChange = (next: 'my_role' | 'my_department') => {
    setScope(next)
    setRoleId('')
    setPage(1)
  }

  const statusTone = (value: string) => {
    const normalized = value.toLowerCase()
    if (normalized === 'complete' || normalized === 'completed') return 'bg-success/10 text-success'
    if (normalized === 'delayed') return 'bg-error/10 text-error'
    if (normalized === 'in progress') return 'bg-primary/10 text-primary'
    return 'bg-warning/10 text-warning'
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs text-text-muted">
        <span>Dashboard</span><span>/</span><span>Production</span><span>/</span>
        <span className="text-text-primary font-medium">{getName('department_process_steps')}</span>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-lg font-bold text-text-primary">{getName('department_process_steps')}</h1>
              <p className="text-sm text-text-muted mt-0.5">Read-only process steps from route cards, filtered by department and role assignment</p>
            </div>
            <span className="inline-flex items-center rounded-full border border-border bg-surface-muted px-2.5 py-1 text-[11px] font-medium text-text-muted">
              {scopeLabel}
            </span>
          </div>
        </CardHeader>
        <CardContent>
          <FilterBar
            searchPlaceholder="Search route card, operation, product, batch..."
            searchValue={search}
            onSearchChange={(v) => { setSearch(v); setPage(1) }}
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={(v) => { setDateFrom(v); setPage(1) }}
            onDateToChange={(v) => { setDateTo(v); setPage(1) }}
            onReset={() => {
              setSearch(''); setStatus(''); setDateFrom(''); setDateTo('')
              setDepartmentId(''); setRoleId(''); setAssignment(''); setPage(1)
            }}
            count={meta?.total ?? rows.length}
          />

          <div className="flex flex-wrap items-end gap-3 mb-4">
            {!canViewAll && (
              <div>
                <label className="block text-sm font-medium text-text-primary mb-1">Visibility</label>
                <div className="inline-flex rounded-lg border border-border bg-surface p-0.5">
                  <button
                    type="button"
                    onClick={() => handleScopeChange('my_role')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${scope === 'my_role' ? 'bg-primary text-white' : 'text-text-muted hover:text-text-primary'}`}
                  >
                    My Role
                  </button>
                  <button
                    type="button"
                    onClick={() => handleScopeChange('my_department')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${scope === 'my_department' ? 'bg-primary text-white' : 'text-text-muted hover:text-text-primary'}`}
                  >
                    My Department
                  </button>
                </div>
              </div>
            )}
            {canViewAll && (
              <div className="w-52">
                <Select
                  id="dpsDepartment"
                  label="Department"
                  options={departmentOpts}
                  placeholder="All Departments"
                  value={departmentId}
                  onChange={(e) => handleDepartmentChange(e.target.value)}
                />
              </div>
            )}
            {(canViewAll || scope === 'my_department') && (
              <div className="w-52">
                <Select
                  id="dpsRole"
                  label="Role"
                  options={roleOpts}
                  placeholder="All Roles"
                  value={roleId}
                  onChange={(e) => { setRoleId(e.target.value); setPage(1) }}
                />
              </div>
            )}
            {canViewAll && (
              <div className="w-52">
                <Select
                  id="dpsAssignment"
                  label="Assignment"
                  options={assignmentOptions}
                  placeholder="All Steps"
                  value={assignment}
                  onChange={(e) => { setAssignment(e.target.value); setPage(1) }}
                />
              </div>
            )}
            <div className="w-44">
              <Select
                id="dpsStatus"
                label="Status"
                options={statusOptions}
                placeholder="All Statuses"
                value={status}
                onChange={(e) => { setStatus(e.target.value); setPage(1) }}
              />
            </div>
          </div>

          {loading ? (
            <p className="text-xs text-text-muted py-8 text-center">Loading department process steps...</p>
          ) : rows.length === 0 ? (
            <p className="text-xs text-text-muted py-8 text-center">
              {search || status || dateFrom || dateTo || departmentId || roleId || assignment
                ? 'No process steps match the current filters.'
                : 'No department process steps found for this visibility scope.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border">
                    <th className="px-3 py-2 text-left font-medium text-text-muted">Route Card</th>
                    <th className="px-3 py-2 text-left font-medium text-text-muted">Product</th>
                    <th className="px-3 py-2 text-left font-medium text-text-muted">Work Order / Batch</th>
                    <th className="px-3 py-2 text-left font-medium text-text-muted">Process</th>
                    <th className="px-3 py-2 text-left font-medium text-text-muted">Department</th>
                    <th className="px-3 py-2 text-left font-medium text-text-muted">Role</th>
                    <th className="px-3 py-2 text-left font-medium text-text-muted">Progress</th>
                    <th className="px-3 py-2 text-left font-medium text-text-muted">Status</th>
                    <th className="px-3 py-2 text-left font-medium text-text-muted">Schedule</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((row) => (
                    <tr key={row.id} className="hover:bg-sidebar-hover transition-colors align-top">
                      <td className="px-3 py-2">
                        <div className="font-medium text-text-primary whitespace-nowrap">{row.routeCardNo}</div>
                        <div className="text-[10px] text-text-muted whitespace-nowrap">{row.routeCardDate || '-'}</div>
                      </td>
                      <td className="px-3 py-2 text-text-muted">
                        <div className="max-w-[200px] truncate text-text-primary" title={row.partNumberName || ''}>{row.partNumberName || '-'}</div>
                        {row.revision && <div className="text-[10px] text-text-muted">Rev {row.revision}</div>}
                      </td>
                      <td className="px-3 py-2 text-text-muted">
                        <div className="text-text-primary">{row.workOrderBatchNumber || '-'}</div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-primary/10 px-1 text-[10px] font-semibold text-primary">{row.sequenceNo}</span>
                          <span className="max-w-[240px] truncate font-medium text-text-primary" title={row.operationDetail}>{row.operationDetail}</span>
                          {row.isFinalInspection && <span className="rounded bg-warning/10 px-1.5 py-0.5 text-[10px] font-medium text-warning">Final</span>}
                        </div>
                        {row.machineAssigned && <div className="mt-1 text-[10px] text-text-muted">Machine: {row.machineAssigned}</div>}
                      </td>
                      <td className="px-3 py-2 text-text-muted whitespace-nowrap">
                        {row.departmentName ? `${row.departmentName}${row.departmentArchived ? ' (Archived)' : ''}` : 'Unassigned'}
                      </td>
                      <td className="px-3 py-2 text-text-muted whitespace-nowrap">
                        {row.roleName ? `${row.roleName}${row.roleArchived ? ' (Archived)' : ''}` : 'Unassigned'}
                      </td>
                      <td className="px-3 py-2 min-w-[160px]">
                        <ProcessProgressBar percent={row.progressPercent} produced={row.producedQty} target={row.targetQty} />
                        <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-text-muted">
                          <span>Accepted: {fmtQty(row.acceptedQty)}</span>
                          <span>Rejected: {fmtQty(row.rejectedQty)}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusTone(row.taskStatus || row.status)}`}>
                          {row.taskStatus || row.status}
                        </span>
                        {row.status && row.status !== (row.taskStatus || '') && (
                          <div className="mt-1 text-[10px] text-text-muted">{row.status}</div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-text-muted whitespace-nowrap">
                        {row.scheduledDate ? (
                          <>
                            <div>{row.scheduledDate}</div>
                            <div className="text-[10px] text-text-muted">Scheduled</div>
                          </>
                        ) : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <Pagination
            total={meta?.total ?? rows.length}
            page={page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(size) => { setPageSize(size); setPage(1) }}
          />
        </CardContent>
      </Card>
    </div>
  )
}
