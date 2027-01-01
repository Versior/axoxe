<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Copyright (C) 2025-2026 lin-snow -->
<template>
  <MarkdownEditor
    class="h-auto"
    v-model="content"
    :placeholder="t('editor.mainPlaceholder')"
    :show-compact-toolbar="!isControlled"
    :enable-submit-shortcut="!isControlled"
    :tag-suggestions="isControlled ? [] : echoStore.tagOptions"
    @submit="handleQuickSubmit"
    @paste-images="handlePasteImages"
    @pick-tag="handlePickTag"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useEchoStore, useEditorStore } from '@/stores'
import { MarkdownEditor } from '@/editor'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  modelValue?: string
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

const editorStore = useEditorStore()
const echoStore = useEchoStore()
const { t } = useI18n()

const isControlled = computed(() => props.modelValue !== undefined)

const content = computed<string>({
  get: () => (isControlled.value ? props.modelValue || '' : editorStore.echoToAdd.content),
  set: (val: string) => {
    emit('update:modelValue', val)
    if (!isControlled.value) {
      editorStore.echoToAdd.content = val
    }
  },
})

const handleQuickSubmit = () => {
  if (isControlled.value) return
  editorStore.handleAddOrUpdate()
}

const handlePasteImages = (files: File[]) => {
  if (isControlled.value) return
  void editorStore.uploadPastedImages(files)
}

const handlePickTag = (tagName: string) => {
  if (isControlled.value) return
  editorStore.addTagByName(tagName)
}
</script>
