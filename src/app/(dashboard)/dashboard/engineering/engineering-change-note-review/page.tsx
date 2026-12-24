'use client'

import { useState, useEffect, Fragment } from 'react'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { SlidePanel } from '@/components/ui/SlidePanel'
import { Modal } from '@/components/ui/Modal'
import { Input } from '@/components/ui/Input'
import { AttachmentList } from '@/components/ui/AttachmentList'
import { useEngineeringStore } from '@/store/engineeringStore'
import { useAuthStore } from '@/store/authStore'
import { FilterBar } from '@/components/ui/FilterBar'
import { Eye, ChevronDown, ChevronRight, CheckCircle2, Check, XCircle, Clock } from 'lucide-react'
import { inDateRange } from '@/lib/utils'
import { useFeatureNames } from '@/hooks/useFeatureNames'
import { toast } from '@/components/ui/Toast'
import type { EngineeringChangeNote, EngineeringChangeAction, EcnAttachment, Mom } from '@/types'

const actionStatusStyles: Record<string, string> = {
  'Completed': 'bg-success/10 text-success',
  'In Progress': 'bg-amber-500/10 text-amber-600',
  'Pending': 'bg-text-muted/10 text-text-muted',
}

type ActionStatus = 'Overdue' | 'Due Today' | 'Pending' | 'On Time' | 'Completed Late'

function getActionStatus(action: { targetDate: string | null; status?: string | null; completedAt?: string | null }): ActionStatus {
  const { targetDate } = action
  if (!targetDate) return 'Pending'
  const target = new Date(targetDate + 'T00:00:00')
  if (action.status === 'Completed') {
    if (!action.completedAt) return 'On Time'
    const done = new Date(action.completedAt)
    const doneDay = new Date(done.getFullYear(), done.getMonth(), done.getDate())
    return doneDay <= target ? 'On Time' : 'Completed Late'
  }
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  if (target < today) return 'Overdue'
  if (target.getTime() === today.getTime()) return 'Due Today'
  return 'Pending'
}

const statusStyles: Record<ActionStatus, string> = {
  'Overdue': 'bg-error/10 text-error',
  'Due Today': 'bg-amber-500/10 text-amber-600',
  'Pending': 'bg-primary/10 text-primary',
  'On Time': 'bg-success/10 text-success',
  'Completed Late': 'bg-error/10 text-error',
}

type EcnStatus = 'Overdue' | 'Due Today' | 'Pending' | 'No Actions' | 'Completed'

function getEcnStatus(actions: { targetDate: string | null; status?: string | null; completedAt?: string | null }[]): EcnStatus {
  if (!actions || actions.length === 0) return 'No Actions'
  if (actions.every((a) => a.status === 'Completed')) return 'Completed'
  const open = actions.filter((a) => a.status !== 'Completed')
  if (open.some((a) => getActionStatus(a) === 'Overdue')) return 'Overdue'
  if (open.some((a) => getActionStatus(a) === 'Due Today')) return 'Due Today'
  return 'Pending'
}

const ecnStatusStyles: Record<EcnStatus, string> = {
  'Overdue': 'bg-error/10 text-error',
  'Due Today': 'bg-amber-500/10 text-amber-600',
  'Pending': 'bg-primary/10 text-primary',
  'No Actions': 'bg-text-muted/10 text-text-muted',
  'Completed': 'bg-success/10 text-success',
}

const approvalStyles: Record<string, string> = {
  'Draft': 'bg-text-muted/10 text-text-muted',
  'Submitted': 'bg-warning/10 text-warning',
  'Approved': 'bg-success/10 text-success',
  'Rejected': 'bg-error/10 text-error',
  'Pending': 'bg-primary/10 text-primary',
}

function approvalLabel(status: string | null): string {
  switch (status) {
    case 'Approved': return 'Approved'
    case 'Rejected': return 'Rejected'
    case 'Submitted': return 'Submitted'
    case 'Draft': return 'Draft'
    default: return 'Pending Approval'
  }
}

function momAttestationSummary(moms: Mom[], ecnId: string) {
  const linked = moms.filter((m) => m.ecnId === ecnId)
  let pending = 0
  let total = 0
  for (const m of linked) {
    const list = m.attendees || []
    total += list.length
    pending += list.filter((a) => a.status !== 'Attested').length
  }
  return { linked, pending, total }
}

function getActionSequence(actions: EngineeringChangeAction[], actionId: string) {
  const idx = actions.findIndex((x) => x.id === actionId)
  const previousIncomplete = actions.slice(0, idx).some((x) => x.status !== 'Completed')
  return { index: idx, previousIncomplete }
}

export default function EngineeringChangeNoteReviewPage() {
  const { getName } = useFeatureNames()
  const { ecns, moms, fetchEcns, fetchMoms, approveECN, rejectECN, updateECNActionStatus } = useEngineeringStore()
  const { user } = useAuthStore()
  const isAdmin = user?.roleSlug === 'system-admin' || user?.role?.slug === 'system-admin' || (user?.permissions || []).includes('ALL_ACCESS') || (user?.permissions || []).includes('SYSTEM_ADMIN')
  const canApprove = ((user?.permissions?.includes('ECN_APPROVE')) ?? false) || isAdmin
  useEffect(() => { fetchEcns(); fetchMoms() }, [])
  const [search, setSearch] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [reviewItem, setReviewItem] = useState<EngineeringChangeNote | null>(null)
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set())
  const [busyActionId, setBusyActionId] = useState<string | null>(null)
  const [decisionItem, setDecisionItem] = useState<EngineeringChangeNote | null>(null)
  const [decisionType, setDecisionType] = useState<'approve' | 'reject'>('approve')
  const [decisionReason, setDecisionReason] = useState('')
  const [decisionComment, setDecisionComment] = useState('')
  const [decisionAttachments, setDecisionAttachments] = useState<EcnAttachment[]>([])
  const [deciding, setDeciding] = useState(false)

  const filtered = ecns
    .filter((e) => inDateRange(e.date, dateFrom, dateTo))
    .filter((e) => {
      if (!search) return true
      const q = search.toLowerCase()
      return e.ecnNo.toLowerCase().includes(q) ||
        (e.productNo || '').toLowerCase().includes(q) ||
        (e.name || '').toLowerCase().includes(q) ||
        (e.ecnDetails || '').toLowerCase().includes(q)
    })
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())

  function toggleExpand(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  const liveReviewItem = reviewItem ? ecns.find((e) => e.id === reviewItem.id) || reviewItem : null

  function openDecision(item: EngineeringChangeNote, type: 'approve' | 'reject') {
    setDecisionItem(item)
    setDecisionType(type)
    setDecisionReason('')
    setDecisionComment('')
    setDecisionAttachments([])
  }

  function closeDecision() {
    setDecisionItem(null)
    setDecisionReason('')
    setDecisionComment('')
    setDecisionAttachments([])
  }

  async function handleDecision() {
    if (!decisionItem) return
    if (decisionType === 'reject' && !decisionReason.trim()) {
      toast.error('Rejection reason is required')
      return
    }
    setDeciding(true)
    try {
      if (decisionType === 'approve') {
        await approveECN(decisionItem.id, { comment: decisionComment.trim() || null, attachments: decisionAttachments.length ? decisionAttachments : null })
        toast.success('ECN approved')
      } else {
        await rejectECN(decisionItem.id, { reason: decisionReason.trim(), comment: decisionComment.trim() || null, attachments: decisionAttachments.length ? decisionAttachments : null })
        toast.success('ECN rejected')
      }
      closeDecision()
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Decision failed')
    } finally {
      setDeciding(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs text-text-muted">
        <span>Dashboard</span><span>/</span><span>Engineering / Planning</span><span>/</span><span className="text-text-primary font-medium">{getName('ecn_review')}</span>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div><h1 className="text-lg font-bold text-text-primary">{getName('ecn_review')}</h1><p className="text-sm text-text-muted mt-0.5">Review ECNs and their action status against target dates</p></div>
            <span className="inline-flex items-center rounded-full bg-primary/10 text-primary px-3 py-1 text-xs font-medium">{filtered.length} ECN{filtered.length !== 1 && 's'}</span>
          </div>
        </CardHeader>
        <CardContent>
          <FilterBar
            searchPlaceholder="Search ECNs..."
            searchValue={search}
            onSearchChange={setSearch}
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={setDateFrom}
            onDateToChange={setDateTo}
            onReset={() => { setSearch(''); setDateFrom(''); setDateTo('') }}
            count={filtered.length}
          />

          {filtered.length === 0 ? (
            <p className="text-xs text-text-muted py-4 text-center">{search ? 'No matching ECNs found' : 'No ECNs yet. Create an ECN in Engineering Change Note first.'}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead><tr className="border-b border-border">
                  <th className="px-3 py-2 text-left font-medium text-text-muted"></th>
                  <th className="px-3 py-2 text-left font-medium text-text-muted">ECN No</th>
                  <th className="px-3 py-2 text-left font-medium text-text-muted">Date</th>
                  <th className="px-3 py-2 text-left font-medium text-text-muted">Product No</th>
                  <th className="px-3 py-2 text-left font-medium text-text-muted">Name</th>
                  <th className="px-3 py-2 text-left font-medium text-text-muted">Revision</th>
                  <th className="px-3 py-2 text-left font-medium text-text-muted">Reason for Change</th>
                  <th className="px-3 py-2 text-left font-medium text-text-muted">Approval</th>
                  <th className="px-3 py-2 text-left font-medium text-text-muted">Action Status</th>
                  <th className="px-3 py-2 text-right font-medium text-text-muted">Review</th>
                </tr></thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((item) => {
                    const status = getEcnStatus(item.actions || [])
                    const approved = item.approvalStatus === 'Approved'
                    const actions = item.actions || []
                    const allCompleted = actions.length > 0 && actions.every((a) => a.status === 'Completed')
                    const momAtt = momAttestationSummary(moms, item.id)
                    return (
                      <Fragment key={item.id}>
                        <tr onClick={() => toggleExpand(item.id)} className={`transition-colors cursor-pointer ${expandedIds.has(item.id) ? 'bg-sidebar-hover' : 'hover:bg-sidebar-hover'}`}>
                          <td className="px-3 py-2">
                            {expandedIds.has(item.id) ? <ChevronDown className="w-3.5 h-3.5 text-text-muted" /> : <ChevronRight className="w-3.5 h-3.5 text-text-muted" />}
                          </td>
                          <td className="px-3 py-2 text-text-primary font-medium">{item.ecnNo}</td>
                          <td className="px-3 py-2 text-text-muted">{item.date || '-'}</td>
                          <td className="px-3 py-2 text-text-primary">{item.productNo || '-'}</td>
                          <td className="px-3 py-2 text-text-muted">{item.name || '-'}</td>
                          <td className="px-3 py-2 text-text-muted">{item.revision || '-'}</td>
                          <td className="px-3 py-2 text-text-muted max-w-[200px] truncate" title={item.ecnDetails || ''}>{item.ecnDetails || '-'}</td>
                          <td className="px-3 py-2">
                            <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${approvalStyles[item.approvalStatus || 'Pending']}`}>
                              {approved ? <CheckCircle2 className="w-3 h-3 mr-1" /> : null}{approvalLabel(item.approvalStatus)}
                            </span>
                          </td>
                          <td className="px-3 py-2">
                            <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${ecnStatusStyles[status]}`}>{status}</span>
                          </td>
                          <td className="px-3 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-end gap-2">
                              <Button size="sm" variant="secondary" onClick={() => setReviewItem(item)}><Eye className="w-3.5 h-3.5 mr-1" />Review</Button>
                              {canApprove && item.approvalStatus === 'Submitted' && (
                                <>
                                  <Button size="sm" variant="secondary" onClick={() => openDecision(item, 'reject')}>
                                    <XCircle className="w-3.5 h-3.5 mr-1" />Reject
                                  </Button>
                                  <Button
                                    size="sm"
                                    disabled={!allCompleted || momAtt.pending > 0}
                                    title={!allCompleted ? 'Approve once all actions are completed' : momAtt.pending > 0 ? 'Approve once all MoM attestations are complete' : 'Approve this ECN'}
                                    onClick={() => openDecision(item, 'approve')}
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5 mr-1" />Approve
                                  </Button>
                                </>
                              )}
                            </div>
                            {canApprove && item.approvalStatus === 'Submitted' && !allCompleted && actions.length > 0 && (
                              <p className="text-[10px] text-amber-600 mt-1">
                                {actions.filter((a) => a.status !== 'Completed').length} action{actions.filter((a) => a.status !== 'Completed').length !== 1 && 's'} pending - approve after all actions are completed
                              </p>
                            )}
                            {canApprove && item.approvalStatus === 'Submitted' && allCompleted && momAtt.pending > 0 && (
                              <p className="text-[10px] text-amber-600 mt-1">
                                MoM attestation pending ({momAtt.pending} attendee{momAtt.pending !== 1 && 's'}) - approve after all attestations are complete
                              </p>
                            )}
                          </td>
                        </tr>
                        {expandedIds.has(item.id) && (
                          <tr>
                            <td colSpan={10} className="px-6 py-3 bg-surface-muted">
                              {actions.length === 0 ? (
                                <p className="text-xs text-text-muted py-1">No actions assigned.</p>
                              ) : (
                                <table className="w-full text-xs border border-border rounded-lg overflow-hidden">
                                  <thead><tr className="border-b border-border bg-surface">
                                    <th className="px-3 py-2 text-left font-medium text-text-muted">Action</th>
                                    <th className="px-3 py-2 text-left font-medium text-text-muted">Assigned To</th>
                                    <th className="px-3 py-2 text-left font-medium text-text-muted">Target Date</th>
                                    <th className="px-3 py-2 text-left font-medium text-text-muted">Target Status</th>
                                    <th className="px-3 py-2 text-left font-medium text-text-muted">Action Status</th>
                                    <th className="px-3 py-2 text-right font-medium text-text-muted">Take Action</th>
                                  </tr></thead>
                                  <tbody className="divide-y divide-border">
                                    {actions.map((a) => {
                                      const s = getActionStatus(a)
                                      const isAssigned = user ? a.employeeId === user.id : false
                                      const { previousIncomplete } = getActionSequence(actions, a.id)
                                      const canComplete = (isAssigned || isAdmin) && a.status !== 'Completed' && (!previousIncomplete || isAdmin)
                                      return (
                                        <tr key={a.id} className="hover:bg-sidebar-hover transition-colors">
                                          <td className="px-3 py-2 text-text-primary whitespace-pre-wrap">{a.action}</td>
                                          <td className="px-3 py-2 text-text-muted">
                                            {a.employeeName || 'N/A'}
                                            {(a.employeeDepartment || a.employeeRole) ? ` (${[a.employeeDepartment, a.employeeRole].filter(Boolean).join(' - ')})` : ''}
                                          </td>
                                          <td className="px-3 py-2 text-text-muted">{a.targetDate || '-'}</td>
                                          <td className="px-3 py-2">
                                            <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${statusStyles[s]}`}>{s}</span>
                                          </td>
                                          <td className="px-3 py-2">
                                            <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${actionStatusStyles[a.status || 'Pending']}`}>
                                              {a.status || 'Pending'}
                                            </span>
                                            {a.status === 'Completed' && a.completedAt && (
                                              <p className="text-[10px] text-text-muted mt-0.5">
                                                Completed by {a.completedBy || a.employeeName || 'assigned employee'} on{' '}
                                                {new Date(a.completedAt).toLocaleDateString()} at{' '}
                                                {new Date(a.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                              </p>
                                            )}
                                          </td>
                                          <td className="px-3 py-2 text-right">
                                            {a.status === 'Completed' ? (
                                              <span className="inline-flex items-center gap-1 text-[11px] text-success font-medium"><Check className="w-3.5 h-3.5" />Done</span>
                                            ) : (
                                              <div className="flex items-center justify-end gap-1.5">
                                                <Button
                                                  size="sm"
                                                  variant="secondary"
                                                  title="View full ECN details"
                                                  onClick={() => setReviewItem(item)}
                                                ><Eye className="w-3.5 h-3.5 mr-1" />View</Button>
                                                <Button
                                                  size="sm"
                                                  disabled={busyActionId === a.id || !canComplete}
                                                  title={!isAssigned && !isAdmin ? 'Only the assigned employee can complete this action' : previousIncomplete && !isAdmin ? 'Complete previous actions first' : 'Mark this action as completed'}
                                                  onClick={async () => {
                                                    setBusyActionId(a.id)
                                                    try {
                                                      await updateECNActionStatus(item.id, a.id, 'Completed')
                                                      toast.success('Action completed')
                                                    } catch (err: any) {
                                                      toast.error(err?.response?.data?.message || err?.message || 'Failed to complete action')
                                                    } finally {
                                                      setBusyActionId(null)
                                                    }
                                                  }}
                                                >
                                                  <Check className="w-3.5 h-3.5 mr-1" />{busyActionId === a.id ? 'Completing...' : 'Complete'}
                                                </Button>
                                              </div>
                                            )}
                                            {!isAssigned && !isAdmin && a.status !== 'Completed' && (
                                              <p className="text-[10px] text-text-muted mt-1">Assigned employee only</p>
                                            )}
                                            {isAssigned && !isAdmin && a.status !== 'Completed' && previousIncomplete && (
                                              <p className="text-[10px] text-amber-600 mt-1">Locked - complete previous action first</p>
                                            )}
                                          </td>
                                        </tr>
                                      )
                                    })}
                                  </tbody>
                                </table>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <SlidePanel
        open={!!reviewItem}
        onClose={() => setReviewItem(null)}
        title={liveReviewItem?.approvalStatus === 'Approved' ? `ECN Review - ${liveReviewItem.ecnNo} (Approved)` : liveReviewItem ? `ECN Review - ${liveReviewItem.ecnNo}` : 'ECN Review'}
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setReviewItem(null)}>Close</Button>
          </div>
        }
      >
        {liveReviewItem && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-text-muted mb-1">Approval Status</p>
                <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${approvalStyles[liveReviewItem.approvalStatus || 'Pending']}`}>
                  {liveReviewItem.approvalStatus === 'Approved' ? <CheckCircle2 className="w-3 h-3 mr-1" /> : null}{approvalLabel(liveReviewItem.approvalStatus)}
                </span>
              </div>
              {liveReviewItem.approvalStatus === 'Approved' && liveReviewItem.approvedBy && (
                <p className="text-[11px] text-text-muted">Approved by: <span className="text-text-primary">{liveReviewItem.approvedBy}</span>{liveReviewItem.approvedAt ? ` on ${new Date(liveReviewItem.approvedAt).toLocaleDateString()}` : ''}</p>
              )}
              {liveReviewItem.approvalStatus === 'Submitted' && liveReviewItem.submittedBy && (
                <p className="text-[11px] text-text-muted">Submitted by: <span className="text-text-primary">{liveReviewItem.submittedBy}</span></p>
              )}
            </div>
            {liveReviewItem.approvalStatus === 'Rejected' && liveReviewItem.rejectionReason && (
              <div className="rounded-lg border border-error/30 bg-error/5 px-3 py-2">
                <p className="text-[11px] font-medium text-error mb-0.5">Rejection reason</p>
                <p className="text-xs text-text-primary whitespace-pre-wrap">{liveReviewItem.rejectionReason}</p>
              </div>
            )}
            <div className="grid grid-cols-2 gap-x-4 gap-y-4">
              <div>
                <p className="text-xs font-medium text-text-muted mb-1">ECN No</p>
                <p className="text-sm text-text-primary font-medium">{liveReviewItem.ecnNo}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-text-muted mb-1">Date</p>
                <p className="text-sm text-text-primary">{liveReviewItem.date || '-'}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-text-muted mb-1">Product No</p>
                <p className="text-sm text-text-primary">{liveReviewItem.productNo || '-'}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-text-muted mb-1">Revision</p>
                <p className="text-sm text-text-primary">{liveReviewItem.revision || '-'}</p>
              </div>
              <div className="col-span-2">
                <p className="text-xs font-medium text-text-muted mb-1">Name</p>
                <p className="text-sm text-text-primary">{liveReviewItem.name || '-'}</p>
              </div>
              <div className="col-span-2">
                <p className="text-xs font-medium text-text-muted mb-1">Reason for Change</p>
                <p className="text-sm text-text-primary whitespace-pre-wrap">{liveReviewItem.ecnDetails || '-'}</p>
              </div>
            </div>
            <div>
              <AttachmentList attachments={liveReviewItem.attachments} label="Documents" />
            </div>
            {(liveReviewItem.approvals || []).length > 0 && (
              <div>
                <p className="text-xs font-medium text-text-muted mb-2">Approval History</p>
                <div className="space-y-2">
                  {(liveReviewItem.approvals || []).map((ap) => (
                    <div key={ap.id} className="flex items-start gap-2 rounded-lg border border-border px-3 py-2">
                      {ap.action === 'Approved' ? <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" /> : ap.action === 'Rejected' ? <XCircle className="w-4 h-4 text-error shrink-0 mt-0.5" /> : <Clock className="w-4 h-4 text-warning shrink-0 mt-0.5" />}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium text-text-primary">{ap.action}</span>
                          <span className="text-[10px] text-text-muted">{ap.actor || '—'} · {new Date(ap.createdAt).toLocaleString()}</span>
                        </div>
                        {ap.comment && <p className="text-xs text-text-muted mt-0.5 whitespace-pre-wrap">{ap.comment}</p>}
                        {ap.attachments && ap.attachments.length > 0 && (
                          <div className="mt-1"><AttachmentList attachments={ap.attachments} label="" /></div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {(() => {
              const momAtt = momAttestationSummary(moms, liveReviewItem.id)
              if (momAtt.linked.length === 0) return null
              return (
                <div>
                  <p className="text-xs font-medium text-text-muted mb-2">Minutes of Meeting ({momAtt.linked.length})</p>
                  <div className="space-y-2">
                    {momAtt.linked.map((m) => {
                      const list = m.attendees || []
                      const attested = list.filter((a) => a.status === 'Attested').length
                      const fully = list.length > 0 && attested === list.length
                      return (
                        <div key={m.id} className="rounded-lg border border-border px-3 py-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-text-primary">{m.momNo}{m.title ? ` — ${m.title}` : ''}</p>
                              <p className="text-[10px] text-text-muted">{m.date || ''}{m.chairperson ? ` · ${m.chairperson}` : ''}</p>
                            </div>
                            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${fully ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning'}`}>
                              {attested}/{list.length} attested
                            </span>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })()}
            <div>
              <p className="text-xs font-medium text-text-muted mb-2">Actions</p>
              {!liveReviewItem.actions || liveReviewItem.actions.length === 0 ? (
                <p className="text-xs text-text-muted">No actions assigned.</p>
              ) : (
                <div className="space-y-2">
                  {liveReviewItem.actions.map((a, i) => {
                    const s = getActionStatus(a)
                    const isAssigned = user ? a.employeeId === user.id : false
                    const { previousIncomplete } = getActionSequence(liveReviewItem.actions, a.id)
                    const canComplete = (isAssigned || isAdmin) && a.status !== 'Completed' && (!previousIncomplete || isAdmin)
                    return (
                      <div key={a.id} className="rounded-lg border border-border p-3">
                        <div className="flex items-center justify-between mb-1">
                          <p className="text-xs font-medium text-text-muted">Action {i + 1}</p>
                          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${actionStatusStyles[a.status || 'Pending']}`}>{a.status || 'Pending'}</span>
                        </div>
                        <p className="text-sm text-text-primary whitespace-pre-wrap">{a.action}</p>
                        <div className="flex items-center justify-between mt-1.5">
                          <p className="text-xs text-text-muted">
                            Assigned to: <span className="text-text-primary">{a.employeeName || 'N/A'}</span>
                            {(a.employeeDepartment || a.employeeRole) ? (
                              <span className="text-text-muted"> ({[a.employeeDepartment, a.employeeRole].filter(Boolean).join(' - ')})</span>
                            ) : null}
                          </p>
                          <p className="text-[11px] text-text-muted">Target: <span className="text-text-primary">{a.targetDate || '-'}</span></p>
                        </div>
                        {a.attachments && a.attachments.length > 0 && (
                          <div className="mt-2"><AttachmentList attachments={a.attachments} label="" /></div>
                        )}
                        {a.status === 'Completed' && a.completedAt && (
                          <p className="text-[11px] text-success mt-1">
                            Completed by {a.completedBy || a.employeeName || 'assigned employee'} on{' '}
                            {new Date(a.completedAt).toLocaleDateString()} at{' '}
                            {new Date(a.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </p>
                        )}
                        <div className="flex items-center justify-between mt-2">
                          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${statusStyles[s]}`}>{s}</span>
                          {a.status === 'Completed' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] text-success font-medium"><Check className="w-3.5 h-3.5" />Done</span>
                          ) : (
                            <Button
                              size="sm"
                              disabled={busyActionId === a.id || !canComplete}
                              title={!isAssigned && !isAdmin ? 'Only the assigned employee can complete this action' : previousIncomplete && !isAdmin ? 'Complete previous actions first' : 'Mark this action as completed'}
                              onClick={async () => {
                                setBusyActionId(a.id)
                                try {
                                  await updateECNActionStatus(liveReviewItem.id, a.id, 'Completed')
                                  toast.success('Action completed')
                                } catch (err: any) {
                                  toast.error(err?.response?.data?.message || err?.message || 'Failed to complete action')
                                } finally {
                                  setBusyActionId(null)
                                }
                              }}
                            >
                              <Check className="w-3.5 h-3.5 mr-1" />{busyActionId === a.id ? 'Completing...' : 'Complete'}
                            </Button>
                          )}
                        </div>
                        {!isAssigned && !isAdmin && a.status !== 'Completed' && (
                          <p className="text-[10px] text-text-muted mt-1">Only the assigned employee can take this action</p>
                        )}
                        {isAssigned && !isAdmin && a.status !== 'Completed' && previousIncomplete && (
                          <p className="text-[10px] text-amber-600 mt-1">Locked - complete previous action first</p>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
            <p className="text-[11px] text-text-muted">
              Actions are completed in sequence by each assigned employee (date captured automatically). Administrators can complete any action on behalf of the assignee. Once all actions are completed, the ECN can be approved from the list.
            </p>
          </div>
        )}
      </SlidePanel>

      <Modal
        open={!!decisionItem}
        onClose={closeDecision}
        title={decisionType === 'approve' ? 'Approve ECN' : 'Reject ECN'}
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={closeDecision}>Cancel</Button>
            <Button variant={decisionType === 'approve' ? 'primary' : 'danger'} onClick={handleDecision} loading={deciding}>
              {decisionType === 'approve' ? 'Approve' : 'Reject'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="text-xs text-text-muted">
            {decisionType === 'approve' ? `Approve ECN ${decisionItem?.ecnNo}?` : `Reject ECN ${decisionItem?.ecnNo}?`}
          </p>
          {decisionType === 'reject' && (
            <Input id="rejectReason" label="Rejection Reason *" placeholder="Why is this ECN being rejected?" value={decisionReason} onChange={(e) => setDecisionReason(e.target.value)} />
          )}
          <Input id="decisionComment" label="Comment (optional)" placeholder="Add a comment..." value={decisionComment} onChange={(e) => setDecisionComment(e.target.value)} />
          <AttachmentList attachments={decisionAttachments} onChange={setDecisionAttachments} label="Attachments" />
        </div>
      </Modal>
    </div>
  )
}