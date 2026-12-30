'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

export function CapabilityGuard({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  const router = useRouter()

  useEffect(() => {
    if (!enabled) router.replace('/dashboard')
  }, [enabled, router])

  if (!enabled) return null
  return <>{children}</>
}
