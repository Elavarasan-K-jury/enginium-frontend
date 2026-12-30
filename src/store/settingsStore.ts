import { create } from 'zustand'
import type { SupplierScope, CustomerSegment, NameConfiguration, DocumentSeries, MachineType, Unit, SkillMatrixField } from '@/types'
import * as api from '@/lib/api'
import { useCapabilityStore } from '@/store/capabilityStore'
import { isHiddenNameConfigurationKey } from '@/lib/permissionVisibility'

interface SettingsStore {
  supplierScopes: SupplierScope[]
  customerSegments: CustomerSegment[]
  nameConfigurations: NameConfiguration[]
  documentSeries: DocumentSeries[]
  machineTypes: MachineType[]
  units: Unit[]
  unitsLoaded: boolean
  skillMatrixFields: SkillMatrixField[]
  loading: boolean

  fetchSupplierScopes: (params?: Record<string, string>) => Promise<void>
  addSupplierScope: (data: Partial<SupplierScope>) => Promise<SupplierScope>
  updateSupplierScope: (id: string, data: Partial<SupplierScope>) => Promise<void>
  deleteSupplierScope: (id: string) => Promise<void>

  fetchCustomerSegments: (params?: Record<string, string>) => Promise<void>
  addCustomerSegment: (data: Partial<CustomerSegment>) => Promise<CustomerSegment>
  updateCustomerSegment: (id: string, data: Partial<CustomerSegment>) => Promise<void>
  deleteCustomerSegment: (id: string) => Promise<void>

  fetchMachineTypes: (params?: Record<string, string>) => Promise<void>
  addMachineType: (data: Partial<MachineType>) => Promise<MachineType>
  updateMachineType: (id: string, data: Partial<MachineType>) => Promise<void>
  deleteMachineType: (id: string) => Promise<void>

  fetchUnits: (params?: Record<string, string>) => Promise<void>
  addUnit: (data: Partial<Unit>) => Promise<Unit>
  updateUnit: (id: string, data: Partial<Unit>) => Promise<void>
  deleteUnit: (id: string) => Promise<void>

  fetchSkillMatrixFields: (params?: Record<string, string>) => Promise<void>
  addSkillMatrixField: (data: Partial<SkillMatrixField>) => Promise<SkillMatrixField>
  updateSkillMatrixField: (id: string, data: Partial<SkillMatrixField>) => Promise<void>
  deleteSkillMatrixField: (id: string) => Promise<void>

  fetchNameConfigurations: () => Promise<void>
  updateNameConfigurations: (configurations: { key: string; displayName: string }[]) => Promise<void>
  resetNameConfigurations: () => Promise<void>

  fetchDocumentSeries: () => Promise<void>
  updateDocumentSeries: (moduleKey: string, data: Partial<DocumentSeries>) => Promise<void>
  resetDocumentSeries: (moduleKey: string) => Promise<void>
}

export const useSettingsStore = create<SettingsStore>((set) => ({
  supplierScopes: [],
  customerSegments: [],
  nameConfigurations: [],
  documentSeries: [],
  machineTypes: [],
  units: [],
  unitsLoaded: false,
  skillMatrixFields: [],
  loading: false,

  fetchSupplierScopes: async (params) => {
    const res = await api.getSupplierScopes({ limit: '200', ...params })
    set({ supplierScopes: res.data as SupplierScope[] })
  },
  addSupplierScope: async (data) => {
    const record = await api.createSupplierScope(data)
    set((s) => ({ supplierScopes: [record, ...s.supplierScopes] }))
    return record
  },
  updateSupplierScope: async (id, data) => {
    const record = await api.updateSupplierScope(id, data)
    set((s) => ({ supplierScopes: s.supplierScopes.map((x) => (x.id === id ? record : x)) }))
  },
  deleteSupplierScope: async (id) => {
    await api.deleteSupplierScope(id)
    set((s) => ({ supplierScopes: s.supplierScopes.filter((x) => x.id !== id) }))
  },

  fetchCustomerSegments: async (params) => {
    const res = await api.getCustomerSegments({ limit: '200', ...params })
    set({ customerSegments: res.data as CustomerSegment[] })
  },
  addCustomerSegment: async (data) => {
    const record = await api.createCustomerSegment(data)
    set((s) => ({ customerSegments: [record, ...s.customerSegments] }))
    return record
  },
  updateCustomerSegment: async (id, data) => {
    const record = await api.updateCustomerSegment(id, data)
    set((s) => ({ customerSegments: s.customerSegments.map((x) => (x.id === id ? record : x)) }))
  },
  deleteCustomerSegment: async (id) => {
    await api.deleteCustomerSegment(id)
    set((s) => ({ customerSegments: s.customerSegments.filter((x) => x.id !== id) }))
  },

  fetchMachineTypes: async (params) => {
    const res = await api.getMachineTypes({ limit: '200', ...params })
    set({ machineTypes: res.data as MachineType[] })
  },
  addMachineType: async (data) => {
    const record = await api.createMachineType(data)
    set((s) => ({ machineTypes: [record, ...s.machineTypes] }))
    return record
  },
  updateMachineType: async (id, data) => {
    const record = await api.updateMachineType(id, data)
    set((s) => ({ machineTypes: s.machineTypes.map((x) => (x.id === id ? record : x)) }))
  },
  deleteMachineType: async (id) => {
    await api.deleteMachineType(id)
    set((s) => ({ machineTypes: s.machineTypes.filter((x) => x.id !== id) }))
  },

  fetchUnits: async (params) => {
    const res = await api.getUnits({ limit: '200', ...params })
    set({ units: res.data as Unit[], unitsLoaded: true })
  },
  addUnit: async (data) => {
    const record = await api.createUnit(data)
    set((s) => ({ units: [...s.units, record], unitsLoaded: true }))
    return record
  },
  updateUnit: async (id, data) => {
    const record = await api.updateUnit(id, data)
    set((s) => ({ units: s.units.map((x) => (x.id === id ? record : x)) }))
  },
  deleteUnit: async (id) => {
    await api.deleteUnit(id)
    set((s) => ({ units: s.units.filter((x) => x.id !== id) }))
  },

  fetchNameConfigurations: async () => {
    const res = await api.getNameConfigurations()
    const flags = useCapabilityStore.getState()
    set({ nameConfigurations: (res.data as NameConfiguration[]).filter((item) => !isHiddenNameConfigurationKey(item.key, flags)) })
  },
  updateNameConfigurations: async (configurations) => {
    const records = await api.updateNameConfigurations(configurations)
    const flags = useCapabilityStore.getState()
    set({ nameConfigurations: records.filter((item) => !isHiddenNameConfigurationKey(item.key, flags)) })
  },
  resetNameConfigurations: async () => {
    const records = await api.resetNameConfigurations()
    const flags = useCapabilityStore.getState()
    set({ nameConfigurations: records.filter((item) => !isHiddenNameConfigurationKey(item.key, flags)) })
  },

  fetchDocumentSeries: async () => {
    const res = await api.getDocumentSeries()
    set({ documentSeries: res.data as DocumentSeries[] })
  },
  updateDocumentSeries: async (moduleKey, data) => {
    const record = await api.updateDocumentSeries(moduleKey, data)
    set((s) => ({ documentSeries: s.documentSeries.map((x) => (x.moduleKey === moduleKey ? record : x)) }))
  },
  resetDocumentSeries: async (moduleKey) => {
    const record = await api.resetDocumentSeries(moduleKey)
    set((s) => ({ documentSeries: s.documentSeries.map((x) => (x.moduleKey === moduleKey ? record : x)) }))
  },

  fetchSkillMatrixFields: async (params) => {
    set({ skillMatrixFields: (await api.withPickerFallback(api.getSkillMatrixFields({ limit: '200', ...params }), api.getSkillMatrixFieldOptions)) as SkillMatrixField[] })
  },
  addSkillMatrixField: async (data) => {
    const record = await api.createSkillMatrixField(data)
    set((s) => ({ skillMatrixFields: [record, ...s.skillMatrixFields] }))
    return record
  },
  updateSkillMatrixField: async (id, data) => {
    const record = await api.updateSkillMatrixField(id, data)
    set((s) => ({ skillMatrixFields: s.skillMatrixFields.map((x) => (x.id === id ? record : x)) }))
  },
  deleteSkillMatrixField: async (id) => {
    await api.deleteSkillMatrixField(id)
    set((s) => ({ skillMatrixFields: s.skillMatrixFields.filter((x) => x.id !== id) }))
  },
}))