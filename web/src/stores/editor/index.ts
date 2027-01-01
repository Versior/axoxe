// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 lin-snow

import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { theToast } from '@/utils/toast'
import { fetchAddEcho, fetchGetEchoById, fetchUpdateEcho, fetchUploadFile } from '@/service/api'
import { Mode, ExtensionType, ImageLayout, VideoLayout, AudioLayout } from '@/enums/enums'
import { FILE_CATEGORY, FILE_STORAGE_TYPE } from '@/constants/file'
import {
  HOME_TIMELINE_ANCHOR_KEY,
  HOME_TIMELINE_CURSORS_KEY,
  HOME_TIMELINE_PAGE_KEY,
} from '@/utils/timeline'
import { useEchoStore } from '@/stores'
import { getEchoFiles } from '@/utils/echo'
import { localStg } from '@/utils/storage'
import { globalFileRegistry } from '@/lib/file'
import { i18n } from '@/locales'
import router from '@/router'
import { useExtensionModule } from './useExtensionModule'
import { useFilesModule } from './useFilesModule'
import { useDraftModule } from './useDraftModule'
import type { EditorSession, Translate } from './types'

export const useEditorStore = defineStore('editorStore', () => {
  const echoStore = useEchoStore()
  const t: Translate = (key, params) => String(i18n.global.t(key, params || {}))

  const ShowEditor = ref<boolean>(true)
  const currentMode = ref<Mode>(Mode.ECH0)
  const isSubmitting = ref<boolean>(false)
  const session = ref<EditorSession>({ kind: 'compose' })
  const isUpdateMode = computed(() => session.value.kind === 'update')
  const updateEcho = computed(() => (session.value.kind === 'update' ? session.value.echo : null))

  const DEFAULT_PRIVATE_KEY = 'editor_default_private_v1'
  const MAX_ECHO_TAGS = 8
  const defaultPrivate = ref<boolean>(localStg.getItem<boolean>(DEFAULT_PRIVATE_KEY) === true)

  const echoToAdd = ref<App.Api.AXOXE.EchoToAdd>({
    content: '',
    private: defaultPrivate.value,
    layout: ImageLayout.WATERFALL,
  })
  const tagToAdd = ref<string[]>([])

  const setDefaultPrivate = (value: boolean) => {
    defaultPrivate.value = value
    echoToAdd.value.private = value
    localStg.setItem(DEFAULT_PRIVATE_KEY, value)
  }

  const hasContent = computed(() => !!echoToAdd.value.content?.trim())

  const extension = useExtensionModule({ t })
  const files = useFilesModule({ t })
  const draft = useDraftModule({
    echoToAdd,
    filesToAdd: files.filesToAdd,
    websiteToAdd: extension.websiteToAdd,
    videoURL: extension.videoURL,
    musicURL: extension.musicURL,
    githubRepo: extension.githubRepo,
    extensionToAdd: extension.extensionToAdd,
    locationToAdd: extension.locationToAdd,
    tweetToAdd: extension.tweetToAdd,
    tagToAdd,
    isUpdateMode,
    resetAttachments: files.resetAttachments,
    t,
  })

  draft.initDraftWatchers()

  const resetHomeTimelineState = () => {
    echoStore.searchValue = ''
    echoStore.filteredTag = null
    echoStore.isFilteringMode = false
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(HOME_TIMELINE_ANCHOR_KEY)
      sessionStorage.removeItem(HOME_TIMELINE_PAGE_KEY)
      sessionStorage.removeItem(HOME_TIMELINE_CURSORS_KEY)
    }
  }

  const jumpToHomeTimeline = () => {
    void router.push({ name: 'home' }).catch(() => undefined)
  }

  const backToTimelineTab = () => {
    const query = { ...router.currentRoute.value.query }
    delete query.tab
    void router.push({ name: 'home', query }).catch(() => undefined)
  }

  const setMode = (mode: Mode) => {
    currentMode.value = mode
  }

  const toggleMode = () => {
    if (currentMode.value === Mode.ECH0) setMode(Mode.Panel)
    else if (currentMode.value === Mode.EXTEN) setMode(Mode.Panel)
    else setMode(Mode.ECH0)
  }

  const clearEditor = () => {
    const rememberedStorageType =
      localStg.getItem<App.Api.File.StorageType>('file_storage_type') ?? FILE_STORAGE_TYPE.LOCAL

    echoToAdd.value = {
      content: '',
      private: defaultPrivate.value,
      layout: ImageLayout.WATERFALL,
    }
    files.fileToAdd.value = {
      id: undefined,
      url: '',
      storage_type: rememberedStorageType,
      key: '',
    }
    files.resetFilesState()
    extension.resetExtensionState()
    tagToAdd.value = []
    draft.clearLocalDraft()
  }

  const handleUppyUploaded = async (uploadedFiles: App.Api.AXOXE.FileToAdd[]) => {
    for (const file of uploadedFiles) {
      if (!file.url) {
        theToast.error(t('editor.uploadNoPreviewUrl'))
        continue
      }
      files.fileToAdd.value = {
        id: file.id,
        url: file.url,
        storage_type: file.storage_type,
        category: file.category,
        content_type: file.content_type,
        key: file.key ? file.key : '',
        size: file.size,
        width: file.width,
        height: file.height,
      }
      if (file.id) {
        globalFileRegistry.upsert({
          id: file.id,
          key: file.key,
          url: file.url,
          category: file.category,
          contentType: file.content_type,
          storageType: file.storage_type,
          size: file.size,
          width: file.width,
          height: file.height,
        })
      }
      await files.handleAddMoreFile()
    }

    if (isUpdateMode.value) {
      await handleAddOrUpdateEcho(true)
    }
  }

  const buildEchoFiles = () =>
    files.filesToAdd.value
      .filter((file) => file.id)
      .map((file, index) => ({ file_id: String(file.id), sort_order: index }))

  const buildEchoTags = () =>
    (tagToAdd.value ?? [])
      .map((name) => name.trim())
      .filter((name) => name.length > 0)
      .map((name) => ({ name }))

  /** Builds the canonical submit payload; nothing is duplicated in `echoToAdd`. */
  const buildEchoPayload = (): App.Api.AXOXE.EchoToAdd => {
    const mediaCat = files.mediaCategory.value
    let layout = echoToAdd.value.layout
    if (mediaCat === FILE_CATEGORY.VIDEO) {
      layout = VideoLayout.DEFAULT
    } else if (mediaCat === FILE_CATEGORY.AUDIO) {
      layout = AudioLayout.DEFAULT
    } else if (!Object.values(ImageLayout).includes(layout as ImageLayout)) {
      layout = ImageLayout.WATERFALL
    }

    return {
      content: echoToAdd.value.content,
      echo_files: buildEchoFiles(),
      private: echoToAdd.value.private,
      layout,
      extension: extension.payload.value,
      tags: buildEchoTags(),
    }
  }

  const isEchoPayloadEmpty = (payload: App.Api.AXOXE.EchoToAdd) =>
    !payload.content?.trim() && (payload.echo_files?.length ?? 0) === 0 && !payload.extension

  const handleAddOrUpdateEcho = async (justSyncFiles: boolean) => {
    if (isSubmitting.value) return
    isSubmitting.value = true

    try {
      if (files.fileUploading.value) {
        theToast.error(t('editor.fileUploadingWait'))
        return
      }

      const valid = files.validateAttachments({ requireId: true })
      if (!valid.valid) {
        theToast.error(valid.reason || t('editor.attachmentMissingFileId'))
        return
      }

      if (!extension.checkEchoExtension() && !justSyncFiles) return

      const payload = buildEchoPayload()

      if (isEchoPayloadEmpty(payload)) {
        const errMsg = isUpdateMode.value ? t('editor.updateEchoEmpty') : t('editor.addEchoEmpty')
        theToast.error(errMsg)
        return
      }

      if (!isUpdateMode.value) {
        const runPublish = async () => {
          const res = await fetchAddEcho(payload)
          if (res.code !== 1) {
            throw new Error(res.msg || t('editor.publishFailed'))
          }
          resetHomeTimelineState()
          clearEditor()
          echoStore.refreshEchos()
          setMode(Mode.ECH0)
          echoStore.getTags()
          jumpToHomeTimeline()
          return res
        }

        const publishTask = runPublish()
        theToast.promise(publishTask, {
          loading: t('editor.publishing'),
          success: () => t('editor.publishSuccess'),
          error: (err: unknown) =>
            err instanceof Error && err.message ? err.message : t('editor.publishFailed'),
        })
        await publishTask.catch(() => undefined)
        return
      }

      if (isUpdateMode.value) {
        const target = updateEcho.value
        if (!target) {
          theToast.error(t('editor.noEchoToUpdate'))
          return
        }

        const updatePayload: App.Api.AXOXE.EchoToUpdate = { ...target, ...payload }

        const runUpdate = async () => {
          const res = await fetchUpdateEcho(updatePayload)
          if (res.code !== 1) {
            throw new Error(res.msg || t('editor.updateFailed'))
          }
          if (!justSyncFiles) {
            if (res.data) {
              echoStore.replaceEcho(res.data)
            }
            clearEditor()
            session.value = { kind: 'compose' }
            setMode(Mode.ECH0)
            echoStore.getTags()
            backToTimelineTab()
          }
          return res
        }

        const updateTask = runUpdate()
        theToast.promise(updateTask, {
          loading: justSyncFiles ? t('editor.syncingFiles') : t('editor.updating'),
          success: () =>
            justSyncFiles ? t('editor.updateSuccessWithSync') : t('editor.updateSuccess'),
          error: (err: unknown) =>
            err instanceof Error && err.message ? err.message : t('editor.updateFailed'),
        })
        await updateTask.catch(() => undefined)
      }
    } finally {
      isSubmitting.value = false
    }
  }

  const handleAddOrUpdate = () => {
    handleAddOrUpdateEcho(false)
  }

  const seedUpdateDraft = (echo: App.Api.AXOXE.Echo) => {
    echoToAdd.value.content = echo.content || ''

    files.setFilesToAdd(
      getEchoFiles(echo).map((file) => ({
        id: String(file.id || ''),
        url: file.url || '',
        storage_type: file.storage_type || 'local',
        category: file.category,
        content_type: file.content_type,
        key: file.key || '',
        size: file.size,
        width: file.width,
        height: file.height,
      })),
    )

    const echoExtension = echo.extension
    if (echoExtension) {
      extension.extensionToAdd.value.extension_type = echoExtension.type
      switch (echoExtension.type) {
        case ExtensionType.MUSIC:
          extension.extensionToAdd.value.extension = echoExtension.payload.url || ''
          break
        case ExtensionType.VIDEO:
          extension.extensionToAdd.value.extension = echoExtension.payload.videoId || ''
          extension.videoURL.value = echoExtension.payload.videoId || ''
          break
        case ExtensionType.GITHUBPROJ:
          extension.extensionToAdd.value.extension = echoExtension.payload.repoUrl || ''
          break
        case ExtensionType.WEBSITE:
          extension.websiteToAdd.value = {
            title: echoExtension.payload.title || '',
            site: echoExtension.payload.site || '',
            description: echoExtension.payload.description || '',
            image: echoExtension.payload.image || '',
            favicon: echoExtension.payload.favicon || '',
            siteName: echoExtension.payload.siteName || '',
          }
          break
        case ExtensionType.LOCATION: {
          const payload = echoExtension.payload
          extension.locationToAdd.value = {
            latitude: typeof payload.latitude === 'number' ? payload.latitude : null,
            longitude: typeof payload.longitude === 'number' ? payload.longitude : null,
            placeholder: payload.placeholder || '',
          }
          extension.extensionToAdd.value.extension =
            typeof payload.latitude === 'number' && typeof payload.longitude === 'number'
              ? `${payload.latitude},${payload.longitude}`
              : ''
          break
        }
        case ExtensionType.TWEET: {
          const payload = echoExtension.payload
          extension.tweetToAdd.value = {
            url: payload.url || '',
            username: payload.username || '',
            statusId: payload.statusId || '',
          }
          extension.extensionToAdd.value.extension = payload.url || ''
          break
        }
      }
    }

    const tags = echo.tags
    tagToAdd.value = Array.isArray(tags)
      ? tags.map((tag) => tag?.name).filter((name): name is string => !!name)
      : []
    echoToAdd.value.private = echo.private || false
    echoToAdd.value.layout = echo.layout || ImageLayout.WATERFALL
  }

  const startUpdate = async (echo: App.Api.AXOXE.Echo) => {
    const res = await fetchGetEchoById(String(echo.id))
    const target = res.code === 1 && res.data ? res.data : echo

    session.value = { kind: 'update', echo: target }
    clearEditor()
    seedUpdateDraft(target)
    theToast.info(t('editor.enteredUpdateMode'))
  }

  const handleExitUpdateMode = () => {
    clearEditor()
    session.value = { kind: 'compose' }
    setMode(Mode.ECH0)
    theToast.info(t('editor.exitUpdateModeSuccess'))
  }

  const addTagByName = (rawName: string): boolean => {
    const cleaned = rawName.trim().replace(/^#+/, '')
    if (!cleaned) return false
    if (tagToAdd.value.includes(cleaned)) return true
    if (tagToAdd.value.length >= MAX_ECHO_TAGS) {
      theToast.warning(t('editor.tagPickerLimit', { max: MAX_ECHO_TAGS }))
      return false
    }
    tagToAdd.value = [...tagToAdd.value, cleaned]
    return true
  }

  const quoteEcho = (echo: App.Api.AXOXE.Echo) => {
    if (isUpdateMode.value) {
      session.value = { kind: 'compose' }
      clearEditor()
    }
    const firstLine = (echo.content || '')
      .replace(/^>\s*\[!(?:bubble|thought|quote|note|spark)\][^\n]*\n?/i, '')
      .replace(/\[\[echo:[^|\]]+\|?([^\]]*)\]\]/g, '$1')
      .replace(/[#>*`~_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    const summary =
      firstLine.length > 36
        ? `${firstLine.slice(0, 36)}…`
        : firstLine || t('markdown.echoRefFallback')
    const token = `[[echo:${echo.id}|${summary}]]`
    const existing = echoToAdd.value.content.trim()
    echoToAdd.value.content = existing ? `${existing}\n\n${token}\n` : `${token}\n\n`
    setMode(Mode.ECH0)
  }

  const uploadPastedImages = async (imageFiles: File[]) => {
    if (!imageFiles.length || files.fileUploading.value) return
    const remembered =
      localStg.getItem<App.Api.File.StorageType>('file_storage_type') ?? FILE_STORAGE_TYPE.LOCAL
    const storageType =
      remembered === FILE_STORAGE_TYPE.EXTERNAL ? FILE_STORAGE_TYPE.LOCAL : remembered

    files.fileUploading.value = true
    try {
      const uploaded: App.Api.AXOXE.FileToAdd[] = []
      for (const file of imageFiles) {
        const res = await fetchUploadFile(file, storageType, FILE_CATEGORY.IMAGE)
        if (res.code === 1 && res.data) {
          uploaded.push({
            id: res.data.id,
            url: res.data.url,
            storage_type: res.data.storage_type ?? storageType,
            category: res.data.category,
            content_type: res.data.content_type,
            key: res.data.key,
            size: res.data.size,
            width: res.data.width,
            height: res.data.height,
          })
        }
      }
      if (uploaded.length > 0) {
        files.setSelectedCategory(FILE_CATEGORY.IMAGE)
        await handleUppyUploaded(uploaded)
        theToast.success(t('editor.pasteImageUploaded', { count: uploaded.length }))
      }
    } catch {
      theToast.error(t('editor.pasteImageFailed'))
    } finally {
      files.fileUploading.value = false
    }
  }

  const init = () => {
    draft.initDraftLifecycle()
  }

  return {
    ShowEditor,

    currentMode,

    isSubmitting,
    session,
    isUpdateMode,
    updateEcho,
    fileUploading: files.fileUploading,

    echoToAdd,

    hasContent,
    hasFile: files.hasFile,
    hasExtension: extension.hasExtension,

    fileToAdd: files.fileToAdd,
    filesToAdd: files.filesToAdd,
    selectedCategory: files.selectedCategory,
    mediaCategory: files.mediaCategory,
    effectiveCategory: files.effectiveCategory,

    websiteToAdd: extension.websiteToAdd,
    videoURL: extension.videoURL,
    musicURL: extension.musicURL,
    githubRepo: extension.githubRepo,
    extensionToAdd: extension.extensionToAdd,
    locationToAdd: extension.locationToAdd,
    tweetToAdd: extension.tweetToAdd,
    extensionPreview: extension.extensionPreview,
    tagToAdd,
    defaultPrivate,
    draftRestored: draft.draftRestored,
    lastSavedAt: draft.lastSavedAt,
    savedDrafts: draft.savedDrafts,

    init,
    setDefaultPrivate,
    dismissDraftRestored: draft.dismissDraftRestored,
    disposeDraftLifecycle: draft.disposeDraftLifecycle,
    stashCurrentDraft: () => draft.stashCurrentDraft(clearEditor),
    loadSavedDraft: draft.loadSavedDraft,
    deleteSavedDraft: draft.deleteSavedDraft,
    addTagByName,
    quoteEcho,
    uploadPastedImages,
    setMode,
    toggleMode,
    clearEditor,
    handleAddMoreFile: files.handleAddMoreFile,
    setSelectedCategory: files.setSelectedCategory,
    handleAddOrUpdateEcho,
    handleAddOrUpdate,
    handleExitUpdateMode,
    startUpdate,
    checkEchoExtension: extension.checkEchoExtension,
    clearExtension: extension.clearExtension,
    removeExtension: extension.removeExtension,
    handleUppyUploaded,
    setFilesToAdd: files.setFilesToAdd,
    reorderFilesByIds: files.reorderFilesByIds,
    removeFileAt: files.removeFileAt,
  }
})
