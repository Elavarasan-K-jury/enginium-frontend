'use client'

import { useState, useEffect, useMemo } from 'react'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { SearchableSelect } from '@/components/ui/SearchableSelect'
import { SlidePanel } from '@/components/ui/SlidePanel'
import { Modal } from '@/components/ui/Modal'
import { AttachmentList } from '@/components/ui/AttachmentList'
import { useEngineeringStore } from '@/store/engineeringStore'
import { useAuthStore } from '@/store/authStore'
import { FilterBar } from '@/components/ui/FilterBar'
import { Pagination } from '@/components/ui/Pagination'
import { getUserOptions } from '@/lib/api'
import { Eye, Plus, Pencil, Trash2, X, CheckCircle2, ClipboardCheck } from 'lucide-react'
import { toast } from '@/components/ui/Toast'
import { inDateRange } from '@/lib/utils'
import { useFeatureNames } from '@/hooks/useFeatureNames'
import type { Mom, MomInput, EcnAttachment, User } from '@/types'

interface AttendeeBox {
  key: string
  userId: string
  name: string
  role: string
  status: string
}

interface FormData {
  momNo: string
  ecnId: string
  title: string
  date: string
  location: string
  chairperson: string
  agenda: string
  minutes: string
  attachments: EcnAttachment[]
  attendees: AttendeeBox[]
}

let boxKey = 0

const emptyForm: FormData = {
  momNo: '', ecnId: '', title: '', date: new Date().toISOString().slice(0, 10),
  location: '', chairperson: '', agenda: '', minutes: '', attachments: [], attendees: [],
}

export default function MomPage() {
  const can = useAuthStore((s) => s.can)
  const user = useAuthStore((s) => s.user)
  const { getName } = useFeatureNames()
  const { moms, ecns, fetchMoms, fetchEcns, addMom, updateMom, deleteMom, attestMom } = useEngineeringStore()

  const isAdmin = user?.roleSlug === 'system-admin' || (user?.permissions || []).includes('ALL_ACCESS') || (user?.permissions || []).includes('SYSTEM_ADMIN')
  const canAttest = ((user?.permissions?.includes('MOM_ATTEST')) ?? false) || isAdmin

  useEffect(() => { fetchMoms(); fetchEcns() }, [])

  const [users, setUsers] = useState<User[]>([])
  useEffect(() => { getUserOptions().then((u) => setUsers(u as unknown as User[])).catch(() => setUsers([])) }, [])

  const [search, setSearch] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [mode, setMode] = useState<'view' | 'edit' | 'create'>('create')
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [form, setForm] = useState<FormData>({ ...emptyForm })
  const [errors, setErrors] = useState<{ momNo?: string; ecnId?: string }>({})
  const [saving, setSaving] = useState(false)
  const [attesting, setAttesting] = useState(false)
  const [attestComment, setAttestComment] = useState('')
  const [attestModalOpen, setAttestModalOpen] = useState(false)
  const [attestAttendeeId, setAttestAttendeeId] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  const ecnOpts = ecns.map((e) => ({ value: e.id, label: `${e.ecnNo} - ${e.name || e.productNo || ''}` }))
  const userOpts = useMemo(() => users.map((u) => ({
    value: u.id,
    label: `${u.firstName} ${u.lastName}${u.role?.name ? ` (${u.role.name})` : ''}`,
  })), [users])

  const filtered = useMemo(() => {
    let data = moms.filter((m) => inDateRange(m.date, dateFrom, dateTo))
    if (search) {
      const q = search.toLowerCase()
      data = data.filter((m) => m.momNo.toLowerCase().includes(q) || (m.title || '').toLowerCase().includes(q) || (m.chairperson || '').toLowerCase().includes(q))
    }
    return data
  }, [moms, search, dateFrom, dateTo])

  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)))
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize)

  function setVal<K extends keyof FormData>(k: K, v: FormData[K]) {
    setForm((prev) => ({ ...prev, [k]: v }))
    if (errors[k as keyof typeof errors]) setErrors((prev) => { const n = { ...prev }; delete n[k as keyof typeof errors]; return n })
  }

  function validate(): typeof errors {
    const e: typeof errors = {}
    if (!form.momNo.trim()) e.momNo = 'MoM No is required'
    if (!form.ecnId) e.ecnId = 'ECN is required'
    return e
  }

  function buildPayload(): MomInput {
    return {
      momNo: form.momNo, ecnId: form.ecnId,
      title: form.title || null, date: form.date || null,
      location: form.location || null, chairperson: form.chairperson || null,
      agenda: form.agenda || null, minutes: form.minutes || null,
      attachments: form.attachments,
      attendees: form.attendees.map((a) => ({ userId: a.userId, name: a.name || null, role: a.role || null })),
    }
  }

  async function handleSave() {
    const e = validate()
    setErrors(e)
    if (Object.keys(e).length > 0) return
    setSaving(true)
    try {
      if (editId) await updateMom(editId, buildPayload())
      else await addMom(buildPayload())
      toast.success(editId ? 'MoM updated' : 'MoM created')
      setShowForm(false)
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to save MoM')
    } finally {
      setSaving(false)
    }
  }

  function openCreate() {
    setForm({ ...emptyForm, attendees: [] })
    setErrors({})
    setEditId(null)
    setMode('create')
    setShowForm(true)
  }

  function openEdit(item: Mom) {
    setForm({
      momNo: item.momNo, ecnId: item.ecnId,
      title: item.title || '', date: item.date || new Date().toISOString().slice(0, 10),
      location: item.location || '', chairperson: item.chairperson || '',
      agenda: item.agenda || '', minutes: item.minutes || '',
      attachments: item.attachments || [],
      attendees: (item.attendees || []).map((a) => ({ key: a.id, userId: a.userId, name: a.name || '', role: a.role || '', status: a.status || 'Pending' })),
    })
    setErrors({})
    setEditId(item.id)
    setMode('edit')
    setShowForm(true)
  }

  function openView(item: Mom) {
    openEdit(item)
    setMode('view')
  }

  async function handleDelete() {
    if (!deleteId) return
    try {
      await deleteMom(deleteId)
      setDeleteId(null)
      toast.success('MoM deleted')
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to delete MoM')
    }
  }

  function addAttendee() {
    setForm((prev) => ({ ...prev, attendees: [...prev.attendees, { key: `box-${++boxKey}`, userId: '', name: '', role: '', status: 'Pending' }] }))
  }

  function removeAttendee(key: string) {
    setForm((prev) => ({ ...prev, attendees: prev.attendees.filter((a) => a.key !== key) }))
  }

  function assignAttendee(key: string, userId: string) {
    const u = users.find((x) => x.id === userId)
    setForm((prev) => ({
      ...prev,
      attendees: prev.attendees.map((a) => a.key === key ? { ...a, userId, name: u ? `${u.firstName} ${u.lastName}` : '', role: u?.role?.name || '' } : a),
    }))
  }

  async function handleAttest() {
    if (!editId) return
    setAttesting(true)
    try {
      await attestMom(editId, { comment: attestComment.trim() || null, attendeeId: attestAttendeeId })
      toast.success('Attestation recorded')
      setAttestModalOpen(false)
      setAttestComment('')
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to attest')
    } finally {
      setAttesting(false)
    }
  }

  const attestation = (m: Mom) => {
    const list = m.attendees || []
    const attested = list.filter((a) => a.status === 'Attested').length
    return { total: list.length, attested, fully: list.length > 0 && attested === list.length }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs text-text-muted">
        <span>Dashboard</span><span>/</span><span>Engineering / Planning</span><span>/</span><span className="text-text-primary font-medium">{getName('mom')}</span>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div><h1 className="text-lg font-bold text-text-primary">{getName('mom')}</h1><p className="text-sm text-text-muted mt-0.5">Minutes of Meeting linked to engineering changes</p></div>
            {can('ENGINEERING_MOM_CREATE') && (
              <Button size="sm" onClick={openCreate}><Plus className="w-4 h-4 mr-1" />Create MoM</Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <FilterBar
            searchPlaceholder="Search MoM no, title, chairperson..."
            searchValue={search}
            onSearchChange={(v) => { setSearch(v); setPage(1) }}
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={setDateFrom}
            onDateToChange={setDateTo}
            onReset={() => { setSearch(''); setDateFrom(''); setDateTo(''); setPage(1) }}
            count={filtered.length}
          />

          {filtered.length === 0 ? (
            <p className="text-xs text-text-muted py-4 text-center">{search ? 'No matching MoMs found' : 'No Minutes of Meeting yet.'}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead><tr className="border-b border-border">
                  <th className="px-3 py-2 text-left font-medium text-text-muted">MoM No</th>
                  <th className="px-3 py-2 text-left font-medium text-text-muted">Title</th>
                  <th className="px-3 py-2 text-left font-medium text-text-muted">Date</th>
                  <th className="px-3 py-2 text-left font-medium text-text-muted">ECN No</th>
                  <th className="px-3 py-2 text-left font-medium text-text-muted">Chairperson</th>
                  <th className="px-3 py-2 text-left font-medium text-text-muted">Attestation</th>
                  <th className="px-3 py-2 text-right font-medium text-text-muted">Actions</th>
                </tr></thead>
                <tbody className="divide-y divide-border">
                  {paged.map((item) => {
                    const att = attestation(item)
                    const ecn = ecns.find((e) => e.id === item.ecnId)
                    return (
                      <tr key={item.id} className="hover:bg-sidebar-hover">
                        <td className="px-3 py-2 text-text-primary font-medium">{item.momNo}</td>
                        <td className="px-3 py-2 text-text-muted max-w-[220px] truncate" title={item.title || ''}>{item.title || '-'}</td>
                        <td className="px-3 py-2 text-text-muted">{item.date || '-'}</td>
                        <td className="px-3 py-2 text-text-primary">{ecn?.ecnNo || '-'}</td>
                        <td className="px-3 py-2 text-text-muted">{item.chairperson || '-'}</td>
                        <td className="px-3 py-2">
                          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${att.fully ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning'}`}>
                            <ClipboardCheck className="w-3 h-3" />{att.attested}/{att.total} attested
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button onClick={() => openView(item)} className="p-1.5 text-text-muted hover:text-primary rounded-lg hover:bg-sidebar-hover"><Eye className="w-3.5 h-3.5" /></button>
                            {can('ENGINEERING_MOM_EDIT') && <button onClick={() => openEdit(item)} className="p-1.5 text-text-muted hover:text-primary rounded-lg hover:bg-sidebar-hover"><Pencil className="w-3.5 h-3.5" /></button>}
                            {can('ENGINEERING_MOM_DELETE') && <button onClick={() => setDeleteId(item.id)} className="p-1.5 text-text-muted hover:text-error rounded-lg hover:bg-sidebar-hover"><Trash2 className="w-3.5 h-3.5" /></button>}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          <Pagination total={filtered.length} page={safePage} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={(s) => { setPageSize(s); setPage(1) }} />
        </CardContent>
      </Card>

      <SlidePanel
        mode={mode}
        open={showForm}
        onClose={() => setShowForm(false)}
        title={editId ? 'Minutes of Meeting' : 'New Minutes of Meeting'}
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setShowForm(false)}>Cancel</Button>
            {mode !== 'view' && <Button onClick={handleSave} loading={saving}>{editId ? 'Update' : 'Create'}</Button>}
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-x-4 gap-y-4">
            <Input id="momNo" label="MoM No *" placeholder="e.g. MOM-2026-001" value={form.momNo} onChange={(e) => setVal('momNo', e.target.value)} error={errors.momNo} disabled={mode === 'view'} />
            <div className="col-span-1">
              <SearchableSelect id="momEcn" label="ECN *" entity="ecn" options={ecnOpts} placeholder="Select ECN..." value={form.ecnId} onChange={(v) => setVal('ecnId', v)} error={errors.ecnId} disabled={mode === 'view'} />
            </div>
            <Input id="momTitle" label="Title" placeholder="e.g. ECN change review meeting" value={form.title} onChange={(e) => setVal('title', e.target.value)} disabled={mode === 'view'} />
            <Input id="momDate" label="Date" type="date" value={form.date} onChange={(e) => setVal('date', e.target.value)} disabled={mode === 'view'} />
            <Input id="momLocation" label="Location" placeholder="e.g. Conference Room A" value={form.location} onChange={(e) => setVal('location', e.target.value)} disabled={mode === 'view'} />
            <Input id="momChair" label="Chairperson" placeholder="e.g. Alice Johnson" value={form.chairperson} onChange={(e) => setVal('chairperson', e.target.value)} disabled={mode === 'view'} />
            <div className="col-span-2">
              <label htmlFor="momAgenda" className="block text-sm font-medium text-text-primary mb-1">Agenda</label>
              <textarea id="momAgenda" className="block w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary placeholder:text-text-muted/40 focus:border-primary focus:ring-1 focus:ring-primary resize-y min-h-[60px]" placeholder="Meeting agenda..." value={form.agenda} onChange={(e) => setVal('agenda', e.target.value)} disabled={mode === 'view'} />
            </div>
            <div className="col-span-2">
              <label htmlFor="momMinutes" className="block text-sm font-medium text-text-primary mb-1">Minutes / Notes</label>
              <textarea id="momMinutes" className="block w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary placeholder:text-text-muted/40 focus:border-primary focus:ring-1 focus:ring-primary resize-y min-h-[80px]" placeholder="Meeting minutes and decisions..." value={form.minutes} onChange={(e) => setVal('minutes', e.target.value)} disabled={mode === 'view'} />
            </div>
            <div className="col-span-2">
              <AttachmentList attachments={form.attachments} onChange={mode === 'view' ? undefined : (v) => setVal('attachments', v)} label="Documents" />
            </div>
            <div className="col-span-2">
              <div className="flex items-center justify-between mb-2">
                <label className="block text-sm font-medium text-text-primary">Attendees</label>
                {mode !== 'view' && <Button size="sm" variant="secondary" onClick={addAttendee}><Plus className="w-4 h-4 mr-1" />Add Attendee</Button>}
              </div>
              {form.attendees.length === 0 ? (
                <p className="text-xs text-text-muted">No attendees added.</p>
              ) : (
                <div className="space-y-2">
                  {form.attendees.map((a) => (
                    <div key={a.key} className="rounded-lg border border-border p-3">
                      {mode === 'view' ? (
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm text-text-primary">{a.name || a.userId || 'Unknown'}</p>
                            {a.role && <p className="text-xs text-text-muted">{a.role}</p>}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${a.status === 'Attested' ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning'}`}>
                              {a.status === 'Attested' ? <CheckCircle2 className="w-3 h-3" /> : null}{a.status || 'Pending'}
                            </span>
                            {canAttest && a.status !== 'Attested' && (a.userId === user?.id || isAdmin) && (
                              <Button size="sm" variant="secondary" onClick={() => { setAttestAttendeeId(a.userId === user?.id ? null : a.key); setAttestComment(''); setAttestModalOpen(true); }}>
                                <CheckCircle2 className="w-3.5 h-3.5 mr-1" />Attest
                              </Button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-end gap-2">
                          <div className="flex-1">
                            <SearchableSelect id={`attendee-${a.key}`} label="Attendee" entity="employee" options={userOpts} placeholder="Search user..." value={a.userId} onChange={(v) => assignAttendee(a.key, v)} />
                          </div>
                          <button onClick={() => removeAttendee(a.key)} className="p-2 text-text-muted hover:text-error rounded-md"><X className="w-4 h-4" /></button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </SlidePanel>

      <Modal
        open={attestModalOpen}
        onClose={() => setAttestModalOpen(false)}
        title="Attest Meeting"
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setAttestModalOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleAttest} loading={attesting}>Attest</Button>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-text-muted">Confirm your attestation for this Minutes of Meeting.</p>
          <Input id="attestComment" label="Comment (optional)" placeholder="Add a note..." value={attestComment} onChange={(e) => setAttestComment(e.target.value)} />
        </div>
      </Modal>

      <Modal open={!!deleteId} onClose={() => setDeleteId(null)} title="Delete MoM" footer={<div className="flex justify-end gap-3"><Button variant="secondary" onClick={() => setDeleteId(null)}>Cancel</Button><Button variant="danger" onClick={handleDelete}>Delete</Button></div>}>
        <p className="text-xs text-text-muted">Are you sure you want to delete this Minutes of Meeting? This action cannot be undone.</p>
      </Modal>
    </div>
  )
}
