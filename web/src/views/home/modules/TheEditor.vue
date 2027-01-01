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
import { defineAsyncComponent, watch } from 'vue'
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
  isUpdateMode,
  fileUploading,
} = storeToRefs(editorStore)
const { t } = useI18n()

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
  border-radius: 0.75rem;
  border: 1px solid var(--color-border-subtle);
  background: var(--color-bg-surface);
  box-shadow: none;
}

.editor-shell__inner {
  width: 100%;
  padding: 0.75rem;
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
    padding: 0.85rem;
  }
}
</style>
