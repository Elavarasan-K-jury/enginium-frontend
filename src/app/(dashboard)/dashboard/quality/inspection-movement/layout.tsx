'use client'

import { CapabilityGuard } from '@/components/CapabilityGuard'
import { useCapabilityStore } from '@/store/capabilityStore'

export default function InspectionMovementLayout({ children }: { children: React.ReactNode }) {
  const enabled = useCapabilityStore((s) => s.qualityInspectionMovement)
  return <CapabilityGuard enabled={enabled}>{children}</CapabilityGuard>
}
