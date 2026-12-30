'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Card, CardContent, CardHeader } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Modal } from '@/components/ui/Modal'
import { toast } from '@/components/ui/Toast'
import { useDrawingStore } from '@/store/drawingStore'
import { useAuthStore } from '@/store/authStore'
import { useCapabilityStore } from '@/store/capabilityStore'
import { useFeatureNames } from '@/hooks/useFeatureNames'
import { browseDrawings, searchDrawings } from '@/lib/api'
import { formatFileSize, resolveFileUrl } from '@/lib/utils'
import { ArrowRightLeft, ChevronDown, ChevronRight, FileText, FolderOpen, Pencil, Plus, Search, Trash2, Upload, X } from 'lucide-react'
import type { Drawing, DrawingBrowseResponse, DrawingFolder, DrawingFolderNode, DrawingFolderSummary } from '@/types'

function errorMessage(err: unknown, fallback: string) {
  const error = err as { response?: { data?: { message?: string } }; message?: string }
  return error?.response?.data?.message || error?.message || fallback
}

function splitFileName(fileName: string): { base: string; extension: string } {
  const idx = fileName.lastIndexOf('.')
  if (idx <= 0) return { base: fileName, extension: '' }
  return { base: fileName.slice(0, idx), extension: fileName.slice(idx).toLowerCase() }
}

function collectNodeIds(node: DrawingFolderNode): string[] {
  return [node.id, ...node.children.flatMap(collectNodeIds)]
}

function matchesAttachmentSearch(drawing: Drawing, query: string) {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return [drawing.fileName, drawing.name, drawing.drawingNo, drawing.revision]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(q))
}

type FolderModalState = { mode: 'create' | 'rename' | 'move'; folder?: DrawingFolder }
type DrawingModalState = { mode: 'upload' | 'rename'; drawing?: Drawing }

interface DrawingAttachmentTableProps {
  items: Drawing[]
  showPath?: boolean
  canEdit?: boolean
  canDelete?: boolean
  onEdit?: (drawing: Drawing) => void
  onDelete?: (drawing: Drawing) => void
}

function DrawingAttachmentTable({ items, showPath = false, canEdit = false, canDelete = false, onEdit, onDelete }: DrawingAttachmentTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-border">
            <th className="px-3 py-2 text-left font-medium text-text-muted">Attachment</th>
            <th className="px-3 py-2 text-left font-medium text-text-muted">Drawing No</th>
            <th className="px-3 py-2 text-left font-medium text-text-muted">Revision</th>
            {showPath && <th className="px-3 py-2 text-left font-medium text-text-muted">Folder</th>}
            <th className="px-3 py-2 text-left font-medium text-text-muted">Size</th>
            <th className="px-3 py-2 text-left font-medium text-text-muted">Uploaded</th>
            {(canEdit || canDelete) && <th className="px-3 py-2 text-right font-medium text-text-muted">Actions</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {items.map((drawing) => (
            <tr key={drawing.id} className="hover:bg-sidebar-hover transition-colors">
              <td className="px-3 py-2">
                <a
                  href={resolveFileUrl(drawing.url)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-primary hover:underline font-medium max-w-[260px]"
                  title={drawing.fileName}
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{drawing.fileName}</span>
                </a>
              </td>
              <td className="px-3 py-2 text-text-muted">{drawing.drawingNo || '-'}</td>
              <td className="px-3 py-2 text-text-muted">{drawing.revision || '-'}</td>
              {showPath && <td className="px-3 py-2 text-text-muted">{drawing.folderPath || 'All Drawings'}</td>}
              <td className="px-3 py-2 text-text-muted whitespace-nowrap">{formatFileSize(drawing.size)}</td>
              <td className="px-3 py-2 text-text-muted whitespace-nowrap">{drawing.createdAt ? new Date(drawing.createdAt).toLocaleDateString() : '-'}</td>
              {(canEdit || canDelete) && (
                <td className="px-3 py-2">
                  <div className="flex items-center justify-end gap-1">
                    {canEdit && onEdit && (
                      <button type="button" onClick={() => onEdit(drawing)} className="p-1.5 text-text-muted hover:text-primary rounded-lg hover:bg-sidebar-hover" title="Rename / edit metadata">
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {canDelete && onDelete && (
                      <button type="button" onClick={() => onDelete(drawing)} className="p-1.5 text-text-muted hover:text-error rounded-lg hover:bg-sidebar-hover" title="Delete drawing">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

interface FolderAccordionProps {
  folder: DrawingFolder
  depth: number
  refreshVersion: number
  canEdit: boolean
  canDelete: boolean
  onRenameFolder: (folder: DrawingFolder) => void
  onMoveFolder: (folder: DrawingFolder) => void
  onDeleteFolder: (folder: DrawingFolder) => void
  onEditDrawing: (drawing: Drawing) => void
  onDeleteDrawing: (drawing: Drawing) => void
}

function FolderAccordion({
  folder,
  depth,
  refreshVersion,
  canEdit,
  canDelete,
  onRenameFolder,
  onMoveFolder,
  onDeleteFolder,
  onEditDrawing,
  onDeleteDrawing,
}: FolderAccordionProps) {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<DrawingBrowseResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [attachmentSearch, setAttachmentSearch] = useState('')

  useEffect(() => {
    if (!open) return
    let cancelled = false
    browseDrawings(folder.id)
      .then((res) => { if (!cancelled) setData(res) })
      .catch((err) => {
        if (cancelled) return
        toast.error(errorMessage(err, 'Failed to load folder attachments'))
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [open, folder.id, refreshVersion])

  function toggleOpen() {
    if (!open) setLoading(true)
    setOpen((prev) => !prev)
  }

  const drawings = data?.drawings || []
  const visibleDrawings = drawings.filter((drawing) => matchesAttachmentSearch(drawing, attachmentSearch))

  return (
    <div className={`rounded-lg border border-border bg-surface-muted/30 overflow-hidden ${depth > 0 ? 'mt-2' : ''}`}>
      <div className="flex items-center gap-2 p-3">
        <button type="button" onClick={toggleOpen} className="flex items-center gap-2.5 min-w-0 flex-1 text-left">
          {open ? <ChevronDown className="w-4 h-4 text-text-muted shrink-0" /> : <ChevronRight className="w-4 h-4 text-text-muted shrink-0" />}
          <FolderOpen className="w-5 h-5 text-warning shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-text-primary truncate" title={folder.name}>{folder.name}</p>
            <p className="text-[10px] text-text-muted">{open ? 'Click to collapse' : 'Click to view attachments'}</p>
          </div>
        </button>
        <div className="flex items-center gap-0.5 shrink-0">
          {canEdit && (
            <>
              <button type="button" onClick={() => onRenameFolder(folder)} className="p-1 text-text-muted hover:text-primary rounded hover:bg-sidebar-hover" title="Rename folder">
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => onMoveFolder(folder)} className="p-1 text-text-muted hover:text-primary rounded hover:bg-sidebar-hover" title="Move folder">
                <ArrowRightLeft className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          {canDelete && (
            <button type="button" onClick={() => onDeleteFolder(folder)} className="p-1 text-text-muted hover:text-error rounded hover:bg-sidebar-hover" title="Delete folder">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {open && (
        <div className="border-t border-border bg-background/40 px-3 py-3 space-y-3">
          {loading && !data ? (
            <p className="text-xs text-text-muted py-3 text-center">Loading...</p>
          ) : (
            <>
              {(data?.folders || []).length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-medium text-text-muted">Subfolders ({(data?.folders || []).length})</p>
                  {(data?.folders || []).map((child) => (
                    <FolderAccordion
                      key={child.id}
                      folder={child}
                      depth={depth + 1}
                      refreshVersion={refreshVersion}
                      canEdit={canEdit}
                      canDelete={canDelete}
                      onRenameFolder={onRenameFolder}
                      onMoveFolder={onMoveFolder}
                      onDeleteFolder={onDeleteFolder}
                      onEditDrawing={onEditDrawing}
                      onDeleteDrawing={onDeleteDrawing}
                    />
                  ))}
                </div>
              )}

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <p className="text-[11px] font-medium text-text-muted">Attachments ({visibleDrawings.length}{attachmentSearch.trim() ? ` of ${drawings.length}` : ''})</p>
                  <div className="relative w-full sm:w-56">
                    <Search className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={attachmentSearch}
                      onChange={(e) => setAttachmentSearch(e.target.value)}
                      placeholder="Search attachments..."
                      className="w-full rounded-lg border border-border bg-surface pl-8 pr-8 py-1.5 text-xs text-text-primary placeholder:text-text-muted/50 focus:border-primary focus:outline-none"
                    />
                    {attachmentSearch && (
                      <button type="button" onClick={() => setAttachmentSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-error" title="Clear search">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                {visibleDrawings.length === 0 ? (
                  <p className="text-xs text-text-muted py-3 text-center">
                    {drawings.length === 0 ? 'No attachments in this folder.' : 'No attachments match your search.'}
                  </p>
                ) : (
                  <DrawingAttachmentTable
                    items={visibleDrawings}
                    canEdit={canEdit}
                    canDelete={canDelete}
                    onEdit={onEditDrawing}
                    onDelete={onDeleteDrawing}
                  />
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

export default function DrawingsPage() {
  const router = useRouter()
  const can = useAuthStore((s) => s.can)
  const engineeringDrawings = useCapabilityStore((s) => s.engineeringDrawings)
  const { getName } = useFeatureNames()
  const {
    tree, drawings, loading,
    fetchTree, fetchFolder, createFolder, updateFolder, fetchFolderSummary, deleteFolder,
    uploadDrawing, updateDrawing, deleteDrawing,
  } = useDrawingStore()

  const [refreshVersion, setRefreshVersion] = useState(0)
  const [search, setSearch] = useState('')
  const [searchResults, setSearchResults] = useState<Drawing[]>([])
  const [searching, setSearching] = useState(false)
  const [attachmentSearch, setAttachmentSearch] = useState('')

  const [folderModal, setFolderModal] = useState<FolderModalState | null>(null)
  const [folderName, setFolderName] = useState('')
  const [folderParentId, setFolderParentId] = useState('')
  const [folderSaving, setFolderSaving] = useState(false)

  const [folderDelete, setFolderDelete] = useState<{ folder: DrawingFolder; summary: DrawingFolderSummary } | null>(null)
  const [folderDeleting, setFolderDeleting] = useState(false)

  const [drawingModal, setDrawingModal] = useState<DrawingModalState | null>(null)
  const [drawingFile, setDrawingFile] = useState<File | null>(null)
  const [drawingName, setDrawingName] = useState('')
  const [drawingExtension, setDrawingExtension] = useState('')
  const [drawingNo, setDrawingNo] = useState('')
  const [drawingRevision, setDrawingRevision] = useState('')
  const [uploadFolderId, setUploadFolderId] = useState('')
  const [drawingSaving, setDrawingSaving] = useState(false)

  const [drawingDelete, setDrawingDelete] = useState<Drawing | null>(null)
  const [drawingDeleting, setDrawingDeleting] = useState(false)

  useEffect(() => {
    if (!engineeringDrawings) {
      router.replace('/dashboard')
      return
    }
    fetchTree().catch((err) => toast.error(errorMessage(err, 'Failed to load folders')))
    fetchFolder(null).catch((err) => toast.error(errorMessage(err, 'Failed to load drawings')))
  }, [engineeringDrawings, fetchTree, fetchFolder, router])

  useEffect(() => {
    const q = search.trim()
    if (!q) return
    let cancelled = false
    const timer = setTimeout(() => {
      searchDrawings(q)
        .then((rows) => { if (!cancelled) setSearchResults(rows) })
        .catch((err) => {
          if (cancelled) return
          setSearchResults([])
          toast.error(errorMessage(err, 'Failed to search attachments'))
        })
        .finally(() => { if (!cancelled) setSearching(false) })
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [search])

  const isSearching = search.trim().length > 0

  const allFolderOptions = useMemo(() => {
    const options: { value: string; label: string }[] = [{ value: '', label: 'All Drawings (Root)' }]
    const walk = (nodes: DrawingFolderNode[], depth: number) => {
      for (const node of nodes) {
        options.push({ value: node.id, label: `${'— '.repeat(depth)}${node.name}` })
        walk(node.children, depth + 1)
      }
    }
    walk(tree, 0)
    return options
  }, [tree])

  const folderOptionsForMove = useMemo(() => {
    if (folderModal?.mode !== 'move' || !folderModal.folder) return allFolderOptions
    const findNode = (nodes: DrawingFolderNode[], id: string): DrawingFolderNode | null => {
      for (const node of nodes) {
        if (node.id === id) return node
        const child = findNode(node.children, id)
        if (child) return child
      }
      return null
    }
    const node = findNode(tree, folderModal.folder.id)
    const excluded = new Set(node ? collectNodeIds(node) : [folderModal.folder.id])
    const options: { value: string; label: string }[] = [{ value: '', label: 'All Drawings (Root)' }]
    const walk = (nodes: DrawingFolderNode[], depth: number) => {
      for (const item of nodes) {
        if (excluded.has(item.id)) continue
        options.push({ value: item.id, label: `${'— '.repeat(depth)}${item.name}` })
        walk(item.children, depth + 1)
      }
    }
    walk(tree, 0)
    return options
  }, [allFolderOptions, folderModal, tree])

  const visibleRootDrawings = drawings.filter((drawing) => matchesAttachmentSearch(drawing, attachmentSearch))

  async function refreshAll() {
    await fetchFolder(null)
    setRefreshVersion((v) => v + 1)
    const q = search.trim()
    if (q) {
      try {
        setSearchResults(await searchDrawings(q))
      } catch {
        // keep existing results; next search will refresh
      }
    }
  }

  function handleSearchChange(value: string) {
    setSearch(value)
    if (!value.trim()) {
      setSearchResults([])
      setSearching(false)
    } else {
      setSearchResults([])
      setSearching(true)
    }
  }

  function openNewFolder() {
    setFolderName('')
    setFolderParentId('')
    setFolderModal({ mode: 'create' })
  }

  function openRenameFolder(folder: DrawingFolder) {
    setFolderName(folder.name)
    setFolderModal({ mode: 'rename', folder })
  }

  function openMoveFolder(folder: DrawingFolder) {
    setFolderParentId(folder.parentId || '')
    setFolderModal({ mode: 'move', folder })
  }

  async function handleSaveFolder() {
    if (!folderModal) return
    const name = folderName.trim()
    if (folderModal.mode !== 'move' && !name) {
      toast.error('Folder name is required')
      return
    }
    setFolderSaving(true)
    try {
      if (folderModal.mode === 'create') {
        await createFolder(name, folderParentId || null)
        toast.success('Folder created')
      } else if (folderModal.mode === 'rename' && folderModal.folder) {
        await updateFolder(folderModal.folder.id, { name })
        toast.success('Folder renamed')
      } else if (folderModal.mode === 'move' && folderModal.folder) {
        await updateFolder(folderModal.folder.id, { parentId: folderParentId || null })
        toast.success('Folder moved')
      }
      setFolderModal(null)
      await refreshAll()
    } catch (err) {
      toast.error(errorMessage(err, 'Failed to save folder'))
    } finally {
      setFolderSaving(false)
    }
  }

  async function askDeleteFolder(folder: DrawingFolder) {
    try {
      const summary = await fetchFolderSummary(folder.id)
      setFolderDelete({ folder, summary })
    } catch (err) {
      toast.error(errorMessage(err, 'Failed to load folder details'))
    }
  }

  async function handleDeleteFolder() {
    if (!folderDelete) return
    setFolderDeleting(true)
    try {
      await deleteFolder(folderDelete.folder.id)
      setFolderDelete(null)
      await refreshAll()
      toast.success('Folder deleted')
    } catch (err) {
      toast.error(errorMessage(err, 'Failed to delete folder'))
    } finally {
      setFolderDeleting(false)
    }
  }

  function openUploadDrawing() {
    setDrawingFile(null)
    setDrawingName('')
    setDrawingExtension('')
    setDrawingNo('')
    setDrawingRevision('')
    setUploadFolderId('')
    setDrawingModal({ mode: 'upload' })
  }

  function handlePickFile(file: File | null) {
    setDrawingFile(file)
    if (!file) {
      setDrawingName('')
      setDrawingExtension('')
      return
    }
    const { base, extension } = splitFileName(file.name)
    setDrawingName(base)
    setDrawingExtension(extension)
  }

  function openEditDrawing(drawing: Drawing) {
    setDrawingName(drawing.name)
    setDrawingExtension(drawing.extension || '')
    setDrawingNo(drawing.drawingNo || '')
    setDrawingRevision(drawing.revision || '')
    setDrawingModal({ mode: 'rename', drawing })
  }

  async function handleSaveDrawing() {
    if (!drawingModal) return
    const name = drawingName.trim()
    if (drawingModal.mode === 'upload' && !drawingFile) {
      toast.error('Select a file to upload')
      return
    }
    if (!name) {
      toast.error('Drawing name is required')
      return
    }
    setDrawingSaving(true)
    try {
      if (drawingModal.mode === 'upload' && drawingFile) {
        await uploadDrawing({
          file: drawingFile,
          name,
          folderId: uploadFolderId || null,
          drawingNo: drawingNo.trim() || null,
          revision: drawingRevision.trim() || null,
        })
        const targetLabel = allFolderOptions.find((o) => o.value === uploadFolderId)?.label?.replace(/^—\s*/, '') || 'All Drawings (Root)'
        toast.success(`Drawing uploaded to ${targetLabel}`)
      } else if (drawingModal.mode === 'rename' && drawingModal.drawing) {
        await updateDrawing(drawingModal.drawing.id, {
          name,
          drawingNo: drawingNo.trim() || null,
          revision: drawingRevision.trim() || null,
        })
        toast.success('Drawing updated')
      }
      setDrawingModal(null)
      await refreshAll()
    } catch (err) {
      toast.error(errorMessage(err, 'Failed to save drawing'))
    } finally {
      setDrawingSaving(false)
    }
  }

  async function handleDeleteDrawing() {
    if (!drawingDelete) return
    setDrawingDeleting(true)
    try {
      await deleteDrawing(drawingDelete.id)
      setDrawingDelete(null)
      await refreshAll()
      toast.success('Drawing deleted')
    } catch (err) {
      toast.error(errorMessage(err, 'Failed to delete drawing'))
    } finally {
      setDrawingDeleting(false)
    }
  }

  function closeFolderModal() {
    if (folderModal?.mode === 'create') setFolderParentId('')
    if (folderModal?.mode === 'move' && folderModal.folder) setFolderParentId(folderModal.folder.parentId || '')
    setFolderModal(null)
  }

  if (!engineeringDrawings) return null

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs text-text-muted">
        <span>Dashboard</span><span>/</span><span>Engineering / Planning</span><span>/</span><span className="text-text-primary font-medium">{getName('drawings')}</span>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-lg font-bold text-text-primary">{getName('drawings')}</h1>
              <p className="text-sm text-text-muted mt-0.5">Folder-based drawing library</p>
            </div>
            <div className="flex items-center gap-2">
              {can('ENGINEERING_DRAWING_CREATE') && (
                <>
                  <Button variant="secondary" size="sm" onClick={openNewFolder}><Plus className="w-4 h-4 mr-1" />New Folder</Button>
                  <Button size="sm" onClick={openUploadDrawing}><Upload className="w-4 h-4 mr-1" />Upload Drawing</Button>
                </>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="text-xs font-medium text-text-primary">All Drawings</div>
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Search all attachments..."
                className="w-full rounded-lg border border-border bg-surface pl-8 pr-8 py-1.5 text-xs text-text-primary placeholder:text-text-muted/50 focus:border-primary focus:outline-none"
              />
              {search && (
                <button type="button" onClick={() => handleSearchChange('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-error" title="Clear search">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {isSearching ? (
            <div>
              <h3 className="text-xs font-semibold text-text-primary mb-2">Search Results</h3>
              {searching ? (
                <p className="text-xs text-text-muted py-6 text-center">Searching...</p>
              ) : searchResults.length === 0 ? (
                <p className="text-xs text-text-muted py-6 text-center">No attachments match &ldquo;{search.trim()}&rdquo;</p>
              ) : (
                <DrawingAttachmentTable
                  items={searchResults}
                  showPath
                  canEdit={can('ENGINEERING_DRAWING_EDIT')}
                  canDelete={can('ENGINEERING_DRAWING_DELETE')}
                  onEdit={openEditDrawing}
                  onDelete={setDrawingDelete}
                />
              )}
            </div>
          ) : (
            <>
              <div className="mb-5">
                <h3 className="text-xs font-semibold text-text-primary mb-2">Folders ({tree.length})</h3>
                {tree.length === 0 ? (
                  <p className="text-xs text-text-muted py-2">No folders yet. Create a folder or upload a drawing.</p>
                ) : (
                  <div className="space-y-2">
                    {tree.map((folder) => (
                      <FolderAccordion
                        key={folder.id}
                        folder={folder}
                        depth={0}
                        refreshVersion={refreshVersion}
                        canEdit={can('ENGINEERING_DRAWING_EDIT')}
                        canDelete={can('ENGINEERING_DRAWING_DELETE')}
                        onRenameFolder={openRenameFolder}
                        onMoveFolder={openMoveFolder}
                        onDeleteFolder={askDeleteFolder}
                        onEditDrawing={openEditDrawing}
                        onDeleteDrawing={setDrawingDelete}
                      />
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <h3 className="text-xs font-semibold text-text-primary">Attachments in All Drawings ({visibleRootDrawings.length}{attachmentSearch.trim() ? ` of ${drawings.length}` : ''})</h3>
                  <div className="relative w-full sm:w-56">
                    <Search className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={attachmentSearch}
                      onChange={(e) => setAttachmentSearch(e.target.value)}
                      placeholder="Search attachments..."
                      className="w-full rounded-lg border border-border bg-surface pl-8 pr-8 py-1.5 text-xs text-text-primary placeholder:text-text-muted/50 focus:border-primary focus:outline-none"
                    />
                    {attachmentSearch && (
                      <button type="button" onClick={() => setAttachmentSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-error" title="Clear search">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                {loading && drawings.length === 0 ? (
                  <p className="text-xs text-text-muted py-6 text-center">Loading...</p>
                ) : visibleRootDrawings.length === 0 ? (
                  <p className="text-xs text-text-muted py-6 text-center">
                    {drawings.length === 0 ? 'No attachments in All Drawings. Upload a drawing or open a folder.' : 'No attachments match your search.'}
                  </p>
                ) : (
                  <DrawingAttachmentTable
                    items={visibleRootDrawings}
                    canEdit={can('ENGINEERING_DRAWING_EDIT')}
                    canDelete={can('ENGINEERING_DRAWING_DELETE')}
                    onEdit={openEditDrawing}
                    onDelete={setDrawingDelete}
                  />
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Modal
        open={!!folderModal}
        onClose={closeFolderModal}
        title={folderModal?.mode === 'create' ? 'New Folder' : folderModal?.mode === 'rename' ? 'Rename Folder' : 'Move Folder'}
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={closeFolderModal}>Cancel</Button>
            <Button onClick={handleSaveFolder} loading={folderSaving}>
              {folderModal?.mode === 'create' ? 'Create' : folderModal?.mode === 'rename' ? 'Save' : 'Move'}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          {folderModal?.mode !== 'move' && (
            <Input
              id="drawingFolderName"
              label="Folder Name *"
              placeholder="e.g. Brackets"
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSaveFolder() }}
            />
          )}
          {(folderModal?.mode === 'create' || folderModal?.mode === 'move') && (
            <Select
              id="drawingFolderLocation"
              label="Location"
              options={folderModal?.mode === 'move' ? folderOptionsForMove : allFolderOptions}
              value={folderParentId}
              onChange={(e) => setFolderParentId(e.target.value)}
            />
          )}
        </div>
      </Modal>

      <Modal
        open={!!folderDelete}
        onClose={() => { if (!folderDeleting) setFolderDelete(null) }}
        title="Delete Folder"
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setFolderDelete(null)} disabled={folderDeleting}>Cancel</Button>
            <Button variant="danger" onClick={handleDeleteFolder} loading={folderDeleting}>Delete</Button>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-text-primary">
            Delete folder <span className="font-semibold">{folderDelete?.folder.name}</span> and everything inside it?
          </p>
          {folderDelete && (folderDelete.summary.folderCount > 0 || folderDelete.summary.drawingCount > 0) ? (
            <div className="rounded-lg border border-error/20 bg-error/5 p-3 text-xs text-text-primary space-y-1">
              <p>This will also delete:</p>
              {folderDelete.summary.folderCount > 0 && <p>• {folderDelete.summary.folderCount} subfolder{folderDelete.summary.folderCount === 1 ? '' : 's'}</p>}
              {folderDelete.summary.drawingCount > 0 && <p>• {folderDelete.summary.drawingCount} drawing{folderDelete.summary.drawingCount === 1 ? '' : 's'}</p>}
              <p className="text-text-muted">Files remain in storage but are removed from the drawing library.</p>
            </div>
          ) : (
            <p className="text-xs text-text-muted">This folder is empty.</p>
          )}
        </div>
      </Modal>

      <Modal
        open={!!drawingModal}
        onClose={() => { if (!drawingSaving) setDrawingModal(null) }}
        title={drawingModal?.mode === 'upload' ? 'Upload Drawing' : 'Edit Drawing'}
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setDrawingModal(null)} disabled={drawingSaving}>Cancel</Button>
            <Button onClick={handleSaveDrawing} loading={drawingSaving}>{drawingModal?.mode === 'upload' ? 'Upload' : 'Save'}</Button>
          </div>
        }
      >
        <div className="space-y-3">
          {drawingModal?.mode === 'upload' && (
            <>
              <div>
                <label htmlFor="drawingUploadFile" className="block text-sm font-medium text-text-primary mb-1">File *</label>
                <input
                  id="drawingUploadFile"
                  type="file"
                  accept=".pdf,.dwg,.dxf,.step,.stp,.igs,.iges,.stl,.png,.jpg,.jpeg,.bmp,.tif,.tiff"
                  onChange={(e) => handlePickFile(e.target.files?.[0] || null)}
                  className="block w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-text-primary file:mr-3 file:rounded file:border-0 file:bg-primary/10 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-primary"
                />
              </div>
              <Select
                id="drawingUploadFolder"
                label="Folder *"
                options={allFolderOptions}
                value={uploadFolderId}
                onChange={(e) => setUploadFolderId(e.target.value)}
              />
              {drawingFile && (
                <div>
                  <label htmlFor="drawingUploadName" className="block text-sm font-medium text-text-primary mb-1">Drawing Name *</label>
                  <div className="flex rounded-lg border border-border bg-surface overflow-hidden focus-within:border-primary">
                    <input
                      id="drawingUploadName"
                      value={drawingName}
                      onChange={(e) => setDrawingName(e.target.value)}
                      placeholder="Drawing name"
                      className="flex-1 min-w-0 bg-transparent px-3 py-2 text-sm text-text-primary focus:outline-none"
                    />
                    {drawingExtension && (
                      <span className="inline-flex items-center px-3 text-sm text-text-muted bg-surface-muted border-l border-border select-none">{drawingExtension}</span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-text-muted">The name is editable; the file format stays locked to the uploaded file.</p>
                </div>
              )}
            </>
          )}

          {drawingModal?.mode === 'rename' && (
            <div>
              <label htmlFor="drawingEditName" className="block text-sm font-medium text-text-primary mb-1">Drawing Name *</label>
              <div className="flex rounded-lg border border-border bg-surface overflow-hidden focus-within:border-primary">
                <input
                  id="drawingEditName"
                  value={drawingName}
                  onChange={(e) => setDrawingName(e.target.value)}
                  placeholder="Drawing name"
                  className="flex-1 min-w-0 bg-transparent px-3 py-2 text-sm text-text-primary focus:outline-none"
                />
                {drawingExtension && (
                  <span className="inline-flex items-center px-3 text-sm text-text-muted bg-surface-muted border-l border-border select-none">{drawingExtension}</span>
                )}
              </div>
              <p className="mt-1 text-[11px] text-text-muted">The file format ({drawingExtension || 'none'}) cannot be changed.</p>
            </div>
          )}

          {(drawingModal?.mode === 'upload' || drawingModal?.mode === 'rename') && (
            <div className="grid grid-cols-2 gap-3">
              <Input id="drawingMetaNo" label="Drawing No" placeholder="e.g. DWG-001" value={drawingNo} onChange={(e) => setDrawingNo(e.target.value)} />
              <Input id="drawingMetaRevision" label="Revision" placeholder="e.g. A" value={drawingRevision} onChange={(e) => setDrawingRevision(e.target.value)} />
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={!!drawingDelete}
        onClose={() => { if (!drawingDeleting) setDrawingDelete(null) }}
        title="Delete Drawing"
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setDrawingDelete(null)} disabled={drawingDeleting}>Cancel</Button>
            <Button variant="danger" onClick={handleDeleteDrawing} loading={drawingDeleting}>Delete</Button>
          </div>
        }
      >
        <p className="text-sm text-text-primary">
          Delete drawing <span className="font-semibold">{drawingDelete?.fileName}</span>? Existing product, part and process attachments that reference this file will keep working.
        </p>
      </Modal>
    </div>
  )
}
