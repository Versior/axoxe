<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Copyright (C) 2025-2026 lin-snow -->
<template>
  <MarkdownRenderer
    :content="props.content"
    :article="props.article"
    :serif="props.serif"
    @headings="emit('headings', $event)"
  />
</template>
<script setup lang="ts">
import { MarkdownRenderer } from '@/editor/preview'
import type { ArticleHeading } from '@/utils/reading'

const props = withDefaults(
  defineProps<{
    content: string
    article?: boolean
    serif?: boolean
  }>(),
  {
    article: false,
    serif: false,
  },
)

const emit = defineEmits<{
  (e: 'headings', items: ArticleHeading[]): void
}>()
</script>
