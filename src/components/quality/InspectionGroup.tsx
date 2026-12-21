'use client'

import { Fragment, ReactNode } from 'react'

interface InspectionGroupProps<T> {
  rows: T[]
  groupBy: boolean
  colSpan: number
  getKey: (row: T) => string
  getLabel: (key: string, count: number) => ReactNode
  renderRow: (row: T) => ReactNode
}

export function InspectionGroup<T>({ rows, groupBy, colSpan, getKey, getLabel, renderRow }: InspectionGroupProps<T>) {
  if (!groupBy) return <>{rows.map((row) => renderRow(row))}</>

  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const key = getKey(row) || 'Unassigned'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(row)
  }
  const entries = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))

  return (
    <>
      {entries.map(([key, groupRows]) => (
        <Fragment key={key}>
          <tr className="bg-surface-muted border-t-2 border-border">
            <td colSpan={colSpan} className="px-3 py-1.5 text-xs font-semibold text-text-primary">
              {getLabel(key, groupRows.length)}
            </td>
          </tr>
          {groupRows.map((row) => renderRow(row))}
        </Fragment>
      ))}
    </>
  )
}
