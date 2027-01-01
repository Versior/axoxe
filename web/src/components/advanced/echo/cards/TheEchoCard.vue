<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Copyright (C) 2025-2026 lin-snow -->
<template>
  <div class="echo-timeline group w-full">
    <div class="echo-header-sticky flex justify-between items-center">
      <div class="flex justify-start items-center h-9">
        <div class="flex items-center h-full pr-1">
          <div class="timeline-marker" :class="{ 'is-first': props.index === 0 }">
            <div class="w-2 h-2 rounded-full bg-[var(--color-accent)]"></div>
          </div>
          <div
            @click="handleExpandEcho(echo.id)"
            class="flex items-center h-full justify-start leading-none text-sm font-semibold text-nowrap text-[var(--color-accent)] cursor-pointer hover:underline hover:decoration-offset-3 hover:decoration-1 mr-1"
          >
            {{ formatDate(props.echo.created_at) }}
          </div>
          <span
            v-if="props.echo.private"
            v-tooltip="t('echoCard.privateStatus')"
            class="echo-private-pill"
          >
            <Lock class="w-3 h-3" />
            <span>{{ t('echoCard.privateBadge') }}</span>
          </span>
          <button
            type="button"
            class="echo-open-btn flex items-center justify-center w-6 h-6 rounded-sm text-[var(--color-text-muted)] opacity-0 transition-opacity duration-150 hover:text-[var(--color-text-primary)] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--color-border-subtle)]"
            :aria-label="t('echoCard.openDetail')"
            v-tooltip="t('echoCard.openDetail')"
            @click="handleExpandEcho(echo.id)"
          >
            <Open class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <EchoActionMenu v-if="userStore.isLogin" :echo="props.echo" />
    </div>

    <div class="timeline-content">
      <div class="px-4 py-3">
        <template v-if="isContentLeadingEcho(props.echo)">
          <div class="mx-auto w-11/12 pl-1 mb-3">
            <div ref="mdBoxRef" class="echo-card-md" :class="{ 'is-collapsed': shouldCollapse }">
              <TheMdPreview :content="props.echo.content" />
              <div v-if="shouldCollapse" class="echo-card-md__fade" aria-hidden="true"></div>
            </div>
            <div v-if="isOverflowing" class="echo-card-collapse-bar">
              <button
                type="button"
                class="echo-card-collapse-btn"
                @click="isExpanded = !isExpanded"
              >
                {{ isExpanded ? t('echoCard.collapseFull') : t('echoCard.expandFull') }}
              </button>
              <button
                type="button"
                class="echo-card-collapse-btn is-primary"
                @click="handleExpandEcho(echo.id)"
              >
                <span>{{ t('echoCard.immersiveRead') }}</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </div>

          <div :class="{ 'mx-auto w-11/12 pl-1': isAvEcho }">
            <TheMediaPlayer
              :echo="props.echo"
              :layout="props.echo.layout"
              :priority="props.index === 0"
            />
          </div>
        </template>

        <template v-else>
          <div :class="{ 'mx-auto w-11/12 pl-1': isAvEcho }">
            <TheMediaPlayer
              :echo="props.echo"
              :layout="props.echo.layout"
              :priority="props.index === 0"
            />
          </div>

          <div class="mx-auto w-11/12 pl-1 mt-3">
            <div ref="mdBoxRef" class="echo-card-md" :class="{ 'is-collapsed': shouldCollapse }">
              <TheMdPreview :content="props.echo.content" />
              <div v-if="shouldCollapse" class="echo-card-md__fade" aria-hidden="true"></div>
            </div>
            <div v-if="isOverflowing" class="echo-card-collapse-bar">
              <button
                type="button"
                class="echo-card-collapse-btn"
                @click="isExpanded = !isExpanded"
              >
                {{ isExpanded ? t('echoCard.collapseFull') : t('echoCard.expandFull') }}
              </button>
              <button
                type="button"
                class="echo-card-collapse-btn is-primary"
                @click="handleExpandEcho(echo.id)"
              >
                <span>{{ t('echoCard.immersiveRead') }}</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </div>
        </template>

        <div v-if="props.echo.extension" class="my-2">
          <TheExtensionRenderer :echo="props.echo" />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue'
import { useUserStore } from '@/stores'
import { TheMdPreview } from '@/components/advanced/md'
import Lock from '@/components/icons/lock.vue'
import Open from '@/components/icons/open.vue'
import { useRouter } from 'vue-router'
import { getEchoFilesBy, isContentLeadingEcho } from '@/utils/echo'
import { formatDate } from '@/utils/other'
import { useI18n } from 'vue-i18n'
import EchoActionMenu from '@/components/advanced/echo/EchoActionMenu.vue'

const TheMediaPlayer = defineAsyncComponent(
  () => import('@/components/advanced/media/TheMediaPlayer.vue'),
)
const TheExtensionRenderer = defineAsyncComponent(
  () => import('@/components/advanced/extension/TheExtensionRenderer.vue'),
)

const { t } = useI18n()

type Echo = App.Api.AXOXE.Echo

const props = defineProps<{
  echo: Echo
  index?: number
}>()

const isAvEcho = computed(
  () => getEchoFilesBy(props.echo, { categories: ['audio', 'video'] }).length > 0,
)

const userStore = useUserStore()

const router = useRouter()

const COLLAPSE_HEIGHT_THRESHOLD_PX = 420
const mdBoxRef = ref<HTMLElement | null>(null)
const isOverflowing = ref(false)
const isExpanded = ref(false)
const shouldCollapse = computed(() => isOverflowing.value && !isExpanded.value)
let resizeObserver: ResizeObserver | null = null

const measureOverflow = () => {
  const el = mdBoxRef.value
  if (!el) return
  isOverflowing.value = el.scrollHeight > COLLAPSE_HEIGHT_THRESHOLD_PX
}

watch(
  () => props.echo.id,
  () => {
    isExpanded.value = false
    void nextTick(measureOverflow)
  },
)

watch(
  () => props.echo.content,
  () => {
    void nextTick(measureOverflow)
  },
)

onMounted(() => {
  void nextTick(() => {
    measureOverflow()
    if (typeof ResizeObserver !== 'undefined' && mdBoxRef.value) {
      resizeObserver = new ResizeObserver(measureOverflow)
      resizeObserver.observe(mdBoxRef.value)
    }
  })
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
})

const handleExpandEcho = (echoId: string) => {
  router.push({
    name: 'echo',
    params: { echoId: echoId },
  })
}
</script>

<style scoped lang="css">
.echo-header-sticky {
  position: relative;
  z-index: 1;
  background-color: var(--color-bg-canvas);
}

.echo-timeline {
  --axis-offset: calc(0.25rem + 1px);
  --axis-line-width: 2px;
  --axis-dot-size: 0.5rem;
  --axis-dot-gap: 0.3rem;

  max-width: 100%;
  overflow: clip visible;
}

.timeline-marker {
  position: relative;
  width: var(--axis-dot-size);
  height: 100%;
  margin-right: 0.5rem;
  margin-left: calc(var(--axis-offset) - (var(--axis-dot-size) / 2));
  display: flex;
  align-items: center;
  justify-content: center;
}

.timeline-content {
  position: relative;
  margin-left: var(--axis-offset);
  max-width: 100%;
  min-width: 0;
  overflow: clip visible;
}

.timeline-content::before {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: var(--axis-line-width);
  background-color: var(--color-border-subtle);
  pointer-events: none;
}

.echo-private-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  margin-right: 0.25rem;
  padding: 0.08rem 0.48rem;
  border-radius: 999px;
  background: var(--color-accent-soft);
  color: var(--color-accent);
  font-size: 0.68rem;
  font-weight: 500;
  line-height: 1.4;
}

.echo-card-md {
  position: relative;
}

.echo-card-md.is-collapsed {
  max-height: 21rem;
  overflow: hidden;
}

.echo-card-md__fade {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 5rem;
  pointer-events: none;
  background: linear-gradient(to bottom, transparent, var(--color-bg-canvas) 92%);
}

.echo-card-collapse-bar {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  margin-top: 0.5rem;
}

.echo-card-collapse-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.22rem;
  height: 1.7rem;
  min-width: 5.5rem;
  padding: 0 0.7rem;
  border: 1px solid var(--color-border-subtle);
  border-radius: 0.45rem;
  background: var(--color-bg-surface);
  color: var(--color-text-secondary);
  font-size: 0.73rem;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition:
    color 0.15s ease,
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.echo-card-collapse-btn:hover {
  color: var(--color-text-primary);
  border-color: var(--color-border-strong);
  background: var(--color-bg-muted);
}

.echo-card-collapse-btn.is-primary {
  color: var(--color-accent);
  border-color: color-mix(in srgb, var(--color-accent) 28%, var(--color-border-subtle));
  background: color-mix(in srgb, var(--color-accent) 7%, var(--color-bg-surface));
}

.echo-card-collapse-btn.is-primary:hover {
  border-color: color-mix(in srgb, var(--color-accent) 45%, var(--color-border-subtle));
  background: color-mix(in srgb, var(--color-accent) 13%, var(--color-bg-surface));
}

@media (hover: hover) {
  .echo-timeline:hover .echo-open-btn {
    opacity: 1;
    animation: echo-open-nudge-left 1200ms ease-out both;
  }
}

.echo-open-btn:focus-visible {
  animation: echo-open-nudge-left 1200ms ease-out both;
}

@keyframes echo-open-nudge-left {
  0% {
    transform: translateX(0);
  }

  16% {
    transform: translateX(-4px);
  }

  28% {
    transform: translateX(1px);
  }

  42% {
    transform: translateX(-3px);
  }

  54% {
    transform: translateX(1px);
  }

  68% {
    transform: translateX(-2px);
  }

  80% {
    transform: translateX(0);
  }

  100% {
    transform: translateX(0);
  }
}
</style>
