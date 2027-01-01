// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 lin-snow

export interface ArticleHeading {
  id: string
  level: 2 | 3
  text: string
}

export interface ReadingStats {
  wordCount: number
  readingMinutes: number
  headingCount: number
  isLongArticle: boolean
}

const CJK_CHAR_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/g
const LATIN_WORD_RE = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g
const HEADING_LINE_RE = /^\s{0,3}#{1,3}\s+\S/gm
const LONG_ARTICLE_WORD_THRESHOLD = 320

function stripMarkdownSyntax(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/^```[^\n]*\n?|\n?```$/g, ' '))
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, ' $1 ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, ' $1 ')
    .replace(/\[\[echo:[A-Za-z0-9_-]{4,64}(?:\|([^\]]*))?\]\]/g, ' $1 ')
    .replace(/^\s{0,3}>\s*\[!(?:bubble|thought|quote|note|spark)\][^\n]*$/gim, ' ')
    .replace(/^\s{0,3}(?:#{1,6}|>|[-*+]|\d+\.)\s+/gm, ' ')
    .replace(/[`*_~=|]/g, ' ')
}

export function analyzeReadingStats(content?: string | null): ReadingStats {
  const source = String(content ?? '').trim()
  if (!source) {
    return {
      wordCount: 0,
      readingMinutes: 1,
      headingCount: 0,
      isLongArticle: false,
    }
  }

  const headingCount = (source.match(HEADING_LINE_RE) ?? []).length
  const plain = stripMarkdownSyntax(source)
  const cjkCount = (plain.match(CJK_CHAR_RE) ?? []).length
  const latinCount = (plain.replace(CJK_CHAR_RE, ' ').match(LATIN_WORD_RE) ?? []).length
  const wordCount = cjkCount + latinCount
  const readingMinutes = Math.max(1, Math.ceil(cjkCount / 360 + latinCount / 220))
  const isLongArticle =
    wordCount >= LONG_ARTICLE_WORD_THRESHOLD || (headingCount >= 2 && wordCount >= 160)

  return {
    wordCount,
    readingMinutes,
    headingCount,
    isLongArticle,
  }
}
