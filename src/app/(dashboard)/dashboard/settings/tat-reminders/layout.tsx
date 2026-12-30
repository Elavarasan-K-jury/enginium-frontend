'use client'

import { CapabilityGuard } from '@/components/CapabilityGuard'
import { useCapabilityStore } from '@/store/capabilityStore'

export default function TatRemindersLayout({ children }: { children: React.ReactNode }) {
  const enabled = useCapabilityStore((s) => s.settingsTatReminders)
  return <CapabilityGuard enabled={enabled}>{children}</CapabilityGuard>
}
