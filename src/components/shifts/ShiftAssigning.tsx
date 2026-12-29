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
import { toast } from '@/components/ui/Toast'
import { assignShift, getAssignableShiftUsers, getCurrentShiftAssignments, getShiftAssignmentHistory, getShifts } from '@/lib/api'
import {
  filterAssignmentUsers,
  formatScheduleRange,
  formatShiftDateTime,
  scheduleStatusVariant,
  todayDateOnly,
  validateEffectiveFrom,
} from '@/lib/shift'
import type { AssignableUser, CurrentShiftAssignment, Shift, ShiftAssignmentHistoryEntry } from '@/types'
import { CalendarClock, Plus, Users } from 'lucide-react'

interface ShiftAssigningProps {
  canAssign: boolean
}

interface AssignmentErrors {
  shiftId?: string
  effectiveFrom?: string
}

function errorText(err: unknown): string {
  const error = err as { response?: { data?: { message?: string } }; message?: string }
  return error?.response?.data?.message || error?.message || 'Something went wrong'
}

function checkboxClass() {
  return 'w-3.5 h-3.5 accent-primary cursor-pointer'
}

export function ShiftAssigning({ canAssign }: ShiftAssigningProps) {
  const [users, setUsers] = useState<AssignableUser[]>([])
  const [assignments, setAssignments] = useState<Record<string, CurrentShiftAssignment>>({})
  const [upcomingAssignments, setUpcomingAssignments] = useState<Record<string, CurrentShiftAssignment>>({})
  const [activeShifts, setActiveShifts] = useState<Shift[]>([])
  const [asOf, setAsOf] = useState('')
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

  const [showAssign, setShowAssign] = useState(false)
  const [assignShiftId, setAssignShiftId] = useState('')
  const [effectiveFrom, setEffectiveFrom] = useState('')
  const [effectiveMin, setEffectiveMin] = useState('')
  const [assignErrors, setAssignErrors] = useState<AssignmentErrors>({})
  const [assigning, setAssigning] = useState(false)

  const [historyUser, setHistoryUser] = useState<AssignableUser | null>(null)
  const [historyEntries, setHistoryEntries] = useState<ShiftAssignmentHistoryEntry[]>([])
  const [historyTotal, setHistoryTotal] = useState(0)
  const [historyPage, setHistoryPage] = useState(1)
  const [historyPageSize, setHistoryPageSize] = useState(10)
  const [historyLoading, setHistoryLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const today = todayDateOnly()
      const [usersRes, currentRes, shiftsRes] = await Promise.all([
        getAssignableShiftUsers(),
        getCurrentShiftAssignments(today),
        getShifts({ limit: '200' }),
      ])
      const activeUsers = Array.isArray(usersRes) ? usersRes : []
      const currentMap: Record<string, CurrentShiftAssignment> = {}
      for (const assignment of currentRes?.assignments || []) {
        currentMap[assignment.userId] = assignment
      }
      const upcomingMap: Record<string, CurrentShiftAssignment> = {}
      for (const assignment of currentRes?.upcomingAssignments || []) {
        upcomingMap[assignment.userId] = assignment
      }
      setUsers(activeUsers)
      setAssignments(currentMap)
      setUpcomingAssignments(upcomingMap)
      setAsOf(currentRes?.asOf || today)
      setActiveShifts((Array.isArray(shiftsRes.data) ? shiftsRes.data : []).filter((shift) => shift.isActive))
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    Promise.resolve().then(() => load())
  }, [load])

  const filtered = useMemo(
    () => filterAssignmentUsers(users, assignments, search, upcomingAssignments),
    [users, assignments, upcomingAssignments, search]
  )
  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)))
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize)
  const selectedUsers = useMemo(() => users.filter((user) => selectedIds.has(user.id)), [users, selectedIds])
  const selectedCount = selectedIds.size
  const pageAllSelected = paged.length > 0 && paged.every((user) => selectedIds.has(user.id))

  function toggleUser(userId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(userId)) next.delete(userId)
      else next.add(userId)
      return next
    })
  }

  function togglePage() {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      for (const user of paged) {
        if (pageAllSelected) next.delete(user.id)
        else next.add(user.id)
      }
      return next
    })
  }

  function openAssign() {
    const today = todayDateOnly()
    setAssignShiftId('')
    setEffectiveFrom(today)
    setEffectiveMin(today)
    setAssignErrors({})
    setShowAssign(true)
  }

  async function handleAssign() {
    const nextErrors: AssignmentErrors = {}
    const selectedShift = activeShifts.find((shift) => shift.id === assignShiftId)
    if (!selectedShift) nextErrors.shiftId = 'Please select an active shift'
    const dateError = validateEffectiveFrom(effectiveFrom, effectiveMin || todayDateOnly())
    if (dateError) nextErrors.effectiveFrom = dateError
    setAssignErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setAssigning(true)
    try {
      const result = await assignShift({
        userIds: Array.from(selectedIds),
        shiftId: assignShiftId,
        effectiveFrom,
      })
      const effectiveLabel = formatShiftDateTime(result.effectiveFrom, null)
      toast.success(
        `${result.count === 1 ? 'Shift assigned to 1 user' : `Shift assigned to ${result.count} users`}, effective ${effectiveLabel}`
      )
      setShowAssign(false)
      setSelectedIds(new Set())
      await load()
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setAssigning(false)
    }
  }

  const shiftOptions = activeShifts.map((shift) => ({
    value: shift.id,
    label: `${shift.name} (${shift.startTime} - ${shift.endTime})`,
  }))

  async function loadHistory(user: AssignableUser, nextPage = historyPage, nextLimit = historyPageSize) {
    setHistoryLoading(true)
    try {
      const res = await getShiftAssignmentHistory(user.id, {
        page: String(nextPage),
        limit: String(nextLimit),
      })
      setHistoryEntries(Array.isArray(res.data) ? res.data : [])
      setHistoryTotal(res.meta?.total ?? 0)
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setHistoryLoading(false)
    }
  }

  function openHistory(user: AssignableUser) {
    setHistoryUser(user)
    setHistoryEntries([])
    setHistoryTotal(0)
    setHistoryPage(1)
    loadHistory(user, 1, historyPageSize)
  }

  function sourceLabel(source: CurrentShiftAssignment['source']): string {
    if (source === 'ROTATION') return 'Rotation'
    if (source === 'SWAP') return 'Swap'
    return 'Permanent'
  }

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
                <Users className="w-4 h-4 text-primary" />
                Shift Assigning
              </h2>
              <p className="text-sm text-text-muted mt-0.5">
                Assign active shifts to active users, effective today or a future date
              </p>
            </div>
            {canAssign && (
              <Button
                size="sm"
                onClick={openAssign}
                disabled={selectedCount === 0 || activeShifts.length === 0}
                title={activeShifts.length === 0 ? 'No active shifts available' : selectedCount === 0 ? 'Select at least one user' : 'Assign shift'}
              >
                <Plus className="w-4 h-4 mr-1" />
                Assign Shift{selectedCount > 0 ? ` (${selectedCount})` : ''}
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {!canAssign && (
            <p className="mb-3 rounded-lg border border-border bg-surface-muted px-3 py-2 text-xs text-text-muted">
              You have view-only access to shift assignments.
            </p>
          )}

          <FilterBar
            searchPlaceholder="Search users, code, role, current or upcoming shift..."
            searchValue={search}
            onSearchChange={(value) => { setSearch(value); setPage(1) }}
            onReset={() => { setSearch(''); setPage(1) }}
            hasActiveFilters={search.trim() !== ''}
            count={filtered.length}
            countLabel="user"
          />

          {loading ? (
            <p className="text-xs text-text-muted py-4 text-center">Loading users...</p>
          ) : filtered.length === 0 ? (
            <p className="text-xs text-text-muted py-4 text-center">
              {users.length === 0 ? 'No active users available for shift assignment.' : 'No matching users found.'}
            </p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="px-3 py-2 w-8 text-left">
                        <input
                          type="checkbox"
                          checked={pageAllSelected}
                          onChange={togglePage}
                          aria-label="Select all users on this page"
                          className={checkboxClass()}
                        />
                      </th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">User</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">Employee Code</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">Department</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">Role</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">Status</th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">
                        Current Shift
                        {asOf && <span className="block text-[10px] font-normal">as of {formatShiftDateTime(asOf, null)}</span>}
                      </th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">
                        Upcoming Shift
                        <span className="block text-[10px] font-normal">next scheduled</span>
                      </th>
                      <th className="px-3 py-2 text-left font-medium text-text-muted">
                        Original Shift
                        <span className="block text-[10px] font-normal">permanent assignment</span>
                      </th>
                      <th className="px-3 py-2 text-right font-medium text-text-muted">History</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {paged.map((user) => {
                      const current = assignments[user.id]
                      const currentShift = current?.shift
                      const upcoming = upcomingAssignments[user.id]
                      const upcomingShift = upcoming?.shift
                      const checked = selectedIds.has(user.id)
                      return (
                        <tr key={user.id} className={`transition-colors ${checked ? 'bg-primary/5' : 'hover:bg-sidebar-hover'}`}>
                          <td className="px-3 py-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleUser(user.id)}
                              aria-label={`Select ${user.name}`}
                              className={checkboxClass()}
                            />
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-medium text-text-primary">{user.name || '-'}</div>
                            <div className="text-[11px] text-text-muted">{user.email}</div>
                          </td>
                          <td className="px-3 py-2 text-text-muted whitespace-nowrap">{user.employeeCode || '-'}</td>
                          <td className="px-3 py-2 text-text-muted whitespace-nowrap">{user.department?.name || '-'}</td>
                          <td className="px-3 py-2 text-text-muted whitespace-nowrap">{user.role?.name || '-'}</td>
                          <td className="px-3 py-2">
                            <Badge variant="success">Active</Badge>
                          </td>
                          <td className="px-3 py-2">
                            {currentShift ? (
                              <>
                                <div className="font-medium text-text-primary flex items-center gap-1.5">
                                  <span>{currentShift.name}</span>
                                  {current.source && current.source !== 'PERMANENT' && (
                                    <Badge variant={current.source === 'SWAP' ? 'warning' : 'info'}>{sourceLabel(current.source)}</Badge>
                                  )}
                                </div>
                                <div className="text-[11px] text-text-muted whitespace-nowrap">
                                  {current.source && current.source !== 'PERMANENT' && current.effectiveTo
                                    ? `Until ${formatShiftDateTime(current.effectiveTo, null)}`
                                    : `Effective ${formatShiftDateTime(current.effectiveFrom, null)}`}
                                </div>
                              </>
                            ) : (
                              <span className="text-text-muted">Not assigned</span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            {upcomingShift ? (
                              <>
                                <div className="font-medium text-text-primary flex items-center gap-1.5">
                                  <span>{upcomingShift.name}</span>
                                  {upcoming.source && upcoming.source !== 'PERMANENT' && (
                                    <Badge variant={upcoming.source === 'SWAP' ? 'warning' : 'info'}>{sourceLabel(upcoming.source)}</Badge>
                                  )}
                                </div>
                                <div className="text-[11px] text-text-muted whitespace-nowrap">
                                  {upcoming.source && upcoming.source !== 'PERMANENT' && upcoming.effectiveTo
                                    ? `Until ${formatShiftDateTime(upcoming.effectiveTo, null)}`
                                    : `Effective ${formatShiftDateTime(upcoming.effectiveFrom, null)}`}
                                </div>
                              </>
                            ) : (
                              <span className="text-text-muted">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            {current?.originalShift ? (
                              <div className="font-medium text-text-primary">{current.originalShift.name}</div>
                            ) : (
                              <span className="text-text-muted">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <Button size="sm" variant="ghost" onClick={() => openHistory(user)}>History</Button>
                          </td>
                        </tr>
                      )
                    })}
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

      <Modal
        open={showAssign}
        onClose={() => { if (!assigning) setShowAssign(false) }}
        title="Assign Shift"
        size="lg"
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setShowAssign(false)} disabled={assigning}>Cancel</Button>
            <Button onClick={handleAssign} loading={assigning}>
              Assign{selectedCount > 0 ? ` (${selectedCount})` : ''}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-sm font-medium text-text-primary">Selected Users</span>
              <Badge variant="info">{selectedCount}</Badge>
            </div>
            <div className="max-h-32 overflow-y-auto rounded-lg border border-border bg-surface-muted divide-y divide-border">
              {selectedUsers.map((user) => (
                <div key={user.id} className="flex items-center justify-between gap-3 px-3 py-1.5 text-xs">
                  <span className="text-text-primary truncate">{user.name}</span>
                  <span className="text-text-muted whitespace-nowrap">{user.employeeCode || user.email}</span>
                </div>
              ))}
            </div>
          </div>

          <Select
            id="assignShiftId"
            label="Shift *"
            placeholder="Select an active shift"
            options={shiftOptions}
            value={assignShiftId}
            onChange={(event) => {
              setAssignShiftId(event.target.value)
              if (assignErrors.shiftId) setAssignErrors((prev) => ({ ...prev, shiftId: undefined }))
            }}
            error={assignErrors.shiftId}
          />

          <Input
            id="assignEffectiveFrom"
            label="Effective From *"
            type="date"
            min={effectiveMin}
            value={effectiveFrom}
            onChange={(event) => {
              setEffectiveFrom(event.target.value)
              if (assignErrors.effectiveFrom) setAssignErrors((prev) => ({ ...prev, effectiveFrom: undefined }))
            }}
            error={assignErrors.effectiveFrom}
            helperText="Assignments take effect from this date. Existing assignments for the selected users from this date onward are replaced; earlier history is preserved."
          />

          <div className="flex items-start gap-2 rounded-lg border border-border bg-surface-muted px-3 py-2 text-xs text-text-muted">
            <CalendarClock className="w-3.5 h-3.5 mt-0.5 shrink-0 text-primary" />
            <span>Only active shifts can be assigned, and the effective date must be today or in the future.</span>
          </div>
        </div>
      </Modal>

      <Modal
        open={!!historyUser}
        onClose={() => setHistoryUser(null)}
        title={`Shift History - ${historyUser?.name || ''}`}
        size="xl"
        footer={
          <div className="flex justify-end">
            <Button variant="secondary" onClick={() => setHistoryUser(null)}>Close</Button>
          </div>
        }
      >
        {historyLoading ? (
          <p className="text-xs text-text-muted py-4 text-center">Loading history...</p>
        ) : historyEntries.length === 0 ? (
          <p className="text-xs text-text-muted py-4 text-center">No shift history found.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border">
                    <th className="px-3 py-2 text-left font-medium text-text-muted">Type</th>
                    <th className="px-3 py-2 text-left font-medium text-text-muted">Shift</th>
                    <th className="px-3 py-2 text-left font-medium text-text-muted">Dates</th>
                    <th className="px-3 py-2 text-left font-medium text-text-muted">Status</th>
                    <th className="px-3 py-2 text-left font-medium text-text-muted">Details</th>
                    <th className="px-3 py-2 text-left font-medium text-text-muted">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {historyEntries.map((entry) => (
                    <tr key={`${entry.type}-${entry.id}-${entry.fromDate}`}>
                      <td className="px-3 py-2 align-top">
                        <Badge variant={entry.type === 'PERMANENT' ? 'default' : entry.type === 'SWAP' ? 'warning' : 'info'}>
                          {entry.type === 'PERMANENT' ? 'Permanent' : entry.type === 'SWAP' ? 'Swap' : 'Rotation'}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 align-top">
                        {entry.type === 'PERMANENT' || !entry.fromShift ? (
                          <div className="font-medium text-text-primary">{entry.shift?.name || '-'}</div>
                        ) : (
                          <>
                            <div className="font-medium text-text-primary whitespace-nowrap">
                              {entry.fromShift.name} &rarr; {entry.shift?.name || '-'}
                            </div>
                          </>
                        )}
                      </td>
                      <td className="px-3 py-2 align-top whitespace-nowrap">
                        {entry.toDate
                          ? formatScheduleRange(entry.fromDate, entry.toDate)
                          : `From ${formatShiftDateTime(entry.fromDate, null)}`}
                      </td>
                      <td className="px-3 py-2 align-top">
                        {entry.status ? (
                          <Badge variant={scheduleStatusVariant(entry.status)}>{entry.status}</Badge>
                        ) : (
                          <span className="text-text-muted">Recorded</span>
                        )}
                      </td>
                      <td className="px-3 py-2 align-top max-w-[220px]">
                        <span className="text-text-muted">
                          {entry.type === 'SWAP' && entry.counterpart ? `With ${entry.counterpart.name}` : entry.remarks || '-'}
                        </span>
                      </td>
                      <td className="px-3 py-2 align-top whitespace-nowrap text-text-muted">
                        {formatShiftDateTime(entry.createdAt.slice(0, 10), null)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              total={historyTotal}
              page={Math.min(historyPage, Math.max(1, Math.ceil(historyTotal / historyPageSize)))}
              pageSize={historyPageSize}
              onPageChange={(nextPage) => {
                setHistoryPage(nextPage)
                if (historyUser) loadHistory(historyUser, nextPage, historyPageSize)
              }}
              onPageSizeChange={(size) => {
                setHistoryPageSize(size)
                setHistoryPage(1)
                if (historyUser) loadHistory(historyUser, 1, size)
              }}
            />
          </>
        )}
      </Modal>
    </>
  )
}
