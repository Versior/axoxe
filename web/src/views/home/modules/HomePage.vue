<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Copyright (C) 2025-2026 lin-snow -->
<template>
  <div class="home-page">
    <div class="home-shell">
      <div class="home-layout">
        <div
          ref="mainColumn"
          class="home-main"
          :class="{ 'home-main--unclipped': activeTab === 'tags' }"
        >
          <div class="home-main-track">
            <HomeHeader class="mb-3 mx-1" />
            <aside class="home-aside home-aside--mobile">
              <HomeSidebarNav
                v-model:mobile-search-open="mobileSearchOpen"
                class="mx-1"
                @open-palette="paletteOpen = true"
                @open-chat="chatLauncherOpen = true"
              />
            </aside>
            <div
              v-if="activeTab === 'publish'"
              class="home-content-block home-content-block--publish"
            >
              <TheEditor />
            </div>
            <div v-else-if="activeTab === 'tags'" class="home-content-block">
              <TheTagsManager />
            </div>

            <template v-else-if="activeTab === 'home'">
              <HomeBanner :class="{ 'home-banner--mobile-hidden': shouldHideBannerOnMobile }" />

              <button
                v-if="isLogin && !echoStore.hasActiveQuery"
                type="button"
                class="home-quick-capture"
                @click="openQuickCompose"
              >
                <span class="home-quick-capture__prompt">
                  <span class="home-quick-capture__dot" aria-hidden="true"></span>
                  <span>{{ t('homeTop.quickCapturePlaceholder') }}</span>
                </span>
                <kbd class="home-quick-capture__kbd">N</kbd>
              </button>

              <div
                class="home-feed-tabs"
                role="tablist"
                :aria-label="t('homeFeed.lengthFilterLabel')"
              >
                <button
                  v-for="tab in lengthFilterTabs"
                  :key="tab.value"
                  type="button"
                  role="tab"
                  class="home-feed-tab"
                  :class="{ 'is-active': feedLengthFilter === tab.value }"
                  :aria-selected="feedLengthFilter === tab.value"
                  @click="feedLengthFilter = tab.value"
                >
                  {{ tab.label }}
                </button>
              </div>

              <TheEchos
                compact
                :scroll-target="mainColumn"
                :length-filter="feedLengthFilter"
                :focused-echo-id="focusedEchoId"
              />
            </template>

            <div v-else-if="activeTab === 'status'" class="home-content-block home-status-widgets">
              <TheHeatMap />
              <TheRecentCard v-if="AgentSetting.enable" />
              <TheConnectWidget />
              <TheCommentWidget />
            </div>
            <HubPage v-else embedded :scroll-target="mainColumn" />
          </div>
        </div>

        <aside class="home-aside home-aside--rail">
          <HomeSidebarNav />
          <div class="home-aside__filter-block">
            <TheFilter
              show-chat-trigger
              @open-palette="paletteOpen = true"
              @open-chat="chatLauncherOpen = true"
            />
            <a
              href="https://github.com/Versior/axoxe"
              target="_blank"
              rel="noopener noreferrer"
              class="home-aside__version"
            >
              version: {{ settingStore.hello?.version || '--' }}
            </a>
          </div>
        </aside>
      </div>
    </div>
    <TheCommandPalette v-model="paletteOpen" />
    <TheChatLauncher v-model="chatLauncherOpen" />
    <button
      v-if="isLogin && activeTab !== 'publish'"
      type="button"
      class="home-mobile-fab"
      :class="{ 'is-hidden': fabHidden }"
      :aria-label="t('homeTop.quickCapturePlaceholder')"
      @click="openQuickCompose"
    >
      <Write class="w-5 h-5" />
    </button>
  </div>
</template>

<script setup lang="ts">
import HomeHeader from './HomeHeader.vue'
import HomeBanner from './HomeBanner.vue'
import HomeSidebarNav from './HomeSidebarNav.vue'
import TheFilter from './TheFilter.vue'
import TheEchos from './TheEchos.vue'
import TheCommandPalette from './TheCommandPalette.vue'
import TheChatLauncher from './TheChatLauncher.vue'
import { defineAsyncComponent, onMounted, ref, onBeforeUnmount, computed, watch } from 'vue'
import {
  useEchoStore,
  useUserStore,
  useSettingStore,
  useConnectStore,
  useEditorStore,
} from '@/stores'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import Write from '@/components/icons/write.vue'
import { analyzeReadingStats } from '@/utils/reading'
import {
  TheCommentWidget,
  TheConnectWidget,
  TheHeatMap,
  TheRecentCard,
} from '@/components/advanced/widget'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const TheEditor = defineAsyncComponent(() => import('./TheEditor.vue'))
const TheTagsManager = defineAsyncComponent(() => import('./TheEditor/TheTagsManager.vue'))
const HubPage = defineAsyncComponent(() => import('@/views/hub/modules/HubPage.vue'))

const userStore = useUserStore()
const settingStore = useSettingStore()
const echoStore = useEchoStore()
const connectStore = useConnectStore()
const editorStore = useEditorStore()
const { isLogin } = storeToRefs(userStore)
const { AgentSetting } = storeToRefs(settingStore)
const { searchingMode, isFilteringMode } = storeToRefs(echoStore)
const mobileSearchOpen = ref(false)
const activeTab = computed<'home' | 'publish' | 'status' | 'tags' | 'hub'>(() => {
  if (route.query.tab === 'publish' && isLogin.value) return 'publish'
  if (route.query.tab === 'status') return 'status'
  if (route.query.tab === 'tags') return 'tags'
  if (route.query.tab === 'hub') return 'hub'
  return 'home'
})
const shouldHideBannerOnMobile = computed(
  () => mobileSearchOpen.value || searchingMode.value || isFilteringMode.value,
)

// Start the (potentially slow) connect lookup before the status widgets mount,
// so it never queues behind the AI Recent request on the status page.
watch(
  activeTab,
  (tab) => {
    if (tab === 'status') void connectStore.getConnectInfo()
  },
  { immediate: true },
)

const mainColumn = ref<HTMLElement | null>(null)

const paletteOpen = ref<boolean>(false)
const chatLauncherOpen = ref<boolean>(false)
const feedLengthFilter = ref<'all' | 'short' | 'long'>('all')
const focusedEchoId = ref<string | null>(null)
const fabHidden = ref(false)
let lastWindowScrollY = 0

const lengthFilterTabs = computed(() => [
  { value: 'all' as const, label: String(t('homeFeed.filterAll')) },
  { value: 'short' as const, label: String(t('homeFeed.filterShort')) },
  { value: 'long' as const, label: String(t('homeFeed.filterLong')) },
])

const visibleEchoList = computed(() => {
  if (feedLengthFilter.value === 'all') return echoStore.echoList
  return echoStore.echoList.filter((item) => {
    const isLong = analyzeReadingStats(item.content).isLongArticle
    return feedLengthFilter.value === 'long' ? isLong : !isLong
  })
})

const chatAvailable = computed(
  () => isLogin.value && userStore.user?.is_admin === true && AgentSetting.value.enable,
)

const openQuickCompose = () => {
  if (!isLogin.value) return
  void router.push({ name: 'home', query: { ...route.query, tab: 'publish' } })
}

const handleWindowScrollForFab = () => {
  const y = window.scrollY
  if (y < 60) {
    fabHidden.value = false
  } else if (y > lastWindowScrollY + 12) {
    fabHidden.value = true
  } else if (y < lastWindowScrollY - 12) {
    fabHidden.value = false
  }
  lastWindowScrollY = y
}

const moveKeyboardFocus = (delta: 1 | -1) => {
  const list = visibleEchoList.value
  if (list.length === 0) return
  const currentIdx = focusedEchoId.value
    ? list.findIndex((item) => item.id === focusedEchoId.value)
    : -1
  let nextIdx = currentIdx < 0 ? (delta > 0 ? 0 : list.length - 1) : currentIdx + delta
  nextIdx = Math.max(0, Math.min(list.length - 1, nextIdx))
  const target = list[nextIdx]
  if (!target) return
  focusedEchoId.value = target.id
  const rowEl = document.querySelector<HTMLElement>(`[data-echo-id="${target.id}"]`)
  rowEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}

const isEditableTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

const handleGlobalKeydown = (event: KeyboardEvent) => {
  const withModifier = (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey
  const isSearchShortcut = withModifier && event.key === 'k'
  if (isSearchShortcut) {
    event.preventDefault()
    paletteOpen.value = !paletteOpen.value
    return
  }
  const isChatShortcut = withModifier && event.key === 'j'
  if (isChatShortcut && chatAvailable.value) {
    event.preventDefault()
    chatLauncherOpen.value = !chatLauncherOpen.value
    return
  }
  if (event.key === 'Escape') {
    if (paletteOpen.value) paletteOpen.value = false
    if (chatLauncherOpen.value) chatLauncherOpen.value = false
    if (focusedEchoId.value) focusedEchoId.value = null
    return
  }
  if (
    !paletteOpen.value &&
    !chatLauncherOpen.value &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.shiftKey &&
    !event.isComposing &&
    !isEditableTarget(event.target)
  ) {
    const key = event.key.toLowerCase()
    if (event.key === '/') {
      event.preventDefault()
      paletteOpen.value = true
      return
    }
    if (isLogin.value && key === 'n' && activeTab.value !== 'publish') {
      event.preventDefault()
      openQuickCompose()
      return
    }
    if (activeTab.value === 'home') {
      if (key === 'j') {
        event.preventDefault()
        moveKeyboardFocus(1)
        return
      }
      if (key === 'k') {
        event.preventDefault()
        moveKeyboardFocus(-1)
        return
      }
      if (event.key === 'Enter' && focusedEchoId.value) {
        event.preventDefault()
        void router.push({ name: 'echo', params: { echoId: focusedEchoId.value } })
      }
    }
  }
}

const prefetchHeavyChunks = () => {
  const trigger = () => {
    import('@/views/echo/EchoView.vue').catch(() => {})
  }
  const ric = (window as Window & { requestIdleCallback?: typeof requestIdleCallback })
    .requestIdleCallback
  if (typeof ric === 'function') {
    ric(trigger, { timeout: 2000 })
  } else {
    window.setTimeout(trigger, 1500)
  }
}

const consumePwaShareTarget = () => {
  if (!isLogin.value) return
  const title = String(route.query.share_title ?? '').trim()
  const text = String(route.query.share_text ?? '').trim()
  const url = String(route.query.share_url ?? '').trim()
  if (!title && !text && !url) return

  const parts = [title, text, url].filter(Boolean)
  const existing = editorStore.echoToAdd.content.trim()
  editorStore.echoToAdd.content = existing ? `${existing}\n\n${parts.join('\n')}` : parts.join('\n')
  const nextQuery = { ...route.query }
  delete nextQuery.share_title
  delete nextQuery.share_text
  delete nextQuery.share_url
  nextQuery.tab = 'publish'
  void router.replace({ name: 'home', query: nextQuery })
}

onMounted(() => {
  if (mainColumn.value) {
    mainColumn.value.scrollLeft = 0
  }
  consumePwaShareTarget()
  window.addEventListener('keydown', handleGlobalKeydown)
  window.addEventListener('scroll', handleWindowScrollForFab, { passive: true })
  prefetchHeavyChunks()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleGlobalKeydown)
  window.removeEventListener('scroll', handleWindowScrollForFab)
})
</script>

<style scoped>
.home-page {
  --home-canvas: var(--color-bg-canvas, #f5f3ef);
  --home-accent: var(--color-accent, #e07020);
  --home-main-max: 34rem;

  min-height: 100dvh;
  background: var(--home-canvas);
  color: var(--color-text-primary);
}

@media (width >= 820px) {
  .home-page {
    height: 100dvh;
    overflow: hidden;
  }
}

.home-shell {
  max-width: 56rem;
  margin: 1rem auto 2.5rem;
  padding: 0 0.75rem;
}

@media (width >= 640px) {
  .home-shell {
    margin-top: 1.25rem;
    margin-bottom: 2rem;
    padding: 0 1rem;
  }
}

@media (width >= 820px) {
  .home-shell {
    margin: 0 auto;
    padding: 0 1rem;
    display: flex;
    flex-direction: column;
    height: 100%;
  }
}

.home-layout {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  align-items: stretch;
  background: transparent;
}

@media (width >= 820px) {
  .home-layout {
    flex: 1;
    min-height: 0;
    flex-direction: row;
    align-items: flex-start;
    justify-content: center;
    gap: clamp(1.25rem, 4vw, 2rem);
    padding: 0;
  }
}

.home-main-track {
  width: 100%;
  max-width: var(--home-main-max);
  margin-left: auto;
  margin-right: auto;
}

.home-main {
  width: 100%;
  min-width: 0;
  flex: 1 1 auto;
  overflow-x: visible;
}

@media (width >= 820px) {
  .home-main {
    min-height: 0;
    align-self: stretch;
    overflow-y: auto;

    /* No visible scrollbar: scrolling stays wheel/touch/keyboard-driven and
       nothing near the right edge can be mis-grabbed. */
    scrollbar-width: none;
    overscroll-behavior: contain;
    flex: 0 1 var(--home-main-max);
    max-width: var(--home-main-max);
    padding: 1.5rem 0 2rem;
  }

  .home-main::-webkit-scrollbar {
    display: none;
  }

  .home-main--unclipped {
    overflow: visible auto;
  }
}

.home-aside {
  display: flex;
  flex-direction: column;
  gap: 0.875rem;
  width: 100%;
}

.home-aside__filter-block {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.home-aside__version {
  display: inline-block;
  margin: 0;
  margin-top: 0.5rem;
  padding-inline: 0.5rem;
  font-family: var(--font-family-display);
  font-weight: 600;
  font-size: 0.75rem;
  line-height: 1.25;
  letter-spacing: 0.02em;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-secondary);
  text-decoration: none;
  cursor: pointer;
  transition: color 0.2s;
}

.home-aside__version:hover {
  color: var(--color-text-primary);
}

.home-content-block {
  width: 100%;
}

.home-quick-capture {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  width: 100%;
  margin: 0.25rem 0 0.75rem;
  padding: 0.55rem 0.8rem;
  border-radius: 0.65rem;
  border: 1px dashed var(--color-border-strong);
  background: color-mix(in srgb, var(--color-bg-surface) 80%, transparent);
  color: var(--color-text-muted);
  font-size: 0.84rem;
  text-align: left;
  cursor: pointer;
  transition:
    color 0.15s ease,
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.home-quick-capture:hover {
  color: var(--color-text-primary);
  border-color: color-mix(in srgb, var(--color-accent, #e07020) 50%, var(--color-border-strong));
  background: var(--color-bg-surface);
}

.home-quick-capture__prompt {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
}

.home-quick-capture__dot {
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 999px;
  background: var(--color-accent, #e07020);
  opacity: 0.8;
}

.home-quick-capture__kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.35rem;
  height: 1.35rem;
  padding: 0 0.3rem;
  border-radius: 5px;
  border: 1px solid var(--color-border-subtle);
  background: var(--color-bg-muted);
  font-family: var(--font-family-mono, monospace);
  font-size: 0.68rem;
  color: var(--color-text-secondary);
}

.home-feed-tabs {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  margin: 0.15rem 0 0.6rem;
  padding: 0.18rem;
  border: 1px solid var(--color-border-subtle);
  border-radius: 999px;
  background: color-mix(in srgb, var(--color-bg-muted) 65%, transparent);
}

.home-feed-tab {
  padding: 0.2rem 0.68rem;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 0.74rem;
  font-weight: 500;
  cursor: pointer;
  transition:
    color 0.15s ease,
    background-color 0.15s ease;
}

.home-feed-tab:hover {
  color: var(--color-text-primary);
}

.home-feed-tab.is-active {
  background: var(--color-bg-surface);
  color: var(--color-accent);
  font-weight: 600;
  box-shadow: var(--shadow-sm);
}

.home-mobile-fab {
  position: fixed;
  right: 1.15rem;
  bottom: 1.35rem;
  z-index: 45;
  display: grid;
  width: 3rem;
  height: 3rem;
  place-items: center;
  border: 0;
  border-radius: 999px;
  background: var(--color-accent);
  color: var(--color-bg-surface);
  box-shadow: var(--shadow-md);
  cursor: pointer;
  transition:
    transform 0.22s ease,
    opacity 0.22s ease;
}

.home-mobile-fab.is-hidden {
  opacity: 0;
  transform: translateY(1rem) scale(0.9);
  pointer-events: none;
}

@media (width >= 820px) {
  .home-mobile-fab {
    display: none;
  }
}

.home-content-block--publish {
  padding-inline: 0;
}

.home-status-widgets {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

@media (width >= 768px) {
  .home-content-block--publish {
    padding-inline: 1.75rem;
  }
}

@media (width >= 1024px) {
  .home-content-block--publish {
    padding-inline: 2rem;
  }
}

.home-aside--mobile {
  display: flex;
  margin-top: 0.5rem;
  margin-bottom: 0.75rem;
}

@media (width >= 820px) {
  .home-aside--mobile {
    display: none !important;
  }

  .home-aside--rail {
    display: flex;
    width: 14rem;
    flex-shrink: 0;
    align-self: flex-start;
    margin-top: 1.5rem;
  }
}

@media (width <= 819.98px) {
  .home-banner--mobile-hidden {
    display: none;
  }

  .home-aside--rail {
    display: none !important;
  }
}
</style>
