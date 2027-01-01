<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Copyright (C) 2025-2026 lin-snow -->
<template>
  <div
    ref="rootRef"
    class="echo-markdown"
    :class="{ 'echo-markdown--article': props.article, 'echo-markdown--serif': props.serif }"
  >
    <div v-if="!rendererReady && props.content" class="markdown-renderer-fallback">
      {{ props.content }}
    </div>
    <div v-else v-html="html"></div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import router from '@/router'
import { loadWebsitePreview } from '@/service/api/other'
import type { ArticleHeading } from '@/utils/reading'
import { loadedMarkdown, preloadMarkdown } from '../core/loader'
import type { MarkdownModule } from '../core/loader'
import type { MarkdownLabels } from '../core/markdown'
import '../styles/markdown.scss'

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

const rootRef = ref<HTMLElement | null>(null)
const { t } = useI18n()
const copyResetTimers = new WeakMap<HTMLButtonElement, ReturnType<typeof setTimeout>>()
const expandLabel = computed(() => String(t('markdown.expand')))
const collapseLabel = computed(() => String(t('markdown.collapse')))
const copyLabel = computed(() => String(t('markdown.copy')))
const copiedLabel = computed(() => String(t('markdown.copied')))
const taskCheckboxLabel = computed(() => String(t('markdown.taskCheckboxLabel')))
const styleBubbleLabel = computed(() => String(t('markdown.styleBubble')))
const styleThoughtLabel = computed(() => String(t('markdown.styleThought')))
const styleQuoteLabel = computed(() => String(t('markdown.styleQuote')))
const styleNoteLabel = computed(() => String(t('markdown.styleNote')))
const styleSparkLabel = computed(() => String(t('markdown.styleSpark')))
const echoRefFallbackLabel = computed(() => String(t('markdown.echoRefFallback')))
const html = ref('')
const rendererReady = ref(false)
let markdownCore: MarkdownModule | null = loadedMarkdown()
let renderSequence = 0
let disposed = false
let linkCardObserver: IntersectionObserver | null = null

const disconnectLinkCardObserver = () => {
  if (linkCardObserver) {
    linkCardObserver.disconnect()
    linkCardObserver = null
  }
}

const applyPreviewToCard = (card: HTMLAnchorElement, data: App.Api.AXOXE.WebsitePreview) => {
  if (!card.isConnected || card.dataset.linkPreviewLoaded === '1') return
  card.dataset.linkPreviewLoaded = '1'

  const body = card.querySelector<HTMLElement>('.echo-link-card__body')
  if (!body) return

  const titleEl = body.querySelector<HTMLElement>('.echo-link-card__title')
  if (titleEl && data.title) {
    titleEl.textContent = data.title
  }

  const urlEl = body.querySelector<HTMLElement>('.echo-link-card__url')
  if (data.description) {
    if (urlEl) {
      urlEl.className = 'echo-link-card__desc'
      urlEl.textContent = data.description
    }
  } else if (urlEl && data.title) {
    urlEl.remove()
  }

  const sourceEl = body.querySelector<HTMLElement>('.echo-link-card__source')
  if (sourceEl) {
    const domainEl = sourceEl.querySelector<HTMLElement>('.echo-link-card__domain')
    if (domainEl) {
      const host = domainEl.textContent?.trim() || ''
      if (data.site_name && host && data.site_name.toLowerCase() !== host.toLowerCase()) {
        domainEl.textContent = `${data.site_name} · ${host}`
      } else if (data.site_name) {
        domainEl.textContent = data.site_name
      }
    }

    if (data.favicon && /^https?:\/\//i.test(data.favicon) && !sourceEl.querySelector('img')) {
      const icon = document.createElement('img')
      icon.className = 'echo-link-card__favicon'
      icon.src = data.favicon
      icon.alt = ''
      icon.loading = 'lazy'
      icon.referrerPolicy = 'no-referrer'
      icon.addEventListener('error', () => icon.remove(), { once: true })
      sourceEl.prepend(icon)
    }
  }

  if (
    data.image &&
    /^https?:\/\//i.test(data.image) &&
    !card.querySelector('.echo-link-card__cover')
  ) {
    const wrap = document.createElement('span')
    wrap.className = 'echo-link-card__cover'
    const img = document.createElement('img')
    img.src = data.image
    img.alt = data.title || ''
    img.loading = 'lazy'
    img.referrerPolicy = 'no-referrer'
    img.addEventListener('error', () => wrap.remove(), { once: true })
    wrap.appendChild(img)
    card.appendChild(wrap)
  }

  card.classList.add('is-enriched')
}

const hydrateSingleLinkCard = (card: HTMLAnchorElement, seq: number) => {
  const url = card.dataset.linkPreview?.trim()
  if (!url || card.dataset.linkPreviewPending === '1' || card.dataset.linkPreviewLoaded === '1') {
    return
  }
  card.dataset.linkPreviewPending = '1'
  void loadWebsitePreview(url).then((data) => {
    if (disposed || seq !== renderSequence || !card.isConnected) return
    if (data) {
      applyPreviewToCard(card, data)
    }
  })
}

const hydrateLinkCards = async (seq: number) => {
  await nextTick()
  disconnectLinkCardObserver()
  if (disposed || seq !== renderSequence || !rootRef.value) return

  const cards = Array.from(
    rootRef.value.querySelectorAll<HTMLAnchorElement>('a.echo-link-card[data-link-preview]'),
  )
  if (cards.length === 0) return

  if (typeof IntersectionObserver === 'undefined') {
    cards.forEach((card) => hydrateSingleLinkCard(card, seq))
    return
  }

  linkCardObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const el = entry.target
        if (el instanceof HTMLAnchorElement) {
          linkCardObserver?.unobserve(el)
          hydrateSingleLinkCard(el, seq)
        }
      }
    },
    { rootMargin: '200px 0px' },
  )
  cards.forEach((card) => linkCardObserver?.observe(card))
}

const currentLabels = (): MarkdownLabels => ({
  expandLabel: expandLabel.value,
  collapseLabel: collapseLabel.value,
  copyLabel: copyLabel.value,
  copiedLabel: copiedLabel.value,
  taskCheckboxLabel: taskCheckboxLabel.value,
  styleBubbleLabel: styleBubbleLabel.value,
  styleThoughtLabel: styleThoughtLabel.value,
  styleQuoteLabel: styleQuoteLabel.value,
  styleNoteLabel: styleNoteLabel.value,
  styleSparkLabel: styleSparkLabel.value,
  echoRefFallbackLabel: echoRefFallbackLabel.value,
})

const syncHeadingAnchors = async () => {
  await nextTick()
  if (disposed || !rootRef.value) return
  const nodes = rootRef.value.querySelectorAll<HTMLHeadingElement>('h2, h3')
  const items: ArticleHeading[] = []
  nodes.forEach((node, idx) => {
    const text = (node.textContent ?? '').trim()
    if (!text) return
    const id = `echo-heading-${idx}`
    node.id = id
    items.push({
      id,
      level: node.tagName === 'H3' ? 3 : 2,
      text,
    })
  })
  emit('headings', items)
}

const renderContent = async () => {
  if (disposed) return
  const currentSequence = ++renderSequence
  const content = props.content
  if (!content) {
    html.value = ''
    rendererReady.value = true
    emit('headings', [])
    return
  }

  if (!markdownCore) {
    markdownCore = await preloadMarkdown().catch(() => null)
    if (disposed || !markdownCore || currentSequence !== renderSequence) return
  }

  // Paint final line boxes on the first frame: a raw-text fallback that is
  // replaced after paint changes row height and reflows the virtual timeline.
  const labels = currentLabels()
  html.value = markdownCore.renderMarkdownSync(content, labels)
  rendererReady.value = true
  void syncHeadingAnchors()
  void hydrateLinkCards(currentSequence)

  if (!markdownCore.isHighlighterReady() && markdownCore.needsHighlight(content)) {
    // The coloured swap keeps the same text and line boxes, so it cannot move
    // the row; it only adds token spans.
    const highlighted = await markdownCore.renderMarkdown(content, labels)
    if (disposed || currentSequence !== renderSequence) return
    html.value = highlighted
    void syncHeadingAnchors()
    void hydrateLinkCards(currentSequence)
  }
}

function onRootClick(event: Event) {
  if (!rendererReady.value) return
  const target = event.target
  if (!(target instanceof HTMLElement)) return

  const refLink = target.closest<HTMLAnchorElement>('a[data-echo-ref]')
  if (refLink && rootRef.value?.contains(refLink)) {
    const echoId = refLink.dataset.echoRef?.trim()
    if (echoId) {
      event.preventDefault()
      void router.push({ name: 'echo', params: { echoId } })
      return
    }
  }

  const toggleButton = target.closest<HTMLButtonElement>('.code-block-toggle')
  if (toggleButton && rootRef.value?.contains(toggleButton)) {
    const block = toggleButton.closest<HTMLElement>('.code-block--collapsible')
    if (!block) return

    const isCollapsed = block.classList.toggle('code-block--collapsed')
    const expandLabel = toggleButton.dataset.expandLabel ?? String(t('markdown.expand'))
    const collapseLabel = toggleButton.dataset.collapseLabel ?? String(t('markdown.collapse'))

    toggleButton.setAttribute('aria-expanded', String(!isCollapsed))
    toggleButton.textContent = isCollapsed ? expandLabel : collapseLabel
    return
  }

  const copyButton = target.closest<HTMLButtonElement>('.code-block-copy')
  if (copyButton && rootRef.value?.contains(copyButton)) {
    const block = copyButton.closest<HTMLElement>('.code-block')
    const codeEl = block?.querySelector<HTMLElement>('pre code')
    if (!codeEl) return

    const text = codeEl.textContent ?? ''
    const copyLabel = copyButton.dataset.copyLabel ?? String(t('markdown.copy'))
    const copiedLabel = copyButton.dataset.copiedLabel ?? String(t('markdown.copied'))

    const markCopied = () => {
      copyButton.classList.add('is-copied')
      copyButton.textContent = copiedLabel
      const prev = copyResetTimers.get(copyButton)
      if (prev) clearTimeout(prev)
      copyResetTimers.set(
        copyButton,
        setTimeout(() => {
          copyButton.classList.remove('is-copied')
          copyButton.textContent = copyLabel
          copyResetTimers.delete(copyButton)
        }, 1800),
      )
    }

    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(markCopied)
        .catch(() => {})
    }
  }
}

onMounted(() => {
  rootRef.value?.addEventListener('click', onRootClick)
})

onBeforeUnmount(() => {
  disposed = true
  disconnectLinkCardObserver()
  rootRef.value?.removeEventListener('click', onRootClick)
})

watch(
  [
    () => props.content,
    expandLabel,
    collapseLabel,
    taskCheckboxLabel,
    styleBubbleLabel,
    styleThoughtLabel,
    styleQuoteLabel,
    styleNoteLabel,
    styleSparkLabel,
    echoRefFallbackLabel,
  ],
  () => {
    void renderContent()
  },
  { immediate: true },
)
</script>

<style scoped>
.markdown-renderer-fallback {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font: inherit;
  color: inherit;
}
</style>
