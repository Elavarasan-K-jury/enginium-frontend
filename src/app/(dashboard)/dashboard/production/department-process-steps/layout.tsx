'use client'

import { CapabilityGuard } from '@/components/CapabilityGuard'
import { useCapabilityStore } from '@/store/capabilityStore'

export default function DepartmentProcessStepsLayout({ children }: { children: React.ReactNode }) {
  const enabled = useCapabilityStore((s) => s.productionDepartmentProcessSteps)
  return <CapabilityGuard enabled={enabled}>{children}</CapabilityGuard>
}
