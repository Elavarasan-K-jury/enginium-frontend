'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useCapabilityStore } from '@/store/capabilityStore'

export default function DesignDevelopmentLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const designDevelopment = useCapabilityStore((s) => s.designDevelopment)

  useEffect(() => {
    if (!designDevelopment) router.replace('/dashboard')
  }, [designDevelopment, router])

  if (!designDevelopment) return null
  return children
}
