<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Copyright (C) 2025-2026 lin-snow -->
<template>
  <PanelCard class="mt-4">
    <div class="w-full">
      <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div>
          <h2 class="text-[var(--color-text-primary)] font-bold text-base">
            {{ t('storageSetting.thumbCacheTitle') }}
          </h2>
          <p class="text-xs text-[var(--color-text-muted)] mt-0.5">
            {{ t('storageSetting.thumbCacheDesc') }}
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <BaseButton
            type="button"
            class="h-8 px-3 text-xs rounded-md"
            :disabled="warming || clearing"
            @click="handleWarm"
          >
            {{
              warming ? t('storageSetting.thumbCacheWarming') : t('storageSetting.thumbCacheWarm')
            }}
          </BaseButton>
          <BaseButton
            type="button"
            class="h-8 px-3 text-xs rounded-md"
            :disabled="clearing || warming || stats.file_count === 0"
            @click="handleClear"
          >
            {{
              clearing
                ? t('storageSetting.thumbCacheClearing')
                : t('storageSetting.thumbCacheClear')
            }}
          </BaseButton>
        </div>
      </div>

      <div class="thumb-stats-bar">
        <span>
          {{
            t('storageSetting.thumbCacheStats', {
              count: stats.file_count,
              size: formatBytes(stats.total_bytes),
            })
          }}
        </span>
      </div>
    </div>
  </PanelCard>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import PanelCard from '@/layout/PanelCard.vue'
import BaseButton from '@/components/common/BaseButton.vue'
import { fetchClearThumbCache, fetchGetThumbCacheStats, fetchWarmThumbCache } from '@/service/api'
import { useBaseDialog } from '@/composables/useBaseDialog'
import { theToast } from '@/utils/toast'

const { t } = useI18n()
const { openConfirm } = useBaseDialog()

const stats = ref<App.Api.File.ThumbCacheStats>({ file_count: 0, total_bytes: 0 })
const warming = ref(false)
const clearing = ref(false)

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let val = bytes
  let idx = 0
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024
    idx += 1
  }
  return `${val >= 10 || idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`
}

async function loadStats() {
  const res = await fetchGetThumbCacheStats()
  if (res.code === 1 && res.data) {
    stats.value = res.data
  }
}

async function handleWarm() {
  if (warming.value) return
  warming.value = true
  try {
    const res = await fetchWarmThumbCache()
    if (res.code === 1 && res.data) {
      theToast.success(
        String(
          t('storageSetting.thumbCacheWarmDone', {
            generated: res.data.generated,
            skipped: res.data.skipped,
            failed: res.data.failed,
          }),
        ),
      )
      await loadStats()
    }
  } finally {
    warming.value = false
  }
}

function handleClear() {
  if (clearing.value) return
  openConfirm({
    title: String(t('storageSetting.thumbCacheClearConfirm')),
    description: String(t('storageSetting.thumbCacheClearConfirmDesc')),
    onConfirm: async () => {
      clearing.value = true
      try {
        const res = await fetchClearThumbCache()
        if (res.code === 1 && res.data) {
          theToast.success(
            String(
              t('storageSetting.thumbCacheClearDone', {
                count: res.data.removed_count,
                size: formatBytes(res.data.freed_bytes),
              }),
            ),
          )
          await loadStats()
        }
      } finally {
        clearing.value = false
      }
    },
  })
}

onMounted(() => {
  void loadStats()
})
</script>

<style scoped>
.thumb-stats-bar {
  display: inline-flex;
  align-items: center;
  padding: 0.28rem 0.65rem;
  border-radius: 999px;
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
  font-size: 0.78rem;
}
</style>
