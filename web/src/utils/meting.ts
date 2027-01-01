// SPDX-License-Identifier: AGPL-3.0-or-later

import bundledCatalog from '../../public/music-apis.json'
import { normalizeMetingTrack } from './musicPlayer'

const catalogURL = 'https://raw.githubusercontent.com/Versior/axoxe/main/web/public/music-apis.json'
const preferredEndpoints = new Map<string, string>()

export const DEFAULT_METING_ENDPOINTS: readonly string[] = [...bundledCatalog.endpoints]

export function resolveConfiguredMetingEndpoints(setting?: {
  meting_api?: string
  meting_apis?: string[]
}): string[] {
  const list: string[] = []
  const seen = new Set<string>()
  const push = (raw?: string) => {
    const trimmed = raw?.trim()
    if (!trimmed || seen.has(trimmed)) return
    seen.add(trimmed)
    list.push(trimmed)
  }
  if (Array.isArray(setting?.meting_apis) && setting.meting_apis.length > 0) {
    for (const item of setting.meting_apis) push(item)
  }
  push(setting?.meting_api)
  return list
}

type MusicSource = { server: string; type: string; id: string }

async function refreshEndpoints() {
  try {
    const response = await fetch(catalogURL, { signal: AbortSignal.timeout(5000) })
    if (!response.ok) throw new Error(`Music API catalog HTTP ${response.status}`)
    const payload: unknown = await response.json()
    const endpoints = (payload as { endpoints?: unknown }).endpoints
    if (
      !Array.isArray(endpoints) ||
      !endpoints.every(
        (url): url is string => typeof url === 'string' && url.startsWith('https://'),
      )
    ) {
      throw new Error('Invalid music API catalog')
    }
    return endpoints
  } catch {
    return bundledCatalog.endpoints
  }
}

export function buildMetingURL(base: string, info: MusicSource) {
  const params: Record<string, string> = { ...info, auth: '', r: String(Math.random()) }
  if (/:(server|type|id|auth|r)\b/.test(base)) {
    return Object.entries(params).reduce(
      (url, [key, value]) => url.replaceAll(`:${key}`, encodeURIComponent(value)),
      base,
    )
  }
  return `${base}${base.includes('?') ? '&' : '?'}${new URLSearchParams(params)}`
}

export async function loadMetingTrack(
  info: MusicSource,
  customAPI: string | string[],
  signal: AbortSignal,
  failedEndpoints: Set<string>,
) {
  const configuredList = Array.isArray(customAPI)
    ? [...new Set(customAPI.map((item) => item.trim()).filter(Boolean))]
    : customAPI.trim()
      ? [customAPI.trim()]
      : []
  const sourceKey = `${info.server}|${configuredList.join(',')}`
  const preferred = preferredEndpoints.get(sourceKey)
  const initialEndpoints: string[] = []
  if (preferred) initialEndpoints.push(preferred)
  for (const endpoint of configuredList) {
    if (!initialEndpoints.includes(endpoint)) initialEndpoints.push(endpoint)
  }
  if (initialEndpoints.length === 0) {
    initialEndpoints.push(bundledCatalog.endpoints[0]!)
  }

  const endpoints = [...initialEndpoints]
  let catalogLoaded = false
  let lastError: unknown = new Error('No available public music API')

  for (let index = 0; index < endpoints.length; index += 1) {
    const endpoint = endpoints[index]!
    signal.throwIfAborted()
    if (!failedEndpoints.has(endpoint)) {
      try {
        const response = await fetch(buildMetingURL(endpoint, info), {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
        })
        if (!response.ok) throw new Error(`Meting API HTTP ${response.status}`)
        const track = normalizeMetingTrack(await response.json())
        if (!track) throw new Error('Meting API returned no playable track')
        preferredEndpoints.set(sourceKey, endpoint)
        return { track, endpoint }
      } catch (error) {
        signal.throwIfAborted()
        failedEndpoints.add(endpoint)
        lastError = error
      }
    }
    if (!catalogLoaded && index === endpoints.length - 1) {
      catalogLoaded = true
      const refreshed = await refreshEndpoints()
      for (const candidate of [...refreshed, ...bundledCatalog.endpoints]) {
        if (!endpoints.includes(candidate)) endpoints.push(candidate)
      }
    }
  }
  throw lastError
}
