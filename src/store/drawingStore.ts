import { create } from 'zustand'
import * as api from '@/lib/api'
import type { Drawing, DrawingBrowseResponse, DrawingFolder, DrawingFolderNode, DrawingFolderSummary } from '@/types'

interface CreateDrawingWithUploadInput {
  file: File
  name: string
  folderId: string | null
  drawingNo?: string | null
  revision?: string | null
}

interface DrawingStore {
  tree: DrawingFolderNode[]
  currentFolder: DrawingFolder | null
  breadcrumbs: { id: string; name: string }[]
  folders: DrawingFolder[]
  drawings: Drawing[]
  loading: boolean

  fetchTree: () => Promise<void>
  fetchFolder: (folderId?: string | null) => Promise<DrawingBrowseResponse>
  createFolder: (name: string, parentId?: string | null) => Promise<DrawingFolder>
  updateFolder: (id: string, payload: { name?: string | null; parentId?: string | null }) => Promise<DrawingFolder>
  fetchFolderSummary: (id: string) => Promise<DrawingFolderSummary>
  deleteFolder: (id: string) => Promise<DrawingFolderSummary>
  uploadDrawing: (input: CreateDrawingWithUploadInput) => Promise<Drawing>
  updateDrawing: (id: string, payload: api.UpdateDrawingPayload) => Promise<Drawing>
  deleteDrawing: (id: string) => Promise<void>
}

export const useDrawingStore = create<DrawingStore>((set) => ({
  tree: [],
  currentFolder: null,
  breadcrumbs: [],
  folders: [],
  drawings: [],
  loading: false,

  fetchTree: async () => {
    const tree = await api.getDrawingTree()
    set({ tree })
  },

  fetchFolder: async (folderId = null) => {
    set({ loading: true })
    try {
      const res = await api.browseDrawings(folderId)
      set({
        currentFolder: res.folder,
        breadcrumbs: res.breadcrumbs,
        folders: res.folders,
        drawings: res.drawings,
      })
      return res
    } finally {
      set({ loading: false })
    }
  },

  createFolder: async (name, parentId = null) => {
    const folder = await api.createDrawingFolder({ name, parentId })
    const tree = await api.getDrawingTree()
    set({ tree })
    return folder
  },

  updateFolder: async (id, payload) => {
    const folder = await api.updateDrawingFolder(id, payload)
    const tree = await api.getDrawingTree()
    set({ tree })
    return folder
  },

  fetchFolderSummary: async (id) => api.getDrawingFolderSummary(id),

  deleteFolder: async (id) => {
    const summary = await api.deleteDrawingFolder(id)
    const tree = await api.getDrawingTree()
    set({ tree })
    return summary
  },

  uploadDrawing: async ({ file, name, folderId, drawingNo, revision }) => {
    const uploaded = await api.uploadFile(file)
    return api.createDrawing({
      name,
      folderId,
      originalName: file.name,
      fileKey: uploaded.key,
      url: uploaded.url,
      mimetype: uploaded.mimetype,
      size: uploaded.size,
      drawingNo: drawingNo || null,
      revision: revision || null,
    })
  },

  updateDrawing: async (id, payload) => api.updateDrawing(id, payload),

  deleteDrawing: async (id) => {
    await api.deleteDrawing(id)
  },
}))
