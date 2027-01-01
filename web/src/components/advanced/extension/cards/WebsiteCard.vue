<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Copyright (C) 2025-2026 lin-snow -->
<template>
  <ExtensionCardShell :header-label="t('extensionCard.website')">
    <template #header-icon><Link /></template>
    <a
      :href="props.website.site"
      target="_blank"
      rel="noopener noreferrer"
      class="website-card__link website-card__body"
      :class="{ 'website-card__body--rich': Boolean(displayImage) }"
    >
      <div class="website-meta">
        <span class="website-title">{{ displayTitle }}</span>
        <span v-if="displayDescription" class="website-desc">{{ displayDescription }}</span>
        <span class="website-source">
          <img
            v-if="displayFavicon && !faviconBroken"
            :src="displayFavicon"
            alt=""
            loading="lazy"
            referrerpolicy="no-referrer"
            class="website-favicon"
            @error="faviconBroken = true"
          />
          <span v-else class="website-icon-fallback" aria-hidden="true">
            <Link class="w-3 h-3" />
          </span>
          <span class="website-domain">{{ displaySource }}</span>
        </span>
      </div>
      <div v-if="displayImage && !imageBroken" class="website-cover-wrap">
        <img
          :src="displayImage"
          :alt="displayTitle"
          loading="lazy"
          referrerpolicy="no-referrer"
          class="website-cover"
          @error="imageBroken = true"
        />
      </div>
    </a>
  </ExtensionCardShell>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Link from '@/components/icons/link.vue'
import { loadWebsitePreview } from '@/service/api/other'
import ExtensionCardShell from '../shared/ExtensionCardShell.vue'

const { t } = useI18n()

const props = defineProps<{
  website: {
    title: string
    site: string
    description?: string
    image?: string
    favicon?: string
    siteName?: string
  }
}>()

const fetched = ref<App.Api.AXOXE.WebsitePreview | null>(null)
const imageBroken = ref(false)
const faviconBroken = ref(false)

const displayDomain = computed(() => {
  const site = (props.website.site || '').trim()
  if (!site) return ''
  try {
    const parsed = new URL(site)
    return parsed.hostname.replace(/^www\./, '')
  } catch {
    return site.replace(/^https?:\/\//, '').replace(/\/$/, '')
  }
})

const displayTitle = computed(
  () => props.website.title?.trim() || fetched.value?.title || displayDomain.value,
)
const displayDescription = computed(
  () => props.website.description?.trim() || fetched.value?.description || '',
)
const displayImage = computed(() => props.website.image?.trim() || fetched.value?.image || '')
const displayFavicon = computed(() => props.website.favicon?.trim() || fetched.value?.favicon || '')
const displaySource = computed(() => {
  const name = props.website.siteName?.trim() || fetched.value?.site_name || ''
  if (name && name.toLowerCase() !== displayDomain.value.toLowerCase()) {
    return `${name} · ${displayDomain.value}`
  }
  return displayDomain.value
})

let fetchToken = 0
watch(
  () => [props.website.site, props.website.description, props.website.image, props.website.favicon],
  ([site, desc, img, fav]) => {
    imageBroken.value = false
    faviconBroken.value = false
    fetched.value = null

    const trimmed = (site || '').trim()
    if (!trimmed || !/^https?:\/\//i.test(trimmed)) return
    // Already enriched in stored payload — skip remote lookup.
    if (desc?.trim() || img?.trim() || fav?.trim()) return

    const token = ++fetchToken
    void loadWebsitePreview(trimmed).then((data) => {
      if (token !== fetchToken) return
      fetched.value = data
    })
  },
  { immediate: true },
)
</script>

<style scoped>
.website-card__link {
  display: block;
  border-radius: inherit;
  text-decoration: none;
}

.website-card__link:focus-visible {
  outline: none;
  box-shadow:
    0 0 0 1px var(--color-focus-ring),
    0 0 0 4px var(--card-focus-ring-outer);
}

.website-card__body {
  min-width: 0;
  display: flex;
  align-items: stretch;
  justify-content: space-between;
  gap: 0.85rem;
  padding: 0.8rem 0.9rem;
}

.website-meta {
  min-width: 0;
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.28rem;
}

.website-title {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  color: var(--color-text-primary);
  font-size: 0.94rem;
  font-weight: 700;
  line-height: 1.38;
}

.website-desc {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  color: var(--color-text-secondary);
  font-size: 0.8rem;
  line-height: 1.48;
}

.website-source {
  margin-top: 0.12rem;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
}

.website-favicon {
  width: 0.95rem;
  height: 0.95rem;
  border-radius: 0.2rem;
  object-fit: contain;
  flex-shrink: 0;
}

.website-icon-fallback {
  width: 1rem;
  height: 1rem;
  border-radius: 9999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--color-text-muted);
  background: var(--color-bg-muted);
}

.website-domain {
  color: var(--color-text-muted);
  font-size: 0.74rem;
  font-family: var(--font-family-mono);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.website-cover-wrap {
  flex: 0 0 6.8rem;
  height: 4.9rem;
  align-self: center;
  border-radius: 0.45rem;
  overflow: hidden;
  background: var(--color-bg-muted);
  border: 1px solid var(--color-border-subtle);
}

.website-cover {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

@media (width <= 480px) {
  .website-cover-wrap {
    flex-basis: 5.2rem;
    height: 4rem;
  }
}
</style>
