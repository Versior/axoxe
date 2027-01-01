<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Copyright (C) 2025-2026 lin-snow -->
<template>
  <div v-if="ShowEditor" class="editor-shell">
    <div class="editor-shell__inner">
      <div
        v-if="draftRestored && !isUpdateMode && currentMode !== Mode.TagManage"
        class="editor-draft-banner"
      >
        <span>{{ t('editor.restoreDraftRecovered') }}</span>
        <div class="editor-draft-banner__actions">
          <button type="button" class="editor-draft-banner__btn" @click="editorStore.clearEditor()">
            {{ t('editor.clearDraft') }}
          </button>
          <button
            type="button"
            class="editor-draft-banner__btn"
            @click="editorStore.dismissDraftRestored()"
          >
            {{ t('editor.dismissDraftHint') }}
          </button>
        </div>
      </div>

      <div
        v-if="
          !isUpdateMode && currentMode !== Mode.TagManage && (savedDrafts.length > 0 || hasContent)
        "
        class="editor-draft-bar"
      >
        <div class="editor-draft-bar__left">
          <button
            v-if="savedDrafts.length > 0"
            type="button"
            class="editor-draft-bar__pill"
            @click="draftBoxOpen = !draftBoxOpen"
          >
            {{ t('editor.draftBoxCount', { count: savedDrafts.length }) }}
            <span aria-hidden="true">{{ draftBoxOpen ? '▴' : '▾' }}</span>
          </button>
        </div>
        <button
          v-if="hasContent"
          type="button"
          class="editor-draft-bar__action"
          @click="handleStashDraft"
        >
          {{ t('editor.draftStash') }}
        </button>
      </div>

      <ul v-if="draftBoxOpen && savedDrafts.length > 0 && !isUpdateMode" class="editor-draft-box">
        <li v-for="item in savedDrafts" :key="item.id" class="editor-draft-box__item">
          <button type="button" class="editor-draft-box__load" @click="handleLoadDraft(item.id)">
            <span class="editor-draft-box__title">{{ item.title }}</span>
            <span class="editor-draft-box__time">{{ formatDate(item.savedAt) }}</span>
          </button>
          <button
            type="button"
            class="editor-draft-box__del"
            @click="editorStore.deleteSavedDraft(item.id)"
          >
            {{ t('commonUi.delete') }}
          </button>
        </li>
      </ul>

      <div class="editor-shell__body">
        <TheMdEditor v-if="currentMode !== Mode.TagManage" class="rounded-[var(--radius-xs)]" />
        <TheModePanel v-if="currentMode !== Mode.TagManage" />
        <!-- Keep TheMediaEditor alive while an upload is in progress so switching tabs never cancels active uploads. -->
        <TheMediaEditor
          v-if="currentMode === Mode.Media || fileUploading"
          v-show="currentMode === Mode.Media"
          class="editor-shell__panel"
        />
        <TheExtensionEditor v-if="currentMode === Mode.EXTEN" class="editor-shell__panel" />
        <TheTagsManager v-if="currentMode === Mode.TagManage" />
      </div>

      <TheEditorButtons />
      <TheEditorPreview />
    </div>
  </div>
</template>

<script setup lang="ts">
import TheEditorPreview from './TheEditor/TheEditorPreview.vue'
import TheEditorButtons from './TheEditor/TheEditorButtons.vue'
import TheExtensionEditor from './TheEditor/TheExtensionEditor.vue'
import TheMediaEditor from './TheEditor/TheMediaEditor.vue'
import TheModePanel from './TheEditor/TheModePanel.vue'

import { theToast } from '@/utils/toast'
import { formatDate } from '@/utils/other'
import { defineAsyncComponent, ref, watch } from 'vue'
import { useEditorStore } from '@/stores'
import { storeToRefs } from 'pinia'
import { Mode } from '@/enums/enums'
import { useI18n } from 'vue-i18n'

const TheMdEditor = defineAsyncComponent(() => import('@/components/advanced/md/TheMdEditor.vue'))
const TheTagsManager = defineAsyncComponent(() => import('./TheEditor/TheTagsManager.vue'))

const editorStore = useEditorStore()
const {
  ShowEditor,
  currentMode,
  videoURL,
  extensionToAdd,
  draftRestored,
  savedDrafts,
  hasContent,
  isUpdateMode,
  fileUploading,
} = storeToRefs(editorStore)
const { t } = useI18n()
const draftBoxOpen = ref(false)

const handleStashDraft = () => {
  if (editorStore.stashCurrentDraft()) {
    theToast.success(String(t('editor.draftStashed')))
  }
}

const handleLoadDraft = (id: string) => {
  if (editorStore.loadSavedDraft(id)) {
    draftBoxOpen.value = false
    theToast.info(String(t('editor.draftLoaded')))
  }
}

watch(
  () => videoURL.value,
  (newVal) => {
    if (newVal.length > 0) {
      const bvRegex = /(BV[0-9A-Za-z]{10})/
      const ytRegex =
        /(?:https?:\/\/(?:www\.)?)?(?:youtu\.be\/|youtube\.com\/(?:(?:watch)?\?(?:.*&)?v(?:i)?=|(?:embed|shorts|live)\/))([\w-]+)/
      let match = newVal.match(bvRegex)
      if (match) {
        extensionToAdd.value.extension = match[0]
      } else {
        match = newVal.match(ytRegex)
        if (match) {
          extensionToAdd.value.extension = match[1] ?? ''
        } else {
          theToast.error(String(t('editor.videoShareLinkInvalid')))
        }
      }
    }
  },
)
</script>

<style scoped>
.editor-shell {
  position: relative;
  z-index: 24;
  isolation: isolate;
  margin: 0 auto;
  border-radius: 0.85rem;
  border: 1px solid color-mix(in srgb, var(--color-border-subtle) 90%, transparent);
  background: var(--color-bg-surface);
  box-shadow: 0 2px 12px -4px rgb(0 0 0 / 5%);
  transition:
    border-color 0.2s ease,
    box-shadow 0.2s ease;
}

.editor-shell:focus-within {
  border-color: color-mix(in srgb, var(--color-accent) 32%, var(--color-border-subtle));
  box-shadow: 0 4px 18px -6px rgb(0 0 0 / 8%);
}

.editor-shell__inner {
  width: 100%;
  padding: 0.75rem 0.85rem;
}

.editor-draft-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
  padding: 0.35rem 0.6rem;
  border-radius: 0.4rem;
  border: 1px dashed var(--color-border-strong);
  background: var(--color-bg-muted);
  font-size: 0.75rem;
  color: var(--color-text-secondary);
}

.editor-draft-banner__actions {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.editor-draft-banner__btn {
  border: 0;
  background: transparent;
  padding: 0.1rem 0.3rem;
  border-radius: 4px;
  font-size: 0.72rem;
  color: var(--color-accent, #e07020);
  cursor: pointer;
}

.editor-draft-banner__btn:hover {
  background: color-mix(in srgb, var(--color-accent, #e07020) 10%, transparent);
}

.editor-draft-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.45rem;
}

.editor-draft-bar__left {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.editor-draft-bar__pill,
.editor-draft-bar__action {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.14rem 0.55rem;
  border: 1px solid var(--color-border-subtle);
  border-radius: 999px;
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
  font-size: 0.72rem;
  cursor: pointer;
  transition:
    color 0.15s ease,
    border-color 0.15s ease;
}

.editor-draft-bar__pill:hover,
.editor-draft-bar__action:hover {
  color: var(--color-accent);
  border-color: color-mix(in srgb, var(--color-accent) 45%, var(--color-border-subtle));
}

.editor-draft-box {
  margin: 0 0 0.55rem;
  padding: 0.35rem 0.55rem;
  list-style: none;
  border: 1px solid var(--color-border-subtle);
  border-radius: 0.45rem;
  background: var(--color-bg-muted);
}

.editor-draft-box__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  padding: 0.28rem 0;
  border-bottom: 1px dashed var(--color-border-subtle);
}

.editor-draft-box__item:last-child {
  border-bottom: 0;
}

.editor-draft-box__load {
  display: flex;
  flex: 1 1 auto;
  min-width: 0;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--color-text-primary);
  font-size: 0.76rem;
  text-align: left;
  cursor: pointer;
}

.editor-draft-box__load:hover .editor-draft-box__title {
  color: var(--color-accent);
}

.editor-draft-box__title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.editor-draft-box__time {
  flex: 0 0 auto;
  font-size: 0.68rem;
  color: var(--color-text-muted);
}

.editor-draft-box__del {
  flex: 0 0 auto;
  border: 0;
  background: transparent;
  padding: 0.1rem 0.3rem;
  color: var(--color-text-muted);
  font-size: 0.7rem;
  cursor: pointer;
}

.editor-draft-box__del:hover {
  color: #b91c1c;
}

.editor-shell__body {
  margin-bottom: 0.15rem;
}

.editor-shell__body :deep(.markdown-editor:not(.is-full)) {
  border-radius: 0.4rem;
  border-color: transparent;
  background: transparent;
  box-shadow: none;
}

.editor-shell__body :deep(.markdown-editor:not(.is-full) .editor-input) {
  min-height: 7.5rem;
  padding-left: 0.45rem;
}

.editor-shell__body :deep(.markdown-editor:not(.is-full) .editor-content) {
  min-height: 0;
}

.editor-shell__body :deep(.markdown-editor:not(.is-full) .mode-toggle-btn) {
  border: 0;
  background: transparent;
}

.editor-shell__panel {
  padding: 0.75rem;
  border: 0;
  border-radius: 0.4rem;
  background: var(--color-bg-muted);
}

@media (width >= 640px) {
  .editor-shell__inner {
    padding: 0.9rem 1rem;
  }
}
</style>
