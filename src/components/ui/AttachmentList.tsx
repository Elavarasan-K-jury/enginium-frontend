'use client'

import { useRef, useState } from 'react'
import { Paperclip, Upload, X, Loader2, ExternalLink } from 'lucide-react'
import { uploadFile } from '@/lib/api'
import { resolveFileUrl } from '@/lib/utils'
import { toast } from '@/components/ui/Toast'
import { DocumentViewer } from '@/components/ui/DocumentViewer'
import type { EcnAttachment } from '@/types'

interface AttachmentListProps {
  attachments?: EcnAttachment[] | null
  onChange?: (attachments: EcnAttachment[]) => void
  label?: string
}

export function AttachmentList({ attachments = [], onChange, label = 'Documents' }: AttachmentListProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [preview, setPreview] = useState<{ url: string; name: string } | null>(null)

  const list = attachments || []

  async function handleFiles(files: FileList | null) {
    if (!files || !files.length || !onChange) return
    setUploading(true)
    try {
      const uploaded: EcnAttachment[] = []
      for (const file of Array.from(files)) {
        const res = await uploadFile(file)
        uploaded.push({
          name: res.originalName || file.name,
          url: res.url,
          key: res.key,
          mimetype: res.mimetype,
          size: res.size,
        })
      }
      onChange([...list, ...uploaded])
    } catch {
      toast.error('Failed to upload attachment')
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-text-muted">{label}</span>
        {onChange && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline disabled:opacity-60"
          >
            {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            {uploading ? 'Uploading…' : 'Upload'}
          </button>
        )}
      </div>
      <input ref={inputRef} type="file" multiple className="hidden" onChange={(e) => handleFiles(e.target.files)} />
      {list.length === 0 ? (
        <p className="text-xs text-text-muted">No documents attached.</p>
      ) : (
        <div className="space-y-1.5">
          {list.map((a, i) => (
            <div key={`${a.url}-${i}`} className="flex items-center gap-2 rounded-md border border-border bg-surface px-2 py-1.5">
              <Paperclip className="w-3.5 h-3.5 text-text-muted shrink-0" />
              <button
                type="button"
                onClick={() => setPreview({ url: a.url, name: a.name })}
                className="flex-1 text-left text-xs text-text-primary truncate hover:text-primary"
              >
                {a.name}
              </button>
              <a href={resolveFileUrl(a.url)} target="_blank" rel="noreferrer" className="p-1 text-text-muted hover:text-primary rounded">
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              {onChange && (
                <button type="button" onClick={() => onChange(list.filter((_, idx) => idx !== i))} className="p-1 text-text-muted hover:text-error rounded">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <DocumentViewer open={!!preview} url={preview?.url} title={preview?.name} onClose={() => setPreview(null)} />
    </div>
  )
}
