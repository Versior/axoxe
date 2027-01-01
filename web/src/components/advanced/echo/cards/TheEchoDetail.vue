<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Copyright (C) 2025-2026 lin-snow -->
<template>
  <article class="echo-detail w-full mx-auto" :class="isArticle ? 'max-w-[44rem]' : 'max-w-xl'">
    <header class="echo-detail-head">
      <img
        :src="logo"
        alt="logo"
        loading="lazy"
        decoding="async"
        class="w-10 h-10 sm:w-12 sm:h-12 rounded-full ring-1 ring-[var(--color-border-subtle)] shadow-[var(--shadow-sm)] object-cover"
      />
      <div class="flex flex-col min-w-0">
        <div class="flex items-center gap-1">
          <h2
            class="text-[var(--color-text-primary)] font-bold overflow-hidden whitespace-nowrap text-center"
          >
            {{ SystemSetting.server_name }}
          </h2>
          <Verified class="text-sky-500 w-5 h-5" />
        </div>
        <span class="echo-username text-[var(--color-text-secondary)]">@ {{ echo.username }}</span>
      </div>
      <div class="echo-detail-actions ml-auto">
        <button
          v-if="isArticle"
          type="button"
          class="echo-detail-font-btn"
          :class="{ 'is-active': serif }"
          :aria-label="t('echoPage.toggleReadingFont')"
          :title="t('echoPage.toggleReadingFont')"
          @click="emit('toggleSerif')"
        >
          Aa {{ serif ? t('echoPage.fontSans') : t('echoPage.fontSerif') }}
        </button>
        <button
          type="button"
          class="echo-detail-back cursor-pointer rounded-full px-4 py-1 text-sm font-medium ring-1 ring-inset ring-[var(--color-border-subtle)] text-[var(--color-text-primary)] bg-transparent transition-colors duration-200 hover:bg-[var(--color-bg-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
          :aria-label="t('commonNav.back')"
          @click="goBack"
        >
          {{ t('commonNav.back') }}
        </button>
      </div>
    </header>

    <div v-if="isArticle || echo.private" class="echo-reading-strip">
      <span v-if="isArticle" class="echo-reading-pill">
        {{
          t('echoPage.readingStats', {
            words: readingStats.wordCount,
            minutes: readingStats.readingMinutes,
          })
        }}
      </span>
      <span v-if="echo.private" class="echo-reading-pill is-private">
        <Lock class="w-3 h-3" />
        <span>{{ t('echoCard.privateBadge') }}</span>
      </span>
    </div>

    <section class="echo-detail-body" :class="{ 'is-article': isArticle }">
      <template v-if="isContentLeadingEcho(props.echo)">
        <div class="mb-3">
          <TheMdPreview
            :content="props.echo.content"
            :article="isArticle"
            :serif="serif"
            @headings="emit('headings', $event)"
          />
        </div>

        <TheMediaPlayer :echo="props.echo" :layout="props.echo.layout" priority />
      </template>

      <template v-else>
        <TheMediaPlayer :echo="props.echo" :layout="props.echo.layout" priority />

        <div class="mt-3">
          <TheMdPreview
            :content="props.echo.content"
            :article="isArticle"
            :serif="serif"
            @headings="emit('headings', $event)"
          />
        </div>
      </template>

      <div v-if="props.echo.extension" class="my-4">
        <TheExtensionRenderer :echo="props.echo" />
      </div>
    </section>

    <TheEchoMeta :echo="props.echo" />
  </article>
</template>

<script setup lang="ts">
import Verified from '@/components/icons/verified.vue'
import Lock from '@/components/icons/lock.vue'
import TheEchoMeta from '@/components/advanced/echo/cards/TheEchoMeta.vue'
import { computed, defineAsyncComponent } from 'vue'
import { storeToRefs } from 'pinia'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useSettingStore } from '@/stores'
import { resolveAvatarUrl } from '@/service/request/shared'
import { isContentLeadingEcho } from '@/utils/echo'
import { analyzeReadingStats, type ArticleHeading } from '@/utils/reading'
import { TheMdPreview } from '@/components/advanced/md'

const TheMediaPlayer = defineAsyncComponent(
  () => import('@/components/advanced/media/TheMediaPlayer.vue'),
)
const TheExtensionRenderer = defineAsyncComponent(
  () => import('@/components/advanced/extension/TheExtensionRenderer.vue'),
)

type Echo = App.Api.AXOXE.Echo

const props = withDefaults(
  defineProps<{
    echo: Echo
    article?: boolean
    serif?: boolean
  }>(),
  {
    article: undefined,
    serif: false,
  },
)

const emit = defineEmits<{
  (e: 'toggleSerif'): void
  (e: 'headings', items: ArticleHeading[]): void
}>()

const readingStats = computed(() => analyzeReadingStats(props.echo.content))
const isArticle = computed(() => props.article ?? readingStats.value.isLongArticle)

const settingStore = useSettingStore()

const { SystemSetting } = storeToRefs(settingStore)
const logo = computed(() => resolveAvatarUrl(SystemSetting.value?.server_logo))

const router = useRouter()
const { t } = useI18n()

const goBack = () => {
  if (window.history.length > 2) {
    window.history.back()
  } else {
    router.push({ name: 'home' })
  }
}
</script>

<style scoped lang="css">
.echo-detail {
  background-color: transparent;
  padding: 0.5rem 0.25rem;
}

.echo-detail-head {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 0.5rem;
  padding-bottom: 0.75rem;
  background-image: linear-gradient(
    to right,
    var(--color-border-subtle) 0,
    var(--color-border-subtle) 5px,
    transparent 5px,
    transparent 8px
  );
  background-size: 8px 1px;
  background-repeat: repeat-x;
  background-position: left bottom;
}

.echo-detail-actions {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
}

.echo-detail-font-btn {
  padding: 0.28rem 0.68rem;
  border: 1px solid var(--color-border-subtle);
  border-radius: 999px;
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 0.75rem;
  cursor: pointer;
  transition:
    color 0.15s ease,
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.echo-detail-font-btn:hover,
.echo-detail-font-btn.is-active {
  color: var(--color-accent);
  border-color: color-mix(in srgb, var(--color-accent) 45%, var(--color-border-subtle));
  background: var(--color-accent-soft);
}

.echo-reading-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  margin-top: 0.9rem;
}

.echo-reading-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.14rem 0.55rem;
  border-radius: 999px;
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
  font-size: 0.74rem;
  line-height: 1.4;
}

.echo-reading-pill.is-private {
  background: var(--color-accent-soft);
  color: var(--color-accent);
  font-weight: 500;
}

.echo-detail-body {
  padding: 1.65rem 0 2rem;
}

.echo-detail-body.is-article {
  padding: 1.25rem 0 2.25rem;
}

.echo-detail-body :deep(.image-gallery-container > div) {
  width: 100%;
}

.echo-username {
  font-family: var(--font-family-display);
}
</style>
