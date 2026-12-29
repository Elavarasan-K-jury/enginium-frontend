'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { HolidayCalendar } from '@/components/shifts/HolidayCalendar'
import { FilterBar } from '@/components/ui/FilterBar'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { Pagination } from '@/components/ui/Pagination'
import { toast } from '@/components/ui/Toast'
import {
  bulkUploadHolidays,
  createHoliday,
  deleteHoliday,
  getHolidayCalendar,
  getHolidayYears,
  getHolidays,
  updateHoliday,
} from '@/lib/api'
import {
  HOLIDAY_NAME_MAX,
  formatHolidayDate,
  getHolidayYearMetadataRule,
  getHolidayYearRule,
  holidaySampleCsv,
  holidayYearFromDate,
  normalizeHolidayName,
  parseHolidayWorkbook,
  pickDefaultHolidayYear,
} from '@/lib/holiday'
import type { HolidaySheetParseResult } from '@/lib/holiday'
import { isValidDateOnly, todayDateOnly } from '@/lib/shift'
import type { Holiday, HolidayInput, HolidayYearMetadata } from '@/types'
import { CalendarClock, FileDown, Info, Pencil, Plus, Trash2, Upload, X } from 'lucide-react'

interface HolidayManagementProps {
  canManage: boolean
}

interface HolidayForm {
  name: string
  date: string
}

interface HolidayFormErrors {
  name?: string
  date?: string
}

function errorText(err: unknown): string {
  const error = err as { response?: { data?: { message?: string } }; message?: string }
  return error?.response?.data?.message || error?.message || 'Something went wrong'
}

function yearRuleText(metadata: HolidayYearMetadata | null): string {
  const today = metadata?.today || todayDateOnly()
  const currentYear = metadata?.currentYear ?? Number(today.slice(0, 4))
  const nextYear = metadata?.nextYear ?? currentYear + 1
  const windowStart = metadata?.nextYearWindowStart || `${currentYear}-12-25`
  const windowEnd = metadata?.nextYearWindowEnd || `${currentYear}-12-31`
  return `${nextYear} holidays can be created or uploaded only from ${formatHolidayDate(windowStart)} to ${formatHolidayDate(windowEnd)}. Current year (${currentYear}) holidays remain editable.`
}

export function HolidayManagement({ canManage }: HolidayManagementProps) {
  const [metadata, setMetadata] = useState<HolidayYearMetadata | null>(null)
  const [activeYear, setActiveYear] = useState<number | null>(null)
  const [holidays, setHolidays] = useState<Holiday[]>([])
  const [total, setTotal] = useState(0)
  const [loadingYears, setLoadingYears] = useState(true)
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [reloadKey, setReloadKey] = useState(0)
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list')
  const [calendarHolidays, setCalendarHolidays] = useState<Holiday[]>([])
  const [calendarLoading, setCalendarLoading] = useState(false)

  const [showForm, setShowForm] = useState(false)
  const [editTarget, setEditTarget] = useState<Holiday | null>(null)
  const [form, setForm] = useState<HolidayForm>({ name: '', date: '' })
  const [formErrors, setFormErrors] = useState<HolidayFormErrors>({})
  const [saving, setSaving] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState<Holiday | null>(null)
  const [deleting, setDeleting] = useState(false)

  const [showBulk, setShowBulk] = useState(false)
  const [bulkFile, setBulkFile] = useState<File | null>(null)
  const [bulkResult, setBulkResult] = useState<HolidaySheetParseResult | null>(null)
  const [bulkError, setBulkError] = useState('')
  const [bulkParsing, setBulkParsing] = useState(false)
  const [bulkUploading, setBulkUploading] = useState(false)
  const bulkInputRef = useRef<HTMLInputElement>(null)

  const today = metadata?.today || todayDateOnly()

  const refreshYears = useCallback(async (preferredYear?: number | null) => {
    setLoadingYears(true)
    try {
      const nextMetadata = await getHolidayYears()
      setMetadata(nextMetadata)
      setActiveYear((previous) => {
        const target = preferredYear ?? previous
        if (target !== null && nextMetadata.years.includes(target)) return target
        return pickDefaultHolidayYear(nextMetadata)
      })
      setReloadKey((key) => key + 1)
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setLoadingYears(false)
    }
  }, [])

  useEffect(() => {
    Promise.resolve().then(() => refreshYears())
  }, [refreshYears])

  const loadHolidays = useCallback(async () => {
    if (activeYear === null) {
      setHolidays([])
      setTotal(0)
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const params: Record<string, string> = {
        year: String(activeYear),
        page: String(page),
        limit: String(pageSize),
      }
      if (search.trim()) params.search = search.trim()
      const res = await getHolidays(params)
      const rows = Array.isArray(res.data) ? res.data : []
      setHolidays(rows)
      setTotal(res.meta?.total ?? rows.length)
    } catch (err) {
      setHolidays([])
      setTotal(0)
      toast.error(errorText(err))
    } finally {
      setLoading(false)
    }
  }, [activeYear, page, pageSize, search])

  useEffect(() => {
    if (viewMode !== 'list') return
    Promise.resolve().then(() => loadHolidays())
  }, [loadHolidays, reloadKey, viewMode])

  const loadCalendar = useCallback(async () => {
    if (activeYear === null) {
      setCalendarHolidays([])
      setCalendarLoading(false)
      return
    }
    setCalendarLoading(true)
    try {
      const res = await getHolidayCalendar({ year: String(activeYear) })
      setCalendarHolidays(Array.isArray(res.holidays) ? res.holidays : [])
    } catch (err) {
      setCalendarHolidays([])
      toast.error(errorText(err))
    } finally {
      setCalendarLoading(false)
    }
  }, [activeYear])

  useEffect(() => {
    if (viewMode !== 'calendar') return
    Promise.resolve().then(() => loadCalendar())
  }, [loadCalendar, reloadKey, viewMode])

  const activeYearRule = useMemo(
    () => (activeYear === null ? null : getHolidayYearRule(activeYear, today)),
    [activeYear, today]
  )

  const selectedYear = holidayYearFromDate(form.date)
  const selectedYearRule = selectedYear === null ? null : getHolidayYearRule(selectedYear, today)

  function selectYear(year: number) {
    setActiveYear(year)
    setSearch('')
    setPage(1)
  }

  function resetFilters() {
    setSearch('')
    setPage(1)
  }

  function openCreate() {
    setEditTarget(null)
    setForm({ name: '', date: '' })
    setFormErrors({})
    setShowForm(true)
  }

  function openEdit(holiday: Holiday) {
    setEditTarget(holiday)
    setForm({ name: holiday.name, date: holiday.date })
    setFormErrors({})
    setShowForm(true)
  }

  function validateForm(): HolidayFormErrors {
    const errors: HolidayFormErrors = {}
    const name = normalizeHolidayName(form.name)
    if (!name) errors.name = 'Holiday name is required'
    else if (name.length > HOLIDAY_NAME_MAX) errors.name = `Holiday name must be ${HOLIDAY_NAME_MAX} characters or fewer`
    if (!form.date) {
      errors.date = 'Holiday date is required'
    } else if (!isValidDateOnly(form.date)) {
      errors.date = 'Holiday date is invalid'
    } else {
      const year = holidayYearFromDate(form.date)
      if (year !== null) {
        const rule = getHolidayYearRule(year, today)
        if (!rule.editable) errors.date = rule.reason || 'Holidays cannot be managed for this year'
      }
    }
    return errors
  }

  async function handleSave() {
    const errors = validateForm()
    setFormErrors(errors)
    if (Object.keys(errors).length > 0) return

    setSaving(true)
    try {
      const payload: HolidayInput = {
        name: normalizeHolidayName(form.name),
        date: form.date,
      }
      let targetYear: number
      if (editTarget) {
        const updated = await updateHoliday(editTarget.id, payload)
        targetYear = updated.year
        toast.success('Holiday updated')
      } else {
        const created = await createHoliday(payload)
        targetYear = created.year
        toast.success('Holiday created')
      }
      setShowForm(false)
      setSearch('')
      setPage(1)
      await refreshYears(targetYear)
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
      await deleteHoliday(deleteTarget.id)
      toast.success('Holiday deleted')
      setDeleteTarget(null)
      await refreshYears()
    } catch (err) {
      toast.error(errorText(err))
    } finally {
      setDeleting(false)
    }
  }

  function openBulk() {
    setBulkFile(null)
    setBulkResult(null)
    setBulkError('')
    setBulkParsing(false)
    setBulkUploading(false)
    setShowBulk(true)
  }

  async function handleBulkFile(file: File) {
    setBulkFile(file)
    setBulkResult(null)
    setBulkError('')
    setBulkParsing(true)
    try {
      const isCsv = /\.csv$/i.test(file.name) || file.type === 'text/csv'
      const parsed = parseHolidayWorkbook(isCsv ? await file.text() : await file.arrayBuffer())
      setBulkResult(parsed)
      if (parsed.error) {
        setBulkError(parsed.error)
      } else if (parsed.mixedYears) {
        setBulkError('All holidays in one upload must belong to the same year.')
      } else if (parsed.invalidCount > 0) {
        setBulkError('Fix the invalid rows before uploading.')
      } else if (parsed.year !== null) {
        const rule = getHolidayYearMetadataRule(parsed.year, metadata)
        if (!rule.editable) setBulkError(rule.reason || 'Holidays cannot be managed for this year.')
      }
    } catch {
      setBulkError('Could not read the file.')
    } finally {
      setBulkParsing(false)
    }
  }

  const bulkYearRule = bulkResult?.year != null
    ? getHolidayYearMetadataRule(bulkResult.year, metadata)
    : null

  const canUploadBulk = Boolean(
    bulkFile
    && bulkResult
    && !bulkResult.error
    && !bulkResult.mixedYears
    && bulkResult.invalidCount === 0
    && bulkResult.year !== null
    && bulkYearRule?.editable
  )

  async function handleBulkUpload() {
    if (!canUploadBulk || !bulkResult || bulkResult.year === null) return
    setBulkUploading(true)
    setBulkError('')
    try {
      const holidays = bulkResult.rows
        .filter((row) => row.status === 'valid' && row.date)
        .map((row) => ({ name: row.name, date: row.date as string }))
      const result = await bulkUploadHolidays({ year: bulkResult.year, holidays })
      const skipped = result.skippedCount > 0 ? `, ${result.skippedCount} skipped` : ''
      if (result.createdCount > 0) {
        toast.success(`${result.createdCount} holiday${result.createdCount === 1 ? '' : 's'} uploaded for ${result.year}${skipped}`)
      } else {
        toast.warning(`No new holidays created for ${result.year}${skipped}`)
      }
      setShowBulk(false)
      setSearch('')
      setPage(1)
      await refreshYears(result.year)
    } catch (err) {
      const message = errorText(err)
      setBulkError(message)
      toast.error(message)
    } finally {
      setBulkUploading(false)
    }
  }

  function downloadSample() {
    const editable = metadata?.editableYears || []
    const sampleYear = editable.length > 0
      ? editable[editable.length - 1]
      : metadata?.nextYear ?? new Date().getFullYear()
    const blob = new Blob([holidaySampleCsv(sampleYear)], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `holidays-sample-${sampleYear}.csv`
    document.body.appendChild(anchor)
    anchor.click()
    document.body.removeChild(anchor)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const years = metadata?.years || []
  const yearCounts = metadata?.yearCounts || {}
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const safePage = Math.min(page, pageCount)

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-lg font-bold text-text-primary flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-primary" />
                Holidays
              </h1>
              <p className="text-sm text-text-muted mt-0.5">Manage holiday lists year-wise for shift planning</p>
            </div>
            {canManage && (
              <div className="flex items-center gap-2">
                <Button size="sm" onClick={openCreate}><Plus className="w-4 h-4 mr-1" />Create Holiday</Button>
                <Button variant="secondary" size="sm" onClick={openBulk}><Upload className="w-4 h-4 mr-1" />Bulk Upload</Button>
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex items-start gap-2 rounded-lg border border-border bg-surface-muted px-3 py-2 mb-3 text-[11px] text-text-muted">
            <Info className="w-3.5 h-3.5 mt-0.5 shrink-0 text-primary" />
            <span>
              {yearRuleText(metadata)}
              {metadata?.nextYearWindowOpen ? ' The next-year upload window is open.' : ''}
            </span>
          </div>

          {loadingYears ? (
            <p className="text-xs text-text-muted py-6 text-center">Loading holidays...</p>
          ) : years.length === 0 ? (
            <div className="py-10 text-center">
              <CalendarClock className="w-8 h-8 text-text-muted/50 mx-auto mb-2" />
              <p className="text-sm font-medium text-text-primary">No holidays added yet</p>
              <p className="text-xs text-text-muted mt-1">
                {canManage
                  ? 'Create a holiday or bulk upload a list. A year tab will appear for each uploaded year.'
                  : 'No holiday lists have been published yet.'}
              </p>
              {canManage && (
                <div className="flex items-center justify-center gap-2 mt-4">
                  <Button size="sm" onClick={openCreate}><Plus className="w-4 h-4 mr-1" />Create Holiday</Button>
                  <Button variant="secondary" size="sm" onClick={openBulk}><Upload className="w-4 h-4 mr-1" />Bulk Upload</Button>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="inline-flex items-center gap-1 rounded-xl border border-border bg-surface p-1" role="tablist" aria-label="Holiday years">
                  {years.map((year) => (
                    <button
                      key={year}
                      type="button"
                      role="tab"
                      aria-selected={activeYear === year}
                      onClick={() => selectYear(year)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        activeYear === year
                          ? 'bg-primary/10 text-primary'
                          : 'text-text-muted hover:bg-sidebar-hover hover:text-text-primary'
                      }`}
                    >
                      {year}
                      <span className={`text-[10px] rounded-full px-1.5 py-0.5 ${
                        activeYear === year ? 'bg-primary/15 text-primary' : 'bg-sidebar-hover text-text-muted'
                      }`}>
                        {yearCounts[String(year)] ?? 0}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-3">
                  {activeYearRule && !activeYearRule.editable && (
                    <span className="text-[11px] text-text-muted">{activeYearRule.reason}</span>
                  )}
                  <div className="inline-flex items-center gap-1 rounded-xl border border-border bg-surface p-1" role="tablist" aria-label="Holiday view">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={viewMode === 'list'}
                      onClick={() => setViewMode('list')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        viewMode === 'list' ? 'bg-primary/10 text-primary' : 'text-text-muted hover:bg-sidebar-hover hover:text-text-primary'
                      }`}
                    >
                      List
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={viewMode === 'calendar'}
                      onClick={() => setViewMode('calendar')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        viewMode === 'calendar' ? 'bg-primary/10 text-primary' : 'text-text-muted hover:bg-sidebar-hover hover:text-text-primary'
                      }`}
                    >
                      Calendar
                    </button>
                  </div>
                </div>
              </div>

              {viewMode === 'list' ? (
                <>
                  <FilterBar
                    searchPlaceholder={`Search ${activeYear ?? ''} holidays...`}
                    searchValue={search}
                    onSearchChange={(value) => { setSearch(value); setPage(1) }}
                    onReset={resetFilters}
                    count={total}
                    countLabel="holiday"
                  />

                  {loading ? (
                    <p className="text-xs text-text-muted py-4 text-center">Loading holidays...</p>
                  ) : holidays.length === 0 ? (
                    <p className="text-xs text-text-muted py-4 text-center">
                      {search.trim() ? `No holidays found matching "${search.trim()}".` : `No holidays found for ${activeYear}.`}
                    </p>
                  ) : (
                    <>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-border">
                              <th className="px-3 py-2 text-left font-medium text-text-muted">Holiday Name</th>
                              <th className="px-3 py-2 text-left font-medium text-text-muted">Date</th>
                              <th className="px-3 py-2 text-right font-medium text-text-muted">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {holidays.map((holiday) => {
                              const rowRule = getHolidayYearRule(holiday.year, today)
                              return (
                                <tr key={holiday.id} className="hover:bg-sidebar-hover transition-colors">
                                  <td className="px-3 py-2 font-medium text-text-primary">{holiday.name}</td>
                                  <td className="px-3 py-2 text-text-muted whitespace-nowrap">{formatHolidayDate(holiday.date)}</td>
                                  <td className="px-3 py-2 text-right">
                                    {!canManage ? (
                                      <span className="text-text-muted">-</span>
                                    ) : !rowRule.editable ? (
                                      <Badge variant="default">View only</Badge>
                                    ) : (
                                      <div className="flex items-center justify-end gap-1">
                                        <button
                                          type="button"
                                          onClick={() => openEdit(holiday)}
                                          title="Edit holiday"
                                          aria-label={`Edit ${holiday.name}`}
                                          className="p-1.5 text-text-muted hover:text-primary rounded-lg hover:bg-sidebar-hover"
                                        >
                                          <Pencil className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setDeleteTarget(holiday)}
                                          title="Delete holiday"
                                          aria-label={`Delete ${holiday.name}`}
                                          className="p-1.5 text-text-muted hover:text-error rounded-lg hover:bg-sidebar-hover"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                      <Pagination
                        total={total}
                        page={safePage}
                        pageSize={pageSize}
                        onPageChange={setPage}
                        onPageSizeChange={(size) => { setPageSize(size); setPage(1) }}
                      />
                    </>
                  )}
                </>
              ) : calendarLoading ? (
                <p className="text-xs text-text-muted py-4 text-center">Loading holiday calendar...</p>
              ) : calendarHolidays.length === 0 ? (
                <p className="text-xs text-text-muted py-4 text-center">No holidays found for {activeYear}.</p>
              ) : activeYear !== null ? (
                <HolidayCalendar key={activeYear} year={activeYear} holidays={calendarHolidays} today={today} />
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        title={editTarget ? 'Edit Holiday' : 'Create Holiday'}
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setShowForm(false)}>Cancel</Button>
            <Button onClick={handleSave} loading={saving}>{editTarget ? 'Update' : 'Create'}</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Input
            id="holidayName"
            label="Holiday Name *"
            placeholder="e.g. New Year's Day"
            value={form.name}
            onChange={(event) => {
              setForm((prev) => ({ ...prev, name: event.target.value }))
              if (formErrors.name) setFormErrors((prev) => ({ ...prev, name: undefined }))
            }}
            error={formErrors.name}
            maxLength={HOLIDAY_NAME_MAX}
          />
          <Input
            id="holidayDate"
            label="Holiday Date *"
            type="date"
            value={form.date}
            onChange={(event) => {
              setForm((prev) => ({ ...prev, date: event.target.value }))
              if (formErrors.date) setFormErrors((prev) => ({ ...prev, date: undefined }))
            }}
            error={formErrors.date}
            helperText={yearRuleText(metadata)}
          />
          {selectedYear !== null && selectedYearRule && !selectedYearRule.editable && !formErrors.date && (
            <p className="text-xs text-error -mt-2">{selectedYearRule.reason}</p>
          )}
        </div>
      </Modal>

      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete Holiday"
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="danger" onClick={handleDelete} loading={deleting}>Delete</Button>
          </div>
        }
      >
        <p className="text-xs text-text-muted">
          Are you sure you want to delete {deleteTarget ? `"${deleteTarget.name}" (${formatHolidayDate(deleteTarget.date)})` : 'this holiday'}? This action cannot be undone.
        </p>
      </Modal>

      <Modal
        open={showBulk}
        onClose={() => setShowBulk(false)}
        title="Bulk Upload Holidays"
        size="lg"
        footer={
          <div className="flex items-center justify-between gap-3">
            <Button variant="secondary" size="sm" onClick={downloadSample}>
              <FileDown className="w-3.5 h-3.5 mr-1" />Download Sample
            </Button>
            <div className="flex items-center gap-3">
              <Button variant="secondary" onClick={() => setShowBulk(false)}>Cancel</Button>
              <Button onClick={handleBulkUpload} disabled={!canUploadBulk} loading={bulkUploading}>
                {bulkResult?.validCount ? `Upload ${bulkResult.validCount} Holiday${bulkResult.validCount === 1 ? '' : 's'}` : 'Upload'}
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-surface-muted px-3 py-2 text-[11px] text-text-muted">
            <p>Upload a .xlsx, .xls or .csv file with columns <span className="font-medium text-text-primary">Holiday Name</span> and <span className="font-medium text-text-primary">Date</span>.</p>
            <p className="mt-1">All rows in one upload must belong to the same year. {yearRuleText(metadata)}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={bulkInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) void handleBulkFile(file)
              }}
            />
            <Button variant="secondary" size="sm" onClick={() => bulkInputRef.current?.click()} loading={bulkParsing}>
              <Upload className="w-3.5 h-3.5 mr-1" />Choose File
            </Button>
            {bulkFile && (
              <span className="inline-flex items-center gap-1 text-xs text-text-primary">
                {bulkFile.name}
                <button
                  type="button"
                  onClick={() => { setBulkFile(null); setBulkResult(null); setBulkError('') }}
                  className="p-0.5 text-text-muted hover:text-error rounded"
                  aria-label="Remove selected file"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            )}
          </div>

          {bulkError && (
            <div className="flex items-start gap-2 rounded-lg border border-error/30 bg-error/10 px-3 py-2 text-xs text-error">
              <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>{bulkError}</span>
            </div>
          )}

          {bulkResult && !bulkResult.error && (
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="default">Rows: {bulkResult.totalRows}</Badge>
                <Badge variant="success">Valid: {bulkResult.validCount}</Badge>
                <Badge variant={bulkResult.invalidCount > 0 ? 'danger' : 'default'}>Invalid: {bulkResult.invalidCount}</Badge>
                {bulkResult.year !== null && (
                  <Badge variant={bulkYearRule?.editable ? 'info' : 'warning'}>Year: {bulkResult.year}</Badge>
                )}
                {bulkResult.mixedYears && <Badge variant="danger">Multiple years: {bulkResult.years.join(', ')}</Badge>}
              </div>

              <div className="border border-border rounded-lg overflow-hidden">
                <div className="max-h-64 overflow-auto">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 z-10">
                      <tr className="bg-surface-muted border-b border-border">
                        <th className="px-2 py-2 text-left font-medium text-text-muted w-14">Row</th>
                        <th className="px-2 py-2 text-left font-medium text-text-muted">Holiday Name</th>
                        <th className="px-2 py-2 text-left font-medium text-text-muted">Date</th>
                        <th className="px-2 py-2 text-left font-medium text-text-muted">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {bulkResult.rows.map((row) => (
                        <tr key={`${row.row}-${row.name}-${row.date || 'invalid'}`} className={row.status === 'invalid' ? 'bg-error/5' : ''}>
                          <td className="px-2 py-1.5 text-text-muted">{row.row}</td>
                          <td className="px-2 py-1.5 text-text-primary">{row.name || '-'}</td>
                          <td className="px-2 py-1.5 text-text-muted whitespace-nowrap">{row.date ? formatHolidayDate(row.date) : '-'}</td>
                          <td className="px-2 py-1.5">
                            {row.status === 'valid'
                              ? <Badge variant="success">Ready</Badge>
                              : <span className="text-error">{row.errors.join('; ')}</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </Modal>
    </>
  )
}
