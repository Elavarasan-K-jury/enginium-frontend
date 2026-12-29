'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { FilterBar } from '@/components/ui/FilterBar'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { Pagination } from '@/components/ui/Pagination'
import { Select } from '@/components/ui/Select'
import { Textarea } from '@/components/ui/Textarea'
import { toast } from '@/components/ui/Toast'
import {
  cancelShiftRotation,
  cancelShiftSwap,
  createShiftRotation,
  createShiftSwap,
  getShiftRotationEmployees,
  getShiftRotationGroups,
  getShiftRotations,
  getShifts,
  getShiftSwapEmployees,
  getShiftSwaps,
  updateShiftRotation,
  updateShiftSwap,
} from '@/lib/api'
import {
  formatShiftDateTime,
  isValidDateOnly,
  scheduleStatusVariant,
  todayDateOnly,
  validateScheduleRange,
} from '@/lib/shift'
import type {
  Shift,
  ShiftRotation,
  ShiftRotationEmployee,
  ShiftRotationGroup,
  ShiftRotationInput,
  ShiftScheduleStatus,
  ShiftSwap,
  ShiftSwapEmployeeOption,
  ShiftSwapInput,
} from '@/types'
import { RefreshCw, CalendarClock, Pencil, Plus, Users } from 'lucide-react'

type ScheduleMode = 'rotation' | 'swap'

interface ShiftRotationProps {
  canManage: boolean
}

interface RotationForm {
  fromShiftId: string
  toShiftId: string
  fromDate: string
  toDate: string
  remarks: string
}

interface SwapForm {
  user1Id: string
  user2Id: string
  fromDate: string
  toDate: string
  reason: string
}

interface RotationErrors {
  fromShiftId?: string
  toShiftId?: string
  date?: string
  employees?: string
  remarks?: string
}

interface SwapErrors {
  user1Id?: string
  user2Id?: string
  date?: string
  reason?: string
}

interface CancelTarget {
  kind: ScheduleMode
  id: string
  label: string
}

function errorText(err: unknown): string {
  const error = err as { response?: { data?: { message?: string } }; message?: string }
  return error?.response?.data?.message || error?.message || 'Something went wrong'
}

function checkboxClass() {
  return 'w-3.5 h-3.5 accent-primary cursor-pointer'
}

function shiftOptionLabel(shift: { name: string; startTime: string; endTime: string }) {
  return `${shift.name} (${shift.startTime} - ${shift.endTime})`
}

async function fetchAllRotationEmployees(shiftId: string, asOf: string, excludeRotationId?: string): Promise<ShiftRotationEmployee[]> {
  const all: ShiftRotationEmployee[] = []
  let page = 1
  let total = 0
  do {
    const res = await getShiftRotationEmployees({
      fromShiftId: shiftId,
      asOf,
      page: String(page),
      limit: '100',
      ...(excludeRotationId ? { excludeRotationId } : {}),
    })
    const rows = Array.isArray(res.data) ? res.data : []
    all.push(...rows)
    total = res.meta?.total ?? all.length
    page++
  } while (all.length < total && page <= 10)
  return all
}

export function ShiftRotation({ canManage }: ShiftRotationProps) {
  const [mode, setMode] = useState<ScheduleMode>('rotation')
  const [records, setRecords] = useState<Array<ShiftRotation | ShiftSwap>>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  const [activeShifts, setActiveShifts] = useState<Shift[]>([])
  const [rotationGroups, setRotationGroups] = useState<ShiftRotationGroup[]>([])
  const [rotationEmployees, setRotationEmployees] = useState<ShiftRotationEmployee[]>([])
  const [rotationEmployeesLoading, setRotationEmployeesLoading] = useState(false)
  const [employeeSearch, setEmployeeSearch] = useState('')
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(new Set())

  const [showRotationModal, setShowRotationModal] = useState(false)
  const [editingRotation, setEditingRotation] = useState<ShiftRotation | null>(null)
  const [rotationForm, setRotationForm] = useState<RotationForm>({
    fromShiftId: '',
    toShiftId: '',
    fromDate: '',
    toDate: '',
    remarks: '',
  })
  const [rotationErrors, setRotationErrors] = useState<RotationErrors>({})
  const [savingRotation, setSavingRotation] = useState(false)

  const [swapEmployees, setSwapEmployees] = useState<ShiftSwapEmployeeOption[]>([])
  const [swapEmployeesLoading, setSwapEmployeesLoading] = useState(false)
  const [showSwapModal, setShowSwapModal] = useState(false)
  const [editingSwap, setEditingSwap] = useState<ShiftSwap | null>(null)
  const [swapForm, setSwapForm] = useState<SwapForm>({
    user1Id: '',
    user2Id: '',
    fromDate: '',
    toDate: '',
    reason: '',
  })
  const [swapErrors, setSwapErrors] = useState<SwapErrors>({})
  const [savingSwap, setSavingSwap] = useState(false)

  const [cancelTarget, setCancelTarget] = useState<CancelTarget | null>(null)
  const [cancelling, setCancelling] = useState(false)

  useEffect(() => {
    let active = true
    getShifts({ limit: '200' })
      .then((res) => {
        if (!active) return
        setActiveShifts((Array.isArray(res.data) ? res.data : []).filter((shift) => shift.isActive))
      })
      .catch((err) => {
        if (active) toast.error(errorText(err))
      })
    return () => { active = false }
  }, [])

  const loadRecords = useCallback(async () => {
    setLoading(true)
    try {
      const params: Record<string, string> = {
        page: String(page),
        limit: String(pageSize),
      }
      if (search.trim()) params.search = search.trim()
      if (statusFilter) params.status = statusFilter
      const res = mode === 'rotation' ? await getShiftRotations(params) : await getShiftSwaps(params)
      setRecords(Array.isArray(res.data) ? res.data : [])
      setTotal(res.meta?.total ?? 0)
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setLoading(false)
    }
  }, [mode, page, pageSize, search, statusFilter])

  useEffect(() => {
    Promise.resolve().then(() => loadRecords())
  }, [loadRecords])

  useEffect(() => {
    if (!showRotationModal) return
    let active = true
    Promise.resolve().then(async () => {
      if (!active) return
      const today = todayDateOnly()
      const asOf = isValidDateOnly(rotationForm.fromDate) && rotationForm.fromDate >= today
        ? rotationForm.fromDate
        : today

      getShiftRotationGroups(asOf)
        .then((res) => {
          if (active) setRotationGroups(Array.isArray(res.groups) ? res.groups : [])
        })
        .catch((err) => {
          if (active) toast.error(errorText(err))
        })

      if (!rotationForm.fromShiftId) {
        setRotationEmployees([])
        setRotationEmployeesLoading(false)
        return
      }

      setRotationEmployeesLoading(true)
      try {
        const rows = await fetchAllRotationEmployees(rotationForm.fromShiftId, asOf, editingRotation?.id)
        if (active) setRotationEmployees(rows)
      } catch (err) {
        if (active) {
          setRotationEmployees([])
          toast.error(errorText(err))
        }
      } finally {
        if (active) setRotationEmployeesLoading(false)
      }
    })
    return () => { active = false }
  }, [showRotationModal, rotationForm.fromShiftId, rotationForm.fromDate, editingRotation?.id])

  useEffect(() => {
    if (!showSwapModal) return
    let active = true
    Promise.resolve().then(async () => {
      if (!active) return
      const today = todayDateOnly()
      const asOf = isValidDateOnly(swapForm.fromDate) && swapForm.fromDate >= today
        ? swapForm.fromDate
        : today
      setSwapEmployeesLoading(true)
      try {
        const rows = await getShiftSwapEmployees({
          asOf,
          ...(editingSwap?.id ? { excludeSwapId: editingSwap.id } : {}),
        })
        if (active) setSwapEmployees(Array.isArray(rows) ? rows : [])
      } catch (err) {
        if (active) {
          setSwapEmployees([])
          toast.error(errorText(err))
        }
      } finally {
        if (active) setSwapEmployeesLoading(false)
      }
    })
    return () => { active = false }
  }, [showSwapModal, swapForm.fromDate, editingSwap?.id])

  const groupCountByShift = useMemo(() => {
    const counts = new Map<string, number>()
    for (const group of rotationGroups) counts.set(group.shiftId, group.count)
    return counts
  }, [rotationGroups])

  const activeShiftOptions = useMemo(() => activeShifts.map((shift) => {
    const count = groupCountByShift.get(shift.id)
    return {
      value: shift.id,
      label: count === undefined ? shiftOptionLabel(shift) : `${shiftOptionLabel(shift)} - ${count} assigned`,
    }
  }), [activeShifts, groupCountByShift])

  const filteredRotationEmployees = useMemo(() => {
    const query = employeeSearch.trim().toLowerCase()
    if (!query) return rotationEmployees
    return rotationEmployees.filter((employee) => [
      employee.name,
      employee.email,
      employee.employeeCode,
      employee.department?.name,
      employee.role?.name,
      employee.currentShift?.name,
    ].some((value) => String(value || '').toLowerCase().includes(query)))
  }, [rotationEmployees, employeeSearch])

  const pagedRotationSelected = filteredRotationEmployees.length > 0
    && filteredRotationEmployees.every((employee) => selectedUserIds.has(employee.id))

  const swapOptions = useMemo(() => swapEmployees.map((employee) => ({
    value: employee.id,
    label: `${employee.name}${employee.employeeCode ? ` (${employee.employeeCode})` : ''} - ${employee.currentShift?.name || 'No shift assigned'}`,
    disabled: !employee.currentShift,
  })), [swapEmployees])

  const selectedSwapUser1 = swapEmployees.find((employee) => employee.id === swapForm.user1Id) || null
  const selectedSwapUser2 = swapEmployees.find((employee) => employee.id === swapForm.user2Id) || null

  function changeMode(nextMode: ScheduleMode) {
    setMode(nextMode)
    setSearch('')
    setStatusFilter('')
    setPage(1)
  }

  function openCreateRotation() {
    const today = todayDateOnly()
    setEditingRotation(null)
    setRotationForm({
      fromShiftId: '',
      toShiftId: '',
      fromDate: today,
      toDate: today,
      remarks: '',
    })
    setRotationErrors({})
    setSelectedUserIds(new Set())
    setEmployeeSearch('')
    setRotationEmployees([])
    setShowRotationModal(true)
  }

  function openEditRotation(record: ShiftRotation) {
    setEditingRotation(record)
    setRotationForm({
      fromShiftId: record.fromShiftId,
      toShiftId: record.toShiftId,
      fromDate: record.fromDate,
      toDate: record.toDate,
      remarks: record.remarks || '',
    })
    setRotationErrors({})
    setSelectedUserIds(new Set(record.employeeIds))
    setEmployeeSearch('')
    setShowRotationModal(true)
  }

  function toggleRotationEmployee(userId: string) {
    setSelectedUserIds((prev) => {
      const next = new Set(prev)
      if (next.has(userId)) next.delete(userId)
      else next.add(userId)
      return next
    })
    if (rotationErrors.employees) setRotationErrors((prev) => ({ ...prev, employees: undefined }))
  }

  function toggleAllRotationEmployees() {
    setSelectedUserIds((prev) => {
      const next = new Set(prev)
      for (const employee of filteredRotationEmployees) {
        if (pagedRotationSelected) next.delete(employee.id)
        else next.add(employee.id)
      }
      return next
    })
    if (rotationErrors.employees) setRotationErrors((prev) => ({ ...prev, employees: undefined }))
  }

  function validateRotation(): RotationErrors {
    const errors: RotationErrors = {}
    if (!rotationForm.fromShiftId) errors.fromShiftId = 'Source shift is required'
    if (!rotationForm.toShiftId) errors.toShiftId = 'Target shift is required'
    else if (rotationForm.toShiftId === rotationForm.fromShiftId) {
      errors.toShiftId = 'Target shift must be different from source shift'
    }
    const dateError = validateScheduleRange(rotationForm.fromDate, rotationForm.toDate, todayDateOnly())
    if (dateError) errors.date = dateError
    if (selectedUserIds.size === 0) errors.employees = 'Select at least one employee'
    if (rotationForm.remarks.trim().length > 500) errors.remarks = 'Remarks must be 500 characters or fewer'
    return errors
  }

  async function handleSaveRotation() {
    const errors = validateRotation()
    setRotationErrors(errors)
    if (Object.keys(errors).length > 0) return

    const payload: ShiftRotationInput = {
      fromShiftId: rotationForm.fromShiftId,
      toShiftId: rotationForm.toShiftId,
      userIds: Array.from(selectedUserIds),
      fromDate: rotationForm.fromDate,
      toDate: rotationForm.toDate,
      remarks: rotationForm.remarks.trim() || null,
    }
    setSavingRotation(true)
    try {
      if (editingRotation) {
        await updateShiftRotation(editingRotation.id, payload)
        toast.success('Shift rotation updated')
      } else {
        await createShiftRotation(payload)
        toast.success('Shift rotation created')
      }
      setShowRotationModal(false)
      await loadRecords()
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setSavingRotation(false)
    }
  }

  function openCreateSwap() {
    const today = todayDateOnly()
    setEditingSwap(null)
    setSwapForm({
      user1Id: '',
      user2Id: '',
      fromDate: today,
      toDate: today,
      reason: '',
    })
    setSwapErrors({})
    setShowSwapModal(true)
  }

  function openEditSwap(record: ShiftSwap) {
    setEditingSwap(record)
    setSwapForm({
      user1Id: record.user1Id,
      user2Id: record.user2Id,
      fromDate: record.fromDate,
      toDate: record.toDate,
      reason: record.reason || '',
    })
    setSwapErrors({})
    setShowSwapModal(true)
  }

  function validateSwap(): SwapErrors {
    const errors: SwapErrors = {}
    const first = swapEmployees.find((employee) => employee.id === swapForm.user1Id)
    const second = swapEmployees.find((employee) => employee.id === swapForm.user2Id)
    if (!first) errors.user1Id = 'Select the first employee'
    else if (!first.currentShift) errors.user1Id = 'The first employee has no assigned shift on this date'
    if (!second) errors.user2Id = 'Select the second employee'
    else if (!second.currentShift) errors.user2Id = 'The second employee has no assigned shift on this date'
    else if (swapForm.user2Id === swapForm.user1Id) errors.user2Id = 'Select a different employee'
    else if (first?.currentShift && second.currentShift.id === first.currentShift.id) {
      errors.user2Id = 'Employees must be assigned to different shifts'
    }
    const dateError = validateScheduleRange(swapForm.fromDate, swapForm.toDate, todayDateOnly())
    if (dateError) errors.date = dateError
    if (swapForm.reason.trim().length > 500) errors.reason = 'Reason must be 500 characters or fewer'
    return errors
  }

  async function handleSaveSwap() {
    const errors = validateSwap()
    setSwapErrors(errors)
    if (Object.keys(errors).length > 0) return

    const payload: ShiftSwapInput = {
      user1Id: swapForm.user1Id,
      user2Id: swapForm.user2Id,
      fromDate: swapForm.fromDate,
      toDate: swapForm.toDate,
      reason: swapForm.reason.trim() || null,
    }
    setSavingSwap(true)
    try {
      if (editingSwap) {
        await updateShiftSwap(editingSwap.id, payload)
        toast.success('Employee swap updated')
      } else {
        await createShiftSwap(payload)
        toast.success('Employee swap created')
      }
      setShowSwapModal(false)
      await loadRecords()
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setSavingSwap(false)
    }
  }

  async function handleCancel() {
    if (!cancelTarget) return
    setCancelling(true)
    try {
      if (cancelTarget.kind === 'rotation') await cancelShiftRotation(cancelTarget.id)
      else await cancelShiftSwap(cancelTarget.id)
      toast.success(`${cancelTarget.kind === 'rotation' ? 'Shift rotation' : 'Employee swap'} cancelled`)
      setCancelTarget(null)
      await loadRecords()
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setCancelling(false)
    }
  }

  const statusOptions = [
    { value: '', label: 'All statuses' },
    { value: 'Upcoming', label: 'Upcoming' },
    { value: 'Active', label: 'Active' },
    { value: 'Completed', label: 'Completed' },
    { value: 'Cancelled', label: 'Cancelled' },
  ]

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-primary" />
                Shift Rotation
              </h2>
              <p className="text-sm text-text-muted mt-0.5">
                Temporarily rotate teams between shifts or swap shifts between two employees
              </p>
            </div>
            {canManage && (
              <Button
                size="sm"
                onClick={mode === 'rotation' ? openCreateRotation : openCreateSwap}
                disabled={activeShifts.length === 0}
                title={activeShifts.length === 0 ? 'No active shifts available' : undefined}
              >
                <Plus className="w-4 h-4 mr-1" />
                {mode === 'rotation' ? 'Bulk Rotation' : 'Employee Swap'}
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {!canManage && (
            <p className="mb-3 rounded-lg border border-border bg-surface-muted px-3 py-2 text-xs text-text-muted">
              You have view-only access to shift rotations and employee swaps.
            </p>
          )}

          <div className="inline-flex items-center gap-1 rounded-xl border border-border bg-surface p-1 mb-3" role="tablist" aria-label="Shift schedule type">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'rotation'}
              onClick={() => changeMode('rotation')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${mode === 'rotation' ? 'bg-primary/10 text-primary' : 'text-text-muted hover:bg-sidebar-hover hover:text-text-primary'}`}
            >
              <Users className="w-3.5 h-3.5" />
              Bulk Rotation
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'swap'}
              onClick={() => changeMode('swap')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${mode === 'swap' ? 'bg-primary/10 text-primary' : 'text-text-muted hover:bg-sidebar-hover hover:text-text-primary'}`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Employee Swap
            </button>
          </div>

          <FilterBar
            searchPlaceholder={mode === 'rotation' ? 'Search employees, shifts or remarks...' : 'Search employees, shifts or reason...'}
            searchValue={search}
            onSearchChange={(value) => { setSearch(value); setPage(1) }}
            onReset={() => { setSearch(''); setStatusFilter(''); setPage(1) }}
            hasActiveFilters={search.trim() !== '' || statusFilter !== ''}
            count={total}
            countLabel={mode === 'rotation' ? 'rotation' : 'swap'}
          >
            <div className="w-40">
              <Select
                value={statusFilter}
                options={statusOptions}
                onChange={(event) => { setStatusFilter(event.target.value); setPage(1) }}
                aria-label="Status filter"
              />
            </div>
          </FilterBar>

          {loading ? (
            <p className="text-xs text-text-muted py-4 text-center">Loading...</p>
          ) : records.length === 0 ? (
            <p className="text-xs text-text-muted py-4 text-center">
              {mode === 'rotation' ? 'No shift rotations found.' : 'No employee swaps found.'}
            </p>
          ) : mode === 'rotation' ? (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="px-3 py-2 text-left font-medium text-text-muted">Employees</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">From Shift</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">To Shift</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">From Date</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">To Date</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">Status</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">Remarks</th>
                      {canManage && <th className="px-3 py-2 text-right font-medium text-text-muted">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {(records as ShiftRotation[]).map((record) => (
                      <tr key={record.id} className="hover:bg-sidebar-hover">
                        <td className="px-3 py-2 align-top max-w-[220px]">
                          <div className="font-medium text-text-primary truncate" title={record.employees.map((employee) => employee.name).join(', ')}>
                            {record.employees.slice(0, 2).map((employee) => employee.name).join(', ') || 'Unknown'}
                            {record.employeeCount > 2 ? ` +${record.employeeCount - 2}` : ''}
                          </div>
                          <div className="text-[11px] text-text-muted">{record.employeeCount} {record.employeeCount === 1 ? 'employee' : 'employees'}</div>
                        </td>
                        <td className="px-3 py-2 align-top">
                          <div className="font-medium text-text-primary whitespace-nowrap">{record.fromShift?.name || '-'}</div>
                          {record.fromShift && (
                            <div className="text-[11px] text-text-muted whitespace-nowrap">{record.fromShift.startTime} - {record.fromShift.endTime}</div>
                          )}
                        </td>
                        <td className="px-3 py-2 align-top">
                          <div className="font-medium text-text-primary whitespace-nowrap">{record.toShift?.name || '-'}</div>
                          {record.toShift && (
                            <div className="text-[11px] text-text-muted whitespace-nowrap">{record.toShift.startTime} - {record.toShift.endTime}</div>
                          )}
                        </td>
                        <td className="px-3 py-2 align-top whitespace-nowrap">{formatShiftDateTime(record.fromDate, null)}</td>
                        <td className="px-3 py-2 align-top whitespace-nowrap">{formatShiftDateTime(record.toDate, null)}</td>
                        <td className="px-3 py-2 align-top">
                          <Badge variant={scheduleStatusVariant(record.status as ShiftScheduleStatus)}>{record.status}</Badge>
                        </td>
                        <td className="px-3 py-2 align-top max-w-[200px]">
                          <span className="text-text-muted block truncate" title={record.remarks || ''}>{record.remarks || '-'}</span>
                        </td>
                        {canManage && (
                          <td className="px-3 py-2 align-top text-right whitespace-nowrap">
                            {record.status === 'Upcoming' ? (
                              <div className="inline-flex items-center gap-1">
                                <Button size="sm" variant="ghost" onClick={() => openEditRotation(record)}>
                                  <Pencil className="w-3.5 h-3.5 mr-1" />Edit
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setCancelTarget({
                                    kind: 'rotation',
                                    id: record.id,
                                    label: `${record.employeeCount} employees, ${record.fromShift?.name || 'source'} to ${record.toShift?.name || 'target'}`,
                                  })}
                                >
                                  Cancel
                                </Button>
                              </div>
                            ) : (
                              <span className="text-text-muted">-</span>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                total={total}
                page={Math.min(page, Math.max(1, Math.ceil(total / pageSize)))}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(size) => { setPageSize(size); setPage(1) }}
              />
            </>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="px-3 py-2 text-left font-medium text-text-muted">Employee 1</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">Employee 2</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">Shifts</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">From Date</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">To Date</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">Status</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">Reason</th>
                      {canManage && <th className="px-3 py-2 text-right font-medium text-text-muted">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {(records as ShiftSwap[]).map((record) => (
                      <tr key={record.id} className="hover:bg-sidebar-hover">
                        <td className="px-3 py-2 align-top">
                          <div className="font-medium text-text-primary">{record.user1.name}</div>
                          <div className="text-[11px] text-text-muted">{record.user1.employeeCode || record.user1.email}</div>
                        </td>
                        <td className="px-3 py-2 align-top">
                          <div className="font-medium text-text-primary">{record.user2.name}</div>
                          <div className="text-[11px] text-text-muted">{record.user2.employeeCode || record.user2.email}</div>
                        </td>
                        <td className="px-3 py-2 align-top">
                          <div className="font-medium text-text-primary whitespace-nowrap">
                            {record.user1Shift?.name || '-'} <span className="text-text-muted mx-1">&harr;</span> {record.user2Shift?.name || '-'}
                          </div>
                          <div className="text-[11px] text-text-muted whitespace-nowrap">
                            {record.user1.name} receives {record.user2Shift?.name || '-'}
                          </div>
                        </td>
                        <td className="px-3 py-2 align-top whitespace-nowrap">{formatShiftDateTime(record.fromDate, null)}</td>
                        <td className="px-3 py-2 align-top whitespace-nowrap">{formatShiftDateTime(record.toDate, null)}</td>
                        <td className="px-3 py-2 align-top">
                          <Badge variant={scheduleStatusVariant(record.status as ShiftScheduleStatus)}>{record.status}</Badge>
                        </td>
                        <td className="px-3 py-2 align-top max-w-[200px]">
                          <span className="text-text-muted block truncate" title={record.reason || ''}>{record.reason || '-'}</span>
                        </td>
                        {canManage && (
                          <td className="px-3 py-2 align-top text-right whitespace-nowrap">
                            {record.status === 'Upcoming' ? (
                              <div className="inline-flex items-center gap-1">
                                <Button size="sm" variant="ghost" onClick={() => openEditSwap(record)}>
                                  <Pencil className="w-3.5 h-3.5 mr-1" />Edit
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setCancelTarget({
                                    kind: 'swap',
                                    id: record.id,
                                    label: `${record.user1.name} and ${record.user2.name}, ${record.user1Shift?.name || '-'} and ${record.user2Shift?.name || '-'}`,
                                  })}
                                >
                                  Cancel
                                </Button>
                              </div>
                            ) : (
                              <span className="text-text-muted">-</span>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                total={total}
                page={Math.min(page, Math.max(1, Math.ceil(total / pageSize)))}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(size) => { setPageSize(size); setPage(1) }}
              />
            </>
          )}
        </CardContent>
      </Card>

      <Modal
        open={showRotationModal}
        onClose={() => { if (!savingRotation) setShowRotationModal(false) }}
        title={editingRotation ? 'Edit Shift Rotation' : 'Create Shift Rotation'}
        size="xl"
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setShowRotationModal(false)} disabled={savingRotation}>Cancel</Button>
            <Button onClick={handleSaveRotation} loading={savingRotation}>
              {editingRotation ? 'Save Changes' : 'Create Rotation'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              id="rotationFromShift"
              label="From Shift *"
              placeholder="Select source shift"
              options={activeShiftOptions}
              value={rotationForm.fromShiftId}
              onChange={(event) => {
                setRotationForm((prev) => ({ ...prev, fromShiftId: event.target.value }))
                setSelectedUserIds(new Set())
                setEmployeeSearch('')
                setRotationErrors((prev) => ({ ...prev, fromShiftId: undefined, employees: undefined }))
              }}
              error={rotationErrors.fromShiftId}
            />
            <Select
              id="rotationToShift"
              label="To Shift *"
              placeholder="Select target shift"
              options={activeShifts.map((shift) => ({ value: shift.id, label: shiftOptionLabel(shift) }))}
              value={rotationForm.toShiftId}
              onChange={(event) => {
                setRotationForm((prev) => ({ ...prev, toShiftId: event.target.value }))
                setRotationErrors((prev) => ({ ...prev, toShiftId: undefined }))
              }}
              error={rotationErrors.toShiftId}
            />
            <Input
              id="rotationFromDate"
              label="From Date *"
              type="date"
              min={todayDateOnly()}
              value={rotationForm.fromDate}
              onChange={(event) => {
                setRotationForm((prev) => ({ ...prev, fromDate: event.target.value }))
                setSelectedUserIds(new Set())
                setRotationErrors((prev) => ({ ...prev, date: undefined, employees: undefined }))
              }}
            />
            <Input
              id="rotationToDate"
              label="To Date *"
              type="date"
              min={rotationForm.fromDate || todayDateOnly()}
              value={rotationForm.toDate}
              onChange={(event) => {
                setRotationForm((prev) => ({ ...prev, toDate: event.target.value }))
                setRotationErrors((prev) => ({ ...prev, date: undefined }))
              }}
            />
          </div>
          {rotationErrors.date && <p className="text-xs text-error">{rotationErrors.date}</p>}

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-text-primary">Employees in Source Shift</span>
                <Badge variant="info">{selectedUserIds.size} selected</Badge>
              </div>
              <div className="w-56">
                <Input
                  placeholder="Search employees..."
                  value={employeeSearch}
                  onChange={(event) => setEmployeeSearch(event.target.value)}
                />
              </div>
            </div>
            {rotationErrors.employees && <p className="text-xs text-error mb-1">{rotationErrors.employees}</p>}
            <div className="rounded-lg border border-border overflow-hidden">
              {!rotationForm.fromShiftId ? (
                <p className="px-3 py-4 text-xs text-text-muted text-center">Select a source shift to view eligible employees.</p>
              ) : rotationEmployeesLoading ? (
                <p className="px-3 py-4 text-xs text-text-muted text-center">Loading employees...</p>
              ) : filteredRotationEmployees.length === 0 ? (
                <p className="px-3 py-4 text-xs text-text-muted text-center">
                  {rotationEmployees.length === 0 ? 'No employees have an effective or upcoming assignment to this shift.' : 'No matching employees.'}
                </p>
              ) : (
                <div className="max-h-64 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-surface-muted">
                      <tr className="border-b border-border">
                        <th className="px-3 py-2 w-8 text-left">
                          <input
                            type="checkbox"
                            checked={pagedRotationSelected}
                            onChange={toggleAllRotationEmployees}
                            aria-label="Select all visible employees"
                            className={checkboxClass()}
                          />
                        </th>
                        <th className="px-3 py-2 text-left font-medium text-text-muted">Employee</th>
                        <th className="px-3 py-2 text-left font-medium text-text-muted">Code</th>
                        <th className="px-3 py-2 text-left font-medium text-text-muted">Department</th>
                        <th className="px-3 py-2 text-left font-medium text-text-muted">Role</th>
                        <th className="px-3 py-2 text-left font-medium text-text-muted">Effective / Upcoming Shift</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredRotationEmployees.map((employee) => {
                        const checked = selectedUserIds.has(employee.id)
                        return (
                          <tr key={employee.id} className={checked ? 'bg-primary/5' : ''}>
                            <td className="px-3 py-2">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleRotationEmployee(employee.id)}
                                aria-label={`Select ${employee.name}`}
                                className={checkboxClass()}
                              />
                            </td>
                            <td className="px-3 py-2">
                              <div className="font-medium text-text-primary">{employee.name}</div>
                              <div className="text-[11px] text-text-muted">{employee.email}</div>
                            </td>
                            <td className="px-3 py-2 text-text-muted whitespace-nowrap">{employee.employeeCode || '-'}</td>
                            <td className="px-3 py-2 text-text-muted whitespace-nowrap">{employee.department?.name || '-'}</td>
                            <td className="px-3 py-2 text-text-muted whitespace-nowrap">{employee.role?.name || '-'}</td>
                            <td className="px-3 py-2 text-text-muted whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <span>{employee.currentShift?.name || '-'}</span>
                                {employee.isUpcoming && <Badge variant="info">Upcoming</Badge>}
                              </div>
                              {employee.isUpcoming && employee.effectiveFrom && (
                                <div className="text-[11px] text-text-muted">From {formatShiftDateTime(employee.effectiveFrom, null)}</div>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          <Textarea
            id="rotationRemarks"
            label="Remarks"
            rows={2}
            maxLength={500}
            placeholder="Optional reason or notes for this rotation"
            value={rotationForm.remarks}
            onChange={(event) => {
              setRotationForm((prev) => ({ ...prev, remarks: event.target.value }))
              setRotationErrors((prev) => ({ ...prev, remarks: undefined }))
            }}
            error={rotationErrors.remarks}
          />
          <div className="flex items-start gap-2 rounded-lg border border-border bg-surface-muted px-3 py-2 text-xs text-text-muted">
            <CalendarClock className="w-3.5 h-3.5 mt-0.5 shrink-0 text-primary" />
            <span>Employees work the target shift during these dates, then automatically return to their latest permanent shift assignment.</span>
          </div>
        </div>
      </Modal>

      <Modal
        open={showSwapModal}
        onClose={() => { if (!savingSwap) setShowSwapModal(false) }}
        title={editingSwap ? 'Edit Employee Swap' : 'Create Employee Swap'}
        size="lg"
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setShowSwapModal(false)} disabled={savingSwap}>Cancel</Button>
            <Button onClick={handleSaveSwap} loading={savingSwap}>
              {editingSwap ? 'Save Changes' : 'Create Swap'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {swapEmployeesLoading && (
            <p className="text-xs text-text-muted">Loading employees and effective shifts...</p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Select
                id="swapUser1"
                label="Employee 1 *"
                placeholder="Select first employee"
                options={swapOptions.map((option) => ({
                  ...option,
                  disabled: option.disabled || option.value === swapForm.user2Id,
                }))}
                value={swapForm.user1Id}
                onChange={(event) => {
                  setSwapForm((prev) => ({ ...prev, user1Id: event.target.value }))
                  setSwapErrors((prev) => ({ ...prev, user1Id: undefined, user2Id: undefined }))
                }}
                error={swapErrors.user1Id}
              />
              <p className="mt-1 text-xs text-text-muted">
                Current shift: <span className="font-medium text-text-primary">{selectedSwapUser1?.currentShift?.name || 'Not assigned'}</span>
              </p>
            </div>
            <div>
              <Select
                id="swapUser2"
                label="Employee 2 *"
                placeholder="Select second employee"
                options={swapOptions.map((option) => ({
                  ...option,
                  disabled: option.disabled || option.value === swapForm.user1Id,
                }))}
                value={swapForm.user2Id}
                onChange={(event) => {
                  setSwapForm((prev) => ({ ...prev, user2Id: event.target.value }))
                  setSwapErrors((prev) => ({ ...prev, user2Id: undefined }))
                }}
                error={swapErrors.user2Id}
              />
              <p className="mt-1 text-xs text-text-muted">
                Current shift: <span className="font-medium text-text-primary">{selectedSwapUser2?.currentShift?.name || 'Not assigned'}</span>
              </p>
            </div>
          </div>

          {selectedSwapUser1?.currentShift && selectedSwapUser2?.currentShift && (
            <div className="rounded-lg border border-border bg-surface-muted px-3 py-2 text-xs text-text-muted">
              {selectedSwapUser1.name} ({selectedSwapUser1.currentShift.name}) will work {selectedSwapUser2.currentShift.name}, and {selectedSwapUser2.name} ({selectedSwapUser2.currentShift.name}) will work {selectedSwapUser1.currentShift.name}.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              id="swapFromDate"
              label="From Date *"
              type="date"
              min={todayDateOnly()}
              value={swapForm.fromDate}
              onChange={(event) => {
                setSwapForm((prev) => ({ ...prev, fromDate: event.target.value }))
                setSwapErrors((prev) => ({ ...prev, date: undefined }))
              }}
            />
            <Input
              id="swapToDate"
              label="To Date *"
              type="date"
              min={swapForm.fromDate || todayDateOnly()}
              value={swapForm.toDate}
              onChange={(event) => {
                setSwapForm((prev) => ({ ...prev, toDate: event.target.value }))
                setSwapErrors((prev) => ({ ...prev, date: undefined }))
              }}
            />
          </div>
          {swapErrors.date && <p className="text-xs text-error">{swapErrors.date}</p>}

          <Textarea
            id="swapReason"
            label="Reason"
            rows={2}
            maxLength={500}
            placeholder="Optional reason for this swap"
            value={swapForm.reason}
            onChange={(event) => {
              setSwapForm((prev) => ({ ...prev, reason: event.target.value }))
              setSwapErrors((prev) => ({ ...prev, reason: undefined }))
            }}
            error={swapErrors.reason}
          />
          <div className="flex items-start gap-2 rounded-lg border border-border bg-surface-muted px-3 py-2 text-xs text-text-muted">
            <CalendarClock className="w-3.5 h-3.5 mt-0.5 shrink-0 text-primary" />
            <span>Both employees temporarily exchange their shifts for these dates, then return to their latest permanent shift assignments.</span>
          </div>
        </div>
      </Modal>

      <Modal
        open={!!cancelTarget}
        onClose={() => { if (!cancelling) setCancelTarget(null) }}
        title={`Cancel ${cancelTarget?.kind === 'swap' ? 'Employee Swap' : 'Shift Rotation'}`}
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setCancelTarget(null)} disabled={cancelling}>Keep</Button>
            <Button variant="danger" onClick={handleCancel} loading={cancelling}>Cancel Schedule</Button>
          </div>
        }
      >
        <p className="text-xs text-text-muted">
          Cancel the upcoming schedule for {cancelTarget?.label || 'this record'}? Employees will use their permanent shift assignments instead. This cannot be undone.
        </p>
      </Modal>
    </>
  )
}
