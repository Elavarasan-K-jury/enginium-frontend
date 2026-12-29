import type { AssignableUser, CurrentShiftAssignment, ShiftScheduleStatus } from '@/types'

export const WEEKDAYS = [
  { value: 0, label: 'Sun' },
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
] as const

export const MAX_SHIFT_MINUTES = 24 * 60

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export interface ShiftWindowValidation {
  minutes: number | null
  hours: number | null
  error: string | null
}

export function isValidDateOnly(value: string): boolean {
  const match = DATE_PATTERN.exec(value || '')
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (year < 1) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day
}

export function isValidTimeOnly(value: string): boolean {
  return TIME_PATTERN.test(value || '')
}

function toUtcMinutes(date: string, time: string): number {
  const [year, month, day] = date.split('-').map(Number)
  const [hours, minutes] = time.split(':').map(Number)
  return Date.UTC(year, month - 1, day, hours, minutes, 0, 0) / 60000
}

export function validateShiftWindow(
  startDate: string,
  startTime: string,
  endDate: string,
  endTime: string
): ShiftWindowValidation {
  if (!startDate || !startTime || !endDate || !endTime) {
    return { minutes: null, hours: null, error: null }
  }
  if (!isValidDateOnly(startDate)) return { minutes: null, hours: null, error: 'Start date is invalid' }
  if (!isValidTimeOnly(startTime)) return { minutes: null, hours: null, error: 'Start time must use HH:mm format' }
  if (!isValidDateOnly(endDate)) return { minutes: null, hours: null, error: 'End date is invalid' }
  if (!isValidTimeOnly(endTime)) return { minutes: null, hours: null, error: 'End time must use HH:mm format' }

  const minutes = toUtcMinutes(endDate, endTime) - toUtcMinutes(startDate, startTime)
  if (minutes <= 0) return { minutes: null, hours: null, error: 'End date and time must be after start date and time' }
  if (minutes > MAX_SHIFT_MINUTES) return { minutes: null, hours: null, error: 'Shift duration cannot exceed 24 hours' }

  return { minutes, hours: Math.round((minutes / 60) * 100) / 100, error: null }
}

export function toggleWeeklyOffDay(days: number[], day: number): number[] {
  const next = new Set(days)
  if (next.has(day)) next.delete(day)
  else next.add(day)
  return Array.from(next).sort((a, b) => a - b)
}

export function formatWorkingHours(hours: number | null | undefined): string {
  if (hours == null || Number.isNaN(Number(hours))) return '-'
  const rounded = Math.round(Number(hours) * 100) / 100
  return `${rounded} ${rounded === 1 ? 'hr' : 'hrs'}`
}

export function formatWeeklyOffDays(days: number[] | null | undefined): string {
  if (!Array.isArray(days) || days.length === 0) return 'None'
  const labels = Array.from(new Set(days))
    .sort((a, b) => a - b)
    .map((day) => WEEKDAYS.find((weekday) => weekday.value === day)?.label || '')
    .filter((label) => label.length > 0)
  return labels.length ? labels.join(', ') : 'None'
}

export function formatShiftDateTime(date: string | null | undefined, time: string | null | undefined): string {
  if (!date && !time) return '-'
  if (!date) return time || '-'
  if (!isValidDateOnly(date)) return time ? `${date}, ${time}` : date
  const [year, month, day] = date.split('-').map(Number)
  const dateLabel = `${String(day).padStart(2, '0')} ${MONTHS[month - 1]} ${year}`
  return time ? `${dateLabel}, ${time}` : dateLabel
}

export function todayDateOnly(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function validateEffectiveFrom(effectiveFrom: string, today: string): string | null {
  if (!effectiveFrom) return 'Effective date is required'
  if (!isValidDateOnly(effectiveFrom)) return 'Effective date is invalid'
  if (effectiveFrom < today) return 'Effective date cannot be in the past'
  return null
}

export function filterAssignmentUsers(
  users: AssignableUser[],
  currentByUser: Record<string, CurrentShiftAssignment>,
  queryText: string,
  upcomingByUser: Record<string, CurrentShiftAssignment> = {}
): AssignableUser[] {
  const query = queryText.trim().toLowerCase()
  if (!query) return users
  return users.filter((user) => {
    const currentShift = currentByUser[user.id]?.shift?.name || ''
    const upcomingShift = upcomingByUser[user.id]?.shift?.name || ''
    return [
      user.name,
      user.email,
      user.employeeCode,
      user.department?.name,
      user.role?.name,
      currentShift,
      upcomingShift,
    ].some((value) => String(value || '').toLowerCase().includes(query))
  })
}

export function validateScheduleRange(fromDate: string, toDate: string, today: string): string | null {
  if (!fromDate) return 'From date is required'
  if (!isValidDateOnly(fromDate)) return 'From date is invalid'
  if (fromDate < today) return 'From date cannot be in the past'
  if (!toDate) return 'To date is required'
  if (!isValidDateOnly(toDate)) return 'To date is invalid'
  if (toDate < fromDate) return 'To date cannot be before From date'
  return null
}

export function formatScheduleRange(fromDate: string, toDate: string): string {
  const from = formatShiftDateTime(fromDate, null)
  const to = formatShiftDateTime(toDate, null)
  return from === to ? from : `${from} - ${to}`
}

export function scheduleStatusVariant(status: ShiftScheduleStatus): 'info' | 'success' | 'default' | 'danger' {
  if (status === 'Upcoming') return 'info'
  if (status === 'Active') return 'success'
  if (status === 'Cancelled') return 'danger'
  return 'default'
}

export function filterScheduleRecords<T extends { status: string; searchText?: string }>(
  records: T[],
  status: string,
  search: string
): T[] {
  const query = search.trim().toLowerCase()
  return records.filter((record) => {
    if (status && record.status !== status) return false
    if (!query) return true
    return String(record.searchText || '').toLowerCase().includes(query)
  })
}
