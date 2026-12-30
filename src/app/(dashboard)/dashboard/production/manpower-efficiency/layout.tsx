'use client'

import { CapabilityGuard } from '@/components/CapabilityGuard'
import { useCapabilityStore } from '@/store/capabilityStore'

export default function ManpowerEfficiencyLayout({ children }: { children: React.ReactNode }) {
  const enabled = useCapabilityStore((s) => s.productionManpowerEfficiency)
  return <CapabilityGuard enabled={enabled}>{children}</CapabilityGuard>
}
