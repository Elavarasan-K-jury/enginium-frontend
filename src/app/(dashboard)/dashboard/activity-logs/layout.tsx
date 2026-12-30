'use client'

import { CapabilityGuard } from '@/components/CapabilityGuard'
import { useCapabilityStore } from '@/store/capabilityStore'

export default function ActivityLogsLayout({ children }: { children: React.ReactNode }) {
  const enabled = useCapabilityStore((s) => s.adminActivityLogs)
  return <CapabilityGuard enabled={enabled}>{children}</CapabilityGuard>
}
