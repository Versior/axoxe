<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Copyright (C) 2025-2026 lin-snow -->
<template>
  <section v-if="shouldRender" class="related-echos" :aria-label="t('echoPage.connectionsTitle')">
    <header class="related-echos__header">
      <div class="related-echos__heading">
        <span class="related-echos__dot" aria-hidden="true"></span>
        <span>{{ t('echoPage.connectionsTitle') }}</span>
      </div>
      <button
        v-if="userStore.isLogin"
        type="button"
        class="related-echos__quote-btn"
        @click="handleQuoteContinue"
      >
        <span aria-hidden="true">↗</span>
        <span>{{ t('echoCard.quoteContinue') }}</span>
      </button>
    </header>

    <div v-if="backlinks.length > 0" class="related-echos__group">
      <h3 class="related-echos__group-title">
        {{ t('echoPage.backlinksTitle', { count: backlinks.length }) }}
      </h3>
      <div class="related-echos__list">
        <button
          v-for="item in backlinks"
          :key="item.id"
          type="button"
          class="related-echos__card"
          @click="openEcho(item.id)"
        >
          <p class="related-echos__excerpt">{{ excerptOf(item.content) }}</p>
          <div class="related-echos__meta">
            <span>{{ formatDate(item.created_at) }}</span>
            <span v-if="item.tags?.length" class="related-echos__tags">
              #{{ item.tags[0]?.name }}
            </span>
          </div>
        </button>
      </div>
    </div>

    <div v-if="related.length > 0" class="related-echos__group">
      <h3 class="related-echos__group-title">
        {{ t('echoPage.relatedTitle', { count: related.length }) }}
      </h3>
      <div class="related-echos__list">
        <button
          v-for="item in related"
          :key="item.id"
          type="button"
          class="related-echos__card"
          @click="openEcho(item.id)"
        >
          <p class="related-echos__excerpt">{{ excerptOf(item.content) }}</p>
          <div class="related-echos__meta">
            <span>{{ formatDate(item.created_at) }}</span>
            <span v-if="item.tags?.length" class="related-echos__tags">
              <span v-for="tag in item.tags.slice(0, 3)" :key="tag.id">#{{ tag.name }}</span>
            </span>
          </div>
        </button>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { fetchGetRelatedEchos } from '@/service/api'
import { useEditorStore, useUserStore } from '@/stores'
import { formatDate } from '@/utils/other'

const props = defineProps<{
  echo: App.Api.AXOXE.Echo
}>()

const { t } = useI18n()
const router = useRouter()
const userStore = useUserStore()
const editorStore = useEditorStore()

const backlinks = ref<App.Api.AXOXE.Echo[]>([])
const related = ref<App.Api.AXOXE.Echo[]>([])
let seq = 0

const shouldRender = computed(
  () => userStore.isLogin || backlinks.value.length > 0 || related.value.length > 0,
)

const excerptOf = (content: string) => {
  const cleaned = (content || '')
    .replace(/^>\s*\[!(?:bubble|thought|quote|note|spark)\][^\n]*\n?/gi, '')
    .replace(/\[\[echo:[^|\]]+\|?([^\]]*)\]\]/g, '$1')
    .replace(/[#>*`~_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return String(t('markdown.echoRefFallback'))
  return cleaned.length > 88 ? `${cleaned.slice(0, 88)}…` : cleaned
}

const loadConnections = async (echoId: string) => {
  const current = ++seq
  backlinks.value = []
  related.value = []
  if (!echoId) return

  const res = await fetchGetRelatedEchos(echoId, 6)
  if (current !== seq) return
  if (res.code === 1 && res.data) {
    backlinks.value = res.data.backlinks ?? []
    related.value = res.data.related ?? []
  }
}

const openEcho = (echoId: string) => {
  void router.push({ name: 'echo', params: { echoId } })
}

const handleQuoteContinue = () => {
  editorStore.quoteEcho(props.echo)
  void router.push({ name: 'home', query: { tab: 'publish' } })
}

watch(
  () => props.echo.id,
  (id) => {
    void loadConnections(id)
  },
  { immediate: true },
)
</script>

<style scoped>
.related-echos {
  margin: 1.25rem auto 0.75rem;
  max-width: 34rem;
  padding: 0.9rem 1rem;
  border-radius: 0.75rem;
  border: 1px solid var(--color-border-subtle);
  background: color-mix(in srgb, var(--color-bg-surface) 88%, var(--color-bg-muted));
}

.related-echos__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.related-echos__heading {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.78rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--color-text-secondary);
}

.related-echos__dot {
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 999px;
  background: var(--color-accent, #e07020);
}

.related-echos__quote-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.24rem 0.6rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--color-accent, #e07020) 35%, var(--color-border-subtle));
  background: color-mix(in srgb, var(--color-accent, #e07020) 8%, transparent);
  color: var(--color-accent, #e07020);
  font-size: 0.74rem;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease;
}

.related-echos__quote-btn:hover {
  background: color-mix(in srgb, var(--color-accent, #e07020) 15%, transparent);
  border-color: var(--color-accent, #e07020);
}

.related-echos__group {
  margin-top: 0.75rem;
}

.related-echos__group-title {
  margin: 0 0 0.45rem;
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--color-text-muted);
  letter-spacing: 0.03em;
}

.related-echos__list {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.related-echos__card {
  width: 100%;
  text-align: left;
  padding: 0.6rem 0.75rem;
  border-radius: 0.55rem;
  border: 1px solid var(--color-border-subtle);
  background: var(--color-bg-surface);
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    transform 0.1s ease,
    background-color 0.15s ease;
}

.related-echos__card:hover {
  border-color: color-mix(in srgb, var(--color-accent, #e07020) 45%, var(--color-border-subtle));
  background: color-mix(in srgb, var(--color-accent, #e07020) 4%, var(--color-bg-surface));
}

.related-echos__excerpt {
  margin: 0;
  font-size: 0.84rem;
  line-height: 1.5;
  color: var(--color-text-primary);
}

.related-echos__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-top: 0.35rem;
  font-size: 0.72rem;
  color: var(--color-text-muted);
}

.related-echos__tags {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--color-text-secondary);
}
</style>
