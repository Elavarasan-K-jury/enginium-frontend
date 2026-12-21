import type { RouteCard, RouteCardProcessProgress, TraceabilityProcess } from '@/types'

const normalizeOperation = (value: string | null | undefined) => String(value || '').trim().toLowerCase()

export function progressLineFor(
  card: RouteCard | null | undefined,
  operationDetail: string | null | undefined,
): RouteCardProcessProgress | null {
  if (!card?.progress?.lines?.length) return null
  const key = normalizeOperation(operationDetail)
  return card.progress.lines.find((line) => normalizeOperation(line.operationDetail) === key) || null
}

export function traceabilityProgressLine(
  process: TraceabilityProcess,
): Pick<RouteCardProcessProgress, 'targetQty' | 'producedQty' | 'progressPercent'> {
  return {
    targetQty: process.targetQty ?? null,
    producedQty: process.producedQty ?? 0,
    progressPercent: process.progressPercent ?? null,
  }
}

export function formatProgressDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const dt = new Date(value)
  if (Number.isNaN(dt.getTime())) return value
  return dt.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatProgressDuration(start: string | null | undefined, end: string | null | undefined): string {
  if (!start || !end) return '—'
  const startMs = new Date(start).getTime()
  const endMs = new Date(end).getTime()
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) return '—'
  const minutes = Math.round((endMs - startMs) / 60000)
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest}m`
  if (rest === 0) return `${hours}h`
  return `${hours}h ${rest}m`
}

export function taskStatusTone(status: string | null | undefined): string {
  switch (String(status || '').toLowerCase()) {
    case 'complete':
      return 'bg-success/10 text-success'
    case 'delayed':
      return 'bg-error/10 text-error'
    default:
      return 'bg-warning/10 text-warning'
  }
}

export function progressStatusTone(status: string | null | undefined): string {
  switch (String(status || '').toLowerCase()) {
    case 'completed':
    case 'approved':
      return 'bg-success/10 text-success'
    case 'in progress':
    case 'partial':
      return 'bg-warning/10 text-warning'
    case 'on hold':
    case 'rejected':
      return 'bg-error/10 text-error'
    default:
      return 'bg-text-muted/10 text-text-muted'
  }
}
