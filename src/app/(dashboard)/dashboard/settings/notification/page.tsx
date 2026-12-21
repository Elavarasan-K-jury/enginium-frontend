'use client'

import { Fragment, useState, useEffect, useMemo } from 'react'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { useAuthStore } from '@/store/authStore'
import {
  getNotificationSmtpConfig, saveNotificationSmtpConfig, testNotificationSmtp,
  getNotificationPreferences, updateNotificationPreference, getNotificationLogs,
  sendTestNotificationEmail, getInAppNotificationSettings, updateInAppNotificationSettings,
  resendNotificationEmail
} from '@/lib/api'
import {
  Mail, Bell, BellOff, CheckCircle2, XCircle, RefreshCw, Send,
  Search, ChevronDown, ChevronRight, Settings, AlertTriangle,
} from 'lucide-react'

interface SmtpConfig {
  id: string
  smtpHost: string
  smtpPort: number
  smtpUser: string
  fromName: string
  fromEmail: string
  useTls: boolean
  isActive: boolean
}

interface NotificationPref {
  id: string
  eventKey: string
  label: string
  category: string
  isEnabled: boolean
  recipients: string[]
  ccRecipients: string[]
  subjectTemplate: string | null
  description: string | null
}

interface LogEntry {
  id: string
  eventKey: string
  source: string
  subject: string
  body: string | null
  link: string | null
  data: Record<string, unknown>
  recipients: string[]
  ccRecipients: string[]
  status: 'pending' | 'sent' | 'failed'
  error: string | null
  messageId: string | null
  resentFromId: string | null
  sentAt: string | null
  createdAt: string
}

const LOG_PAGE_SIZE = 50
const DIRECT_LOG_EVENT_KEYS = ['tat_reminder', 'test_email', 'direct_email']

export default function NotificationSettingsPage() {
  const can = useAuthStore((s) => s.can)
  const canManage = can('SETTINGS_NOTIFICATION_MANAGE')
  const [activeTab, setActiveTab] = useState<'preferences' | 'smtp' | 'logs'>('preferences')
  const [smtp, setSmtp] = useState<SmtpConfig | null>(null)
  const [smtpForm, setSmtpForm] = useState({ smtpHost: '', smtpPort: '587', smtpUser: '', smtpPass: '', fromName: 'ERP', fromEmail: '', useTls: true })
  const [prefs, setPrefs] = useState<NotificationPref[]>([])
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [inAppEnabled, setInAppEnabled] = useState<boolean | null>(null)
  const [savingInApp, setSavingInApp] = useState(false)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testEmail, setTestEmail] = useState('')
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set())
  const [search, setSearch] = useState('')
  const [editingRecipients, setEditingRecipients] = useState<string | null>(null)
  const [recipientValue, setRecipientValue] = useState('')
  const [logFilter, setLogFilter] = useState('')
  const [logStatus, setLogStatus] = useState('')
  const [logEventKey, setLogEventKey] = useState('')
  const [logSource, setLogSource] = useState('')
  const [logPage, setLogPage] = useState(1)
  const [logTotal, setLogTotal] = useState(0)
  const [logLoading, setLogLoading] = useState(false)
  const [resendingId, setResendingId] = useState<string | null>(null)
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null)

  async function loadLogs(overrides: { page?: number; status?: string; eventKey?: string; source?: string } = {}) {
    if (!canManage) return
    setLogLoading(true)
    try {
      const page = overrides.page ?? logPage
      const status = overrides.status ?? logStatus
      const eventKey = overrides.eventKey ?? logEventKey
      const source = overrides.source ?? logSource
      const params: Record<string, string> = {
        limit: String(LOG_PAGE_SIZE),
        page: String(page),
      }
      if (status) params.status = status
      if (eventKey) params.eventKey = eventKey
      if (source) params.source = source
      const logsData = await getNotificationLogs(params)
      setLogs(logsData.data || [])
      setLogTotal(Number(logsData.total) || 0)
    } catch {
      setLogs([])
      setLogTotal(0)
      setToast({ type: 'error', message: 'Failed to load email logs' })
    } finally {
      setLogLoading(false)
    }
  }

  function handleTabChange(tab: typeof activeTab) {
    setActiveTab(tab)
    if (tab === 'logs') loadLogs()
  }

  useEffect(() => { loadData() }, [])

  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(null), 3000)
      return () => clearTimeout(t)
    }
  }, [toast])

  async function loadData() {
    const [smtpResult, prefsResult, inAppResult] = await Promise.allSettled([
      getNotificationSmtpConfig(),
      getNotificationPreferences(),
      getInAppNotificationSettings(),
    ])

    if (smtpResult.status === 'fulfilled' && smtpResult.value) {
      const smtpData = smtpResult.value
      setSmtp(smtpData)
      setSmtpForm({
        smtpHost: smtpData.smtpHost,
        smtpPort: String(smtpData.smtpPort),
        smtpUser: smtpData.smtpUser,
        smtpPass: '',
        fromName: smtpData.fromName,
        fromEmail: smtpData.fromEmail,
        useTls: smtpData.useTls,
      })
    }
    if (prefsResult.status === 'fulfilled') {
      const prefsData = prefsResult.value
      setPrefs(prefsData)
      setExpandedCategories((current) => {
        if (current.size) return current
        return new Set(prefsData.map((pref: NotificationPref) => pref.category))
      })
    }
    if (inAppResult.status === 'fulfilled') setInAppEnabled(inAppResult.value.inAppEnabled)

    if (smtpResult.status === 'rejected' || prefsResult.status === 'rejected') {
      setToast({ type: 'error', message: 'Some notification settings could not be loaded' })
    }
  }

  async function handleToggleInApp(next: boolean) {
    if (!can('SETTINGS_NOTIFICATION_MANAGE')) {
      setToast({ type: 'error', message: 'You do not have permission to change this setting' })
      return
    }
    setSavingInApp(true)
    try {
      const updated = await updateInAppNotificationSettings({ inAppEnabled: next })
      setInAppEnabled(updated.inAppEnabled)
      setToast({ type: 'success', message: `In-app notifications ${next ? 'enabled' : 'disabled'}` })
    } catch (err) {
      const apiMsg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
      setToast({ type: 'error', message: apiMsg || (err instanceof Error ? err.message : 'Failed to update setting') })
    } finally {
      setSavingInApp(false)
    }
  }

  async function handleSaveSmtp() {
    if (!canManage) return
    setSaving(true)
    try {
      await saveNotificationSmtpConfig({ ...smtpForm, smtpPort: parseInt(smtpForm.smtpPort) })
      setToast({ type: 'success', message: 'SMTP configuration saved' })
      await loadData()
    } catch (err) {
      const apiMsg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
      setToast({ type: 'error', message: apiMsg || 'Failed to save SMTP config' })
    } finally {
      setSaving(false)
    }
  }

  async function handleTestSmtp() {
    if (!canManage) return
    setTesting(true)
    try {
      await testNotificationSmtp({
        smtpHost: smtpForm.smtpHost,
        smtpPort: parseInt(smtpForm.smtpPort),
        smtpUser: smtpForm.smtpUser,
        smtpPass: smtpForm.smtpPass,
        useTls: smtpForm.useTls,
      })
      setToast({ type: 'success', message: 'SMTP connection successful' })
    } catch (err) {
      const apiMsg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
      setToast({ type: 'error', message: apiMsg || 'SMTP connection failed' })
    } finally {
      setTesting(false)
    }
  }

  async function handleTogglePref(eventKey: string, enabled: boolean) {
    if (!canManage) return
    try {
      const pref = prefs.find(p => p.eventKey === eventKey)
      if (!pref) return
      await updateNotificationPreference(eventKey, {
        isEnabled: enabled,
        recipients: pref.recipients,
        ccRecipients: pref.ccRecipients,
      })
      setPrefs(prev => prev.map(p => p.eventKey === eventKey ? { ...p, isEnabled: enabled } : p))
      setToast({ type: 'success', message: `${pref.label} ${enabled ? 'enabled' : 'disabled'}` })
    } catch (err) {
      const apiMsg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
      setToast({ type: 'error', message: apiMsg || 'Failed to update preference' })
    }
  }

  async function handleSaveRecipients(eventKey: string) {
    if (!canManage) return
    try {
      const pref = prefs.find(p => p.eventKey === eventKey)
      if (!pref) return
      const recipients = recipientValue.split(',').map(s => s.trim()).filter(Boolean)
      await updateNotificationPreference(eventKey, {
        isEnabled: pref.isEnabled,
        recipients,
        ccRecipients: pref.ccRecipients,
      })
      setPrefs(prev => prev.map(p => p.eventKey === eventKey ? { ...p, recipients } : p))
      setEditingRecipients(null)
      setToast({ type: 'success', message: 'Recipients updated' })
    } catch (err) {
      const apiMsg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
      setToast({ type: 'error', message: apiMsg || 'Failed to update recipients' })
    }
  }

  async function handleToggleAll(category: string, enabled: boolean) {
    if (!canManage) return
    const catPrefs = prefs.filter(p => p.category === category)
    for (const pref of catPrefs) {
      try {
        await updateNotificationPreference(pref.eventKey, {
          isEnabled: enabled,
          recipients: pref.recipients,
          ccRecipients: pref.ccRecipients,
        })
      } catch {}
    }
    setPrefs(prev => prev.map(p => p.category === category ? { ...p, isEnabled: enabled } : p))
    setToast({ type: 'success', message: `${category}: All ${enabled ? 'enabled' : 'disabled'}` })
  }

  async function handleSendTestEmail() {
    if (!canManage || !testEmail) return
    setTesting(true)
    try {
      await sendTestNotificationEmail({ to: testEmail, subject: 'Test Email from ERP', body: 'This is a test email to verify your notification configuration is working correctly.' })
      setToast({ type: 'success', message: 'Test email sent successfully' })
      setTestEmail('')
      if (activeTab === 'logs') await loadLogs()
    } catch (err) {
      const apiMsg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
      setToast({ type: 'error', message: apiMsg || 'Failed to send test email' })
    } finally {
      setTesting(false)
    }
  }

  async function handleResendLog(log: LogEntry) {
    if (!canManage) return
    setResendingId(log.id)
    try {
      await resendNotificationEmail(log.id)
      setToast({ type: 'success', message: `Email resent to ${(log.recipients || []).join(', ')}` })
      await loadLogs()
    } catch (err) {
      const apiMsg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
      setToast({ type: 'error', message: apiMsg || 'Failed to resend email' })
    } finally {
      setResendingId(null)
    }
  }

  function toggleCategory(cat: string) {
    setExpandedCategories(prev => {
      const next = new Set(prev)
      if (next.has(cat)) next.delete(cat)
      else next.add(cat)
      return next
    })
  }

  const filteredPrefs = useMemo(() => {
    if (!search) return prefs
    const q = search.toLowerCase()
    return prefs.filter(p =>
      p.label.toLowerCase().includes(q) ||
      p.description?.toLowerCase().includes(q) ||
      p.eventKey.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q)
    )
  }, [prefs, search])

  const filteredCategories = useMemo(() => {
    return [...new Set(filteredPrefs.map(p => p.category))]
  }, [filteredPrefs])

  const filteredLogs = useMemo(() => {
    if (!logFilter) return logs
    const q = logFilter.toLowerCase()
    return logs.filter(l =>
      l.eventKey.toLowerCase().includes(q) ||
      l.source.toLowerCase().includes(q) ||
      l.subject.toLowerCase().includes(q) ||
      l.status.toLowerCase().includes(q) ||
      (l.recipients || []).some(email => email.toLowerCase().includes(q)) ||
      (l.error || '').toLowerCase().includes(q)
    )
  }, [logs, logFilter])

  const logEventOptions = useMemo(() => {
    const options = new Map<string, string>()
    prefs.forEach(pref => options.set(pref.eventKey, pref.label))
    DIRECT_LOG_EVENT_KEYS.forEach(key => {
      if (!options.has(key)) {
        options.set(key, key === 'tat_reminder' ? 'TAT Reminder Email' : key === 'test_email' ? 'Test Email' : 'Direct Email')
      }
    })
    logs.forEach(log => {
      if (!options.has(log.eventKey)) options.set(log.eventKey, log.eventKey)
    })
    return [...options.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [prefs, logs])

  const logPageCount = Math.max(1, Math.ceil(logTotal / LOG_PAGE_SIZE))
  const enabledCount = prefs.filter(p => p.isEnabled).length

  return (
    <div className="flex flex-col h-full p-4 gap-4">
      {toast && (
        <div className={`fixed top-4 right-4 z-50 px-4 py-2 rounded-lg text-xs font-medium shadow-lg transition-all ${
          toast.type === 'success' ? 'bg-success text-white' : 'bg-error text-white'
        }`}>
          {toast.message}
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-text-primary">Notification Settings</h1>
            <p className="text-sm text-text-muted mt-0.5">
              {enabledCount} of {prefs.length} events enabled
            </p>
          </div>
          <div className="flex gap-1 p-1 bg-surface-muted rounded-lg">
            {[
              { key: 'preferences', label: 'Events', icon: Bell },
              { key: 'smtp', label: 'SMTP', icon: Mail },
              { key: 'logs', label: 'Logs', icon: Settings },
            ].map(tab => (
              <button
                key={tab.key}
                onClick={() => handleTabChange(tab.key as typeof activeTab)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  activeTab === tab.key ? 'bg-surface text-text-primary shadow-sm' : 'text-text-muted hover:text-text-primary'
                }`}
              >
                <tab.icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            ))}
          </div>
        </CardHeader>
      </Card>

      {activeTab === 'preferences' && (
        <>
          <Card>
            <CardContent className="py-3 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-primary flex-shrink-0" />
                  <p className="text-sm font-medium text-text-primary">In-App Notifications (Master Switch)</p>
                </div>
                <p className="text-xs text-text-muted mt-1">
                  {inAppEnabled
                    ? 'Enabled — in-app notifications, toasts and the bell feed trigger for all users.'
                    : 'Disabled — no in-app notifications will be created or shown to anyone.'}
                </p>
              </div>
              <button
                onClick={() => handleToggleInApp(!(inAppEnabled ?? true))}
                disabled={inAppEnabled === null || savingInApp || !can('SETTINGS_NOTIFICATION_MANAGE')}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors flex-shrink-0 disabled:opacity-50 ${
                  inAppEnabled ? 'bg-primary' : 'bg-sidebar-hover/60'
                }`}
                title={can('SETTINGS_NOTIFICATION_MANAGE') ? 'Enable/disable in-app notifications system-wide' : 'Requires SETTINGS_NOTIFICATION_MANAGE permission'}
              >
                <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform shadow-sm ${
                  inAppEnabled ? 'translate-x-[26px]' : 'translate-x-[3px]'
                }`} />
              </button>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="py-3">
              <div className="relative max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
                <input
                  type="text"
                  placeholder="Search events..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-border bg-surface text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </CardContent>
          </Card>

          <div className="space-y-2">
            {filteredCategories.map(cat => {
              const catPrefs = filteredPrefs.filter(p => p.category === cat)
              const allEnabled = catPrefs.every(p => p.isEnabled)
              const someEnabled = catPrefs.some(p => p.isEnabled)
              const isExpanded = expandedCategories.has(cat)

              return (
                <div key={cat} className="border border-border rounded-lg overflow-hidden">
                  <div
                    className={`flex items-center justify-between px-4 py-3 cursor-pointer hover:bg-sidebar-hover/50 transition-colors ${
                      someEnabled && !allEnabled ? 'bg-primary/5' : ''
                    }`}
                    onClick={() => toggleCategory(cat)}
                  >
                    <div className="flex items-center gap-2">
                      {isExpanded ? <ChevronDown className="w-4 h-4 text-text-muted" /> : <ChevronRight className="w-4 h-4 text-text-muted" />}
                      <span className="text-sm font-semibold text-text-primary">{cat}</span>
                      <span className="text-[11px] text-text-muted bg-bg-secondary px-2 py-0.5 rounded-full">
                        {catPrefs.filter(p => p.isEnabled).length}/{catPrefs.length}
                      </span>
                    </div>
                    <button
                      onClick={e => { e.stopPropagation(); handleToggleAll(cat, !allEnabled) }}
                      disabled={!canManage}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors disabled:opacity-50 ${
                        allEnabled ? 'bg-primary' : someEnabled ? 'bg-primary/50' : 'bg-sidebar-hover/60'
                      }`}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform shadow-sm ${
                        allEnabled ? 'translate-x-6' : someEnabled ? 'translate-x-4' : 'translate-x-1'
                      }`} />
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="px-4 pb-4 pt-1 border-t border-border/50">
                      <div className="space-y-1.5">
                        {catPrefs.map(pref => (
                          <div
                            key={pref.eventKey}
                            className={`flex items-center justify-between p-3 rounded-lg transition-colors ${
                              pref.isEnabled ? 'bg-surface-muted hover:bg-sidebar-hover/30' : 'bg-surface-muted/50'
                            }`}
                          >
                            <div className="flex items-center gap-3 flex-1 min-w-0">
                              <button
                                onClick={() => handleTogglePref(pref.eventKey, !pref.isEnabled)}
                                disabled={!canManage}
                                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors flex-shrink-0 disabled:opacity-50 ${
                                  pref.isEnabled ? 'bg-primary' : 'bg-sidebar-hover/60'
                                }`}
                              >
                                <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform shadow-sm ${
                                  pref.isEnabled ? 'translate-x-[18px]' : 'translate-x-[2px]'
                                }`} />
                              </button>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="text-sm font-medium text-text-primary">{pref.label}</p>
                                  {pref.isEnabled ? (
                                    <Bell className="w-3 h-3 text-primary flex-shrink-0" />
                                  ) : (
                                    <BellOff className="w-3 h-3 text-text-muted/50 flex-shrink-0" />
                                  )}
                                </div>
                                <p className="text-xs text-text-muted truncate">{pref.description}</p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 flex-shrink-0 ml-4">
                              {editingRecipients === pref.eventKey ? (
                                <div className="flex items-center gap-1">
                                  <input
                                    type="text"
                                    value={recipientValue}
                                    onChange={e => setRecipientValue(e.target.value)}
                                    placeholder="email@co.com"
                                    autoFocus
                                    className="w-56 px-2 py-1 bg-surface border border-primary rounded text-xs text-text-primary placeholder:text-text-muted/50 focus:outline-none focus:ring-1 focus:ring-primary"
                                  />
                                  <button onClick={() => handleSaveRecipients(pref.eventKey)} disabled={!canManage} className="p-1 text-success hover:text-success/80 disabled:opacity-50">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button onClick={() => setEditingRecipients(null)} className="p-1 text-text-muted hover:text-text-primary">
                                    <XCircle className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  onClick={() => {
                                    if (!canManage) return
                                    setEditingRecipients(pref.eventKey)
                                    setRecipientValue((pref.recipients || []).join(', '))
                                  }}
                                  disabled={!canManage}
                                  className="text-xs text-text-muted hover:text-text-primary bg-surface border border-border rounded px-2 py-1 max-w-[200px] truncate transition-colors hover:bg-sidebar-hover/50 disabled:opacity-50"
                                  title={(pref.recipients || []).join(', ') || 'No static override — email will go to the event target roles/users'}
                                >
                                  {(pref.recipients || []).length > 0
                                    ? `${(pref.recipients || []).length} recipient${(pref.recipients || []).length > 1 ? 's' : ''}`
                                    : '+ Add override'
                                  }
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
            {filteredCategories.length === 0 && (
              <p className="text-xs text-text-muted text-center py-8">No events found matching &quot;{search}&quot;</p>
            )}
          </div>
        </>
      )}

      {activeTab === 'smtp' && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-text-primary">SMTP Server Configuration</h2>
                  <p className="text-xs text-text-muted mt-0.5">Configure your email server settings</p>
                </div>
                {smtp && (
                  <span className="flex items-center gap-1.5 text-xs text-success bg-success/15 px-2.5 py-1 rounded-full border border-success/30">
                    <CheckCircle2 className="w-3 h-3" />
                    Active ({smtp.smtpHost}:{smtp.smtpPort})
                  </span>
                )}
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] text-text-muted uppercase tracking-wide font-medium">SMTP Host</label>
                  <input
                    type="text"
                    value={smtpForm.smtpHost}
                    onChange={e => setSmtpForm(prev => ({ ...prev, smtpHost: e.target.value }))}
                    placeholder="smtp.gmail.com"
                    className="px-3 py-2 text-xs rounded-lg border border-border bg-surface text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] text-text-muted uppercase tracking-wide font-medium">SMTP Port</label>
                  <input
                    type="number"
                    value={smtpForm.smtpPort}
                    onChange={e => setSmtpForm(prev => ({ ...prev, smtpPort: e.target.value }))}
                    placeholder="587"
                    className="px-3 py-2 text-xs rounded-lg border border-border bg-surface text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] text-text-muted uppercase tracking-wide font-medium">Username</label>
                  <input
                    type="text"
                    value={smtpForm.smtpUser}
                    onChange={e => setSmtpForm(prev => ({ ...prev, smtpUser: e.target.value }))}
                    placeholder="your-email@gmail.com"
                    className="px-3 py-2 text-xs rounded-lg border border-border bg-surface text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] text-text-muted uppercase tracking-wide font-medium">Password</label>
                  <input
                    type="password"
                    value={smtpForm.smtpPass}
                    onChange={e => setSmtpForm(prev => ({ ...prev, smtpPass: e.target.value }))}
                    placeholder="Leave blank to keep current password"
                    className="px-3 py-2 text-xs rounded-lg border border-border bg-surface text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                  <span className="text-[10px] text-text-muted">Leave blank to keep the current password.</span>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] text-text-muted uppercase tracking-wide font-medium">From Name</label>
                  <input
                    type="text"
                    value={smtpForm.fromName}
                    onChange={e => setSmtpForm(prev => ({ ...prev, fromName: e.target.value }))}
                    placeholder="ERP"
                    className="px-3 py-2 text-xs rounded-lg border border-border bg-surface text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] text-text-muted uppercase tracking-wide font-medium">From Email</label>
                  <input
                    type="email"
                    value={smtpForm.fromEmail}
                    onChange={e => setSmtpForm(prev => ({ ...prev, fromEmail: e.target.value }))}
                    placeholder="noreply@yourcompany.com"
                    className="px-3 py-2 text-xs rounded-lg border border-border bg-surface text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div className="flex items-center gap-2 mt-4">
                  <input
                    type="checkbox"
                    id="useTls"
                    checked={smtpForm.useTls}
                    onChange={e => setSmtpForm(prev => ({ ...prev, useTls: e.target.checked }))}
                    className="w-4 h-4 rounded border-border text-gold focus:ring-gold"
                  />
                  <label htmlFor="useTls" className="text-xs text-text-muted">Use TLS/SSL</label>
                </div>
              </div>

              <div className="flex gap-2 mt-6">
                <Button size="sm" onClick={handleSaveSmtp} disabled={saving || !canManage}>
                  {saving ? <RefreshCw className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Settings className="w-3.5 h-3.5 mr-1" />}
                  {saving ? 'Saving...' : 'Save'}
                </Button>
                <Button variant="secondary" size="sm" onClick={handleTestSmtp} disabled={testing || !smtpForm.smtpHost || !canManage}>
                  {testing ? <RefreshCw className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Send className="w-3.5 h-3.5 mr-1" />}
                  {testing ? 'Testing...' : 'Test Connection'}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="text-sm font-bold text-text-primary">Send Test Email</h2>
            </CardHeader>
            <CardContent>
              <div className="flex gap-2">
                <input
                  type="email"
                  value={testEmail}
                  onChange={e => setTestEmail(e.target.value)}
                  placeholder="recipient@company.com"
                  className="flex-1 px-3 py-2 text-xs rounded-lg border border-border bg-surface text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary"
                />
                <Button variant="secondary" size="sm" onClick={handleSendTestEmail} disabled={testing || !testEmail || !canManage}>
                  <Send className="w-3.5 h-3.5 mr-1" />
                  Send
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'logs' && (
        <Card>
          <CardHeader className="flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-text-primary">Email Notification Logs</h2>
                <p className="text-xs text-text-muted mt-0.5">{logTotal} total send attempts</p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => loadLogs()} disabled={logLoading || !canManage}>
                <RefreshCw className={`w-3.5 h-3.5 mr-1 ${logLoading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[180px] flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-muted" />
                <input
                  type="text"
                  placeholder="Search event, subject, recipient, or error..."
                  value={logFilter}
                  onChange={e => setLogFilter(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-border bg-surface text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <select
                value={logStatus}
                onChange={e => { const value = e.target.value; setLogStatus(value); setLogPage(1); loadLogs({ status: value, page: 1 }) }}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-border bg-surface text-text-primary focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="">All statuses</option>
                <option value="sent">Sent</option>
                <option value="failed">Failed</option>
                <option value="pending">Pending</option>
              </select>
              <select
                value={logEventKey}
                onChange={e => { const value = e.target.value; setLogEventKey(value); setLogPage(1); loadLogs({ eventKey: value, page: 1 }) }}
                className="max-w-[220px] px-2.5 py-1.5 text-xs rounded-lg border border-border bg-surface text-text-primary focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="">All events</option>
                {logEventOptions.map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
              <select
                value={logSource}
                onChange={e => { const value = e.target.value; setLogSource(value); setLogPage(1); loadLogs({ source: value, page: 1 }) }}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-border bg-surface text-text-primary focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="">All sources</option>
                <option value="event">Event</option>
                <option value="tat">TAT</option>
                <option value="test">Test</option>
                <option value="direct">Direct</option>
                <option value="resend">Resend</option>
              </select>
            </div>
          </CardHeader>
          <CardContent>
            {filteredLogs.length === 0 ? (
              <p className="text-xs text-text-muted text-center py-8">
                {logLoading
                  ? 'Loading logs...'
                  : logs.length === 0
                    ? (logStatus || logEventKey || logSource || logFilter ? 'No logs match the selected filters' : 'No email logs yet')
                    : `No logs matching "${logFilter}"`}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-text-muted border-b border-border">
                      <th className="pb-2 pr-3 font-medium">Created</th>
                      <th className="pb-2 pr-3 font-medium">Event</th>
                      <th className="pb-2 pr-3 font-medium">Subject</th>
                      <th className="pb-2 pr-3 font-medium">Recipients</th>
                      <th className="pb-2 pr-3 font-medium">Status</th>
                      <th className="pb-2 pr-3 font-medium">Attempted</th>
                      <th className="pb-2 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLogs.map(log => (
                      <Fragment key={log.id}>
                        <tr className="border-b border-border/50 hover:bg-sidebar-hover/50">
                          <td className="py-2 pr-3 text-text-muted whitespace-nowrap">{new Date(log.createdAt).toLocaleString()}</td>
                          <td className="py-2 pr-3">
                            <p className="text-text-primary font-medium">{log.eventKey}</p>
                            <p className="text-[10px] text-text-muted capitalize">{log.source || 'event'}</p>
                          </td>
                          <td className="py-2 pr-3 text-text-primary max-w-[220px] truncate" title={log.subject}>{log.subject}</td>
                          <td className="py-2 pr-3 text-text-muted max-w-[180px]">
                            <p className="truncate" title={(log.recipients || []).join(', ')}>{(log.recipients || []).join(', ')}</p>
                            {(log.ccRecipients || []).length > 0 && (
                              <p className="text-[10px] truncate" title={(log.ccRecipients || []).join(', ')}>CC: {(log.ccRecipients || []).join(', ')}</p>
                            )}
                          </td>
                          <td className="py-2 pr-3">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium ${
                              log.status === 'sent' ? 'bg-success/15 text-success' :
                              log.status === 'failed' ? 'bg-error/15 text-error' :
                              'bg-warning/15 text-warning'
                            }`}>
                              {log.status === 'sent' ? <CheckCircle2 className="w-2.5 h-2.5 mr-0.5" /> :
                               log.status === 'failed' ? <XCircle className="w-2.5 h-2.5 mr-0.5" /> :
                               <AlertTriangle className="w-2.5 h-2.5 mr-0.5" />}
                              {log.status}
                            </span>
                          </td>
                          <td className="py-2 pr-3 text-text-muted whitespace-nowrap">{log.sentAt ? new Date(log.sentAt).toLocaleString() : '-'}</td>
                          <td className="py-2 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setExpandedLogId(expandedLogId === log.id ? null : log.id)}
                              className="inline-flex items-center justify-center h-7 w-7 rounded-md text-text-muted hover:text-text-primary hover:bg-sidebar-hover/60"
                              title={expandedLogId === log.id ? 'Hide details' : 'Show details'}
                            >
                              {expandedLogId === log.id ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleResendLog(log)}
                              disabled={!canManage || resendingId === log.id || log.status === 'pending'}
                              className="inline-flex items-center justify-center h-7 w-7 rounded-md text-text-muted hover:text-primary hover:bg-sidebar-hover/60 disabled:opacity-40 disabled:cursor-not-allowed"
                              title="Resend email"
                            >
                              <RefreshCw className={`w-3.5 h-3.5 ${resendingId === log.id ? 'animate-spin' : ''}`} />
                            </button>
                          </td>
                        </tr>
                        {expandedLogId === log.id && (
                          <tr className="border-b border-border/50 bg-surface-muted/40">
                            <td colSpan={7} className="p-3">
                              <div className="grid gap-3 sm:grid-cols-2">
                                {log.error && (
                                  <div className="sm:col-span-2">
                                    <p className="text-[10px] uppercase tracking-wide text-error font-semibold">Error</p>
                                    <pre className="mt-1 whitespace-pre-wrap text-[11px] text-error">{log.error}</pre>
                                  </div>
                                )}
                                <div>
                                  <p className="text-[10px] uppercase tracking-wide text-text-muted font-semibold">Source</p>
                                  <p className="mt-1 text-text-primary capitalize">{log.source || 'event'}</p>
                                </div>
                                <div>
                                  <p className="text-[10px] uppercase tracking-wide text-text-muted font-semibold">Message ID</p>
                                  <p className="mt-1 text-text-primary break-all">{log.messageId || '-'}</p>
                                </div>
                                <div>
                                  <p className="text-[10px] uppercase tracking-wide text-text-muted font-semibold">Resent From</p>
                                  <p className="mt-1 text-text-primary break-all">{log.resentFromId || '-'}</p>
                                </div>
                                <div>
                                  <p className="text-[10px] uppercase tracking-wide text-text-muted font-semibold">Link</p>
                                  {log.link ? (
                                    <a href={log.link} target="_blank" rel="noreferrer" className="mt-1 block text-primary break-all hover:underline">{log.link}</a>
                                  ) : (
                                    <p className="mt-1 text-text-primary">-</p>
                                  )}
                                </div>
                                <div className="sm:col-span-2">
                                  <p className="text-[10px] uppercase tracking-wide text-text-muted font-semibold">Body</p>
                                  <pre className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap text-[11px] text-text-primary">{log.body || log.subject}</pre>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mt-3 pt-3 border-t border-border">
              <p className="text-[11px] text-text-muted">
                {logTotal === 0
                  ? 'Showing 0 logs'
                  : `Showing ${(logPage - 1) * LOG_PAGE_SIZE + 1}-${Math.min(logPage * LOG_PAGE_SIZE, logTotal)} of ${logTotal}`}
              </p>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => { const page = Math.max(1, logPage - 1); setLogPage(page); loadLogs({ page }) }} disabled={logLoading || logPage <= 1}>
                  Previous
                </Button>
                <span className="text-[11px] text-text-muted">Page {logPage} of {logPageCount}</span>
                <Button variant="secondary" size="sm" onClick={() => { const page = Math.min(logPageCount, logPage + 1); setLogPage(page); loadLogs({ page }) }} disabled={logLoading || logPage >= logPageCount}>
                  Next
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
