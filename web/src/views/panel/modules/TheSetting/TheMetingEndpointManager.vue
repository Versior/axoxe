<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Copyright (C) 2025-2026 lin-snow -->
<template>
  <div class="meting-field">
    <div
      class="flex flex-row items-center justify-start text-[var(--color-text-secondary)] gap-2 mb-1"
    >
      <h2 class="font-semibold min-w-28 md:min-w-32 shrink-0 break-words leading-5">
        {{ t('systemSetting.metingApi') }}:
      </h2>

      <div class="meting-summary-bar">
        <div class="meting-summary-main">
          <span
            v-if="probeSummary"
            class="meting-dot"
            :class="probeSummary.tone"
            aria-hidden="true"
          ></span>
          <span class="meting-primary-url" :title="primaryEndpoint">
            {{ primaryEndpointDisplay }}
          </span>
          <span class="meting-meta-pill" :class="{ 'is-custom': isCustomized }">
            {{
              isCustomized
                ? t('systemSetting.metingCustomCount', { count: activeEndpoints.length })
                : t('systemSetting.metingDefaultCount', { count: activeEndpoints.length })
            }}
          </span>
          <span v-if="probeSummary" class="meting-meta-pill" :class="probeSummary.tone">
            {{ probeSummary.label }}
          </span>
        </div>

        <div class="meting-summary-actions">
          <button
            type="button"
            class="meting-inline-btn"
            :disabled="checkingAll || saving || activeEndpoints.length === 0"
            @click="handleQuickCheck"
          >
            {{
              checkingAll ? t('systemSetting.metingChecking') : t('systemSetting.metingCheckAll')
            }}
          </button>
          <button
            type="button"
            class="meting-inline-btn"
            :class="{ 'is-active': expanded }"
            @click="expanded = !expanded"
          >
            {{ expanded ? t('systemSetting.metingCollapse') : t('systemSetting.metingManage') }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="expanded" class="meting-drawer">
      <div class="meting-drawer-top">
        <p class="meting-drawer-hint">
          {{ isCustomized ? t('systemSetting.metingApiHint') : t('systemSetting.metingApiAuto') }}
        </p>
        <div class="meting-drawer-toolbar">
          <button
            type="button"
            class="meting-inline-btn"
            :disabled="saving || activeEndpoints.length >= MAX_ENDPOINTS"
            @click="openAddForm"
          >
            + {{ t('systemSetting.metingAdd') }}
          </button>
          <button
            v-if="isCustomized"
            type="button"
            class="meting-inline-btn"
            :disabled="saving || checkingAll"
            @click="handleResetDefaults"
          >
            {{ t('systemSetting.metingResetDefault') }}
          </button>
        </div>
      </div>

      <div v-if="adding" class="meting-editor-bar">
        <BaseInput
          v-model="addUrl"
          type="text"
          :placeholder="t('systemSetting.metingApiPlaceholder')"
          class="w-full py-1!"
          @keyup.enter="handleAddEndpoint(true)"
        />
        <div class="meting-editor-actions">
          <button
            type="button"
            class="meting-inline-btn is-accent"
            :disabled="saving || addingChecking || !addUrl.trim()"
            @click="handleAddEndpoint(true)"
          >
            {{
              addingChecking
                ? t('systemSetting.metingChecking')
                : t('systemSetting.metingTestAndAdd')
            }}
          </button>
          <button
            type="button"
            class="meting-inline-btn"
            :disabled="saving || addingChecking || !addUrl.trim()"
            @click="handleAddEndpoint(false)"
          >
            {{ t('systemSetting.metingSaveDirect') }}
          </button>
          <button
            type="button"
            class="meting-inline-btn"
            :disabled="saving || addingChecking"
            @click="closeAddForm"
          >
            {{ t('commonUi.cancel') }}
          </button>
        </div>
      </div>

      <ul class="meting-list">
        <li
          v-for="(endpoint, index) in activeEndpoints"
          :key="`${index}-${endpoint}`"
          class="meting-row"
          :class="rowStatusClass(endpoint)"
        >
          <div class="meting-row-line">
            <div class="meting-row-left">
              <span
                class="meting-dot"
                :class="dotClass(probeMap[endpoint])"
                :title="probeMap[endpoint] ? formatStatusBadge(probeMap[endpoint]!) : ''"
                aria-hidden="true"
              ></span>
              <span class="meting-index" :class="{ 'is-primary': index === 0 }">
                {{ index === 0 ? t('systemSetting.metingPrimary') : `#${index + 1}` }}
              </span>
              <code class="meting-url-code" :title="endpoint">{{ endpoint }}</code>
            </div>

            <div class="meting-row-ops">
              <span
                v-if="probeMap[endpoint]"
                class="meting-status-text"
                :class="statusBadgeClass(probeMap[endpoint]!)"
              >
                {{ formatStatusBadge(probeMap[endpoint]!) }}
              </span>
              <button
                type="button"
                class="meting-op-btn"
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
                class="meting-op-btn"
                :class="{ 'is-danger-highlight': probeMap[endpoint] && !probeMap[endpoint]!.ok }"
                :disabled="saving"
                @click="startReplace(index, endpoint)"
              >
                {{ t('systemSetting.metingReplace') }}
              </button>
              <button
                v-if="index > 0"
                type="button"
                class="meting-op-btn"
                :disabled="saving"
                @click="handleSetPrimary(index)"
              >
                {{ t('systemSetting.metingSetPrimary') }}
              </button>
              <button
                v-if="activeEndpoints.length > 1 || isCustomized"
                type="button"
                class="meting-op-btn is-muted-danger"
                :disabled="saving"
                @click="handleRemove(index)"
              >
                {{ t('commonUi.delete') }}
              </button>
            </div>
          </div>

          <div v-if="probeMap[endpoint]" class="meting-platform-line">
            <span
              class="meting-platform-item"
              :class="probeMap[endpoint]!.netease.ok ? 'is-ok' : 'is-fail'"
              :title="platformTooltip(probeMap[endpoint]!.netease)"
            >
              {{ t('systemSetting.metingNetease') }}:
              {{ formatPlatformSummary(probeMap[endpoint]!.netease) }}
            </span>
            <span class="meting-sep" aria-hidden="true">·</span>
            <span
              class="meting-platform-item"
              :class="probeMap[endpoint]!.tencent.ok ? 'is-ok' : 'is-fail'"
              :title="platformTooltip(probeMap[endpoint]!.tencent)"
            >
              {{ t('systemSetting.metingTencent') }}:
              {{ formatPlatformSummary(probeMap[endpoint]!.tencent) }}
            </span>
          </div>

          <div v-if="replacingIndex === index" class="meting-editor-bar is-replace">
            <BaseInput
              v-model="replaceUrl"
              type="text"
              :placeholder="t('systemSetting.metingReplacePlaceholder')"
              class="w-full py-1!"
              @keyup.enter="handleConfirmReplace(index, true)"
            />
            <div class="meting-editor-actions">
              <button
                type="button"
                class="meting-inline-btn is-accent"
                :disabled="saving || replacingChecking || !replaceUrl.trim()"
                @click="handleConfirmReplace(index, true)"
              >
                {{
                  replacingChecking
                    ? t('systemSetting.metingChecking')
                    : t('systemSetting.metingTestAndReplace')
                }}
              </button>
              <button
                type="button"
                class="meting-inline-btn"
                :disabled="saving || replacingChecking || !replaceUrl.trim()"
                @click="handleConfirmReplace(index, false)"
              >
                {{ t('systemSetting.metingSaveDirect') }}
              </button>
              <button
                type="button"
                class="meting-inline-btn"
                :disabled="saving || replacingChecking"
                @click="cancelReplace"
              >
                {{ t('commonUi.cancel') }}
              </button>
            </div>
          </div>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import BaseInput from '@/components/common/BaseInput.vue'
import { fetchTestMetingEndpoints, fetchUpdateSettings } from '@/service/api'
import { useSettingStore } from '@/stores'
import { DEFAULT_METING_ENDPOINTS, resolveConfiguredMetingEndpoints } from '@/utils/meting'
import { theToast } from '@/utils/toast'

const MAX_ENDPOINTS = 20

const settingStore = useSettingStore()
const { SystemSetting } = storeToRefs(settingStore)
const { t } = useI18n()

const expanded = ref(false)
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

const primaryEndpoint = computed(() => activeEndpoints.value[0] ?? '')
const primaryEndpointDisplay = computed(() => {
  const raw = primaryEndpoint.value
  if (!raw) return t('systemSetting.metingApiAuto')
  return raw.replace(/^https?:\/\//i, '')
})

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

async function handleQuickCheck() {
  expanded.value = true
  await handleCheckAll()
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

function dotClass(probe?: App.Api.Setting.MetingEndpointProbeResult) {
  if (!probe) return 'is-idle'
  if (!probe.ok) return 'is-fail'
  if (probe.netease.ok && probe.tencent.ok) return 'is-ok'
  return 'is-warn'
}

function rowStatusClass(endpoint: string) {
  const probe = probeMap.value[endpoint]
  if (!probe) return ''
  return probe.ok ? '' : 'is-row-fail'
}

function statusBadgeClass(probe: App.Api.Setting.MetingEndpointProbeResult) {
  if (!probe.ok) return 'is-fail'
  if (probe.netease.ok && probe.tencent.ok) return 'is-ok'
  return 'is-warn'
}

function formatStatusBadge(probe: App.Api.Setting.MetingEndpointProbeResult) {
  if (!probe.ok) return t('systemSetting.metingStatusFailed')
  if (probe.netease.ok && probe.tencent.ok) {
    return `${t('systemSetting.metingStatusHealthy')} ${probe.latency_ms}ms`
  }
  return `${t('systemSetting.metingStatusPartial')} ${probe.latency_ms}ms`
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
.meting-field {
  margin-bottom: 0.35rem;
}

.meting-summary-bar {
  display: flex;
  flex: 1 1 auto;
  min-width: 0;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.meting-summary-main {
  display: flex;
  flex: 1 1 10rem;
  min-width: 0;
  align-items: center;
  gap: 0.4rem;
}

.meting-primary-url {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.88rem;
  color: var(--color-text-secondary);
}

.meting-meta-pill {
  flex: 0 0 auto;
  padding: 0.08rem 0.42rem;
  border-radius: 999px;
  font-size: 0.7rem;
  line-height: 1.35;
  color: var(--color-text-muted);
  background: var(--color-bg-muted);
}

.meting-meta-pill.is-custom {
  color: var(--color-accent);
  background: var(--color-accent-soft);
}

.meting-meta-pill.is-ok {
  color: #15803d;
  background: color-mix(in srgb, #16a34a 12%, transparent);
}

.meting-meta-pill.is-warn {
  color: #b45309;
  background: color-mix(in srgb, #d97706 12%, transparent);
}

.meting-meta-pill.is-fail {
  color: #b91c1c;
  background: color-mix(in srgb, #dc2626 12%, transparent);
}

.meting-summary-actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 0.3rem;
}

.meting-inline-btn {
  height: 1.65rem;
  padding: 0 0.55rem;
  border: 1px solid var(--color-border-subtle);
  border-radius: 0.35rem;
  background: var(--color-bg-surface);
  color: var(--color-text-secondary);
  font-size: 0.74rem;
  cursor: pointer;
  transition:
    color 0.15s ease,
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.meting-inline-btn:hover:not(:disabled),
.meting-inline-btn.is-active {
  color: var(--color-accent);
  border-color: color-mix(in srgb, var(--color-accent) 45%, var(--color-border-subtle));
  background: var(--color-accent-soft);
}

.meting-inline-btn.is-accent {
  border-color: var(--color-accent);
  background: var(--color-accent);
  color: var(--color-bg-surface);
}

.meting-inline-btn.is-accent:hover:not(:disabled) {
  opacity: 0.9;
}

.meting-inline-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.meting-drawer {
  margin: 0.35rem 0 0.55rem;
  padding: 0.6rem 0.75rem;
  border: 1px solid var(--color-border-subtle);
  border-radius: 0.5rem;
  background: color-mix(in srgb, var(--color-bg-muted) 65%, var(--color-bg-surface));
}

.meting-drawer-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
  margin-bottom: 0.45rem;
}

.meting-drawer-hint {
  margin: 0;
  font-size: 0.74rem;
  color: var(--color-text-muted);
}

.meting-drawer-toolbar {
  display: flex;
  align-items: center;
  gap: 0.3rem;
}

.meting-editor-bar {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  margin-bottom: 0.5rem;
  padding: 0.5rem;
  border: 1px dashed var(--color-border-subtle);
  border-radius: 0.4rem;
  background: var(--color-bg-surface);
}

.meting-editor-bar.is-replace {
  margin: 0.35rem 0 0.1rem;
}

.meting-editor-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.meting-list {
  margin: 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid var(--color-border-subtle);
}

.meting-row {
  padding: 0.42rem 0.15rem;
  border-bottom: 1px solid color-mix(in srgb, var(--color-border-subtle) 70%, transparent);
}

.meting-row:last-child {
  border-bottom: 0;
}

.meting-row.is-row-fail {
  background: color-mix(in srgb, #dc2626 4%, transparent);
}

.meting-row-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.35rem;
}

.meting-row-left {
  display: flex;
  flex: 1 1 13rem;
  min-width: 0;
  align-items: center;
  gap: 0.4rem;
}

.meting-dot {
  flex: 0 0 auto;
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 50%;
  background: var(--color-border-strong);
}

.meting-dot.is-idle {
  background: var(--color-border-strong);
}

.meting-dot.is-ok {
  background: #16a34a;
}

.meting-dot.is-warn {
  background: #d97706;
}

.meting-dot.is-fail {
  background: #dc2626;
}

.meting-index {
  flex: 0 0 auto;
  min-width: 1.9rem;
  font-size: 0.7rem;
  font-weight: 600;
  color: var(--color-text-muted);
}

.meting-index.is-primary {
  color: var(--color-accent);
}

.meting-url-code {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.76rem;
  color: var(--color-text-primary);
}

.meting-row-ops {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.2rem;
}

.meting-status-text {
  margin-right: 0.25rem;
  font-size: 0.7rem;
  font-weight: 600;
}

.meting-status-text.is-ok {
  color: #15803d;
}

.meting-status-text.is-warn {
  color: #b45309;
}

.meting-status-text.is-fail {
  color: #b91c1c;
}

.meting-op-btn {
  padding: 0.12rem 0.35rem;
  border: 0;
  border-radius: 0.25rem;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 0.72rem;
  cursor: pointer;
  transition:
    color 0.15s ease,
    background-color 0.15s ease;
}

.meting-op-btn:hover:not(:disabled) {
  color: var(--color-accent);
  background: var(--color-accent-soft);
}

.meting-op-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.meting-op-btn.is-danger-highlight {
  color: #b91c1c;
  background: color-mix(in srgb, #dc2626 10%, transparent);
  font-weight: 600;
}

.meting-op-btn.is-muted-danger:hover:not(:disabled) {
  color: #b91c1c;
  background: color-mix(in srgb, #dc2626 10%, transparent);
}

.meting-platform-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  margin-top: 0.2rem;
  padding-left: 2.75rem;
  font-size: 0.69rem;
}

.meting-platform-item.is-ok {
  color: #15803d;
}

.meting-platform-item.is-fail {
  color: var(--color-text-muted);
}

.meting-sep {
  color: var(--color-border-strong);
}
</style>
