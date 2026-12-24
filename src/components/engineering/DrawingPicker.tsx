'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { toast } from '@/components/ui/Toast'
import { browseDrawings, getDrawingTree, searchDrawings } from '@/lib/api'
import { formatFileSize } from '@/lib/utils'
import { ChevronDown, ChevronRight, FileText, FolderOpen, Search, X } from 'lucide-react'
import type { Drawing, DrawingBrowseResponse, DrawingFolder, DrawingFolderNode } from '@/types'

interface DrawingPickerProps {
  open: boolean
  onClose: () => void
  onSelect: (drawing: Drawing) => void
  title?: string
}

function errorMessage(err: unknown, fallback: string) {
  const error = err as { response?: { data?: { message?: string } }; message?: string }
  return error?.response?.data?.message || error?.message || fallback
}

function matchesDrawingSearch(drawing: Drawing, query: string) {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return [drawing.fileName, drawing.name, drawing.drawingNo, drawing.revision]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(q))
}

export function DrawingPicker(props: DrawingPickerProps) {
  if (!props.open) return null
  return <DrawingPickerContent {...props} />
}

function DrawingPickerContent({ open, onClose, onSelect, title = 'Choose Drawing' }: DrawingPickerProps) {
  const [tree, setTree] = useState<DrawingFolderNode[]>([])
  const [rootDrawings, setRootDrawings] = useState<Drawing[]>([])
  const [loadingRoot, setLoadingRoot] = useState(true)
  const [search, setSearch] = useState('')
  const [searchResults, setSearchResults] = useState<Drawing[]>([])
  const [searching, setSearching] = useState(false)
  const [rootSearch, setRootSearch] = useState('')

  useEffect(() => {
    if (!open) return
    let cancelled = false
    getDrawingTree()
      .then((rows) => { if (!cancelled) setTree(rows) })
      .catch((err) => {
        if (cancelled) return
        setTree([])
        toast.error(errorMessage(err, 'Failed to load folders'))
      })
    browseDrawings(null)
      .then((res) => { if (!cancelled) setRootDrawings(res.drawings) })
      .catch((err) => {
        if (cancelled) return
        setRootDrawings([])
        toast.error(errorMessage(err, 'Failed to load drawings'))
      })
      .finally(() => { if (!cancelled) setLoadingRoot(false) })
    return () => { cancelled = true }
  }, [open])

  useEffect(() => {
    if (!open) return
    const q = search.trim()
    if (!q) return
    let cancelled = false
    const timer = setTimeout(() => {
      searchDrawings(q)
        .then((rows) => { if (!cancelled) setSearchResults(rows) })
        .catch((err) => {
          if (cancelled) return
          setSearchResults([])
          toast.error(errorMessage(err, 'Failed to search drawings'))
        })
        .finally(() => { if (!cancelled) setSearching(false) })
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [open, search])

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

  function choose(drawing: Drawing) {
    onSelect(drawing)
    onClose()
  }

  const isSearching = search.trim().length > 0
  const visibleRootDrawings = rootDrawings.filter((drawing) => matchesDrawingSearch(drawing, rootSearch))

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="lg"
      footer={<div className="flex justify-end"><Button variant="secondary" onClick={onClose}>Close</Button></div>}
    >
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            id="drawing-picker-search"
            placeholder="Search all attachments by name, drawing no or revision..."
            value={search}
            onChange={(e) => handleSearchChange(e.target.value)}
            className="pl-8 pr-8"
          />
          {search && (
            <button type="button" onClick={() => handleSearchChange('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-error" title="Clear search">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="rounded-lg border border-border min-h-[300px] max-h-[440px] overflow-y-auto">
          {isSearching ? (
            searching ? (
              <p className="text-xs text-text-muted p-4 text-center">Searching...</p>
            ) : searchResults.length === 0 ? (
              <p className="text-xs text-text-muted p-4 text-center">No drawings match your search</p>
            ) : (
              <div className="divide-y divide-border">
                {searchResults.map((drawing) => (
                  <DrawingPickerRow key={drawing.id} drawing={drawing} subtitle={drawing.folderPath || 'All Drawings'} onSelect={() => choose(drawing)} />
                ))}
              </div>
            )
          ) : (
            <div>
              {tree.length > 0 && (
                <div className="border-b border-border">
                  <p className="px-3 pt-2.5 pb-1.5 text-[11px] font-semibold text-text-muted">Folders</p>
                  {tree.map((folder) => (
                    <PickerFolderAccordion key={folder.id} folder={folder} depth={0} onSelect={choose} />
                  ))}
                </div>
              )}

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-2.5 pb-1.5">
                  <p className="text-[11px] font-semibold text-text-muted">
                    Attachments in All Drawings ({visibleRootDrawings.length}{rootSearch.trim() ? ` of ${rootDrawings.length}` : ''})
                  </p>
                  <div className="relative w-full sm:w-44">
                    <Search className="w-3 h-3 text-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      value={rootSearch}
                      onChange={(e) => setRootSearch(e.target.value)}
                      placeholder="Search attachments..."
                      className="w-full rounded-md border border-border bg-surface pl-7 pr-7 py-1 text-[11px] text-text-primary placeholder:text-text-muted/50 focus:border-primary focus:outline-none"
                    />
                    {rootSearch && (
                      <button type="button" onClick={() => setRootSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-error" title="Clear search">
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
                {loadingRoot ? (
                  <p className="text-xs text-text-muted p-4 text-center">Loading...</p>
                ) : visibleRootDrawings.length === 0 ? (
                  <p className="text-xs text-text-muted p-4 text-center">
                    {rootDrawings.length === 0 ? 'This folder is empty' : 'No attachments match your search'}
                  </p>
                ) : (
                  <div className="divide-y divide-border">
                    {visibleRootDrawings.map((drawing) => (
                      <DrawingPickerRow key={drawing.id} drawing={drawing} onSelect={() => choose(drawing)} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}

function PickerFolderAccordion({ folder, depth, onSelect }: { folder: DrawingFolder; depth: number; onSelect: (drawing: Drawing) => void }) {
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
  }, [open, folder.id])

  function toggleOpen() {
    if (!open) setLoading(true)
    setOpen((prev) => !prev)
  }

  const drawings = data?.drawings || []
  const visibleDrawings = drawings.filter((drawing) => matchesDrawingSearch(drawing, attachmentSearch))

  return (
    <div className={depth > 0 ? 'border-t border-border/70' : ''}>
      <button
        type="button"
        onClick={toggleOpen}
        className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-sidebar-hover transition-colors"
        style={{ paddingLeft: `${12 + depth * 14}px` }}
      >
        {open ? <ChevronDown className="w-3.5 h-3.5 text-text-muted shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-text-muted shrink-0" />}
        <FolderOpen className="w-4 h-4 text-warning shrink-0" />
        <span className="text-xs font-medium text-text-primary truncate">{folder.name}</span>
      </button>

      {open && (
        <div className="bg-background/40 border-t border-border/70">
          {loading && !data ? (
            <p className="text-xs text-text-muted p-3 text-center">Loading...</p>
          ) : (
            <>
              {(data?.folders || []).map((child) => (
                <PickerFolderAccordion key={child.id} folder={child} depth={depth + 1} onSelect={onSelect} />
              ))}

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-2 pb-1.5" style={{ paddingLeft: `${12 + (depth + 1) * 14}px` }}>
                  <p className="text-[11px] font-medium text-text-muted">
                    Attachments ({visibleDrawings.length}{attachmentSearch.trim() ? ` of ${drawings.length}` : ''})
                  </p>
                  <div className="relative w-full sm:w-40">
                    <Search className="w-3 h-3 text-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      value={attachmentSearch}
                      onChange={(e) => setAttachmentSearch(e.target.value)}
                      placeholder="Search attachments..."
                      className="w-full rounded-md border border-border bg-surface pl-7 pr-7 py-1 text-[11px] text-text-primary placeholder:text-text-muted/50 focus:border-primary focus:outline-none"
                    />
                    {attachmentSearch && (
                      <button type="button" onClick={() => setAttachmentSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-error" title="Clear search">
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
                {visibleDrawings.length === 0 ? (
                  <p className="text-xs text-text-muted px-3 py-3 text-center">
                    {drawings.length === 0 ? 'This folder is empty' : 'No attachments match your search'}
                  </p>
                ) : (
                  <div className="divide-y divide-border/70">
                    {visibleDrawings.map((drawing) => (
                      <DrawingPickerRow key={drawing.id} drawing={drawing} onSelect={() => onSelect(drawing)} />
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function DrawingPickerRow({ drawing, subtitle, onSelect }: { drawing: Drawing; subtitle?: string; onSelect: () => void }) {
  return (
    <div className="flex items-center gap-2.5 px-3 py-2.5 hover:bg-sidebar-hover transition-colors">
      <FileText className="w-4 h-4 text-primary shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-text-primary truncate" title={drawing.fileName}>{drawing.fileName}</p>
        <p className="text-[11px] text-text-muted truncate">
          {[drawing.drawingNo, drawing.revision ? `Rev ${drawing.revision}` : null, formatFileSize(drawing.size), subtitle].filter(Boolean).join(' · ')}
        </p>
      </div>
      <Button size="sm" variant="secondary" onClick={onSelect}>Select</Button>
    </div>
  )
}
