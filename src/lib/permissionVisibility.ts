export interface PermissionVisibilityFlags {
  designDevelopment: boolean
  engineeringDrawings: boolean
  productionDepartmentProcessSteps: boolean
  productionManpowerEfficiency: boolean
  qualityInspectionMovement: boolean
  adminTatAlerts: boolean
  adminActivityLogs: boolean
  settingsTatReminders: boolean
}

const TAT_ALERT_PERMISSIONS = new Set([
  'TAT_REMINDER_VIEW_ALL',
  'TAT_REMINDER_ACKNOWLEDGE',
  'TAT_REMINDER_DISMISS',
  'TAT_REMINDER_EXPORT',
])

const TAT_REMINDER_PERMISSIONS = new Set([
  'TAT_REMINDER_CREATE',
  'TAT_REMINDER_EDIT',
  'TAT_REMINDER_DELETE',
])

export function isHiddenPermissionSlug(slug: string | null | undefined, flags: PermissionVisibilityFlags): boolean {
  if (!slug) return false
  if (!flags.designDevelopment && (slug === 'SECTION_DESIGN' || slug.startsWith('DESIGN_'))) return true
  if (!flags.engineeringDrawings && (slug === 'ENGINEERING_DRAWING' || slug.startsWith('ENGINEERING_DRAWING_'))) return true
  if (!flags.productionDepartmentProcessSteps && slug.startsWith('PRODUCTION_DEPARTMENT_PROCESS_STEPS_')) return true
  if (!flags.productionManpowerEfficiency && slug.startsWith('PRODUCTION_MANPOWER_EFFICIENCY_')) return true
  if (!flags.qualityInspectionMovement && slug.startsWith('QUALITY_INSPECTION_MOVEMENT_')) return true
  if (slug.startsWith('TAT_REMINDER_')) {
    if (!flags.adminTatAlerts && !flags.settingsTatReminders) return true
    if (!flags.adminTatAlerts && TAT_ALERT_PERMISSIONS.has(slug)) return true
    if (!flags.settingsTatReminders && TAT_REMINDER_PERMISSIONS.has(slug)) return true
  }
  return false
}

const HIDDEN_NAME_CONFIG_KEYS: Record<string, keyof PermissionVisibilityFlags> = {
  department_process_steps: 'productionDepartmentProcessSteps',
  manpower_efficiency: 'productionManpowerEfficiency',
  inspection_movement: 'qualityInspectionMovement',
  tat_alerts: 'adminTatAlerts',
  activity_logs: 'adminActivityLogs',
  tat_reminders: 'settingsTatReminders',
}

export function isHiddenNameConfigurationKey(key: string, flags: PermissionVisibilityFlags): boolean {
  const flag = HIDDEN_NAME_CONFIG_KEYS[key]
  return Boolean(flag && flags[flag] === false)
}
