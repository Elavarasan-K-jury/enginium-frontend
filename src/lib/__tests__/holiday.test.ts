import { describe, expect, it } from 'vitest'
import {
  buildHolidayCalendar,
  getHolidayYearRule,
  groupHolidaysByDate,
  holidaySampleCsv,
  normalizeHolidayName,
  parseHolidayDate,
  parseHolidaySheetRows,
  parseHolidayWorkbook,
  pickDefaultHolidayYear,
} from '../holiday'
import type { HolidayYearMetadata } from '@/types'

describe('holiday year rules', () => {
  it('allows next year only from December 25 through December 31', () => {
    expect(getHolidayYearRule(2027, '2026-12-24')).toMatchObject({ editable: false })
    expect(getHolidayYearRule(2027, '2026-12-25')).toMatchObject({ editable: true })
    expect(getHolidayYearRule(2027, '2026-12-31')).toMatchObject({ editable: true })
    expect(getHolidayYearRule(2028, '2026-12-28')).toMatchObject({ editable: false })
  })

  it('allows the current year, blocks past years, and treats January as a new current year', () => {
    expect(getHolidayYearRule(2026, '2026-12-28')).toMatchObject({ editable: true })
    expect(getHolidayYearRule(2025, '2026-12-28')).toMatchObject({
      editable: false,
      reason: 'Past year holidays are view-only',
    })
    expect(getHolidayYearRule(2027, '2027-01-01')).toMatchObject({ editable: true })
    expect(getHolidayYearRule(2028, '2027-01-01')).toMatchObject({ editable: false })
  })
})

describe('holiday date parsing', () => {
  it('parses supported date string formats', () => {
    expect(parseHolidayDate('2027-01-26')).toBe('2027-01-26')
    expect(parseHolidayDate('2027/01/26')).toBe('2027-01-26')
    expect(parseHolidayDate('26-01-2027')).toBe('2027-01-26')
    expect(parseHolidayDate('26/01/2027')).toBe('2027-01-26')
    expect(parseHolidayDate('26.01.2027')).toBe('2027-01-26')
    expect(parseHolidayDate('31-02-2027')).toBeNull()
    expect(parseHolidayDate('not a date')).toBeNull()
  })

  it('parses Excel serial numbers and Date values', () => {
    const serial = (Date.UTC(2027, 0, 26) - Date.UTC(1899, 11, 30)) / 86400000
    expect(parseHolidayDate(serial)).toBe('2027-01-26')
    expect(parseHolidayDate(new Date(2027, 0, 26))).toBe('2027-01-26')
  })
})

describe('holiday upload parsing', () => {
  it('normalizes names and parses sheet rows into a single year', () => {
    expect(normalizeHolidayName('  New   Year Day  ')).toBe('New Year Day')

    const result = parseHolidaySheetRows([
      ['Holiday Name', 'Date'],
      ['New Year Day', '2027-01-01'],
      ['Republic Day', '26-01-2027'],
    ])

    expect(result.error).toBeNull()
    expect(result).toMatchObject({
      totalRows: 2,
      validCount: 2,
      invalidCount: 0,
      years: [2027],
      year: 2027,
      mixedYears: false,
    })
    expect(result.rows.map((row) => row.date)).toEqual(['2027-01-01', '2027-01-26'])
  })

  it('reports invalid rows and mixed years', () => {
    const invalid = parseHolidaySheetRows([
      ['Holiday Name', 'Date'],
      ['', '2027-01-01'],
      ['Bad Date', '31-02-2027'],
    ])
    expect(invalid.invalidCount).toBe(2)
    expect(invalid.rows[0].errors).toContain('Holiday name is required')
    expect(invalid.rows[1].errors).toContain('Date is invalid')

    const mixed = parseHolidaySheetRows([
      ['Holiday Name', 'Date'],
      ['A', '2027-01-01'],
      ['B', '2028-01-01'],
    ])
    expect(mixed.mixedYears).toBe(true)
    expect(mixed.year).toBeNull()
    expect(mixed.years).toEqual([2027, 2028])
  })

  it('parses CSV workbook input and detects missing headers', () => {
    const parsed = parseHolidayWorkbook('Holiday Name,Date\nNew Year,2027-01-01\nRepublic Day,26-01-2027')
    expect(parsed).toMatchObject({ error: null, validCount: 2, year: 2027 })

    const missing = parseHolidaySheetRows([['Occasion'], ['New Year']])
    expect(missing.error).toBe('Both "Holiday Name" and "Date" columns are required.')
  })

  it('generates sample CSV and selects a default year tab', () => {
    expect(holidaySampleCsv(2027)).toContain('Holiday Name,Date')
    expect(holidaySampleCsv(2027)).toContain('2027-01-01')

    const metadata: HolidayYearMetadata = {
      today: '2026-12-28',
      currentYear: 2026,
      nextYear: 2027,
      nextYearWindowOpen: true,
      nextYearWindowStart: '2026-12-25',
      nextYearWindowEnd: '2026-12-31',
      editableYears: [2026, 2027],
      years: [2026, 2027, 2028],
      yearCounts: { 2026: 2, 2027: 12, 2028: 1 },
    }
    expect(pickDefaultHolidayYear(metadata)).toBe(2027)
    expect(pickDefaultHolidayYear({ ...metadata, years: [2026, 2028] })).toBe(2026)
    expect(pickDefaultHolidayYear({ ...metadata, years: [] })).toBeNull()
  })
})

describe('holiday calendar helpers', () => {
  it('groups multiple holidays on the same date', () => {
    expect(groupHolidaysByDate([
      { name: 'New Year Day', date: '2027-01-01' },
      { name: 'Founders Day', date: '2027-01-01' },
      { name: 'Republic Day', date: '2027-01-26' },
    ])).toEqual({
      '2027-01-01': ['New Year Day', 'Founders Day'],
      '2027-01-26': ['Republic Day'],
    })
  })

  it('builds a leap-year calendar and marks holidays and today', () => {
    const months = buildHolidayCalendar(
      2028,
      {
        '2028-02-14': ['Valentine Day', 'Special Holiday'],
        '2028-02-29': ['Leap Day'],
      },
      '2028-02-29'
    )

    expect(months).toHaveLength(12)
    const february = months[1]
    expect(february.name).toBe('February')
    expect(february.holidayCount).toBe(3)
    expect(february.weeks.every((week) => week.length === 7)).toBe(true)
    const days = february.weeks.flat().filter((cell) => cell.day !== null)
    expect(days).toHaveLength(29)
    expect(february.weeks[0][2].day).toBe(1)
    expect(days.find((cell) => cell.date === '2028-02-29')?.isToday).toBe(true)
    expect(days.find((cell) => cell.date === '2028-02-14')?.holidayNames).toEqual(['Valentine Day', 'Special Holiday'])
  })

  it('builds a non-leap-year calendar with Sunday-first weekday placement', () => {
    const months = buildHolidayCalendar(2027, { '2027-01-01': ['New Year Day'] }, '2026-12-28')

    const january = months[0]
    expect(january.weeks[0][5].day).toBe(1)
    expect(january.weeks[0][5].date).toBe('2027-01-01')
    expect(january.weeks[0][5].holidayNames).toEqual(['New Year Day'])
    expect(january.weeks[0][5].isToday).toBe(false)
    expect(january.weeks[0][5].isWeekend).toBe(false)
    expect(january.weeks[0][0].day).toBeNull()

    const february = months[1]
    const days = february.weeks.flat().filter((cell) => cell.day !== null)
    expect(days).toHaveLength(28)
    expect(days[27].date).toBe('2027-02-28')
  })
})
