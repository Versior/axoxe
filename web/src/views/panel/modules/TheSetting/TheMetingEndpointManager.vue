<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Copyright (C) 2025-2026 lin-snow -->
<template>
  <section class="meting-manager">
    <div class="meting-header">
      <div class="meting-title-group">
        <h2 class="font-semibold text-[var(--color-text-secondary)] leading-5">
          {{ t('systemSetting.metingApi') }}
        </h2>
        <span class="meting-mode-pill" :class="{ 'is-custom': isCustomized }">
          {{
            isCustomized
              ? t('systemSetting.metingCustomCount', { count: activeEndpoints.length })
              : t('systemSetting.metingApiAuto')
          }}
        </span>
        <span v-if="probeSummary" class="meting-summary-pill" :class="probeSummary.tone">
          {{ probeSummary.label }}
        </span>
      </div>

      <div class="meting-actions">
        <BaseButton
          type="button"
          class="meting-btn"
          :disabled="checkingAll || saving || activeEndpoints.length === 0"
          @click="handleCheckAll"
        >
          {{ checkingAll ? t('systemSetting.metingChecking') : t('systemSetting.metingCheckAll') }}
        </BaseButton>
        <BaseButton
          type="button"
          class="meting-btn"
          :disabled="saving || activeEndpoints.length >= MAX_ENDPOINTS"
          @click="openAddForm"
        >
          {{ t('systemSetting.metingAdd') }}
        </BaseButton>
        <BaseButton
          v-if="isCustomized"
          type="button"
          class="meting-btn"
          :disabled="saving || checkingAll"
          @click="handleResetDefaults"
        >
          {{ t('systemSetting.metingResetDefault') }}
        </BaseButton>
      </div>
    </div>

    <p class="text-xs text-[var(--color-text-muted)] mb-2">
      {{ t('systemSetting.metingApiHint') }}
    </p>

    <div v-if="adding" class="meting-inline-form">
      <BaseInput
        v-model="addUrl"
        type="text"
        :placeholder="t('systemSetting.metingApiPlaceholder')"
        class="w-full py-1!"
        @keyup.enter="handleAddEndpoint(true)"
      />
      <div class="meting-inline-actions">
        <BaseButton
          type="button"
          class="meting-btn is-accent"
          :disabled="saving || addingChecking || !addUrl.trim()"
          @click="handleAddEndpoint(true)"
        >
          {{
            addingChecking ? t('systemSetting.metingChecking') : t('systemSetting.metingTestAndAdd')
          }}
        </BaseButton>
        <BaseButton
          type="button"
          class="meting-btn"
          :disabled="saving || addingChecking || !addUrl.trim()"
          @click="handleAddEndpoint(false)"
        >
          {{ t('systemSetting.metingSaveDirect') }}
        </BaseButton>
        <BaseButton
          type="button"
          class="meting-btn"
          :disabled="saving || addingChecking"
          @click="closeAddForm"
        >
          {{ t('commonUi.cancel') }}
        </BaseButton>
      </div>
    </div>

    <ul class="meting-list">
      <li
        v-for="(endpoint, index) in activeEndpoints"
        :key="`${index}-${endpoint}`"
        class="meting-row"
        :class="rowStatusClass(endpoint)"
      >
        <div class="meting-row-main">
          <div class="meting-row-url">
            <span class="meting-rank-badge" :class="{ 'is-primary': index === 0 }">
              {{
                index === 0
                  ? t('systemSetting.metingPrimary')
                  : t('systemSetting.metingBackup', { index: index + 1 })
              }}
            </span>
            <span v-if="!isCustomized" class="meting-default-tag">
              {{ t('systemSetting.metingBuiltIn') }}
            </span>
            <code class="meting-url-code" :title="endpoint">{{ endpoint }}</code>
          </div>

          <div class="meting-row-controls">
            <span
              v-if="probeMap[endpoint]"
              class="meting-status-badge"
              :class="statusBadgeClass(probeMap[endpoint]!)"
            >
              {{ formatStatusBadge(probeMap[endpoint]!) }}
            </span>
            <button
              type="button"
              class="meting-link-btn"
              :disabled="checkingEndpoint === endpoint || checkingAll || saving"
              @click="handleCheckSingle(endpoint)"
            >
              {{
                checkingEndpoint === endpoint
                  ? t('systemSetting.metingChecking')
                  : t('systemSetting.metingTestOne')
              }}
            </button>
            <button
              type="button"
              class="meting-link-btn"
              :class="{ 'is-danger-highlight': probeMap[endpoint] && !probeMap[endpoint]!.ok }"
              :disabled="saving"
              @click="startReplace(index, endpoint)"
            >
              {{ t('systemSetting.metingReplace') }}
            </button>
            <button
              v-if="index > 0"
              type="button"
              class="meting-link-btn"
              :disabled="saving"
              @click="handleSetPrimary(index)"
            >
              {{ t('systemSetting.metingSetPrimary') }}
            </button>
            <button
              v-if="activeEndpoints.length > 1 || isCustomized"
              type="button"
              class="meting-link-btn is-muted-danger"
              :disabled="saving"
              @click="handleRemove(index)"
            >
              {{ t('commonUi.delete') }}
            </button>
          </div>
        </div>

        <div v-if="probeMap[endpoint]" class="meting-platforms">
          <span
            class="meting-platform-chip"
            :class="probeMap[endpoint]!.netease.ok ? 'is-ok' : 'is-fail'"
            :title="platformTooltip(probeMap[endpoint]!.netease)"
          >
            {{ t('systemSetting.metingNetease') }}:
            {{ formatPlatformSummary(probeMap[endpoint]!.netease) }}
          </span>
          <span
            class="meting-platform-chip"
            :class="probeMap[endpoint]!.tencent.ok ? 'is-ok' : 'is-fail'"
            :title="platformTooltip(probeMap[endpoint]!.tencent)"
          >
            {{ t('systemSetting.metingTencent') }}:
            {{ formatPlatformSummary(probeMap[endpoint]!.tencent) }}
          </span>
        </div>

        <div v-if="replacingIndex === index" class="meting-inline-form is-replace">
          <BaseInput
            v-model="replaceUrl"
            type="text"
            :placeholder="t('systemSetting.metingReplacePlaceholder')"
            class="w-full py-1!"
            @keyup.enter="handleConfirmReplace(index, true)"
          />
          <div class="meting-inline-actions">
            <BaseButton
              type="button"
              class="meting-btn is-accent"
              :disabled="saving || replacingChecking || !replaceUrl.trim()"
              @click="handleConfirmReplace(index, true)"
            >
              {{
                replacingChecking
                  ? t('systemSetting.metingChecking')
                  : t('systemSetting.metingTestAndReplace')
              }}
            </BaseButton>
            <BaseButton
              type="button"
              class="meting-btn"
              :disabled="saving || replacingChecking || !replaceUrl.trim()"
              @click="handleConfirmReplace(index, false)"
            >
              {{ t('systemSetting.metingSaveDirect') }}
            </BaseButton>
            <BaseButton
              type="button"
              class="meting-btn"
              :disabled="saving || replacingChecking"
              @click="cancelReplace"
            >
              {{ t('commonUi.cancel') }}
            </BaseButton>
          </div>
        </div>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import BaseButton from '@/components/common/BaseButton.vue'
import BaseInput from '@/components/common/BaseInput.vue'
import { fetchTestMetingEndpoints, fetchUpdateSettings } from '@/service/api'
import { useSettingStore } from '@/stores'
import { DEFAULT_METING_ENDPOINTS, resolveConfiguredMetingEndpoints } from '@/utils/meting'
import { theToast } from '@/utils/toast'

const MAX_ENDPOINTS = 20

const settingStore = useSettingStore()
const { SystemSetting } = storeToRefs(settingStore)
const { t } = useI18n()

const probeMap = ref<Record<string, App.Api.Setting.MetingEndpointProbeResult>>({})
const checkingAll = ref(false)
const checkingEndpoint = ref('')
const saving = ref(false)

const adding = ref(false)
const addUrl = ref('')
const addingChecking = ref(false)

const replacingIndex = ref<number | null>(null)
const replaceUrl = ref('')
const replacingChecking = ref(false)

const configuredEndpoints = computed(() => resolveConfiguredMetingEndpoints(SystemSetting.value))
const isCustomized = computed(() => configuredEndpoints.value.length > 0)
const activeEndpoints = computed(() =>
  isCustomized.value ? configuredEndpoints.value : [...DEFAULT_METING_ENDPOINTS],
)

const probeSummary = computed(() => {
  const probed = activeEndpoints.value
    .map((ep) => probeMap.value[ep])
    .filter((item): item is App.Api.Setting.MetingEndpointProbeResult => Boolean(item))
  if (probed.length === 0) return null
  const okCount = probed.filter((item) => item.ok).length
  const total = probed.length
  if (okCount === total) {
    return {
      tone: 'is-ok',
      label: t('systemSetting.metingSummaryOk', { ok: okCount, total }),
    }
  }
  if (okCount === 0) {
    return {
      tone: 'is-fail',
      label: t('systemSetting.metingSummaryAllFailed', { total }),
    }
  }
  return {
    tone: 'is-warn',
    label: t('systemSetting.metingSummaryPartial', { ok: okCount, total }),
  }
})

function isValidHttpUrl(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed) return false
  const normalized = trimmed
    .replaceAll(':server', 'netease')
    .replaceAll(':type', 'song')
    .replaceAll(':id', '1')
    .replaceAll(':auth', '0')
    .replaceAll(':r', '0')
  try {
    const parsed = new URL(normalized)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

async function persistEndpoints(nextList: string[], successMessage: string) {
  saving.value = true
  try {
    const cleaned = [...new Set(nextList.map((item) => item.trim()).filter(Boolean))].slice(
      0,
      MAX_ENDPOINTS,
    )
    const payload: App.Api.Setting.SystemSetting = {
      ...SystemSetting.value,
      meting_apis: cleaned,
      meting_api: cleaned[0] ?? '',
    }
    const res = await fetchUpdateSettings(payload)
    if (res.code === 1) {
      SystemSetting.value.meting_apis = cleaned
      SystemSetting.value.meting_api = cleaned[0] ?? ''
      theToast.success(successMessage)
      await settingStore.getSystemSetting()
      return true
    }
    return false
  } finally {
    saving.value = false
  }
}

async function runProbe(endpoints: string[]) {
  const res = await fetchTestMetingEndpoints(endpoints)
  if (res.code !== 1 || !res.data?.results) {
    theToast.error(res.msg || String(t('systemSetting.metingCheckFailed')))
    return null
  }
  const next = { ...probeMap.value }
  for (const item of res.data.results) {
    next[item.endpoint] = item
  }
  probeMap.value = next
  return res.data.results
}

async function handleCheckAll() {
  if (checkingAll.value || activeEndpoints.value.length === 0) return
  checkingAll.value = true
  try {
    const results = await runProbe(activeEndpoints.value)
    if (!results) return
    const okCount = results.filter((item) => item.ok).length
    if (okCount === results.length) {
      theToast.success(String(t('systemSetting.metingCheckAllOk')))
    } else if (okCount === 0) {
      theToast.warning(String(t('systemSetting.metingCheckAllFailed')))
    } else {
      theToast.warning(
        String(t('systemSetting.metingCheckPartialWarn', { ok: okCount, total: results.length })),
      )
    }
  } finally {
    checkingAll.value = false
  }
}

async function handleCheckSingle(endpoint: string) {
  if (checkingEndpoint.value || checkingAll.value) return
  checkingEndpoint.value = endpoint
  try {
    const results = await runProbe([endpoint])
    const item = results?.[0]
    if (!item) return
    if (item.ok) {
      theToast.success(String(t('systemSetting.metingEndpointHealthy')))
    } else {
      theToast.warning(String(t('systemSetting.metingEndpointUnhealthy')))
    }
  } finally {
    checkingEndpoint.value = ''
  }
}

function openAddForm() {
  cancelReplace()
  adding.value = true
  addUrl.value = ''
}

function closeAddForm() {
  adding.value = false
  addUrl.value = ''
}

async function handleAddEndpoint(testFirst: boolean) {
  const candidate = addUrl.value.trim()
  if (!isValidHttpUrl(candidate)) {
    theToast.error(String(t('systemSetting.metingInvalidUrl')))
    return
  }
  if (activeEndpoints.value.includes(candidate)) {
    theToast.warning(String(t('systemSetting.metingDuplicateUrl')))
    return
  }
  if (testFirst) {
    addingChecking.value = true
    try {
      const results = await runProbe([candidate])
      const item = results?.[0]
      if (!item?.ok) {
        theToast.warning(String(t('systemSetting.metingProbeRejectSave')))
        return
      }
    } finally {
      addingChecking.value = false
    }
  }
  const ok = await persistEndpoints(
    [...activeEndpoints.value, candidate],
    String(t('systemSetting.metingAdded')),
  )
  if (ok) closeAddForm()
}

function startReplace(index: number, currentUrl: string) {
  closeAddForm()
  replacingIndex.value = index
  replaceUrl.value = currentUrl
}

function cancelReplace() {
  replacingIndex.value = null
  replaceUrl.value = ''
}

async function handleConfirmReplace(index: number, testFirst: boolean) {
  const candidate = replaceUrl.value.trim()
  if (!isValidHttpUrl(candidate)) {
    theToast.error(String(t('systemSetting.metingInvalidUrl')))
    return
  }
  const current = activeEndpoints.value[index]
  if (candidate === current) {
    cancelReplace()
    return
  }
  if (testFirst) {
    replacingChecking.value = true
    try {
      const results = await runProbe([candidate])
      const item = results?.[0]
      if (!item?.ok) {
        theToast.warning(String(t('systemSetting.metingProbeRejectSave')))
        return
      }
    } finally {
      replacingChecking.value = false
    }
  }
  const next = [...activeEndpoints.value]
  next[index] = candidate
  const ok = await persistEndpoints(next, String(t('systemSetting.metingReplaced')))
  if (ok) cancelReplace()
}

async function handleSetPrimary(index: number) {
  const next = [...activeEndpoints.value]
  const [target] = next.splice(index, 1)
  if (!target) return
  next.unshift(target)
  await persistEndpoints(next, String(t('systemSetting.metingPrimaryUpdated')))
}

async function handleRemove(index: number) {
  const next = activeEndpoints.value.filter((_, idx) => idx !== index)
  await persistEndpoints(next, String(t('systemSetting.metingRemoved')))
}

async function handleResetDefaults() {
  cancelReplace()
  closeAddForm()
  await persistEndpoints([], String(t('systemSetting.metingResetDone')))
}

function rowStatusClass(endpoint: string) {
  const probe = probeMap.value[endpoint]
  if (!probe) return ''
  if (!probe.ok) return 'is-row-fail'
  if (probe.netease.ok && probe.tencent.ok) return 'is-row-ok'
  return 'is-row-warn'
}

function statusBadgeClass(probe: App.Api.Setting.MetingEndpointProbeResult) {
  if (!probe.ok) return 'is-fail'
  if (probe.netease.ok && probe.tencent.ok) return 'is-ok'
  return 'is-warn'
}

function formatStatusBadge(probe: App.Api.Setting.MetingEndpointProbeResult) {
  if (!probe.ok) return t('systemSetting.metingStatusFailed')
  if (probe.netease.ok && probe.tencent.ok) {
    return `${t('systemSetting.metingStatusHealthy')} · ${probe.latency_ms}ms`
  }
  return `${t('systemSetting.metingStatusPartial')} · ${probe.latency_ms}ms`
}

function formatPlatformSummary(platform: App.Api.Setting.MetingPlatformProbeResult) {
  if (platform.ok) return `${t('systemSetting.metingPlatformOk')} (${platform.latency_ms}ms)`
  return platform.error || t('systemSetting.metingPlatformFailed')
}

function platformTooltip(platform: App.Api.Setting.MetingPlatformProbeResult) {
  if (platform.ok && platform.track_name) {
    return `${platform.track_name} · ${platform.latency_ms}ms`
  }
  return platform.error || ''
}
</script>

<style scoped>
.meting-manager {
  margin: 0.5rem 0 0.75rem;
  padding: 0.75rem;
  border: 1px solid var(--color-border-subtle);
  border-radius: var(--radius-md);
  background: var(--color-bg-muted);
}

.meting-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.35rem;
}

.meting-title-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.meting-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
}

.meting-mode-pill,
.meting-summary-pill,
.meting-rank-badge,
.meting-default-tag,
.meting-status-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
  font-size: 0.7rem;
  font-weight: 600;
  line-height: 1.35;
}

.meting-mode-pill {
  background: var(--color-bg-surface);
  color: var(--color-text-muted);
  border: 1px solid var(--color-border-subtle);
}

.meting-mode-pill.is-custom {
  color: var(--color-accent);
  border-color: color-mix(in srgb, var(--color-accent) 40%, var(--color-border-subtle));
  background: var(--color-accent-soft);
}

.meting-summary-pill.is-ok,
.meting-status-badge.is-ok {
  background: color-mix(in srgb, #16a34a 14%, var(--color-bg-surface));
  color: #15803d;
}

.meting-summary-pill.is-warn,
.meting-status-badge.is-warn {
  background: color-mix(in srgb, #d97706 14%, var(--color-bg-surface));
  color: #b45309;
}

.meting-summary-pill.is-fail,
.meting-status-badge.is-fail {
  background: color-mix(in srgb, #dc2626 14%, var(--color-bg-surface));
  color: #b91c1c;
}

.meting-btn {
  height: 1.75rem;
  padding: 0 0.6rem;
  border-radius: 0.375rem;
  font-size: 0.75rem;
}

.meting-btn.is-accent {
  border-color: color-mix(in srgb, var(--color-accent) 55%, var(--color-border-subtle));
  color: var(--color-accent);
}

.meting-inline-form {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin-bottom: 0.55rem;
  padding: 0.55rem;
  border: 1px dashed var(--color-border-subtle);
  border-radius: calc(var(--radius-md) - 0.15rem);
  background: var(--color-bg-surface);
}

.meting-inline-form.is-replace {
  margin-top: 0.45rem;
  margin-bottom: 0;
}

.meting-inline-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.meting-list {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.meting-row {
  padding: 0.55rem 0.65rem;
  border: 1px solid var(--color-border-subtle);
  border-radius: calc(var(--radius-md) - 0.15rem);
  background: var(--color-bg-surface);
  transition: border-color 0.15s ease;
}

.meting-row.is-row-fail {
  border-color: color-mix(in srgb, #dc2626 42%, var(--color-border-subtle));
}

.meting-row.is-row-warn {
  border-color: color-mix(in srgb, #d97706 38%, var(--color-border-subtle));
}

.meting-row.is-row-ok {
  border-color: color-mix(in srgb, #16a34a 35%, var(--color-border-subtle));
}

.meting-row-main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
}

.meting-row-url {
  display: flex;
  flex: 1 1 14rem;
  min-width: 0;
  align-items: center;
  gap: 0.35rem;
}

.meting-rank-badge {
  flex: 0 0 auto;
  background: var(--color-bg-muted);
  color: var(--color-text-secondary);
}

.meting-rank-badge.is-primary {
  background: var(--color-accent-soft);
  color: var(--color-accent);
}

.meting-default-tag {
  flex: 0 0 auto;
  border: 1px solid var(--color-border-subtle);
  color: var(--color-text-muted);
}

.meting-url-code {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  font-size: 0.78rem;
  color: var(--color-text-primary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.meting-row-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
}

.meting-link-btn {
  padding: 0.15rem 0.45rem;
  border: 1px solid var(--color-border-subtle);
  border-radius: 0.35rem;
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 0.72rem;
  cursor: pointer;
  transition:
    color 0.15s ease,
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.meting-link-btn:hover:not(:disabled) {
  color: var(--color-accent);
  border-color: color-mix(in srgb, var(--color-accent) 45%, var(--color-border-subtle));
  background: var(--color-accent-soft);
}

.meting-link-btn:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.meting-link-btn.is-danger-highlight {
  color: #b91c1c;
  border-color: color-mix(in srgb, #dc2626 50%, var(--color-border-subtle));
  background: color-mix(in srgb, #dc2626 10%, var(--color-bg-surface));
  font-weight: 600;
}

.meting-link-btn.is-muted-danger:hover:not(:disabled) {
  color: #b91c1c;
  border-color: color-mix(in srgb, #dc2626 45%, var(--color-border-subtle));
  background: color-mix(in srgb, #dc2626 10%, var(--color-bg-surface));
}

.meting-platforms {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.4rem;
  padding-top: 0.35rem;
  border-top: 1px dashed var(--color-border-subtle);
}

.meting-platform-chip {
  display: inline-flex;
  align-items: center;
  padding: 0.1rem 0.45rem;
  border-radius: 0.35rem;
  font-size: 0.7rem;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.meting-platform-chip.is-ok {
  background: color-mix(in srgb, #16a34a 10%, var(--color-bg-muted));
  color: #15803d;
}

.meting-platform-chip.is-fail {
  background: color-mix(in srgb, #dc2626 10%, var(--color-bg-muted));
  color: #b91c1c;
}
</style>
