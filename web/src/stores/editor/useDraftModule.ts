// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 lin-snow

import { ref, watch, type Ref } from 'vue'
import { ImageLayout } from '@/enums/enums'
import { localStg } from '@/utils/storage'
import type {
  EditorDraft,
  ExtensionToAdd,
  LocationToAdd,
  SavedEditorDraft,
  Translate,
  TweetToAdd,
  WebsiteToAdd,
} from './types'

const EDITOR_DRAFT_STORAGE_KEY = 'editor_echo_draft_v1'
const EDITOR_DRAFT_BOX_STORAGE_KEY = 'editor_echo_draft_box_v1'
const EDITOR_DRAFT_BOX_MAX = 5
const EDITOR_DRAFT_TTL_MS = 24 * 60 * 60 * 1000
const EDITOR_DRAFT_SAVE_DEBOUNCE_MS = 600

type DraftModuleDeps = {
  echoToAdd: Ref<App.Api.AXOXE.EchoToAdd>
  filesToAdd: Ref<App.Api.AXOXE.FileToAdd[]>
  websiteToAdd: Ref<WebsiteToAdd>
  videoURL: Ref<string>
  musicURL: Ref<string>
  githubRepo: Ref<string>
  extensionToAdd: Ref<ExtensionToAdd>
  locationToAdd: Ref<LocationToAdd>
  tweetToAdd: Ref<TweetToAdd>
  tagToAdd: Ref<string[]>
  isUpdateMode: Readonly<Ref<boolean>>
  resetAttachments: (files: App.Api.AXOXE.FileToAdd[]) => void
  t: Translate
}

export function useDraftModule(deps: DraftModuleDeps) {
  const {
    echoToAdd,
    filesToAdd,
    websiteToAdd,
    videoURL,
    musicURL,
    githubRepo,
    extensionToAdd,
    locationToAdd,
    tweetToAdd,
    tagToAdd,
    isUpdateMode,
    resetAttachments,
  } = deps

  const isRestoringDraft = ref<boolean>(false)
  const draftRestored = ref<boolean>(false)
  const lastSavedAt = ref<number | null>(null)
  const savedDrafts = ref<SavedEditorDraft[]>([])
  const hasBoundDraftFlushListeners = ref<boolean>(false)
  let draftTimer: ReturnType<typeof setTimeout> | null = null

  const currentUserScope = () => localStg.getItem<string>('current_user_id') || 'anonymous'

  const draftStorageKey = () => `${EDITOR_DRAFT_STORAGE_KEY}:${currentUserScope()}`
  const draftBoxStorageKey = () => `${EDITOR_DRAFT_BOX_STORAGE_KEY}:${currentUserScope()}`

  const loadDraftBox = () => {
    const raw = localStg.getItem<SavedEditorDraft[]>(draftBoxStorageKey())
    savedDrafts.value = Array.isArray(raw) ? raw.slice(0, EDITOR_DRAFT_BOX_MAX) : []
  }

  const persistDraftBox = (list: SavedEditorDraft[]) => {
    const trimmed = list.slice(0, EDITOR_DRAFT_BOX_MAX)
    savedDrafts.value = trimmed
    localStg.setItem(draftBoxStorageKey(), trimmed)
  }

  const summarizeDraftTitle = (draft: EditorDraft): string => {
    const firstLine = (draft.echoToAdd.content || '')
      .split(/\r?\n/)
      .map((line) => line.replace(/^[#>\s\-*+`]+/, '').trim())
      .find(Boolean)
    if (firstLine) {
      return firstLine.length > 32 ? `${firstLine.slice(0, 32)}…` : firstLine
    }
    if (draft.filesToAdd.length > 0) return `[${draft.filesToAdd.length}]`
    return String(deps.t('editor.draftUntitled'))
  }

  const buildSnapshot = (): EditorDraft => ({
    savedAt: Date.now(),
    echoToAdd: {
      content: echoToAdd.value.content || '',
      private: !!echoToAdd.value.private,
      layout: echoToAdd.value.layout || ImageLayout.WATERFALL,
    },
    filesToAdd: filesToAdd.value.map((file) => ({
      id: file.id,
      url: file.url || '',
      storage_type: file.storage_type,
      category: file.category,
      content_type: file.content_type,
      key: file.key,
      size: file.size,
      width: file.width,
      height: file.height,
    })),
    websiteToAdd: {
      title: websiteToAdd.value.title || '',
      site: websiteToAdd.value.site || '',
      description: websiteToAdd.value.description || '',
      image: websiteToAdd.value.image || '',
      favicon: websiteToAdd.value.favicon || '',
      siteName: websiteToAdd.value.siteName || '',
    },
    videoURL: videoURL.value || '',
    musicURL: musicURL.value || '',
    githubRepo: githubRepo.value || '',
    extensionToAdd: {
      extension: extensionToAdd.value.extension || '',
      extension_type: extensionToAdd.value.extension_type || '',
    },
    locationToAdd: {
      latitude: locationToAdd.value.latitude,
      longitude: locationToAdd.value.longitude,
      placeholder: locationToAdd.value.placeholder || '',
    },
    tweetToAdd: {
      url: tweetToAdd.value.url || '',
      username: tweetToAdd.value.username || '',
      statusId: tweetToAdd.value.statusId || '',
    },
    tagToAdd: Array.isArray(tagToAdd.value) ? [...tagToAdd.value] : [],
  })

  const applyDraftSnapshot = (draft: EditorDraft) => {
    isRestoringDraft.value = true
    try {
      echoToAdd.value = {
        content: draft.echoToAdd?.content || '',
        private: !!draft.echoToAdd?.private,
        layout: draft.echoToAdd?.layout || ImageLayout.WATERFALL,
      }
      resetAttachments(draft.filesToAdd || [])
      websiteToAdd.value = {
        title: draft.websiteToAdd?.title || '',
        site: draft.websiteToAdd?.site || '',
        description: draft.websiteToAdd?.description || '',
        image: draft.websiteToAdd?.image || '',
        favicon: draft.websiteToAdd?.favicon || '',
        siteName: draft.websiteToAdd?.siteName || '',
      }
      videoURL.value = draft.videoURL || ''
      musicURL.value = draft.musicURL || ''
      githubRepo.value = draft.githubRepo || ''
      extensionToAdd.value = {
        extension: draft.extensionToAdd?.extension || '',
        extension_type: draft.extensionToAdd?.extension_type || '',
      }
      locationToAdd.value = {
        latitude:
          typeof draft.locationToAdd?.latitude === 'number' ? draft.locationToAdd.latitude : null,
        longitude:
          typeof draft.locationToAdd?.longitude === 'number' ? draft.locationToAdd.longitude : null,
        placeholder: draft.locationToAdd?.placeholder || '',
      }
      tweetToAdd.value = {
        url: draft.tweetToAdd?.url || '',
        username: draft.tweetToAdd?.username || '',
        statusId: draft.tweetToAdd?.statusId || '',
      }
      tagToAdd.value = Array.isArray(draft.tagToAdd) ? [...draft.tagToAdd] : []
      lastSavedAt.value = draft.savedAt
    } finally {
      isRestoringDraft.value = false
    }
  }

  const clearLocalDraft = () => {
    localStg.removeItem(draftStorageKey())
    draftRestored.value = false
    lastSavedAt.value = null
  }

  const dismissDraftRestored = () => {
    draftRestored.value = false
  }

  const hasDraftContent = () => {
    const hasText = !!echoToAdd.value.content?.trim()
    const hasTag = Array.isArray(tagToAdd.value) && tagToAdd.value.length > 0
    const hasFiles = filesToAdd.value.length > 0
    const hasWebsiteInput = !!websiteToAdd.value.title.trim() || !!websiteToAdd.value.site.trim()
    const hasExtInput =
      !!extensionToAdd.value.extension?.trim() ||
      !!extensionToAdd.value.extension_type ||
      !!videoURL.value.trim() ||
      !!musicURL.value.trim() ||
      !!githubRepo.value.trim()
    const hasLocationInput =
      locationToAdd.value.latitude !== null ||
      locationToAdd.value.longitude !== null ||
      !!locationToAdd.value.placeholder.trim()
    const hasTweetInput = !!tweetToAdd.value.url?.trim()

    return (
      hasText ||
      hasTag ||
      hasFiles ||
      hasWebsiteInput ||
      hasExtInput ||
      hasLocationInput ||
      hasTweetInput
    )
  }

  const saveDraftNow = () => {
    if (isRestoringDraft.value || isUpdateMode.value) return
    if (!hasDraftContent()) {
      clearLocalDraft()
      return
    }

    const draft = buildSnapshot()
    localStg.setItem(draftStorageKey(), draft)
    lastSavedAt.value = draft.savedAt
  }

  const stashCurrentDraft = (resetCurrent?: () => void): boolean => {
    if (isUpdateMode.value || !hasDraftContent()) return false
    const snapshot = buildSnapshot()
    const item: SavedEditorDraft = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: summarizeDraftTitle(snapshot),
      savedAt: snapshot.savedAt,
      draft: snapshot,
    }
    persistDraftBox([item, ...savedDrafts.value])
    clearLocalDraft()
    resetCurrent?.()
    return true
  }

  const loadSavedDraft = (id: string): boolean => {
    if (isUpdateMode.value) return false
    const target = savedDrafts.value.find((item) => item.id === id)
    if (!target) return false
    const remaining = savedDrafts.value.filter((item) => item.id !== id)
    if (hasDraftContent()) {
      const currentSnapshot = buildSnapshot()
      remaining.unshift({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: summarizeDraftTitle(currentSnapshot),
        savedAt: currentSnapshot.savedAt,
        draft: currentSnapshot,
      })
    }
    persistDraftBox(remaining)
    applyDraftSnapshot(target.draft)
    draftRestored.value = false
    saveDraftNow()
    return true
  }

  const deleteSavedDraft = (id: string) => {
    persistDraftBox(savedDrafts.value.filter((item) => item.id !== id))
  }

  const scheduleSaveDraft = () => {
    if (draftTimer) clearTimeout(draftTimer)
    draftTimer = setTimeout(() => {
      saveDraftNow()
    }, EDITOR_DRAFT_SAVE_DEBOUNCE_MS)
  }

  const flushDraftOnPageLeave = () => {
    saveDraftNow()
  }

  const restoreDraftIfNeeded = () => {
    if (isUpdateMode.value) return
    const draft = localStg.getItem<EditorDraft>(draftStorageKey())
    if (!draft) return
    if (typeof draft.savedAt !== 'number' || Date.now() - draft.savedAt > EDITOR_DRAFT_TTL_MS) {
      clearLocalDraft()
      return
    }

    // Silently hydrate local draft without blocking flow; the editor surfaces a
    // subtle non-blocking banner with a one-click clear button.
    applyDraftSnapshot(draft)
    draftRestored.value = true
  }

  const initDraftWatchers = () => {
    watch(
      [
        echoToAdd,
        filesToAdd,
        websiteToAdd,
        videoURL,
        musicURL,
        githubRepo,
        extensionToAdd,
        locationToAdd,
        tweetToAdd,
        tagToAdd,
        isUpdateMode,
      ],
      () => {
        scheduleSaveDraft()
      },
      { deep: true },
    )
  }

  const initDraftLifecycle = () => {
    loadDraftBox()
    restoreDraftIfNeeded()
    if (!hasBoundDraftFlushListeners.value) {
      window.addEventListener('pagehide', flushDraftOnPageLeave)
      window.addEventListener('beforeunload', flushDraftOnPageLeave)
      hasBoundDraftFlushListeners.value = true
    }
  }

  const disposeDraftLifecycle = () => {
    if (draftTimer) {
      clearTimeout(draftTimer)
      draftTimer = null
    }
    if (hasBoundDraftFlushListeners.value) {
      window.removeEventListener('pagehide', flushDraftOnPageLeave)
      window.removeEventListener('beforeunload', flushDraftOnPageLeave)
      hasBoundDraftFlushListeners.value = false
    }
  }

  return {
    isRestoringDraft,
    draftRestored,
    lastSavedAt,
    savedDrafts,
    clearLocalDraft,
    dismissDraftRestored,
    hasDraftContent,
    saveDraftNow,
    stashCurrentDraft,
    loadSavedDraft,
    deleteSavedDraft,
    scheduleSaveDraft,
    flushDraftOnPageLeave,
    restoreDraftIfNeeded,
    initDraftWatchers,
    initDraftLifecycle,
    disposeDraftLifecycle,
  }
}
