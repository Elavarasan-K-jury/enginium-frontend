'use client'

import { CapabilityGuard } from '@/components/CapabilityGuard'
import { useCapabilityStore } from '@/store/capabilityStore'

export default function TatAlertsLayout({ children }: { children: React.ReactNode }) {
  const enabled = useCapabilityStore((s) => s.adminTatAlerts)
  return <CapabilityGuard enabled={enabled}>{children}</CapabilityGuard>
}
