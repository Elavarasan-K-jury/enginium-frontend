'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Badge } from '@/components/ui/Badge'
import { SlidePanel } from '@/components/ui/SlidePanel'
import { Modal } from '@/components/ui/Modal'
import { FilterBar } from '@/components/ui/FilterBar'
import { Pagination } from '@/components/ui/Pagination'
import { toast } from '@/components/ui/Toast'
import { ShiftAssigning } from '@/components/shifts/ShiftAssigning'
import { ShiftRotation } from '@/components/shifts/ShiftRotation'
import { HolidayManagement } from '@/components/shifts/HolidayManagement'
import { useAuthStore } from '@/store/authStore'
import { createShift, deleteShift, getShifts, updateShift } from '@/lib/api'
import type { Shift, ShiftInput } from '@/types'
import { RefreshCw, CalendarClock, Clock3, Eye, Pencil, Plus, Trash2 } from 'lucide-react'
import {
  WEEKDAYS,
  formatShiftDateTime,
  formatWeeklyOffDays,
  formatWorkingHours,
  toggleWeeklyOffDay,
  validateShiftWindow,
} from '@/lib/shift'

interface FormData {
  name: string
  description: string
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  weeklyOffDays: number[]
  isActive: boolean
}

type Errors = Partial<Record<keyof FormData | 'window', string>>

function emptyForm(): FormData {
  return {
    name: '',
    description: '',
    startDate: '',
    startTime: '',
    endDate: '',
    endTime: '',
    weeklyOffDays: [],
    isActive: true,
  }
}

function toForm(item: Shift): FormData {
  return {
    name: item.name,
    description: item.description || '',
    startDate: (item.startDate || '').slice(0, 10),
    startTime: (item.startTime || '').slice(0, 5),
    endDate: (item.endDate || '').slice(0, 10),
    endTime: (item.endTime || '').slice(0, 5),
    weeklyOffDays: Array.isArray(item.weeklyOffDays)
      ? [...item.weeklyOffDays].sort((a, b) => a - b)
      : [],
    isActive: Boolean(item.isActive),
  }
}

function errorText(err: unknown): string {
  const error = err as { response?: { data?: { message?: string } }; message?: string }
  return error?.response?.data?.message || error?.message || 'Something went wrong'
}

export default function ShiftsPage() {
  const canView = useAuthStore((s) => s.can('SHIFTS_VIEW'))
  const canCreate = useAuthStore((s) => s.can('SHIFTS_CREATE'))
  const canEdit = useAuthStore((s) => s.can('SHIFTS_EDIT'))
  const canDelete = useAuthStore((s) => s.can('SHIFTS_DELETE'))
  const canAssign = useAuthStore((s) => s.can('SHIFTS_ASSIGN'))
  const canViewRotation = useAuthStore((s) => s.can('SHIFTS_ROTATION_VIEW'))
  const canManageRotation = useAuthStore((s) => s.can('SHIFTS_ROTATION_MANAGE'))
  const canViewHolidays = useAuthStore((s) => s.can('HOLIDAYS_VIEW'))
  const canManageHolidays = useAuthStore((s) => s.can('HOLIDAYS_MANAGE'))

  const [activeTab, setActiveTab] = useState<'shifts' | 'assigning' | 'rotation' | 'holidays'>('shifts')
  const [shifts, setShifts] = useState<Shift[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  const [showForm, setShowForm] = useState(false)
  const [mode, setMode] = useState<'create' | 'edit' | 'view'>('create')
  const [editId, setEditId] = useState<string | null>(null)
  const [form, setForm] = useState<FormData>(emptyForm)
  const [errors, setErrors] = useState<Errors>({})
  const [saving, setSaving] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState<Shift | null>(null)
  const [deleting, setDeleting] = useState(false)

  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  const load = useCallback(async () => {
    if (!canView) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const res = await getShifts({ limit: '200' })
      setShifts(Array.isArray(res.data) ? res.data : [])
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setLoading(false)
    }
  }, [canView])

  useEffect(() => {
    Promise.resolve().then(() => load())
  }, [load])

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return shifts.filter((shift) => {
      const matchesStatus = !statusFilter || (statusFilter === 'active' ? shift.isActive : !shift.isActive)
      const matchesDate = (!dateFrom || shift.startDate >= dateFrom) && (!dateTo || shift.startDate <= dateTo)
      const matchesSearch = !query
        || shift.name.toLowerCase().includes(query)
        || (shift.description || '').toLowerCase().includes(query)
        || shift.startDate.toLowerCase().includes(query)
        || shift.endDate.toLowerCase().includes(query)
      return matchesStatus && matchesDate && matchesSearch
    })
  }, [shifts, search, statusFilter, dateFrom, dateTo])

  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)))
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize)

  const windowResult = useMemo(
    () => validateShiftWindow(form.startDate, form.startTime, form.endDate, form.endTime),
    [form.startDate, form.startTime, form.endDate, form.endTime]
  )
  const hasAllWindowFields = Boolean(form.startDate && form.startTime && form.endDate && form.endTime)
  const windowError = hasAllWindowFields ? windowResult.error : null

  function resetFilters() {
    setSearch('')
    setDateFrom('')
    setDateTo('')
    setStatusFilter('')
    setPage(1)
  }

  function openCreate() {
    setForm(emptyForm())
    setErrors({})
    setEditId(null)
    setMode('create')
    setShowForm(true)
  }

  function openEdit(item: Shift) {
    setForm(toForm(item))
    setErrors({})
    setEditId(item.id)
    setMode('edit')
    setShowForm(true)
  }

  function openView(item: Shift) {
    setForm(toForm(item))
    setErrors({})
    setEditId(item.id)
    setMode('view')
    setShowForm(true)
  }

  function setVal<K extends keyof FormData>(key: K, value: FormData[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
    if (errors[key] || errors.window) {
      setErrors((prev) => {
        const next = { ...prev }
        delete next[key]
        delete next.window
        return next
      })
    }
  }

  function toggleDay(day: number) {
    if (mode === 'view') return
    setForm((prev) => ({ ...prev, weeklyOffDays: toggleWeeklyOffDay(prev.weeklyOffDays, day) }))
    if (errors.weeklyOffDays || errors.window) {
      setErrors((prev) => {
        const next = { ...prev }
        delete next.weeklyOffDays
        delete next.window
        return next
      })
    }
  }

  function validate(): Errors {
    const next: Errors = {}
    const name = form.name.trim()
    if (!name) next.name = 'Shift name is required'
    else if (name.length > 100) next.name = 'Shift name must be 100 characters or fewer'
    if (form.description.trim().length > 500) next.description = 'Description must be 500 characters or fewer'
    if (!form.startDate) next.startDate = 'Start date is required'
    if (!form.startTime) next.startTime = 'Start time is required'
    if (!form.endDate) next.endDate = 'End date is required'
    if (!form.endTime) next.endTime = 'End time is required'
    if (form.weeklyOffDays.length >= 7) next.weeklyOffDays = 'At least one day must remain a working day'
    if (form.startDate && form.startTime && form.endDate && form.endTime) {
      const result = validateShiftWindow(form.startDate, form.startTime, form.endDate, form.endTime)
      if (result.error) next.window = result.error
    }
    return next
  }

  async function handleSave() {
    if (mode === 'view') return
    const validationErrors = validate()
    setErrors(validationErrors)
    if (Object.keys(validationErrors).length > 0) return

    setSaving(true)
    try {
      const payload: ShiftInput = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        startDate: form.startDate,
        startTime: form.startTime,
        endDate: form.endDate,
        endTime: form.endTime,
        weeklyOffDays: [...form.weeklyOffDays].sort((a, b) => a - b),
        isActive: form.isActive,
      }
      if (mode === 'edit' && editId) {
        await updateShift(editId, payload)
        toast.success('Shift updated')
      } else {
        await createShift(payload)
        toast.success('Shift created')
      }
      setShowForm(false)
      await load()
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteShift(deleteTarget.id)
      toast.success('Shift deleted')
      setDeleteTarget(null)
      await load()
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setDeleting(false)
    }
  }

  if (!canView) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-xs text-text-muted">
          <span>Dashboard</span><span>/</span><span>Administration</span><span>/</span><span className="text-text-primary font-medium">Shifts</span>
        </div>
        <Card>
          <CardContent>
            <p className="text-sm text-text-muted py-6 text-center">You do not have permission to view shifts.</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  const panelTitle = mode === 'create' ? 'Add Shift' : mode === 'edit' ? 'Edit Shift' : 'View Shift'

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs text-text-muted">
        <span>Dashboard</span><span>/</span><span>Administration</span><span>/</span><span className="text-text-primary font-medium">Shifts</span>
      </div>

      <div className="inline-flex items-center gap-1 rounded-xl border border-border bg-surface p-1" role="tablist" aria-label="Shift management">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'shifts'}
          onClick={() => setActiveTab('shifts')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${activeTab === 'shifts' ? 'bg-primary/10 text-primary' : 'text-text-muted hover:bg-sidebar-hover hover:text-text-primary'}`}
        >
          <Clock3 className="w-3.5 h-3.5" />
          Shifts
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'assigning'}
          onClick={() => setActiveTab('assigning')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${activeTab === 'assigning' ? 'bg-primary/10 text-primary' : 'text-text-muted hover:bg-sidebar-hover hover:text-text-primary'}`}
        >
          <CalendarClock className="w-3.5 h-3.5" />
          Shift Assigning
        </button>
        {canViewRotation && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'rotation'}
            onClick={() => setActiveTab('rotation')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${activeTab === 'rotation' ? 'bg-primary/10 text-primary' : 'text-text-muted hover:bg-sidebar-hover hover:text-text-primary'}`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Shift Rotation
          </button>
        )}
        {canViewHolidays && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'holidays'}
            onClick={() => setActiveTab('holidays')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${activeTab === 'holidays' ? 'bg-primary/10 text-primary' : 'text-text-muted hover:bg-sidebar-hover hover:text-text-primary'}`}
          >
            <CalendarClock className="w-3.5 h-3.5" />
            Holidays
          </button>
        )}
      </div>

      {activeTab === 'shifts' ? (
        <>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h1 className="text-lg font-bold text-text-primary flex items-center gap-2">
                <Clock3 className="w-4 h-4 text-primary" />
                Shifts
              </h1>
              <p className="text-sm text-text-muted mt-0.5">Manage shift timings, working hours and weekly off days</p>
            </div>
            {canCreate && (
              <Button size="sm" onClick={openCreate}><Plus className="w-4 h-4 mr-1" />Create New</Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <FilterBar
            searchPlaceholder="Search shifts..."
            searchValue={search}
            onSearchChange={(value) => { setSearch(value); setPage(1) }}
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={(value) => { setDateFrom(value); setPage(1) }}
            onDateToChange={(value) => { setDateTo(value); setPage(1) }}
            onReset={resetFilters}
            count={filtered.length}
          >
            <select
              className="w-44 h-9 rounded-lg border border-border bg-surface px-3 text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-primary"
              value={statusFilter}
              onChange={(event) => { setStatusFilter(event.target.value); setPage(1) }}
            >
              <option value="">All Statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </FilterBar>

          {loading ? (
            <p className="text-xs text-text-muted py-4 text-center">Loading shifts...</p>
          ) : filtered.length === 0 ? (
            <p className="text-xs text-text-muted py-4 text-center">
              {shifts.length === 0
                ? 'No shifts yet. Click "Create New" to add a shift.'
                : 'No matching shifts found.'}
            </p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="px-3 py-2 text-left font-medium text-text-muted">Shift Name</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">Start</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">End</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">Total Hours</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">Weekly Off</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">Status</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">Created</th>
                      <th className="px-3 py-2 text-right font-medium text-text-muted">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {paged.map((item) => (
                      <tr key={item.id} className="hover:bg-sidebar-hover transition-colors">
                        <td className="px-3 py-2">
                          <div className="font-medium text-text-primary">{item.name}</div>
                          {item.description && (
                            <div className="text-[11px] text-text-muted mt-0.5 max-w-[240px] truncate" title={item.description}>
                              {item.description}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-text-muted whitespace-nowrap">{formatShiftDateTime(item.startDate, item.startTime)}</td>
                        <td className="px-3 py-2 text-text-muted whitespace-nowrap">{formatShiftDateTime(item.endDate, item.endTime)}</td>
                        <td className="px-3 py-2 text-text-primary font-medium whitespace-nowrap">{formatWorkingHours(item.totalWorkingHours)}</td>
                        <td className="px-3 py-2 text-text-muted max-w-[150px] truncate" title={formatWeeklyOffDays(item.weeklyOffDays)}>
                          {formatWeeklyOffDays(item.weeklyOffDays)}
                        </td>
                        <td className="px-3 py-2">
                          <Badge variant={item.isActive ? 'success' : 'default'}>{item.isActive ? 'Active' : 'Inactive'}</Badge>
                        </td>
                        <td className="px-3 py-2 text-text-muted whitespace-nowrap">
                          {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : '-'}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => openView(item)}
                              title="View shift"
                              aria-label={`View ${item.name}`}
                              className="p-1.5 text-text-muted hover:text-primary rounded-lg hover:bg-sidebar-hover"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEdit(item)}
                                title="Edit shift"
                                aria-label={`Edit ${item.name}`}
                                className="p-1.5 text-text-muted hover:text-primary rounded-lg hover:bg-sidebar-hover"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(item)}
                                title="Delete shift"
                                aria-label={`Delete ${item.name}`}
                                className="p-1.5 text-text-muted hover:text-error rounded-lg hover:bg-sidebar-hover"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                total={filtered.length}
                page={safePage}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(size) => { setPageSize(size); setPage(1) }}
              />
            </>
          )}
        </CardContent>
      </Card>

      <SlidePanel
        open={showForm}
        onClose={() => setShowForm(false)}
        title={panelTitle}
        mode={mode}
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setShowForm(false)}>{mode === 'view' ? 'Close' : 'Cancel'}</Button>
            {mode !== 'view' && (
              <Button onClick={handleSave} loading={saving}>{mode === 'edit' ? 'Update' : 'Create'}</Button>
            )}
          </div>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-4">
          <div className="sm:col-span-2">
            <Input
              id="shiftName"
              label="Shift Name *"
              placeholder="e.g. Shift A, General Shift, Night Shift"
              value={form.name}
              onChange={(event) => setVal('name', event.target.value)}
              error={errors.name}
              disabled={mode === 'view'}
              maxLength={100}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="shiftDescription" className="block text-sm font-medium text-text-primary mb-1">Description</label>
            <textarea
              id="shiftDescription"
              rows={2}
              placeholder="Optional description..."
              value={form.description}
              onChange={(event) => setVal('description', event.target.value)}
              disabled={mode === 'view'}
              maxLength={500}
              className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-surface text-text-primary placeholder:text-text-muted/40 focus:border-primary focus:ring-1 focus:ring-primary disabled:bg-surface-muted disabled:text-text-muted disabled:cursor-default resize-none"
            />
            {errors.description
              ? <p className="text-sm text-error mt-1">{errors.description}</p>
              : <p className="text-xs text-text-muted mt-1">{form.description.length}/500 characters</p>}
          </div>

          <Input
            id="shiftStartDate"
            label="Start Date *"
            type="date"
            value={form.startDate}
            onChange={(event) => setVal('startDate', event.target.value)}
            error={errors.startDate}
            disabled={mode === 'view'}
          />
          <Input
            id="shiftStartTime"
            label="Start Time *"
            type="time"
            value={form.startTime}
            onChange={(event) => setVal('startTime', event.target.value)}
            error={errors.startTime}
            disabled={mode === 'view'}
          />
          <Input
            id="shiftEndDate"
            label="End Date *"
            type="date"
            value={form.endDate}
            onChange={(event) => setVal('endDate', event.target.value)}
            error={errors.endDate}
            disabled={mode === 'view'}
          />
          <Input
            id="shiftEndTime"
            label="End Time *"
            type="time"
            value={form.endTime}
            onChange={(event) => setVal('endTime', event.target.value)}
            error={errors.endTime}
            disabled={mode === 'view'}
          />

          <div className="sm:col-span-2">
            <Input
              id="shiftTotalHours"
              label="Total Working Hours"
              placeholder="Calculated automatically"
              value={windowResult.hours != null ? formatWorkingHours(windowResult.hours) : ''}
              readOnly
              error={errors.window || windowError || undefined}
              helperText={windowResult.minutes != null ? `${windowResult.minutes} minutes` : 'Calculated automatically from start and end date/time'}
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-text-primary mb-1">Weekly Off</label>
            <div className="grid grid-cols-7 gap-2">
              {WEEKDAYS.map((day) => {
                const checked = form.weeklyOffDays.includes(day.value)
                return (
                  <label
                    key={day.value}
                    className={`flex flex-col items-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-medium transition-colors ${
                      checked ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-surface text-text-muted hover:bg-sidebar-hover'
                    } ${mode === 'view' ? 'cursor-default opacity-80' : 'cursor-pointer'}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={mode === 'view'}
                      onChange={() => toggleDay(day.value)}
                      className="w-3.5 h-3.5 accent-primary"
                    />
                    <span>{day.label}</span>
                  </label>
                )
              })}
            </div>
            {errors.weeklyOffDays
              ? <p className="text-sm text-error mt-1">{errors.weeklyOffDays}</p>
              : <p className="text-xs text-text-muted mt-1">Checked days are non-working. At least one working day is required.</p>}
          </div>

          <div className="sm:col-span-2">
            <Select
              id="shiftIsActive"
              label="Status"
              options={[{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }]}
              value={String(form.isActive)}
              onChange={(event) => setVal('isActive', event.target.value === 'true')}
              disabled={mode === 'view'}
            />
          </div>
        </div>
      </SlidePanel>

      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete Shift"
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="danger" onClick={handleDelete} loading={deleting}>Delete</Button>
          </div>
        }
      >
        <p className="text-xs text-text-muted">
          Are you sure you want to delete {deleteTarget ? `"${deleteTarget.name}"` : 'this shift'}? This action cannot be undone.
        </p>
      </Modal>
        </>
      ) : activeTab === 'assigning' ? (
        <ShiftAssigning canAssign={canAssign} />
      ) : activeTab === 'rotation' ? (
        <ShiftRotation canManage={canManageRotation} />
      ) : (
        <HolidayManagement canManage={canManageHolidays} />
      )}
    </div>
  )
}
