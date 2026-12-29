import { describe, expect, it } from 'vitest'
import type { AssignableUser, CurrentShiftAssignment } from '@/types'
import {
  filterAssignmentUsers,
  formatScheduleRange,
  formatShiftDateTime,
  formatWeeklyOffDays,
  formatWorkingHours,
  isValidDateOnly,
  scheduleStatusVariant,
  todayDateOnly,
  toggleWeeklyOffDay,
  validateEffectiveFrom,
  validateScheduleRange,
  validateShiftWindow,
} from '../shift'

describe('shift window validation', () => {
  it('calculates same-day hours and minutes', () => {
    expect(validateShiftWindow('2026-12-26', '08:00', '2026-12-26', '16:30')).toEqual({
      minutes: 510,
      hours: 8.5,
      error: null,
    })
  })

  it('calculates overnight and cross-year durations', () => {
    expect(validateShiftWindow('2026-12-26', '22:00', '2026-12-27', '06:00')).toEqual({
      minutes: 480,
      hours: 8,
      error: null,
    })
    expect(validateShiftWindow('2026-12-31', '23:00', '2027-01-01', '01:00')).toEqual({
      minutes: 120,
      hours: 2,
      error: null,
    })
  })

  it('allows exactly 24 hours and rejects durations over 24 hours', () => {
    expect(validateShiftWindow('2026-12-26', '08:00', '2026-12-27', '08:00')).toEqual({
      minutes: 1440,
      hours: 24,
      error: null,
    })
    expect(validateShiftWindow('2026-12-26', '08:00', '2026-12-27', '08:01').error).toBe('Shift duration cannot exceed 24 hours')
  })

  it('rejects equal or reversed start and end windows', () => {
    expect(validateShiftWindow('2026-12-26', '08:00', '2026-12-26', '08:00').error).toBe('End date and time must be after start date and time')
    expect(validateShiftWindow('2026-12-27', '08:00', '2026-12-26', '16:00').error).toBe('End date and time must be after start date and time')
  })

  it('stays quiet until all four fields are provided', () => {
    expect(validateShiftWindow('', '', '', '')).toEqual({ minutes: null, hours: null, error: null })
    expect(validateShiftWindow('2026-12-26', '08:00', '', '')).toEqual({ minutes: null, hours: null, error: null })
  })

  it('rejects invalid calendar dates and malformed times', () => {
    expect(validateShiftWindow('2026-02-30', '08:00', '2026-03-01', '08:00').error).toBe('Start date is invalid')
    expect(validateShiftWindow('2026-12-26', '24:00', '2026-12-27', '08:00').error).toBe('Start time must use HH:mm format')
    expect(validateShiftWindow('2026-12-26', '08:00', '26-12-2026', '16:00').error).toBe('End date is invalid')
    expect(validateShiftWindow('2026-12-26', '08:00', '2026-12-26', '8:00').error).toBe('End time must use HH:mm format')
  })

  it('validates real calendar dates including leap days', () => {
    expect(isValidDateOnly('2026-12-26')).toBe(true)
    expect(isValidDateOnly('2028-02-29')).toBe(true)
    expect(isValidDateOnly('2026-02-29')).toBe(false)
  })
})

describe('shift form formatting helpers', () => {
  it('toggles weekly off days while keeping them sorted and unique', () => {
    expect(toggleWeeklyOffDay([], 6)).toEqual([6])
    expect(toggleWeeklyOffDay([6], 0)).toEqual([0, 6])
    expect(toggleWeeklyOffDay([0, 6], 6)).toEqual([0])
  })

  it('formats working hours and weekly off labels', () => {
    expect(formatWorkingHours(8.5)).toBe('8.5 hrs')
    expect(formatWorkingHours(1)).toBe('1 hr')
    expect(formatWorkingHours(null)).toBe('-')
    expect(formatWeeklyOffDays([])).toBe('None')
    expect(formatWeeklyOffDays([6, 0, 6])).toBe('Sun, Sat')
  })

  it('formats date and time without timezone shifts', () => {
    expect(formatShiftDateTime('2026-12-26', '08:00')).toBe('26 Dec 2026, 08:00')
    expect(formatShiftDateTime('2026-12-26', null)).toBe('26 Dec 2026')
    expect(formatShiftDateTime(null, null)).toBe('-')
  })
})

describe('shift assignment helpers', () => {
  const users: AssignableUser[] = [
    {
      id: 'u1',
      name: 'Alice Sharma',
      email: 'alice@example.com',
      employeeCode: 'EMP-001',
      isActive: true,
      role: { id: 'r1', name: 'Operator', slug: 'operator' },
      department: { id: 'd1', name: 'Production', slug: 'production' },
    },
    {
      id: 'u2',
      name: 'Bob Verma',
      email: 'bob@example.com',
      employeeCode: 'EMP-002',
      isActive: true,
      role: { id: 'r2', name: 'Supervisor', slug: 'supervisor' },
      department: { id: 'd2', name: 'Quality', slug: 'quality' },
    },
  ]
  const assignments: Record<string, CurrentShiftAssignment> = {
    u1: {
      id: 'a1',
      userId: 'u1',
      shiftId: 's1',
      effectiveFrom: '2026-12-26',
      createdAt: '2026-12-26T00:00:00.000Z',
      shift: {
        id: 's1',
        name: 'Night Shift',
        startDate: '2026-12-26',
        startTime: '22:00',
        endDate: '2026-12-27',
        endTime: '06:00',
        isActive: true,
      },
    },
  }

  it('builds a local date-only value and validates effective dates', () => {
    expect(todayDateOnly(new Date(2026, 11, 26, 23, 59))).toBe('2026-12-26')
    expect(validateEffectiveFrom('2026-12-26', '2026-12-26')).toBeNull()
    expect(validateEffectiveFrom('2026-12-27', '2026-12-26')).toBeNull()
    expect(validateEffectiveFrom('', '2026-12-26')).toBe('Effective date is required')
    expect(validateEffectiveFrom('2026-02-30', '2026-12-26')).toBe('Effective date is invalid')
    expect(validateEffectiveFrom('2026-12-25', '2026-12-26')).toBe('Effective date cannot be in the past')
  })

  it('filters users by profile fields, current shift and upcoming shift names', () => {
    const upcoming: Record<string, CurrentShiftAssignment> = {
      u2: {
        id: 'a2',
        userId: 'u2',
        shiftId: 's2',
        effectiveFrom: '2026-12-29',
        createdAt: '2026-12-28T00:00:00.000Z',
        shift: {
          id: 's2',
          name: 'Morning Shift',
          startDate: '2026-12-29',
          startTime: '08:00',
          endDate: '2026-12-29',
          endTime: '16:00',
          isActive: true,
        },
      },
    }
    expect(filterAssignmentUsers(users, assignments, '')).toEqual(users)
    expect(filterAssignmentUsers(users, assignments, 'alice').map((u) => u.id)).toEqual(['u1'])
    expect(filterAssignmentUsers(users, assignments, 'emp-002').map((u) => u.id)).toEqual(['u2'])
    expect(filterAssignmentUsers(users, assignments, 'quality').map((u) => u.id)).toEqual(['u2'])
    expect(filterAssignmentUsers(users, assignments, 'night shift').map((u) => u.id)).toEqual(['u1'])
    expect(filterAssignmentUsers(users, assignments, 'morning shift', upcoming).map((u) => u.id)).toEqual(['u2'])
    expect(filterAssignmentUsers(users, assignments, '   ')).toEqual(users)
  })
})

describe('shift schedule range helpers', () => {
  it('validates future inclusive ranges', () => {
    expect(validateScheduleRange('2026-12-28', '2026-12-28', '2026-12-28')).toBeNull()
    expect(validateScheduleRange('2026-12-28', '2026-12-30', '2026-12-28')).toBeNull()
    expect(validateScheduleRange('', '2026-12-28', '2026-12-28')).toBe('From date is required')
    expect(validateScheduleRange('2026-12-27', '2026-12-28', '2026-12-28')).toBe('From date cannot be in the past')
    expect(validateScheduleRange('2026-12-29', '2026-12-28', '2026-12-28')).toBe('To date cannot be before From date')
  })

  it('formats ranges and status badge variants', () => {
    expect(formatScheduleRange('2026-12-29', '2026-12-29')).toBe('29 Dec 2026')
    expect(formatScheduleRange('2026-12-29', '2026-12-31')).toBe('29 Dec 2026 - 31 Dec 2026')
    expect(scheduleStatusVariant('Upcoming')).toBe('info')
    expect(scheduleStatusVariant('Active')).toBe('success')
    expect(scheduleStatusVariant('Cancelled')).toBe('danger')
    expect(scheduleStatusVariant('Completed')).toBe('default')
  })
})
