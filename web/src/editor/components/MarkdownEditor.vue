<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Copyright (C) 2025-2026 lin-snow -->
<template>
  <div class="markdown-editor-root">
    <div v-if="isFullMode" class="markdown-editor-backdrop" @click="exitFullMode"></div>

    <div v-if="!isFullMode" class="markdown-editor">
      <div v-if="showCompactToolbar" class="compact-toolbar">
        <div class="compact-toolbar__styles" role="group" :aria-label="t('editor.stylePresets')">
          <button
            v-for="style in styleItems"
            :key="style.action"
            type="button"
            class="style-pill"
            :class="{ 'is-active': activeCalloutKind === style.kind }"
            :aria-pressed="activeCalloutKind === style.kind"
            v-tooltip="style.tooltip"
            :aria-label="style.tooltip"
            @mousedown.prevent
            @click="onToolbarClick(style.action)"
          >
            <span class="style-pill__icon" aria-hidden="true">{{ style.icon }}</span>
            <span class="style-pill__label">{{ style.label }}</span>
          </button>
        </div>

        <span class="compact-toolbar__sep" aria-hidden="true"></span>

        <div class="compact-toolbar__right">
          <button
            v-for="item in compactFormatItems"
            :key="item.action"
            type="button"
            class="compact-tool-btn"
            v-tooltip="item.label"
            :aria-label="item.label"
            @mousedown.prevent
            @click="onToolbarClick(item.action)"
          >
            <span class="toolbar-icon" aria-hidden="true">{{ item.icon }}</span>
          </button>
          <button
            type="button"
            class="compact-tool-btn compact-tool-btn--full"
            v-tooltip="t('editor.fullscreenEdit')"
            :aria-label="t('editor.fullscreenEdit')"
            @click="enterFullMode"
          >
            <Full class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <button
        v-else
        type="button"
        class="mode-toggle-btn"
        v-tooltip="t('editor.fullscreenEdit')"
        :aria-label="t('editor.fullscreenEdit')"
        @click="enterFullMode"
      >
        <Full class="w-3.5 h-3.5" />
      </button>

      <div class="editor-content">
        <textarea
          ref="textareaRef"
          class="editor-input"
          :class="{ 'editor-input--with-toolbar': showCompactToolbar }"
          :placeholder="placeholder"
          :value="modelValue"
          @input="onInput"
          @click="syncActiveCallout"
          @keyup="syncActiveCallout"
          @keydown="onTextareaKeydown"
          @paste="onPaste"
          @blur="onTextareaBlur"
        />

        <div v-if="hashtagMenuOpen && filteredHashtags.length > 0" class="hashtag-suggest">
          <button
            v-for="(tag, idx) in filteredHashtags"
            :key="tag"
            type="button"
            class="hashtag-suggest__item"
            :class="{ 'is-active': idx === hashtagActiveIndex }"
            @mousedown.prevent="applyHashtagSuggestion(tag)"
          >
            <span class="hashtag-suggest__hash">#</span>
            <span>{{ tag }}</span>
          </button>
        </div>
      </div>

      <div v-if="showCompactToolbar" class="editor-status-bar">
        <span class="editor-status-bar__count">
          {{ t('editor.charCount', { count: charCount }) }}
        </span>
        <span v-if="enableSubmitShortcut" class="editor-status-bar__hint">
          <kbd>{{ submitShortcutLabel }}</kbd> {{ t('editor.quickPublishHint') }}
        </span>
      </div>
    </div>

    <div v-else class="markdown-full-shell" :class="{ 'no-preview': isPreviewMode }">
      <div class="markdown-editor is-full">
        <div class="toolbar">
          <button
            v-for="item in toolbarItems"
            :key="item.action"
            type="button"
            class="toolbar-btn"
            v-tooltip="item.label"
            :aria-label="item.label"
            @mousedown.prevent
            @click="onToolbarClick(item.action)"
          >
            <span class="toolbar-icon" aria-hidden="true">{{ item.icon }}</span>
          </button>
          <span class="toolbar-sep" aria-hidden="true"></span>
          <button
            v-for="style in styleItems"
            :key="style.action"
            type="button"
            class="toolbar-btn toolbar-btn--style"
            :class="{ 'is-active': activeCalloutKind === style.kind }"
            :aria-pressed="activeCalloutKind === style.kind"
            v-tooltip="style.tooltip"
            :aria-label="style.tooltip"
            @mousedown.prevent
            @click="onToolbarClick(style.action)"
          >
            <span class="toolbar-icon" aria-hidden="true">{{ style.icon }}</span>
            <span>{{ style.label }}</span>
          </button>
          <div class="toolbar-actions">
            <button
              type="button"
              class="toolbar-btn"
              v-tooltip="isPreviewMode ? t('editor.showPreview') : t('editor.hidePreview')"
              :aria-label="isPreviewMode ? t('editor.showPreview') : t('editor.hidePreview')"
              @click="isPreviewMode = !isPreviewMode"
            >
              <Preview class="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              class="toolbar-btn mode-toggle-btn-inline"
              v-tooltip="t('editor.exitFullscreen')"
              :aria-label="t('editor.exitFullscreen')"
              @click="exitFullMode"
            >
              <Closefull class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div class="editor-content">
          <textarea
            ref="textareaRef"
            class="editor-input"
            :placeholder="placeholder"
            :value="modelValue"
            @input="onInput"
            @click="syncActiveCallout"
            @keyup="syncActiveCallout"
            @keydown="onTextareaKeydown"
            @paste="onPaste"
            @blur="onTextareaBlur"
          />
        </div>
      </div>

      <div v-if="!isPreviewMode" class="markdown-preview-dock">
        <MarkdownPreviewCard :content="modelValue" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import MarkdownPreviewCard from './MarkdownPreviewCard.vue'
import {
  applyMarkdownAction,
  detectActiveCalloutStyle,
  handleMarkdownTextareaKeydown,
} from '../composables/useMarkdownEditorActions'
import type { MarkdownEditorAction } from '../types'
import Full from '@/components/icons/full.vue'
import Closefull from '@/components/icons/closefull.vue'
import Preview from '@/components/icons/preview.vue'
import { isMac } from '@/utils/platform'
import { useI18n } from 'vue-i18n'

const props = withDefaults(
  defineProps<{
    modelValue: string
    placeholder?: string
    showCompactToolbar?: boolean
    enableSubmitShortcut?: boolean
    tagSuggestions?: string[]
  }>(),
  {
    showCompactToolbar: true,
    enableSubmitShortcut: false,
    tagSuggestions: () => [],
  },
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
  (e: 'submit'): void
  (e: 'pasteImages', files: File[]): void
  (e: 'pickTag', tagName: string): void
}>()

const textareaRef = ref<HTMLTextAreaElement | null>(null)
const isFullMode = ref(false)
const isPreviewMode = ref(false)
const hashtagQuery = ref('')
const hashtagStartPos = ref<number | null>(null)
const hashtagActiveIndex = ref(0)
const activeCalloutKind = ref<string | null>(null)
const FULL_MODE_LOCK_CLASS = 'md-editor-full-open'
const AUTO_GROW_MAX_PX = 380
const { t } = useI18n()

const charCount = computed(() => props.modelValue.trim().length)
const submitShortcutLabel = computed(() => (isMac ? '⌘↵' : 'Ctrl+↵'))

const styleItems = computed<
  Array<{
    kind: string
    label: string
    tooltip: string
    icon: string
    action: MarkdownEditorAction
  }>
>(() => [
  {
    kind: 'bubble',
    label: String(t('editor.styleBubble')),
    tooltip: String(t('editor.styleBubbleTooltip')),
    icon: '💬',
    action: 'styleBubble',
  },
  {
    kind: 'thought',
    label: String(t('editor.styleThought')),
    tooltip: String(t('editor.styleThoughtTooltip')),
    icon: '☁',
    action: 'styleThought',
  },
  {
    kind: 'quote',
    label: String(t('editor.styleQuote')),
    tooltip: String(t('editor.styleQuoteTooltip')),
    icon: '❝',
    action: 'styleQuote',
  },
  {
    kind: 'note',
    label: String(t('editor.styleNote')),
    tooltip: String(t('editor.styleNoteTooltip')),
    icon: '✎',
    action: 'styleNote',
  },
  {
    kind: 'spark',
    label: String(t('editor.styleSpark')),
    tooltip: String(t('editor.styleSparkTooltip')),
    icon: '✦',
    action: 'styleSpark',
  },
])

const compactFormatItems = computed<
  Array<{ label: string; icon: string; action: MarkdownEditorAction }>
>(() => [
  { label: String(t('editor.bold')), icon: 'B', action: 'bold' },
  { label: String(t('editor.italic')), icon: 'I', action: 'italic' },
  { label: String(t('editor.taskList')), icon: '☑', action: 'taskList' },
  { label: String(t('editor.unorderedList')), icon: '•', action: 'unorderedList' },
  { label: String(t('editor.codeBlock')), icon: '</>', action: 'codeBlock' },
])

const toolbarItems = computed<Array<{ label: string; icon: string; action: MarkdownEditorAction }>>(
  () => [
    { label: String(t('editor.bold')), icon: 'B', action: 'bold' },
    { label: String(t('editor.italic')), icon: 'I', action: 'italic' },
    { label: String(t('editor.heading')), icon: 'H', action: 'heading' },
    { label: String(t('editor.quote')), icon: '❝', action: 'quote' },
    { label: String(t('editor.taskList')), icon: '☑', action: 'taskList' },
    { label: String(t('editor.unorderedList')), icon: '•', action: 'unorderedList' },
    { label: String(t('editor.codeBlock')), icon: '</>', action: 'codeBlock' },
  ],
)

const hashtagMenuOpen = computed(() => hashtagStartPos.value !== null && !isFullMode.value)

const filteredHashtags = computed(() => {
  if (!hashtagMenuOpen.value) return []
  const q = hashtagQuery.value.toLowerCase()
  const list = props.tagSuggestions ?? []
  const matched = q ? list.filter((tag) => tag.toLowerCase().includes(q)) : list
  return matched.slice(0, 6)
})

function syncAutoGrow() {
  if (isFullMode.value) return
  const el = textareaRef.value
  if (!el) return
  el.style.height = 'auto'
  const nextHeight = Math.min(el.scrollHeight, AUTO_GROW_MAX_PX)
  if (nextHeight > 0) {
    el.style.height = `${nextHeight}px`
  }
}

function updateHashtagState(el: HTMLTextAreaElement) {
  if (!props.tagSuggestions?.length || isFullMode.value) {
    hashtagStartPos.value = null
    return
  }
  const pos = el.selectionStart ?? 0
  const before = el.value.slice(0, pos)
  const match = before.match(/(?:^|[\s\n])#([^\s#<>'"&]{0,24})$/)
  if (!match) {
    hashtagStartPos.value = null
    hashtagQuery.value = ''
    return
  }
  const query = match[1] ?? ''
  hashtagStartPos.value = pos - query.length - 1
  hashtagQuery.value = query
  hashtagActiveIndex.value = 0
}

function applyHashtagSuggestion(tagName: string) {
  const el = textareaRef.value
  const start = hashtagStartPos.value
  if (!el || start === null) return

  const end = el.selectionStart ?? start
  const replacement = `#${tagName} `
  el.setRangeText(replacement, start, end, 'end')
  const cursor = start + replacement.length
  el.setSelectionRange(cursor, cursor)
  hashtagStartPos.value = null
  hashtagQuery.value = ''
  emit('update:modelValue', el.value)
  emit('pickTag', tagName)
  void nextTick(() => {
    syncAutoGrow()
    el.focus()
  })
}

function syncActiveCallout() {
  const el = textareaRef.value
  const val = el ? el.value : props.modelValue
  const cursor = el ? (el.selectionStart ?? val.length) : val.length
  activeCalloutKind.value = detectActiveCalloutStyle(val, cursor)
}

function onInput(event: Event) {
  const target = event.target as HTMLTextAreaElement
  emit('update:modelValue', target.value)
  updateHashtagState(target)
  syncActiveCallout()
  syncAutoGrow()
}

function onTextareaBlur() {
  hashtagStartPos.value = null
}

function onTextareaKeydown(event: KeyboardEvent) {
  const el = textareaRef.value
  if (!el) return

  if (hashtagMenuOpen.value && filteredHashtags.value.length > 0) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      hashtagActiveIndex.value = (hashtagActiveIndex.value + 1) % filteredHashtags.value.length
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      hashtagActiveIndex.value =
        (hashtagActiveIndex.value - 1 + filteredHashtags.value.length) %
        filteredHashtags.value.length
      return
    }
    if ((event.key === 'Enter' || event.key === 'Tab') && !event.isComposing) {
      event.preventDefault()
      const chosen = filteredHashtags.value[hashtagActiveIndex.value]
      if (chosen) applyHashtagSuggestion(chosen)
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      hashtagStartPos.value = null
      return
    }
  }

  if (
    props.enableSubmitShortcut &&
    event.key === 'Enter' &&
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.isComposing
  ) {
    event.preventDefault()
    emit('submit')
    return
  }

  handleMarkdownTextareaKeydown(el, event)
}

function onPaste(event: ClipboardEvent) {
  if (!event.clipboardData) return
  const images: File[] = []
  for (const item of event.clipboardData.items) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const f = item.getAsFile()
      if (f) {
        images.push(
          new File([f], f.name || `paste-${Date.now()}.png`, {
            type: f.type,
            lastModified: f.lastModified,
          }),
        )
      }
    }
  }
  if (images.length > 0) {
    event.preventDefault()
    emit('pasteImages', images)
  }
}

function onToolbarClick(action: MarkdownEditorAction) {
  if (isPreviewMode.value) {
    isPreviewMode.value = false
    void nextTick(() => {
      if (!textareaRef.value) return
      applyMarkdownAction(textareaRef.value, action)
      syncAutoGrow()
    })
    return
  }

  if (!textareaRef.value) return
  applyMarkdownAction(textareaRef.value, action)
  syncActiveCallout()
  syncAutoGrow()
}

function syncPageScrollLock(locked: boolean) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const body = document.body
  if (locked) {
    root.classList.add(FULL_MODE_LOCK_CLASS)
    body.classList.add(FULL_MODE_LOCK_CLASS)
    return
  }
  root.classList.remove(FULL_MODE_LOCK_CLASS)
  body.classList.remove(FULL_MODE_LOCK_CLASS)
}

function enterFullMode() {
  hashtagStartPos.value = null
  isFullMode.value = true
  isPreviewMode.value = false
  syncPageScrollLock(true)
}

function exitFullMode() {
  isFullMode.value = false
  isPreviewMode.value = false
  syncPageScrollLock(false)
  void nextTick(syncAutoGrow)
}

function onWindowKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && isFullMode.value) {
    exitFullMode()
  }
}

watch(
  () => props.modelValue,
  () => {
    void nextTick(() => {
      syncActiveCallout()
      syncAutoGrow()
    })
  },
)

onMounted(() => {
  window.addEventListener('keydown', onWindowKeydown)
  void nextTick(() => {
    syncActiveCallout()
    syncAutoGrow()
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onWindowKeydown)
  syncPageScrollLock(false)
})
</script>
