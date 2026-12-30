import { create } from 'zustand'
import { getCapabilities } from '@/lib/api'

interface CapabilityState {
  /** true = multi-plant module enabled; false = single-facility mode. */
  multiLevelOrg: boolean
  /** true = Design & Development module visible; false = hidden. */
  designDevelopment: boolean
  /** true = Engineering Drawings library visible; false = hidden. */
  engineeringDrawings: boolean
  productionDepartmentProcessSteps: boolean
  productionManpowerEfficiency: boolean
  qualityInspectionMovement: boolean
  adminTatAlerts: boolean
  adminActivityLogs: boolean
  settingsTatReminders: boolean
  loaded: boolean
  load: () => Promise<void>
}

let loadPromise: Promise<void> | null = null

const CAPABILITY_TIMEOUT_MS = 5000

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Capability request timed out')), ms)
    promise.then(
      (value) => { clearTimeout(timer); resolve(value) },
      (error) => { clearTimeout(timer); reject(error) },
    )
  })
}

export const useCapabilityStore = create<CapabilityState>((set, get) => ({
  // Fail open to the existing behaviour if the endpoint is unavailable.
  multiLevelOrg: true,
  designDevelopment: true,
  engineeringDrawings: true,
  productionDepartmentProcessSteps: true,
  productionManpowerEfficiency: true,
  qualityInspectionMovement: true,
  adminTatAlerts: true,
  adminActivityLogs: true,
  settingsTatReminders: true,
  loaded: false,
  load: () => {
    if (get().loaded) return Promise.resolve()
    if (loadPromise) return loadPromise

    loadPromise = withTimeout(getCapabilities(), CAPABILITY_TIMEOUT_MS)
      .then((caps) => {
        set({
          multiLevelOrg: caps.multiLevelOrg !== false,
          designDevelopment: caps.designDevelopment !== false,
          engineeringDrawings: caps.engineeringDrawings !== false,
          productionDepartmentProcessSteps: caps.productionDepartmentProcessSteps !== false,
          productionManpowerEfficiency: caps.productionManpowerEfficiency !== false,
          qualityInspectionMovement: caps.qualityInspectionMovement !== false,
          adminTatAlerts: caps.adminTatAlerts !== false,
          adminActivityLogs: caps.adminActivityLogs !== false,
          settingsTatReminders: caps.settingsTatReminders !== false,
          loaded: true,
        })
      })
      .catch(() => {
        set({
          multiLevelOrg: true,
          designDevelopment: true,
          engineeringDrawings: true,
          productionDepartmentProcessSteps: true,
          productionManpowerEfficiency: true,
          qualityInspectionMovement: true,
          adminTatAlerts: true,
          adminActivityLogs: true,
          settingsTatReminders: true,
          loaded: true,
        })
      })
      .finally(() => {
        loadPromise = null
      })

    return loadPromise
  },
}))
