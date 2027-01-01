// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 lin-snow

import { describe, expect, it } from 'vitest'
import { analyzeReadingStats } from '@/utils/reading'

describe('analyzeReadingStats', () => {
  it('handles empty content safely', () => {
    expect(analyzeReadingStats('')).toEqual({
      wordCount: 0,
      readingMinutes: 1,
      headingCount: 0,
      isLongArticle: false,
    })
  })

  it('keeps short notes out of long-article mode', () => {
    const stats = analyzeReadingStats('今天天气不错，去公园走了走。')
    expect(stats.wordCount).toBe(12)
    expect(stats.readingMinutes).toBe(1)
    expect(stats.isLongArticle).toBe(false)
  })

  it('detects structured long articles with headings and mixed CJK/English', () => {
    const body = [
      '# 个人知识系统笔记',
      '',
      '## 一、背景',
      '记录日常思考并建立复利连接，让碎片文字可以沉淀为文章。'.repeat(6),
      '',
      '## 二、实现',
      'This article describes AXOXE markdown typography and thumbnail caching in detail. '.repeat(6),
    ].join('\n')

    const stats = analyzeReadingStats(body)
    expect(stats.headingCount).toBe(3)
    expect(stats.wordCount).toBeGreaterThan(200)
    expect(stats.readingMinutes).toBeGreaterThanOrEqual(1)
    expect(stats.isLongArticle).toBe(true)
  })
})
