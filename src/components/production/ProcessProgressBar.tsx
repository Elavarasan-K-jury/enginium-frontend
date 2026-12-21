import { fmtQty } from '@/lib/utils'

export function ProcessProgressBar({
  percent,
  produced,
  target,
  className = '',
}: {
  percent: number | null
  produced?: number | null
  target?: number | null
  className?: string
}) {
  const value = percent == null ? 0 : Math.max(0, Math.min(100, percent))
  const tone = value >= 100 ? 'bg-success' : value > 0 ? 'bg-warning' : 'bg-text-muted/30'
  return (
    <div className={className}>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-text-muted/15">
        <div className={`h-full rounded-full transition-all ${tone}`} style={{ width: `${value}%` }} />
      </div>
      {(produced != null || target != null) && (
        <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-text-muted">
          <span>{produced != null ? fmtQty(produced) : '-'} / {target != null ? fmtQty(target) : '-'}</span>
          <span className="font-medium text-text-primary">{percent != null ? `${percent}%` : '-'}</span>
        </div>
      )}
    </div>
  )
}
