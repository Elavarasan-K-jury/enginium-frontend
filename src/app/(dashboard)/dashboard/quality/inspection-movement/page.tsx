'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { useFeatureNames } from '@/hooks/useFeatureNames'
import { toast } from '@/components/ui/Toast'
import { searchInspectionSerials, getSerialInspectionMovement, getInspectionMovementBoard } from '@/lib/api'
import type { InspectionMovement, InspectionMovementBoardItem } from '@/types'
import { Search, Loader2, ArrowRightLeft } from 'lucide-react'

const STAGE_ORDER = ['Incoming', 'In-process', 'Final'] as const
const BOARD_COLUMNS = [
  { key: 'Incoming Inspection', label: 'Incoming Inspection' },
  { key: 'In-process Inspection', label: 'In-process Inspection' },
  { key: 'Final Inspection', label: 'Final Inspection' },
  { key: 'Completed', label: 'Completed' },
]

function resultTone(result: string | null | undefined): string {
  const r = String(result || '').toLowerCase()
  if (['accepted', 'passed', 'ok', 'approved', 'complete'].includes(r)) return 'bg-success/10 text-success'
  if (['rejected', 'failed', 'fail', 'rework'].includes(r)) return 'bg-error/10 text-error'
  return 'bg-text-muted/10 text-text-muted'
}

const fmtDate = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' }) : '-')

export default function InspectionMovementPage() {
  const { getName } = useFeatureNames()

  const [query, setQuery] = useState('')
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [suggLoading, setSuggLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const [activeIdx, setActiveIdx] = useState(-1)
  const suggIdRef = useRef(0)

  const [movement, setMovement] = useState<InspectionMovement | null>(null)
  const [loading, setLoading] = useState(false)

  const [boardItems, setBoardItems] = useState<InspectionMovementBoardItem[]>([])
  const [boardLoading, setBoardLoading] = useState(true)
  const [stageFilter, setStageFilter] = useState('')
  const [boardSearch, setBoardSearch] = useState('')

  useEffect(() => {
    getInspectionMovementBoard({ limit: '200' })
      .then((res) => setBoardItems(res.data || []))
      .catch(() => setBoardItems([]))
      .finally(() => setBoardLoading(false))
  }, [])

  useEffect(() => {
    const term = query.trim()
    if (!term) return
    const id = ++suggIdRef.current
    const t = setTimeout(async () => {
      if (id !== suggIdRef.current) return
      setSuggLoading(true)
      try {
        const list = await searchInspectionSerials(term)
        if (id === suggIdRef.current) setSuggestions(Array.isArray(list) ? list : [])
      } catch {
        if (id === suggIdRef.current) setSuggestions([])
      } finally {
        if (id === suggIdRef.current) setSuggLoading(false)
      }
    }, 300)
    return () => clearTimeout(t)
  }, [query])

  async function loadSerial(raw?: string) {
    const serial = String(raw ?? query).trim()
    if (!serial) {
      toast.error('Enter a serial number to search')
      return
    }
    setQuery(serial)
    setOpen(false)
    setSuggLoading(false)
    setLoading(true)
    setMovement(null)
    try {
      const data = await getSerialInspectionMovement(serial)
      setMovement(data)
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status === 404) toast.error(`No inspection movement found for serial "${serial}"`)
      else toast.error((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to load movement')
    } finally {
      setLoading(false)
    }
  }

  function choose(value: string) {
    setOpen(false)
    setActiveIdx(-1)
    loadSerial(value)
  }

  const dropdownVisible = open && (suggLoading || suggestions.length > 0)

  const grouped = useMemo(() => {
    const m: Record<string, InspectionMovement['stages']> = { Incoming: [], 'In-process': [], Final: [] }
    for (const st of movement?.stages || []) m[st.type] = [...(m[st.type] || []), st]
    return m
  }, [movement])

  const boardColumns = useMemo(() => {
    const q = boardSearch.toLowerCase().trim()
    return BOARD_COLUMNS.map((col) => ({
      ...col,
      items: boardItems.filter((b) => {
        if (stageFilter && b.currentStage !== stageFilter) return false
        if (col.key !== b.currentStage) return false
        if (q && !(`${b.serialNumber} ${b.partNumber || ''} ${b.batchNumber || ''}`.toLowerCase().includes(q))) return false
        return true
      }),
    }))
  }, [boardItems, boardSearch, stageFilter])

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs text-text-muted">
        <span>Dashboard</span><span>/</span><span>Quality</span><span>/</span><span className="text-text-primary font-medium">{getName('inspection_movement')}</span>
      </div>

      {/* Search + timeline */}
      <Card>
        <CardHeader>
          <div>
            <h1 className="text-lg font-bold text-text-primary">{getName('inspection_movement')}</h1>
            <p className="text-sm text-text-muted mt-0.5">Track a serialized product as it moves across Incoming → In-process → Final inspection</p>
          </div>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const term = query.trim()
              const exact = suggestions.find((s) => s.toLowerCase() === term.toLowerCase())
              if (open && exact) choose(exact)
              else if (open && activeIdx >= 0 && suggestions.length > 0) choose(suggestions[activeIdx])
              else loadSerial()
            }}
            className="flex flex-col sm:flex-row sm:items-end gap-3"
          >
            <div className="relative w-full sm:max-w-md">
              <Input
                id="serial-movement"
                label="Serial Number"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setActiveIdx(-1)
                  setSuggestions([])
                  setSuggLoading(false)
                  setOpen(Boolean(e.target.value.trim()))
                }}
                onFocus={() => { if (query.trim() && suggestions.length > 0) setOpen(true) }}
                onBlur={() => setOpen(false)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') { setOpen(false); return }
                  if (!open || suggestions.length === 0) return
                  if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIdx((i) => Math.min(i + 1, suggestions.length - 1)) }
                  else if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIdx((i) => Math.max(i - 1, 0)) }
                }}
                placeholder="e.g. SN-0001"
              />
              {dropdownVisible && (
                <ul className="absolute z-30 left-0 right-0 mt-1 max-h-60 overflow-y-auto rounded-lg border border-border bg-surface shadow-lg py-1">
                  {suggLoading && suggestions.length === 0 && <li className="px-3 py-2 text-xs text-text-muted">Searching serials…</li>}
                  {suggestions.map((s, i) => (
                    <li key={s}>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => choose(s)}
                        className={`w-full text-left px-3 py-2 flex items-center justify-between gap-3 ${i === activeIdx ? 'bg-sidebar-hover/50 text-primary' : 'text-text-primary hover:bg-sidebar-hover/50'}`}
                      >
                        <span className="font-mono text-xs">{s}</span>
                        <span className="text-[10px] text-text-muted shrink-0">Serial</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <Button type="submit" variant="primary" disabled={loading}>
              {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Search className="w-4 h-4 mr-2" />}
              {loading ? 'Loading…' : 'View Movement'}
            </Button>
          </form>

          {loading && (
            <div className="py-10 flex flex-col items-center gap-3">
              <Loader2 className="w-6 h-6 animate-spin" style={{ color: '#daa520' }} />
              <p className="text-sm text-text-muted">Fetching inspection movement…</p>
            </div>
          )}

          {!loading && movement && (
            <div className="mt-6">
              <div className="flex flex-wrap items-center gap-3 mb-4">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-text-muted">Serial:</span>
                  <span className="font-mono font-semibold text-text-primary">{movement.serialNumber}</span>
                </div>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium ${resultTone(movement.overallResult)}`}>
                  <ArrowRightLeft className="w-3 h-3" />{movement.currentStage}
                </span>
                {movement.overallResult && (
                  <span className="text-xs text-text-muted">Overall result: <span className="font-semibold text-text-primary">{movement.overallResult}</span></span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {STAGE_ORDER.map((type, i) => {
                  const entries = grouped[type] || []
                  const isCurrent = movement.currentStage === (type === 'Final' ? 'Final Inspection' : type === 'In-process' ? 'In-process Inspection' : 'Incoming Inspection')
                  const reached = entries.length > 0
                  return (
                    <div key={type} className={`rounded-lg border p-3 ${isCurrent ? 'border-primary/50 bg-primary/5' : 'border-border'}`}>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold text-text-primary">{i + 1}. {type === 'Incoming' ? 'Incoming Inspection' : type === 'In-process' ? 'In-process Inspection' : 'Final Inspection'}</span>
                        {reached ? (
                          <span className={`w-2.5 h-2.5 rounded-full ${entries.some((e) => e.result && ['Accepted', 'Passed', 'OK'].includes(e.result)) ? 'bg-success' : entries.some((e) => e.result && ['Rejected', 'Failed'].includes(e.result)) ? 'bg-error' : 'bg-primary'}`} />
                        ) : (
                          <span className="w-2.5 h-2.5 rounded-full bg-text-muted/30" />
                        )}
                      </div>
                      {!reached && <p className="text-[11px] text-text-muted">Not reached</p>}
                      {entries.map((entry) => (
                        <div key={`${entry.type}-${entry.inspectionNo}`} className="mb-2 last:mb-0 rounded-md bg-surface-muted p-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] text-text-muted">{entry.inspectionNo}</span>
                            <span className="text-[10px] text-text-muted">{fmtDate(entry.date)}</span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {entry.result && <span className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium ${resultTone(entry.result)}`}>{entry.result}</span>}
                            {entry.status && <span className="text-[10px] text-text-muted">{entry.status}</span>}
                            {entry.inspectedBy && <span className="text-[10px] text-text-muted">by {entry.inspectedBy}</span>}
                          </div>
                          {entry.partNumber && <p className="mt-1 text-[11px] text-text-primary">{entry.partNumber}</p>}
                          {entry.batchNumber && <p className="text-[10px] text-text-muted">Batch: {entry.batchNumber}</p>}
                          {entry.supplierName && <p className="text-[10px] text-text-muted">Supplier: {entry.supplierName}</p>}
                          {entry.operationDetail && <p className="text-[10px] text-text-muted">Op: {entry.operationDetail}</p>}
                          {entry.readings.length > 0 && (
                            <details className="mt-1.5">
                              <summary className="cursor-pointer text-[10px] text-primary">Readings ({entry.readings.length})</summary>
                              <div className="mt-1 space-y-1">
                                {entry.readings.map((r, ri) => (
                                  <div key={ri} className="flex items-start justify-between gap-2 border-t border-border/50 pt-1">
                                    <span className="text-[10px] text-text-muted">{r.balloonNo ? `B${r.balloonNo} · ` : ''}{r.characteristic || '—'}</span>
                                    <span className="text-[10px] font-medium text-text-primary">{r.actualValue || '—'} {r.result ? `· ${r.result}` : ''}</span>
                                  </div>
                                ))}
                              </div>
                            </details>
                          )}
                        </div>
                      ))}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Status board */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-sm font-bold text-text-primary">Inspection Movement Board</h2>
              <p className="text-xs text-text-muted mt-0.5">Inspected serials grouped by their current inspection stage</p>
            </div>
            <div className="flex items-center gap-2">
              <Input
                className="w-44"
                placeholder="Filter serial / part / batch"
                value={boardSearch}
                onChange={(e) => setBoardSearch(e.target.value)}
              />
              <Select
                className="w-44"
                options={[{ value: '', label: 'All stages' }, ...BOARD_COLUMNS.map((c) => ({ value: c.key, label: c.label }))]}
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value)}
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {boardLoading ? (
            <p className="text-xs text-text-muted py-4 text-center">Loading board…</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {boardColumns.map((col) => (
                <div key={col.key} className="rounded-lg border border-border bg-surface-muted/40 p-2">
                  <div className="flex items-center justify-between px-1 pb-2">
                    <span className="text-[11px] font-semibold text-text-primary">{col.label}</span>
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-text-muted/10 text-text-muted">{col.items.length}</span>
                  </div>
                  <div className="space-y-1.5 max-h-[420px] overflow-auto">
                    {col.items.length === 0 && <p className="text-[11px] text-text-muted text-center py-3">No serials</p>}
                    {col.items.map((item) => (
                      <button
                        key={item.serialNumber}
                        type="button"
                        onClick={() => loadSerial(item.serialNumber)}
                        className="w-full text-left rounded-md border border-border bg-surface p-2 hover:bg-sidebar-hover transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-medium text-text-primary">{item.serialNumber}</span>
                          {item.lastResult && <span className={`inline-flex px-1.5 py-0.5 rounded text-[9px] font-medium ${resultTone(item.lastResult)}`}>{item.lastResult}</span>}
                        </div>
                        {item.partNumber && <p className="mt-0.5 text-[10px] text-text-muted truncate">{item.partNumber}</p>}
                        {item.batchNumber && <p className="text-[10px] text-text-muted">Batch: {item.batchNumber}</p>}
                        {item.lastUpdated && <p className="text-[9px] text-text-muted mt-0.5">{fmtDate(item.lastUpdated)}</p>}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
