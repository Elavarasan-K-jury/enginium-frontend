'use client'

import { useMemo, useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { buildHolidayCalendar, formatHolidayDate, groupHolidaysByDate } from '@/lib/holiday'
import type { Holiday } from '@/types'

interface HolidayCalendarProps {
  year: number
  holidays: Holiday[]
  today: string
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function dayNumberClass(isToday: boolean, isWeekend: boolean): string {
  if (isToday) return 'bg-primary text-background shadow-sm'
  if (isWeekend) return 'text-text-muted'
  return 'text-text-primary'
}

export function HolidayCalendar({ year, holidays, today }: HolidayCalendarProps) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const holidaysByDate = useMemo(() => groupHolidaysByDate(holidays), [holidays])
  const months = useMemo(() => buildHolidayCalendar(year, holidaysByDate, today), [year, holidaysByDate, today])
  const selectedNames = selectedDate ? holidaysByDate[selectedDate] || [] : []

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-[11px] text-text-muted">
            <span className="h-2 w-2 rounded-sm border border-primary/40 bg-primary/15" />
            Holiday
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-[11px] text-text-muted">
            <span className="h-2 w-2 rounded-sm border border-border bg-surface-muted" />
            Weekend
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-[11px] text-text-muted">
            <span className="h-2 w-2 rounded-full bg-primary" />
            Today
          </span>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1.5 text-[11px] font-semibold text-primary">
          <CalendarDays className="h-3.5 w-3.5" />
          {holidays.length} holiday{holidays.length === 1 ? '' : 's'} in {year}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 2xl:grid-cols-3">
        {months.map((month) => (
          <section
            key={month.month}
            className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm transition-colors hover:border-primary/30"
          >
            <div className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold tracking-tight text-text-primary">{month.name}</h3>
                <p className="mt-0.5 text-[10px] text-text-muted">
                  {year} · {month.holidayCount > 0 ? `${month.holidayCount} holiday${month.holidayCount === 1 ? '' : 's'}` : 'No holidays'}
                </p>
              </div>
              <span className="flex h-8 min-w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 px-2 text-xs font-bold text-primary">
                {String(month.month).padStart(2, '0')}
              </span>
            </div>

            <div className="px-2.5 pb-3 pt-2 sm:px-3">
              <div className="mb-1 grid grid-cols-7 gap-1">
                {WEEKDAY_LABELS.map((label, index) => (
                  <div
                    key={label}
                    className={`py-1 text-center text-[10px] font-semibold uppercase tracking-wider ${
                      index === 0 || index === 6 ? 'text-text-muted/60' : 'text-text-muted'
                    }`}
                  >
                    {label}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {month.weeks.flat().map((cell, index) => {
                  if (!cell.date) {
                    return <div key={`blank-${index}`} className="min-h-[64px] sm:min-h-[76px]" aria-hidden="true" />
                  }

                  const isHoliday = cell.holidayNames.length > 0
                  const dateNumber = (
                    <span className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold ${dayNumberClass(cell.isToday, cell.isWeekend)}`}>
                      {cell.day}
                    </span>
                  )

                  if (!isHoliday) {
                    return (
                      <div
                        key={cell.date}
                        className={`flex min-h-[64px] sm:min-h-[76px] flex-col rounded-xl border border-transparent p-1.5 transition-colors ${
                          cell.isWeekend ? 'bg-surface-muted/50' : 'hover:border-border hover:bg-sidebar-hover/70'
                        }`}
                      >
                        {dateNumber}
                      </div>
                    )
                  }

                  return (
                    <button
                      key={cell.date}
                      type="button"
                      onClick={() => setSelectedDate(cell.date)}
                      title={`${formatHolidayDate(cell.date)}: ${cell.holidayNames.join(', ')}`}
                      className={`flex min-h-[64px] sm:min-h-[76px] flex-col rounded-xl border border-primary/30 bg-primary/10 p-1.5 text-left transition-all hover:border-primary/50 hover:bg-primary/15 focus:outline-none focus:ring-1 focus:ring-primary ${
                        cell.isToday ? 'border-primary' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        {dateNumber}
                        {cell.holidayNames.length > 1 && (
                          <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[9px] font-bold leading-none text-primary">
                            +{cell.holidayNames.length - 1}
                          </span>
                        )}
                      </div>
                      <div className="mt-auto pt-1.5">
                        <span className="hidden items-center gap-1 rounded-md bg-primary/15 px-1.5 py-0.5 sm:flex">
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                          <span className="truncate text-[10px] font-semibold leading-4 text-primary">
                            {cell.holidayNames[0]}
                          </span>
                        </span>
                        <span className="mx-auto block h-1.5 w-1.5 rounded-full bg-primary sm:hidden" />
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          </section>
        ))}
      </div>

      <Modal
        open={selectedDate !== null}
        onClose={() => setSelectedDate(null)}
        title={selectedDate ? formatHolidayDate(selectedDate) : 'Holiday'}
      >
        <div className="mb-3 flex items-center gap-2 rounded-xl bg-primary/10 px-3 py-2 text-xs font-medium text-primary">
          <CalendarDays className="h-4 w-4 shrink-0" />
          {selectedNames.length} holiday{selectedNames.length === 1 ? '' : 's'} on this day
        </div>
        <div className="space-y-2">
          {selectedNames.map((name, index) => (
            <div
              key={`${name}-${index}`}
              className="flex items-start gap-2.5 rounded-xl border border-border bg-surface-muted px-3 py-2.5"
            >
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15">
                <span className="h-1.5 w-1.5 rounded-full bg-primary" />
              </span>
              <span className="text-xs font-medium leading-5 text-text-primary">{name}</span>
            </div>
          ))}
        </div>
      </Modal>
    </>
  )
}
