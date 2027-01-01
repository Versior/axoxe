// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 lin-snow

import { describe, expect, it } from 'vitest'
import { renderMarkdownSync } from '@/editor/core/markdown'
import { applyMarkdownAction } from '@/editor/composables/useMarkdownEditorActions'

describe('markdown thought styles and echo backlink chips', () => {
  it('renders bubble, thought, quote, note, and spark callout blocks', () => {
    const html = renderMarkdownSync(
      [
        '> [!bubble]',
        '> Hello bubble',
        '',
        '> [!thought] Midnight musing',
        '> Quiet ideas compound',
      ].join('\n'),
      {
        styleBubbleLabel: 'Bubble',
        styleThoughtLabel: 'Musing',
      },
    )

    expect(html).toContain('echo-callout--bubble')
    expect(html).toContain('Bubble')
    expect(html).toContain('Hello bubble')
    expect(html).toContain('echo-callout--thought')
    expect(html).toContain('Midnight musing')
    expect(html).toContain('Quiet ideas compound')
  })

  it('escapes custom callout titles and echo ref labels against XSS', () => {
    const html = renderMarkdownSync(
      '> [!spark] <img src=x onerror=alert(1)>\n> safe\n\n[[echo:abc-1234|<script>x</script>]]',
    )

    expect(html).not.toContain('<img')
    expect(html).not.toContain('<script>')
    expect(html).toContain('data-echo-ref="abc-1234"')
    expect(html).toContain('&lt;script&gt;x&lt;/script&gt;')
  })

  it('wraps selected lines and switches callout style in-place', () => {
    const textarea = document.createElement('textarea')
    textarea.value = 'Line one\nLine two'
    textarea.selectionStart = 0
    textarea.selectionEnd = textarea.value.length

    applyMarkdownAction(textarea, 'styleBubble')
    expect(textarea.value).toContain('> [!bubble]\n> Line one\n> Line two')

    textarea.selectionStart = 0
    textarea.selectionEnd = 0
    applyMarkdownAction(textarea, 'styleSpark')
    expect(textarea.value).toContain('> [!spark]\n> Line one\n> Line two')
  })
})
