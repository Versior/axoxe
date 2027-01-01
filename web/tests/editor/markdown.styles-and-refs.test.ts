// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 lin-snow

import { describe, expect, it } from 'vitest'
import { renderMarkdownSync } from '@/editor/core/markdown'
import {
  applyMarkdownAction,
  detectActiveCalloutStyle,
} from '@/editor/composables/useMarkdownEditorActions'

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

  it('replaces thought style in-place instead of stacking when switching styles', () => {
    const textarea = document.createElement('textarea')
    textarea.value = ''
    textarea.selectionStart = 0
    textarea.selectionEnd = 0

    // Click bubble -> thought -> quote -> note sequentially from an empty draft
    applyMarkdownAction(textarea, 'styleBubble')
    expect(textarea.value).toBe('> [!bubble]\n> ')
    expect(detectActiveCalloutStyle(textarea.value, textarea.selectionStart)).toBe('bubble')

    applyMarkdownAction(textarea, 'styleThought')
    expect(textarea.value).toBe('> [!thought]\n> ')
    expect(detectActiveCalloutStyle(textarea.value, textarea.selectionStart)).toBe('thought')

    applyMarkdownAction(textarea, 'styleQuote')
    expect(textarea.value).toBe('> [!quote]\n> ')

    applyMarkdownAction(textarea, 'styleNote')
    expect(textarea.value).toBe('> [!note]\n> ')
  })

  it('preserves body text when switching style from inside body and unwraps on same style click', () => {
    const textarea = document.createElement('textarea')
    textarea.value = '> [!thought]\n> 今天风很轻'
    textarea.selectionStart = textarea.value.length
    textarea.selectionEnd = textarea.value.length

    expect(detectActiveCalloutStyle(textarea.value, textarea.selectionStart)).toBe('thought')

    applyMarkdownAction(textarea, 'styleQuote')
    expect(textarea.value).toBe('> [!quote]\n> 今天风很轻')
    expect(detectActiveCalloutStyle(textarea.value, textarea.selectionStart)).toBe('quote')

    // Clicking the already active style toggles it off and unwraps to plain text
    applyMarkdownAction(textarea, 'styleQuote')
    expect(textarea.value).toBe('今天风很轻')
    expect(detectActiveCalloutStyle(textarea.value, textarea.selectionStart)).toBeNull()
  })

  it('upgrades standalone HTTP(S) URLs to link preview cards while keeping inline and media links plain', () => {
    const html = renderMarkdownSync(
      [
        'Read this:',
        '',
        'https://example.com/posts/deep-dive',
        '',
        'Inline https://example.com/inline stays text.',
        '',
        'https://example.com/photo.png',
      ].join('\n'),
    )

    expect(html).toContain('class="echo-link-card"')
    expect(html).toContain('data-link-preview="https://example.com/posts/deep-dive"')
    expect(html).not.toContain('data-link-preview="https://example.com/inline"')
    expect(html).not.toContain('data-link-preview="https://example.com/photo.png"')
  })
})
