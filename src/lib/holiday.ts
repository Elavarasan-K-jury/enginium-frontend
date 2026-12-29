import * as XLSX from 'xlsx'
import { formatShiftDateTime, isValidDateOnly, todayDateOnly } from '@/lib/shift'
import type { HolidayYearMetadata } from '@/types'

export const HOLIDAY_NAME_MAX = 150
export const MAX_BULK_HOLIDAYS = 2000
export const HOLIDAY_SAMPLE_HEADERS = ['Holiday Name', 'Date'] as const

export interface HolidayYearRule {
  year: number
  editable: boolean
  reason: string | null
}

export interface HolidayUploadRow {
  row: number
  name: string
  date: string | null
  year: number | null
  errors: string[]
  status: 'valid' | 'invalid'
}

export interface HolidaySheetParseResult {
  rows: HolidayUploadRow[]
  totalRows: number
  validCount: number
  invalidCount: number
  years: number[]
  year: number | null
  mixedYears: boolean
  error: string | null
}

const NAME_HEADERS = new Set(['holidayname', 'name', 'holiday', 'occasion'])
const DATE_HEADERS = new Set(['date', 'holidaydate', 'day'])

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function buildDateOnly(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return null
  const value = `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`
  return isValidDateOnly(value) ? value : null
}

export function normalizeHolidayName(value: unknown): string {
  return String(value ?? '').trim().replace(/\s+/g, ' ')
}

export function getHolidayYearRule(year: number, today = todayDateOnly()): HolidayYearRule {
  if (!Number.isInteger(year) || year < 1900 || year > 9999) {
    return { year, editable: false, reason: 'Year must be a valid four-digit year' }
  }
  const currentYear = Number(today.slice(0, 4))
  if (year < currentYear) {
    return { year, editable: false, reason: 'Past year holidays are view-only' }
  }
  if (year === currentYear) {
    return { year, editable: true, reason: null }
  }
  if (year === currentYear + 1) {
    const windowStart = `${currentYear}-12-25`
    const windowEnd = `${currentYear}-12-31`
    if (today >= windowStart && today <= windowEnd) {
      return { year, editable: true, reason: null }
    }
    return {
      year,
      editable: false,
      reason: `${year} holidays can only be added between December 25 and December 31, ${currentYear}`,
    }
  }
  return {
    year,
    editable: false,
    reason: `${year} holidays cannot be managed yet. Only ${currentYear} and ${currentYear + 1} holidays are eligible.`,
  }
}

export function getHolidayYearMetadataRule(year: number, metadata: HolidayYearMetadata | null): HolidayYearRule {
  return getHolidayYearRule(year, metadata?.today || todayDateOnly())
}

export function holidayYearFromDate(date: string | null | undefined): number | null {
  return date && isValidDateOnly(date) ? Number(date.slice(0, 4)) : null
}

export function formatHolidayDate(date: string | null | undefined): string {
  return formatShiftDateTime(date, null)
}

function excelSerialToDateOnly(serial: number): string | null {
  if (!Number.isFinite(serial) || serial <= 0 || serial > 2958465) return null
  const days = Math.floor(serial)
  const base = days < 60 ? Date.UTC(1899, 11, 31) : Date.UTC(1899, 11, 30)
  const parsed = new Date(base + days * 86400000)
  return buildDateOnly(parsed.getUTCFullYear(), parsed.getUTCMonth() + 1, parsed.getUTCDate())
}

export function parseHolidayDate(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null
    return buildDateOnly(value.getFullYear(), value.getMonth() + 1, value.getDate())
  }
  if (typeof value === 'number') {
    return excelSerialToDateOnly(value)
  }
  const text = String(value).trim()
  if (!text) return null
  let match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/.exec(text)
  if (match) return buildDateOnly(Number(match[1]), Number(match[2]), Number(match[3]))
  match = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(text)
  if (match) return buildDateOnly(Number(match[3]), Number(match[2]), Number(match[1]))
  match = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text)
  if (match) return buildDateOnly(Number(match[3]), Number(match[2]), Number(match[1]))
  return null
}

function headerKey(value: unknown): string {
  return String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '')
}

function isEmptyCell(value: unknown): boolean {
  return value === null || value === undefined || String(value).trim() === ''
}

export function parseHolidaySheetRows(matrix: unknown[][]): HolidaySheetParseResult {
  const empty: HolidaySheetParseResult = {
    rows: [],
    totalRows: 0,
    validCount: 0,
    invalidCount: 0,
    years: [],
    year: null,
    mixedYears: false,
    error: null,
  }
  if (!Array.isArray(matrix) || matrix.length === 0) {
    return { ...empty, error: 'The uploaded file is empty' }
  }

  let headerIndex = -1
  let nameIndex = -1
  let dateIndex = -1
  const scanLimit = Math.min(matrix.length, 10)
  for (let i = 0; i < scanLimit; i++) {
    const row = matrix[i] || []
    const nextName = row.findIndex((cell) => NAME_HEADERS.has(headerKey(cell)))
    const nextDate = row.findIndex((cell) => DATE_HEADERS.has(headerKey(cell)))
    if (nextName >= 0 || nextDate >= 0) {
      headerIndex = i
      nameIndex = nextName
      dateIndex = nextDate
      break
    }
  }
  if (headerIndex < 0) {
    return { ...empty, error: 'No recognized header row found. Use columns "Holiday Name" and "Date".' }
  }
  if (nameIndex < 0 || dateIndex < 0) {
    return { ...empty, error: 'Both "Holiday Name" and "Date" columns are required.' }
  }

  const dataRows: Array<{ sheetRow: number; raw: unknown[] }> = []
  for (let i = headerIndex + 1; i < matrix.length; i++) {
    const raw = matrix[i] || []
    if (raw.every(isEmptyCell)) continue
    dataRows.push({ sheetRow: i + 1, raw })
  }
  if (dataRows.length === 0) {
    return { ...empty, error: 'No holiday rows found in the file' }
  }
  if (dataRows.length > MAX_BULK_HOLIDAYS) {
    return { ...empty, totalRows: dataRows.length, error: `No more than ${MAX_BULK_HOLIDAYS} holidays can be uploaded at once` }
  }

  const rows: HolidayUploadRow[] = dataRows.map(({ sheetRow, raw }) => {
    const name = normalizeHolidayName(raw[nameIndex])
    const date = parseHolidayDate(raw[dateIndex])
    const errors: string[] = []
    if (!name) errors.push('Holiday name is required')
    else if (name.length > HOLIDAY_NAME_MAX) errors.push(`Holiday name must be ${HOLIDAY_NAME_MAX} characters or fewer`)
    if (!date) errors.push('Date is invalid')
    return {
      row: sheetRow,
      name,
      date,
      year: holidayYearFromDate(date),
      errors,
      status: errors.length === 0 ? 'valid' : 'invalid',
    }
  })

  const years = [...new Set(rows.map((row) => row.year).filter((year): year is number => year !== null))]
    .sort((a, b) => a - b)
  const validCount = rows.filter((row) => row.status === 'valid').length
  return {
    rows,
    totalRows: rows.length,
    validCount,
    invalidCount: rows.length - validCount,
    years,
    year: years.length === 1 ? years[0] : null,
    mixedYears: years.length > 1,
    error: null,
  }
}

export function parseHolidayWorkbook(data: ArrayBuffer | Uint8Array | string): HolidaySheetParseResult {
  try {
    const workbook = typeof data === 'string'
      ? XLSX.read(data, { type: 'string' })
      : XLSX.read(data, { type: 'array' })
    const sheetName = workbook.SheetNames?.[0]
    if (!sheetName) return parseHolidaySheetRows([])
    const sheet = workbook.Sheets[sheetName]
    const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, blankrows: false, defval: '' }) as unknown[][]
    return parseHolidaySheetRows(matrix)
  } catch {
    return {
      rows: [],
      totalRows: 0,
      validCount: 0,
      invalidCount: 0,
      years: [],
      year: null,
      mixedYears: false,
      error: 'Could not read the file. Upload a valid .xlsx, .xls or .csv file.',
    }
  }
}

export function pickDefaultHolidayYear(metadata: HolidayYearMetadata | null): number | null {
  if (!metadata || metadata.years.length === 0) return null
  if (metadata.years.includes(metadata.nextYear)) return metadata.nextYear
  if (metadata.years.includes(metadata.currentYear)) return metadata.currentYear
  return metadata.years[metadata.years.length - 1]
}

export function holidaySampleCsv(year: number): string {
  return [
    HOLIDAY_SAMPLE_HEADERS.join(','),
    `New Year's Day,${year}-01-01`,
    `Republic Day,${year}-01-26`,
    `Independence Day,${year}-08-15`,
    `Gandhi Jayanti,${year}-10-02`,
  ].join('\n')
}


const CALENDAR_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

export interface HolidayCalendarCell {
  date: string | null
  day: number | null
  isWeekend: boolean
  isToday: boolean
  holidayNames: string[]
}

export interface HolidayCalendarMonth {
  month: number
  name: string
  holidayCount: number
  weeks: HolidayCalendarCell[][]
}

function blankCalendarCell(): HolidayCalendarCell {
  return { date: null, day: null, isWeekend: false, isToday: false, holidayNames: [] }
}

export function groupHolidaysByDate(
  holidays: Array<{ date: string; name: string }>
): Record<string, string[]> {
  const grouped: Record<string, string[]> = {}
  for (const holiday of holidays) {
    if (!isValidDateOnly(holiday.date)) continue
    if (!grouped[holiday.date]) grouped[holiday.date] = []
    grouped[holiday.date].push(holiday.name)
  }
  return grouped
}

export function buildHolidayCalendar(
  year: number,
  holidaysByDate: Record<string, string[]>,
  today = todayDateOnly()
): HolidayCalendarMonth[] {
  return CALENDAR_MONTHS.map((name, monthIndex) => {
    const firstWeekday = new Date(year, monthIndex, 1).getDay()
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate()
    const cells: HolidayCalendarCell[] = []
    for (let i = 0; i < firstWeekday; i++) cells.push(blankCalendarCell())

    let holidayCount = 0
    for (let day = 1; day <= daysInMonth; day++) {
      const date = `${String(year).padStart(4, '0')}-${pad2(monthIndex + 1)}-${pad2(day)}`
      const weekday = (firstWeekday + day - 1) % 7
      const holidayNames = holidaysByDate[date] || []
      holidayCount += holidayNames.length
      cells.push({
        date,
        day,
        isWeekend: weekday === 0 || weekday === 6,
        isToday: date === today,
        holidayNames,
      })
    }
    while (cells.length % 7 !== 0) cells.push(blankCalendarCell())

    const weeks: HolidayCalendarCell[][] = []
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
    return {
      month: monthIndex + 1,
      name,
      holidayCount,
      weeks,
    }
  })
}
