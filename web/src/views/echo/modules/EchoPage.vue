<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Copyright (C) 2025-2026 lin-snow -->
<template>
  <div class="echo-page-wrap px-3 pb-4 py-2 mt-4 sm:mt-6 mb-10 mx-auto">
    <div
      v-if="echo && isLongArticle"
      class="echo-reading-progress"
      :style="{ width: `${readingProgress}%` }"
      aria-hidden="true"
    ></div>

    <div
      class="echo-page-grid mx-auto"
      :class="{
        'is-article': echo && isLongArticle,
        'has-toc': echo && showToc,
      }"
    >
      <div v-if="echo && showToc" class="echo-page-spacer" aria-hidden="true"></div>

      <div class="echo-page-main w-full mx-auto">
        <div v-if="echo" class="w-full sm:mt-1 mx-auto">
          <TheEchoDetail
            :echo="echo"
            :article="isLongArticle"
            :serif="serifMode"
            @toggle-serif="toggleSerifMode"
            @headings="handleHeadings"
          />
          <TheRelatedEchos :echo="echo" />
          <TheEchoInteractions />
        </div>
        <div v-else class="w-full sm:mt-1">
          <TheLoadingIndicator center :label="t('echoPage.loadingDetail')" />
        </div>
      </div>

      <aside v-if="echo && showToc" class="echo-page-toc" :aria-label="t('echoPage.tocTitle')">
        <div class="echo-page-toc__title">{{ t('echoPage.tocTitle') }}</div>
        <ul class="echo-page-toc__list">
          <li v-for="item in headings" :key="item.id">
            <a
              :href="`#${item.id}`"
              class="echo-page-toc__link"
              :class="{
                'is-sub': item.level === 3,
                'is-active': activeHeadingId === item.id,
              }"
              @click.prevent="scrollToHeading(item.id)"
            >
              {{ item.text }}
            </a>
          </li>
        </ul>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import TheEchoDetail from '@/components/advanced/echo/cards/TheEchoDetail.vue'
import TheEchoInteractions from '@/components/advanced/echo/cards/TheEchoInteractions.vue'
import TheRelatedEchos from '@/components/advanced/echo/cards/TheRelatedEchos.vue'
import TheLoadingIndicator from '@/components/common/TheLoadingIndicator.vue'
import { clearSeoOverride, setSeoOverride } from '@/composables/useSeoOverride'
import { DEFAULT_SEO_DESCRIPTION } from '@/composables/useSeoHead'
import { DEFAULT_SITE_TITLE } from '@/constants/site'
import { useEchoStore } from '@/stores'
import { getEchoImages } from '@/utils/echo'
import { analyzeReadingStats, type ArticleHeading } from '@/utils/reading'
import { absoluteSeoUrl, seoPlainText, seoTruncate } from '@/utils/seo'
import { useI18n } from 'vue-i18n'

const SERIF_STORAGE_KEY = 'axoxe:reading-serif'

const route = useRoute()
const { t, locale } = useI18n()

const echoStore = useEchoStore()
const isLoading = ref(true)
const echo = ref<App.Api.AXOXE.Echo | null>(null)
const headings = ref<ArticleHeading[]>([])
const activeHeadingId = ref('')
const readingProgress = ref(0)
const serifMode = ref(
  typeof window !== 'undefined' && window.localStorage?.getItem(SERIF_STORAGE_KEY) === '1',
)

const readingStats = computed(() => analyzeReadingStats(echo.value?.content))
const isLongArticle = computed(() => readingStats.value.isLongArticle)
const showToc = computed(() => isLongArticle.value && headings.value.length >= 2)

const toggleSerifMode = () => {
  serifMode.value = !serifMode.value
  try {
    window.localStorage?.setItem(SERIF_STORAGE_KEY, serifMode.value ? '1' : '0')
  } catch {}
}

const handleHeadings = (items: ArticleHeading[]) => {
  headings.value = items
  activeHeadingId.value = items[0]?.id ?? ''
  updateScrollMetrics()
}

const scrollToHeading = (id: string) => {
  const el = document.getElementById(id)
  if (!el) return
  el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  activeHeadingId.value = id
}

const updateScrollMetrics = () => {
  if (!isLongArticle.value) {
    readingProgress.value = 0
    return
  }
  const doc = document.documentElement
  const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight)
  readingProgress.value = Math.min(100, Math.max(0, (window.scrollY / maxScroll) * 100))

  if (headings.value.length >= 2) {
    let current = headings.value[0]?.id ?? ''
    for (const item of headings.value) {
      const el = document.getElementById(item.id)
      if (el && el.getBoundingClientRect().top <= 128) {
        current = item.id
      }
    }
    activeHeadingId.value = current
  }
}

const getEchoFromStore = (echoId: string): App.Api.AXOXE.Echo | null => {
  const idx = echoStore.echoIndexMap.get(echoId)
  if (idx !== undefined) {
    return echoStore.echoList[idx] ?? null
  }
  return null
}

const currentEchoId = () => String(route.params.echoId ?? '').trim()

const loadEcho = async () => {
  const echoId = currentEchoId()
  if (!echoId) {
    isLoading.value = false
    return
  }

  isLoading.value = true
  echo.value = getEchoFromStore(echoId)

  if (!echo.value) {
    echo.value = await echoStore.prefetchEcho(echoId)
  }
  isLoading.value = false
}

// Mirrors the server-rendered head so client navigation and the crawlable
// document agree on the card, canonical URL and BlogPosting payload.
const applyEchoSeo = () => {
  const value = echo.value
  if (!value) return

  const text = seoPlainText(value.content)
  const title = seoTruncate(text.split('\n')[0] || 'Echo', 60)
  const description = seoTruncate(text.replace(/\n/g, ' ') || DEFAULT_SEO_DESCRIPTION, 160)
  const image = absoluteSeoUrl(getEchoImages(value)[0]?.url)
  const createdAt = Number(value.created_at)
  const publishedAt =
    Number.isFinite(createdAt) && createdAt > 0
      ? new Date(createdAt * 1000).toISOString()
      : undefined

  setSeoOverride({
    path: route.path,
    title,
    description,
    type: 'article',
    image,
    publishedAt,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: title,
      description,
      datePublished: publishedAt,
      dateModified: publishedAt,
      inLanguage: locale.value,
      image,
      author: { '@type': 'Person', name: value.username || DEFAULT_SITE_TITLE },
    },
  })
}

watch(echo, applyEchoSeo)

watch(
  () => route.params.echoId,
  () => {
    headings.value = []
    activeHeadingId.value = ''
    readingProgress.value = 0
    clearSeoOverride()
    loadEcho()
  },
)

onMounted(() => {
  void loadEcho()
  window.addEventListener('scroll', updateScrollMetrics, { passive: true })
  window.addEventListener('resize', updateScrollMetrics)
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', updateScrollMetrics)
  window.removeEventListener('resize', updateScrollMetrics)
  clearSeoOverride()
})
</script>

<style scoped>
.echo-reading-progress {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 60;
  height: 2.5px;
  background: linear-gradient(90deg, var(--color-accent), #f0a150);
  pointer-events: none;
  transition: width 0.08s linear;
}

.echo-page-grid {
  width: 100%;
  max-width: 36rem;
}

.echo-page-grid.is-article {
  max-width: 44rem;
}

.echo-page-toc {
  display: none;
}

@media (width >= 1080px) {
  .echo-page-grid.has-toc {
    display: grid;
    grid-template-columns: 11rem minmax(0, 44rem) 12.5rem;
    gap: 2rem;
    align-items: start;
    justify-content: center;
    max-width: 72rem;
  }

  .echo-page-toc {
    position: sticky;
    top: 4.5rem;
    display: block;
    padding-left: 0.9rem;
    border-left: 1px solid var(--color-border-subtle);
  }
}

.echo-page-toc__title {
  margin-bottom: 0.65rem;
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-text-muted);
}

.echo-page-toc__list {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.echo-page-toc__link {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.78rem;
  line-height: 1.45;
  color: var(--color-text-muted);
  text-decoration: none;
  transition:
    color 0.15s ease,
    transform 0.15s ease;
}

.echo-page-toc__link.is-sub {
  padding-left: 0.75rem;
  font-size: 0.74rem;
}

.echo-page-toc__link:hover {
  color: var(--color-text-primary);
}

.echo-page-toc__link.is-active {
  color: var(--color-accent);
  font-weight: 600;
  transform: translateX(2px);
}
</style>
