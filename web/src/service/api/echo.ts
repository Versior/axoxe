// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 lin-snow

import { request, requestWithDirectUrlAndData } from '../request'

export async function fetchQueryEchos(params: App.Api.AXOXE.EchoQueryParams) {
  return request<App.Api.AXOXE.PaginationResult>({
    url: `/echo/query`,
    method: 'POST',
    data: params,
  })
}

export async function fetchGetEchosByPage(searchParams: App.Api.AXOXE.ParamsByPagination) {
  return request<App.Api.AXOXE.PaginationResult>({
    url: `/echo/page`,
    method: 'POST',
    data: searchParams,
  })
}

export function fetchAddEcho(echoToAdd: App.Api.AXOXE.EchoToAdd) {
  return request<App.Api.AXOXE.Echo>({
    url: `/echo`,
    method: 'POST',
    data: echoToAdd,
  })
}

export function fetchDeleteEcho(echoId: string) {
  return request<null>({
    url: `/echo/${echoId}`,
    method: 'DELETE',
  })
}

export function fetchUpdateEcho(echo: App.Api.AXOXE.EchoToUpdate) {
  return request<App.Api.AXOXE.Echo>({
    url: `/echo`,
    method: 'PUT',
    data: echo,
  })
}

export function fetchReactionCatalog() {
  return request<App.Api.AXOXE.ReactionCatalogItem[]>({
    url: `/reactions`,
    method: 'GET',
    silentError: true,
  })
}

export function fetchReactEcho(echoId: string, emoji: string) {
  return request<App.Api.AXOXE.ReactionCount[]>({
    url: `/echo/${echoId}/reactions/${encodeURIComponent(emoji)}`,
    method: 'PUT',
  })
}

export function fetchUnreactEcho(echoId: string, emoji: string) {
  return request<App.Api.AXOXE.ReactionCount[]>({
    url: `/echo/${echoId}/reactions/${encodeURIComponent(emoji)}`,
    method: 'DELETE',
  })
}

export function fetchGetTodayEchos() {
  return request<App.Api.AXOXE.Echo[]>({
    url: `/echo/today`,
    method: 'GET',
  })
}

export function fetchGetHotEchos(limit = 5) {
  return request<App.Api.AXOXE.Echo[]>({
    url: `/echo/hot?limit=${limit}`,
    method: 'GET',
  })
}

export async function fetchGetEchoById(echoId: string) {
  return request<App.Api.AXOXE.Echo>({
    url: `/echo/${echoId}`,
    method: 'GET',
  })
}

export async function fetchGetRelatedEchos(echoId: string, limit = 6) {
  return request<App.Api.AXOXE.RelatedEchosResult>({
    url: `/echo/${echoId}/related?limit=${limit}`,
    method: 'GET',
    silentError: true,
  })
}

export function fetchGetHeatMap() {
  return request<App.Api.AXOXE.HeatMap>({
    url: `/heatmap`,
    method: 'GET',
  })
}

export function fetchGetGithubRepo(githubRepo: { owner: string; repo: string }) {
  return requestWithDirectUrlAndData<App.Api.AXOXE.GithubCardData>({
    dirrectUrlAndData: `https://api.github.com/repos/${githubRepo.owner}/${githubRepo.repo}`,
    url: `/github`,
    method: 'GET',
  })
}

export function fetchGetTags() {
  return request<App.Api.AXOXE.Tag[]>({
    url: `/tags`,
    method: 'GET',
  })
}

export function fetchDeleteTagById(tagId: string) {
  return request({
    url: `/tag/${tagId}`,
    method: 'DELETE',
  })
}

export function fetchCreateTag(name: string) {
  return request<App.Api.AXOXE.Tag>({
    url: `/tag`,
    method: 'POST',
    data: { name },
  })
}

export async function fetchGetEchosByTagId(
  tagId: string,
  searchParams: App.Api.AXOXE.ParamsByPagination,
) {
  return request<App.Api.AXOXE.PaginationResult>({
    url: `/echo/tag/${tagId}?page=${searchParams.page}&pageSize=${searchParams.pageSize}&search=${searchParams.search || ''}`,
    method: 'GET',
  })
}
