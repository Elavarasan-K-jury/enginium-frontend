'use client'

import { useEffect, useState } from 'react'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { SlidePanel } from '@/components/ui/SlidePanel'
import { FilterBar } from '@/components/ui/FilterBar'
import { Pagination } from '@/components/ui/Pagination'
import { Badge } from '@/components/ui/Badge'
import { useFeatureNames } from '@/hooks/useFeatureNames'
import {
  getManpowerEfficiencyByPerson,
  getManpowerEfficiencyBreakdown,
  getManpowerEfficiencySummary,
  getManpowerEfficiencyWorkOrders,
} from '@/lib/api'
import type {
  ManpowerCoverage,
  ManpowerPeopleResponse,
  ManpowerPersonRow,
  ManpowerSummary,
  ManpowerWorkOrder,
  ManpowerWorkOrdersResponse,
} from '@/types'
import { Activity, AlertTriangle, BarChart3, ChevronRight, Clock, Layers, RefreshCw, Users } from 'lucide-react'

type WorkOrderMeta = ManpowerWorkOrdersResponse['meta']
type PeopleMeta = ManpowerPeopleResponse['meta']

function errorMessage(err: unknown, fallback: string) {
  if (typeof err === 'object' && err !== null && 'response' in err) {
    const message = (err as { response?: { data?: { message?: string } } }).response?.data?.message
    if (message) return message
  }
  if (err instanceof Error && err.message) return err.message
  return fallback
}

function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}

const fmtNum = (value: number | null | undefined, digits = 2) => {
  if (value == null || !Number.isFinite(Number(value))) return '—'
  return Number(value).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: digits })
}
const fmtMin = (value: number | null | undefined) => (value == null ? '—' : `${fmtNum(value, 2)} min`)
const fmtHours = (value: number | null | undefined) => (value == null ? '—' : `${fmtNum(value, 2)} h`)
const fmtEff = (value: number | null | undefined) => (value == null ? '—' : `${fmtNum(value, 1)}%`)
const effTone = (value: number | null | undefined) => {
  if (value == null) return 'text-text-muted'
  if (value >= 100) return 'text-success'
  if (value >= 75) return 'text-warning'
  return 'text-error'
}
const coverageVariant = (coverage: ManpowerCoverage): 'success' | 'warning' | 'danger' => {
  if (coverage === 'full') return 'success'
  if (coverage === 'partial') return 'warning'
  return 'danger'
}
const coverageFallback = (coverage: ManpowerCoverage) => {
  if (coverage === 'full') return 'Covered'
  if (coverage === 'partial') return 'Partial coverage'
  return 'Missing standard'
}
const fmtDate = (value: string | null | undefined) => (value ? new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' }) : '—')

function CoverageBadge({ coverage, label }: { coverage: ManpowerCoverage; label?: string }) {
  return <Badge variant={coverageVariant(coverage)}>{label || coverageFallback(coverage)}</Badge>
}

function ProvisionalBadge() {
  return <Badge variant="warning">Provisional</Badge>
}

export default function ManpowerEfficiencyPage() {
  const { getName } = useFeatureNames()
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [tab, setTab] = useState<'workOrders' | 'people'>('workOrders')
  const [woSearch, setWoSearch] = useState('')
  const [peopleSearch, setPeopleSearch] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const [summary, setSummary] = useState<ManpowerSummary | null>(null)
  const [generatedAt, setGeneratedAt] = useState('')
  const [summaryLoading, setSummaryLoading] = useState(true)
  const [summaryError, setSummaryError] = useState('')

  const [workOrders, setWorkOrders] = useState<ManpowerWorkOrder[]>([])
  const [woMeta, setWoMeta] = useState<WorkOrderMeta | null>(null)
  const [woPage, setWoPage] = useState(1)
  const [woPageSize, setWoPageSize] = useState(10)
  const [woLoading, setWoLoading] = useState(true)
  const [woError, setWoError] = useState('')

  const [people, setPeople] = useState<ManpowerPersonRow[]>([])
  const [peopleMeta, setPeopleMeta] = useState<PeopleMeta | null>(null)
  const [peoplePage, setPeoplePage] = useState(1)
  const [peoplePageSize, setPeoplePageSize] = useState(10)
  const [peopleLoading, setPeopleLoading] = useState(false)
  const [peopleError, setPeopleError] = useState('')

  const [detailOpen, setDetailOpen] = useState(false)
  const [detailTitle, setDetailTitle] = useState('')
  const [detail, setDetail] = useState<ManpowerWorkOrder | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')

  const debouncedWoSearch = useDebouncedValue(woSearch, 300)
  const debouncedPeopleSearch = useDebouncedValue(peopleSearch, 300)
  const invalidRange = Boolean(dateFrom && dateTo && dateFrom > dateTo)

  useEffect(() => {
    if (invalidRange) return
    let cancelled = false
    const params: Record<string, string> = {}
    if (dateFrom) params.from = dateFrom
    if (dateTo) params.to = dateTo
    getManpowerEfficiencySummary(params)
      .then((res) => {
        if (cancelled) return
        setSummary(res.summary)
        setGeneratedAt(res.generatedAt)
      })
      .catch((err) => {
        if (cancelled) return
        setSummary(null)
        setSummaryError(errorMessage(err, 'Failed to load manpower efficiency summary'))
      })
      .finally(() => {
        if (!cancelled) setSummaryLoading(false)
      })
    return () => { cancelled = true }
  }, [dateFrom, dateTo, invalidRange, refreshKey])

  useEffect(() => {
    if (invalidRange || tab !== 'workOrders') return
    let cancelled = false
    const params: Record<string, string> = { page: String(woPage), limit: String(woPageSize) }
    if (dateFrom) params.from = dateFrom
    if (dateTo) params.to = dateTo
    if (debouncedWoSearch.trim()) params.search = debouncedWoSearch.trim()
    getManpowerEfficiencyWorkOrders(params)
      .then((res) => {
        if (cancelled) return
        setWorkOrders(res.data)
        setWoMeta(res.meta)
      })
      .catch((err) => {
        if (cancelled) return
        setWorkOrders([])
        setWoMeta(null)
        setWoError(errorMessage(err, 'Failed to load work order efficiency'))
      })
      .finally(() => {
        if (!cancelled) setWoLoading(false)
      })
    return () => { cancelled = true }
  }, [dateFrom, dateTo, invalidRange, tab, debouncedWoSearch, woPage, woPageSize, refreshKey])

  useEffect(() => {
    if (invalidRange || tab !== 'people') return
    let cancelled = false
    const params: Record<string, string> = { page: String(peoplePage), limit: String(peoplePageSize) }
    if (dateFrom) params.from = dateFrom
    if (dateTo) params.to = dateTo
    if (debouncedPeopleSearch.trim()) params.search = debouncedPeopleSearch.trim()
    getManpowerEfficiencyByPerson(params)
      .then((res) => {
        if (cancelled) return
        setPeople(res.data)
        setPeopleMeta(res.meta)
      })
      .catch((err) => {
        if (cancelled) return
        setPeople([])
        setPeopleMeta(null)
        setPeopleError(errorMessage(err, 'Failed to load operator efficiency'))
      })
      .finally(() => {
        if (!cancelled) setPeopleLoading(false)
      })
    return () => { cancelled = true }
  }, [dateFrom, dateTo, invalidRange, tab, debouncedPeopleSearch, peoplePage, peoplePageSize, refreshKey])

  function closeDetail() {
    setDetailOpen(false)
    setDetail(null)
    setDetailError('')
    setDetailTitle('')
  }

  function applyDateRange(nextFrom: string, nextTo: string) {
    setDateFrom(nextFrom)
    setDateTo(nextTo)
    setWoPage(1)
    setPeoplePage(1)
    closeDetail()
    if (nextFrom && nextTo && nextFrom > nextTo) {
      setSummary(null)
      setGeneratedAt('')
      setSummaryError('')
      setSummaryLoading(false)
      setWorkOrders([])
      setWoMeta(null)
      setWoError('')
      setWoLoading(false)
      setPeople([])
      setPeopleMeta(null)
      setPeopleError('')
      setPeopleLoading(false)
      return
    }
    setSummaryError('')
    setSummaryLoading(true)
    if (tab === 'workOrders') {
      setWoError('')
      setWoLoading(true)
    } else {
      setPeopleError('')
      setPeopleLoading(true)
    }
  }

  function handleSearchChange(value: string) {
    if (invalidRange) return
    if (tab === 'workOrders') {
      setWoSearch(value)
      setWoPage(1)
      setWoError('')
      setWoLoading(true)
    } else {
      setPeopleSearch(value)
      setPeoplePage(1)
      setPeopleError('')
      setPeopleLoading(true)
    }
  }

  function switchTab(nextTab: 'workOrders' | 'people') {
    if (nextTab === tab) return
    setTab(nextTab)
    closeDetail()
    if (invalidRange) return
    if (nextTab === 'workOrders') {
      setWoPage(1)
      setWoError('')
      setWoLoading(true)
    } else {
      setPeoplePage(1)
      setPeopleError('')
      setPeopleLoading(true)
    }
  }

  function changeWoPage(page: number) {
    if (invalidRange) return
    setWoPage(page)
    setWoError('')
    setWoLoading(true)
  }

  function changeWoPageSize(size: number) {
    if (invalidRange) return
    setWoPageSize(size)
    setWoPage(1)
    setWoError('')
    setWoLoading(true)
  }

  function changePeoplePage(page: number) {
    if (invalidRange) return
    setPeoplePage(page)
    setPeopleError('')
    setPeopleLoading(true)
  }

  function changePeoplePageSize(size: number) {
    if (invalidRange) return
    setPeoplePageSize(size)
    setPeoplePage(1)
    setPeopleError('')
    setPeopleLoading(true)
  }

  function refreshData() {
    if (invalidRange) return
    setRefreshKey((k) => k + 1)
    setSummaryError('')
    setSummaryLoading(true)
    if (tab === 'workOrders') {
      setWoError('')
      setWoLoading(true)
    } else {
      setPeopleError('')
      setPeopleLoading(true)
    }
  }

  function resetFilters() {
    const hasFilters = Boolean(dateFrom || dateTo || woSearch || peopleSearch || woPage !== 1 || peoplePage !== 1)
    closeDetail()
    if (!hasFilters) return
    setDateFrom('')
    setDateTo('')
    setWoSearch('')
    setPeopleSearch('')
    setWoPage(1)
    setPeoplePage(1)
    setSummaryError('')
    setSummaryLoading(true)
    if (tab === 'workOrders') {
      setWoError('')
      setWoLoading(true)
    } else {
      setPeopleError('')
      setPeopleLoading(true)
    }
  }

  async function openBreakdown(row: ManpowerWorkOrder) {
    const id = row.workOrderId || row.id
    setDetailOpen(true)
    setDetail(null)
    setDetailError('')
    setDetailTitle(row.workOrderNo || row.workOrderId || 'Work Order')
    setDetailLoading(true)
    const params: { workOrderId: string; from?: string; to?: string } = { workOrderId: id }
    if (dateFrom) params.from = dateFrom
    if (dateTo) params.to = dateTo
    try {
      setDetail(await getManpowerEfficiencyBreakdown(params))
    } catch (err) {
      setDetailError(errorMessage(err, 'Failed to load work order breakdown'))
    } finally {
      setDetailLoading(false)
    }
  }

  const activeSearch = tab === 'workOrders' ? woSearch : peopleSearch
  const activeCount = tab === 'workOrders' ? (woMeta?.total ?? workOrders.length) : (peopleMeta?.total ?? people.length)
  const peopleSummary = peopleMeta?.summary
  const detailUnlinkedActual = detail
    ? detail.batches.reduce((sum, batch) => sum + batch.cards.reduce((cardSum, card) => cardSum + card.unlinkedActualMinutes, 0), 0)
    : 0

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs text-text-muted">
        <span>Dashboard</span><span>/</span><span>Production</span><span>/</span><span className="text-text-primary font-medium">{getName('manpower_efficiency')}</span>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-lg font-bold text-text-primary">{getName('manpower_efficiency')}</h1>
              <p className="text-sm text-text-muted mt-0.5">Earned standard time versus actual logged time across work orders, batches, route cards and operators</p>
            </div>
            <div className="flex items-center gap-2">
              {generatedAt && <span className="text-[11px] text-text-muted">Updated {new Date(generatedAt).toLocaleString('en-IN')}</span>}
              <Button size="sm" variant="secondary" onClick={refreshData} disabled={invalidRange || summaryLoading || woLoading || peopleLoading}>
                <RefreshCw className={`w-3.5 h-3.5 mr-1 ${summaryLoading || woLoading || peopleLoading ? 'animate-spin' : ''}`} />Refresh
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="mb-4 rounded-lg border border-border bg-surface-muted px-3 py-2 text-[11px] text-text-muted">
            Earned standard minutes = standard setup + good quantity × standard cycle. Uninspected logs are provisional; operations without standards are excluded from earned standard time and flagged as missing coverage.
          </div>

          {invalidRange && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-error/30 bg-error/10 px-3 py-2 text-xs text-error">
              <AlertTriangle className="w-4 h-4 shrink-0" />From date cannot be after To date.
            </div>
          )}
          {summaryError && !invalidRange && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-error/30 bg-error/10 px-3 py-2 text-xs text-error">
              <AlertTriangle className="w-4 h-4 shrink-0" />{summaryError}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <div className="rounded-lg border border-border p-3">
              <div className="flex items-center gap-2 mb-1">
                <Clock className="w-3.5 h-3.5 text-text-muted" />
                <p className="text-[10px] text-text-muted uppercase tracking-wide">Actual Time</p>
              </div>
              <p className="text-lg font-bold text-text-primary">{summary ? fmtHours(summary.actualHours) : '—'}</p>
              <p className="text-[11px] text-text-muted mt-0.5">{summary ? `${fmtNum(summary.actualMinutes)} logged min` : summaryLoading ? 'Loading...' : 'No data'}</p>
            </div>
            <div className="rounded-lg border border-success/30 bg-success/5 p-3">
              <div className="flex items-center gap-2 mb-1">
                <Layers className="w-3.5 h-3.5 text-success" />
                <p className="text-[10px] text-success uppercase tracking-wide">Earned Standard</p>
              </div>
              <p className="text-lg font-bold text-success">{summary ? fmtHours(summary.earnedStandardHours) : '—'}</p>
              <p className="text-[11px] text-text-muted mt-0.5">{summary?.standardMinutes != null ? `${fmtNum(summary.standardMinutes)} earned standard min` : 'No covered standards'}</p>
            </div>
            <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
              <div className="flex items-center gap-2 mb-1">
                <Activity className="w-3.5 h-3.5 text-primary" />
                <p className="text-[10px] text-primary uppercase tracking-wide">Efficiency</p>
              </div>
              <p className={`text-lg font-bold ${effTone(summary?.efficiencyPercent)}`}>{fmtEff(summary?.efficiencyPercent)}</p>
              <p className="text-[11px] text-text-muted mt-0.5">{summary?.provisional ? 'Provisional until QA' : 'QA-complete basis'}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <div className="flex items-center gap-2 mb-1">
                <BarChart3 className="w-3.5 h-3.5 text-text-muted" />
                <p className="text-[10px] text-text-muted uppercase tracking-wide">Coverage</p>
              </div>
              <div className="mt-0.5">
                {summary ? <CoverageBadge coverage={summary.coverage} label={summary.coverageLabel} /> : <span className="text-lg font-bold text-text-primary">—</span>}
              </div>
              <p className="text-[11px] text-text-muted mt-1">{summary ? `${summary.statusCounts.covered} covered · ${summary.statusCounts.partial} partial · ${summary.statusCounts.missing} missing` : summaryLoading ? 'Loading...' : 'No data'}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <div className="flex items-center gap-2 mb-1">
                <Users className="w-3.5 h-3.5 text-text-muted" />
                <p className="text-[10px] text-text-muted uppercase tracking-wide">Operators</p>
              </div>
              <p className="text-lg font-bold text-text-primary">{summary ? fmtNum(summary.operatorCount, 0) : '—'}</p>
              <p className="text-[11px] text-text-muted mt-0.5">{summary ? `${summary.workOrderCount} WOs · ${summary.batchCount} batches · ${summary.routeCardCount} route cards` : summaryLoading ? 'Loading...' : 'No data'}</p>
            </div>
          </div>

          {summary && !summary.hasData && (
            <div className="mt-4 rounded-lg border border-border bg-surface-muted px-3 py-6 text-center text-xs text-text-muted">
              No manpower efficiency data for the selected date range.
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 rounded-lg border border-border bg-surface-muted p-1">
              <button
                type="button"
                onClick={() => switchTab('workOrders')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${tab === 'workOrders' ? 'bg-surface text-primary shadow-sm' : 'text-text-muted hover:text-text-primary'}`}
              >
                Work Orders
              </button>
              <button
                type="button"
                onClick={() => switchTab('people')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${tab === 'people' ? 'bg-surface text-primary shadow-sm' : 'text-text-muted hover:text-text-primary'}`}
              >
                By Person
              </button>
            </div>
            {tab === 'people' && peopleSummary && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-text-muted">
                <span>{peopleSummary.peopleCount} operators</span>
                <span>·</span>
                <span>{fmtHours(peopleSummary.actualMinutes / 60)} actual</span>
                <span>·</span>
                <span>Efficiency <span className={`font-semibold ${effTone(peopleSummary.efficiencyPercent)}`}>{fmtEff(peopleSummary.efficiencyPercent)}</span></span>
                {peopleSummary.unlinkedCount > 0 && <Badge variant="warning">{peopleSummary.unlinkedCount} unlinked legacy</Badge>}
                {peopleSummary.provisional && <ProvisionalBadge />}
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <FilterBar
            searchPlaceholder={tab === 'workOrders' ? 'Search work order, batch, route card, operator...' : 'Search operator, work order, route card...'}
            searchValue={activeSearch}
            onSearchChange={handleSearchChange}
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={(value) => applyDateRange(value, dateTo)}
            onDateToChange={(value) => applyDateRange(dateFrom, value)}
            onReset={resetFilters}
            count={activeCount}
            countLabel={tab === 'workOrders' ? 'work order' : 'operator'}
          />

          {tab === 'workOrders' ? (
            <>
              {woError ? (
                <div className="flex items-center gap-2 rounded-lg border border-error/30 bg-error/10 px-3 py-3 text-xs text-error">
                  <AlertTriangle className="w-4 h-4 shrink-0" />{woError}
                </div>
              ) : woLoading && workOrders.length === 0 ? (
                <p className="py-6 text-center text-xs text-text-muted">Loading manpower efficiency...</p>
              ) : workOrders.length === 0 ? (
                <p className="py-6 text-center text-xs text-text-muted">{woSearch ? 'No matching work orders found' : 'No work order efficiency data for the selected filters.'}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="px-3 py-2 text-left font-medium text-text-muted">Work Order</th>
                        <th className="px-3 py-2 text-left font-medium text-text-muted">Part</th>
                        <th className="px-3 py-2 text-left font-medium text-text-muted">Batches</th>
                        <th className="px-3 py-2 text-right font-medium text-text-muted">Operators</th>
                        <th className="px-3 py-2 text-right font-medium text-text-muted">Actual</th>
                        <th className="px-3 py-2 text-right font-medium text-text-muted">Earned Std</th>
                        <th className="px-3 py-2 text-right font-medium text-text-muted">Efficiency</th>
                        <th className="px-3 py-2 text-left font-medium text-text-muted">Coverage</th>
                        <th className="px-3 py-2 text-left font-medium text-text-muted">Last Work</th>
                        <th className="px-3 py-2 text-right font-medium text-text-muted">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {workOrders.map((row) => (
                        <tr key={row.id} className="hover:bg-sidebar-hover transition-colors">
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-text-primary">{row.workOrderNo}</div>
                            <div className="text-[10px] text-text-muted">
                              {row.customerOrderNo ? `CO: ${row.customerOrderNo}` : row.workOrderId ? `WO ID: ${row.workOrderId.slice(0, 8)}` : 'Unlinked work order'}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-text-primary">{row.partNumberName || '—'}</td>
                          <td className="px-3 py-2.5 text-text-muted">
                            <div>{row.batchCount} batch{row.batchCount === 1 ? '' : 'es'} · {row.routeCardCount} route card{row.routeCardCount === 1 ? '' : 's'}</div>
                            {row.batchNumbers && row.batchNumbers.length > 0 && <div className="text-[10px] text-text-muted">{row.batchNumbers.join(', ')}</div>}
                          </td>
                          <td className="px-3 py-2.5 text-right text-text-primary">{row.operatorCount}</td>
                          <td className="px-3 py-2.5 text-right">
                            <div className="font-medium text-text-primary">{fmtHours(row.actualMinutes / 60)}</div>
                            <div className="text-[10px] text-text-muted">{fmtMin(row.actualMinutes)}</div>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <div className="font-medium text-text-primary">{fmtHours(row.earnedStandardMinutes != null ? row.earnedStandardMinutes / 60 : null)}</div>
                            <div className="text-[10px] text-text-muted">{fmtMin(row.standardMinutes)}</div>
                          </td>
                          <td className={`px-3 py-2.5 text-right font-semibold ${effTone(row.efficiencyPercent)}`}>{fmtEff(row.efficiencyPercent)}</td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-1">
                              <CoverageBadge coverage={row.coverage} label={row.coverageLabel} />
                              {row.provisional && <ProvisionalBadge />}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-text-muted whitespace-nowrap">{fmtDate(row.lastWorkDate)}</td>
                          <td className="px-3 py-2.5 text-right">
                            <Button size="sm" variant="secondary" onClick={() => openBreakdown(row)}>
                              Breakdown<ChevronRight className="w-3.5 h-3.5 ml-1" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <Pagination
                total={woMeta?.total ?? 0}
                page={woMeta?.page ?? woPage}
                pageSize={woPageSize}
                onPageChange={changeWoPage}
                onPageSizeChange={changeWoPageSize}
              />
            </>
          ) : (
            <>
              {peopleError ? (
                <div className="flex items-center gap-2 rounded-lg border border-error/30 bg-error/10 px-3 py-3 text-xs text-error">
                  <AlertTriangle className="w-4 h-4 shrink-0" />{peopleError}
                </div>
              ) : peopleLoading && people.length === 0 ? (
                <p className="py-6 text-center text-xs text-text-muted">Loading operator efficiency...</p>
              ) : people.length === 0 ? (
                <p className="py-6 text-center text-xs text-text-muted">{peopleSearch ? 'No matching operators found' : 'No operator efficiency data for the selected filters.'}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border">
                        <th className="px-3 py-2 text-left font-medium text-text-muted">Operator</th>
                        <th className="px-3 py-2 text-left font-medium text-text-muted">Identity</th>
                        <th className="px-3 py-2 text-right font-medium text-text-muted">Work Orders</th>
                        <th className="px-3 py-2 text-right font-medium text-text-muted">Actual</th>
                        <th className="px-3 py-2 text-right font-medium text-text-muted">Covered Actual</th>
                        <th className="px-3 py-2 text-right font-medium text-text-muted">Earned Std</th>
                        <th className="px-3 py-2 text-right font-medium text-text-muted">Efficiency</th>
                        <th className="px-3 py-2 text-left font-medium text-text-muted">Coverage</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {people.map((person) => (
                        <tr key={person.id} className="hover:bg-sidebar-hover transition-colors">
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-text-primary">{person.operatorName}</div>
                            <div className="text-[10px] text-text-muted">{person.logCount} log{person.logCount === 1 ? '' : 's'} · {person.operationCount} operation{person.operationCount === 1 ? '' : 's'}</div>
                          </td>
                          <td className="px-3 py-2.5">
                            {person.unlinked ? <Badge variant="warning">Legacy / unlinked</Badge> : <Badge variant="success">Linked user</Badge>}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <div className="font-medium text-text-primary">{person.workOrderCount}</div>
                            {person.routeCardNos.length > 0 && (
                              <div className="max-w-[220px] truncate text-[10px] text-text-muted" title={person.routeCardNos.join(', ')}>{person.routeCardNos.join(', ')}</div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <div className="font-medium text-text-primary">{fmtHours(person.actualMinutes / 60)}</div>
                            <div className="text-[10px] text-text-muted">{fmtMin(person.actualMinutes)}</div>
                          </td>
                          <td className="px-3 py-2.5 text-right text-text-muted">
                            <div>{fmtHours(person.coveredActualMinutes / 60)}</div>
                            <div className="text-[10px]">{fmtMin(person.coveredActualMinutes)}</div>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <div className="font-medium text-text-primary">{fmtHours(person.standardMinutes != null ? person.standardMinutes / 60 : null)}</div>
                            <div className="text-[10px] text-text-muted">{fmtMin(person.standardMinutes)}</div>
                          </td>
                          <td className={`px-3 py-2.5 text-right font-semibold ${effTone(person.efficiencyPercent)}`}>{fmtEff(person.efficiencyPercent)}</td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-1">
                              <CoverageBadge coverage={person.coverage} label={person.coverageLabel} />
                              {person.provisional && <ProvisionalBadge />}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <Pagination
                total={peopleMeta?.total ?? 0}
                page={peopleMeta?.page ?? peoplePage}
                pageSize={peoplePageSize}
                onPageChange={changePeoplePage}
                onPageSizeChange={changePeoplePageSize}
              />
            </>
          )}
        </CardContent>
      </Card>

      <SlidePanel
        open={detailOpen}
        onClose={closeDetail}
        title={`Manpower Breakdown — ${detailTitle}`}
        width="2xl"
        footer={<Button variant="secondary" onClick={closeDetail}>Close</Button>}
      >
        {detailLoading ? (
          <p className="py-8 text-center text-xs text-text-muted">Loading breakdown...</p>
        ) : detailError ? (
          <div className="flex items-center gap-2 rounded-lg border border-error/30 bg-error/10 px-3 py-3 text-xs text-error">
            <AlertTriangle className="w-4 h-4 shrink-0" />{detailError}
          </div>
        ) : detail ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-border bg-surface-muted p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-text-primary">{detail.workOrderNo}</h3>
                  <p className="mt-0.5 text-[11px] text-text-muted">
                    {detail.partNumberName || '—'}
                    {detail.customerOrderNo ? ` · Customer Order ${detail.customerOrderNo}` : ''}
                    {detail.quantity != null ? ` · Qty ${fmtNum(detail.quantity, 0)}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <CoverageBadge coverage={detail.coverage} label={detail.coverageLabel} />
                  {detail.provisional && <ProvisionalBadge />}
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
                <div className="rounded-md border border-border bg-surface p-2.5">
                  <p className="text-[10px] uppercase tracking-wide text-text-muted">Actual</p>
                  <p className="mt-0.5 text-sm font-semibold text-text-primary">{fmtHours(detail.actualMinutes / 60)}</p>
                  <p className="text-[10px] text-text-muted">{fmtMin(detail.actualMinutes)}</p>
                </div>
                <div className="rounded-md border border-border bg-surface p-2.5">
                  <p className="text-[10px] uppercase tracking-wide text-text-muted">Earned Standard</p>
                  <p className="mt-0.5 text-sm font-semibold text-success">{fmtHours(detail.earnedStandardMinutes != null ? detail.earnedStandardMinutes / 60 : null)}</p>
                  <p className="text-[10px] text-text-muted">{fmtMin(detail.standardMinutes)}</p>
                </div>
                <div className="rounded-md border border-border bg-surface p-2.5">
                  <p className="text-[10px] uppercase tracking-wide text-text-muted">Efficiency</p>
                  <p className={`mt-0.5 text-sm font-semibold ${effTone(detail.efficiencyPercent)}`}>{fmtEff(detail.efficiencyPercent)}</p>
                  <p className="text-[10px] text-text-muted">Covered actual {fmtMin(detail.coveredActualMinutes)}</p>
                </div>
                <div className="rounded-md border border-border bg-surface p-2.5">
                  <p className="text-[10px] uppercase tracking-wide text-text-muted">Scope</p>
                  <p className="mt-0.5 text-sm font-semibold text-text-primary">{detail.batches.length} batch{detail.batches.length === 1 ? '' : 'es'}</p>
                  <p className="text-[10px] text-text-muted">{detail.routeCardCount} route cards · {detail.operatorCount} operators · {detail.logCount} logs</p>
                </div>
              </div>
              {detailUnlinkedActual > 0 && (
                <div className="mt-3 flex items-center gap-2 rounded-md border border-warning/30 bg-warning/10 px-2.5 py-2 text-[11px] text-warning">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  {fmtMin(detailUnlinkedActual)} of legacy logs could not be matched to a unique route-card line and are excluded from earned standard time.
                </div>
              )}
            </div>

            {detail.batches.length === 0 ? (
              <p className="py-6 text-center text-xs text-text-muted">No batch breakdown available.</p>
            ) : detail.batches.map((batch) => (
              <div key={batch.id || batch.batchNumber} className="rounded-lg border border-border">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-muted px-3 py-2">
                  <div>
                    <p className="text-xs font-semibold text-text-primary">Batch {batch.batchNumber}</p>
                    <p className="text-[10px] text-text-muted">{batch.routeCardCount} route cards · {batch.logCount} logs · actual {fmtMin(batch.actualMinutes)} · earned standard {fmtMin(batch.standardMinutes)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`text-xs font-semibold ${effTone(batch.efficiencyPercent)}`}>{fmtEff(batch.efficiencyPercent)}</span>
                    <CoverageBadge coverage={batch.coverage} label={batch.coverageLabel} />
                    {batch.provisional && <ProvisionalBadge />}
                  </div>
                </div>
                <div className="space-y-3 p-3">
                  {batch.cards.map((card) => (
                    <div key={card.routeCardId} className="rounded-lg border border-border bg-background/40 p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-text-primary">{card.routeCardNo}</p>
                          <p className="text-[10px] text-text-muted">{card.partNumberName || '—'} · {card.logCount} logs · actual {fmtMin(card.actualMinutes)} · earned standard {fmtMin(card.standardMinutes)}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`text-xs font-semibold ${effTone(card.efficiencyPercent)}`}>{fmtEff(card.efficiencyPercent)}</span>
                          <CoverageBadge coverage={card.coverage} label={card.coverageLabel} />
                          {card.missingRouteCard && <Badge variant="danger">Route card missing</Badge>}
                          {card.provisional && <ProvisionalBadge />}
                        </div>
                      </div>

                      {card.operations.length === 0 ? (
                        <p className="mt-2 text-[11px] text-text-muted">No linked operations for this route card.</p>
                      ) : (
                        <div className="mt-3 space-y-2">
                          {card.operations.map((op) => (
                            <div key={op.routeCardLineId} className="rounded-md border border-border bg-surface p-2.5">
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div>
                                  <p className="text-xs font-medium text-text-primary">#{op.sequenceNo} {op.operationDetail}</p>
                                  <p className="mt-0.5 text-[10px] text-text-muted">
                                    Std setup {fmtMin(op.standardSetupMinutes)} · Std cycle {fmtMin(op.standardCycleMinutes)} / unit · Good qty {fmtNum(op.goodQty, 4)}
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[11px] text-text-muted">Actual {fmtMin(op.actualMinutes)}</span>
                                  <span className="text-[11px] text-text-primary">Std {fmtMin(op.standardMinutes)}</span>
                                  <span className={`text-[11px] font-semibold ${effTone(op.efficiencyPercent)}`}>{fmtEff(op.efficiencyPercent)}</span>
                                  <CoverageBadge coverage={op.coverage} label={op.coverageLabel} />
                                  {op.provisional && <ProvisionalBadge />}
                                </div>
                              </div>
                              {op.operators.length > 0 && (
                                <div className="mt-2 overflow-x-auto">
                                  <table className="w-full text-[11px]">
                                    <thead>
                                      <tr className="border-b border-border text-text-muted">
                                        <th className="px-2 py-1 text-left font-medium">Operator</th>
                                        <th className="px-2 py-1 text-right font-medium">Actual</th>
                                        <th className="px-2 py-1 text-right font-medium">Covered Actual</th>
                                        <th className="px-2 py-1 text-right font-medium">Allocated Standard</th>
                                        <th className="px-2 py-1 text-right font-medium">Logs</th>
                                        <th className="px-2 py-1 text-left font-medium">Status</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border">
                                      {op.operators.map((operator) => (
                                        <tr key={`${operator.operatorUserId || 'legacy'}:${operator.operatorName}`}>
                                          <td className="px-2 py-1.5 text-text-primary">
                                            {operator.operatorName}
                                            {!operator.linked && <span className="ml-1 text-[10px] text-warning">legacy</span>}
                                          </td>
                                          <td className="px-2 py-1.5 text-right text-text-primary">{fmtMin(operator.actualMinutes)}</td>
                                          <td className="px-2 py-1.5 text-right text-text-muted">{fmtMin(operator.coveredActualMinutes)}</td>
                                          <td className="px-2 py-1.5 text-right text-text-primary">{fmtMin(operator.allocatedStandardMinutes)}</td>
                                          <td className="px-2 py-1.5 text-right text-text-muted">{operator.logCount}</td>
                                          <td className="px-2 py-1.5">{operator.provisional ? <ProvisionalBadge /> : <span className="text-[10px] text-success">QA complete</span>}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {card.unlinkedOperators.length > 0 && (
                        <div className="mt-3 rounded-md border border-warning/30 bg-warning/10 p-2.5">
                          <p className="text-[11px] font-medium text-warning">Unlinked legacy logs (not matched to a route-card line)</p>
                          <div className="mt-1.5 space-y-1">
                            {card.unlinkedOperators.map((operator) => (
                              <div key={`${operator.operatorUserId || 'legacy'}:${operator.operatorName}`} className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-muted">
                                <span>{operator.operatorName}{!operator.linked ? ' (legacy)' : ''}</span>
                                <span>actual {fmtMin(operator.actualMinutes)} · {operator.logCount} logs · excluded from earned standard</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="py-8 text-center text-xs text-text-muted">No breakdown data.</p>
        )}
      </SlidePanel>
    </div>
  )
}
