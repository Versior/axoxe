// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 lin-snow

import type { MarkdownEditorAction } from '../types'

function ensureSelection(
  textArea: HTMLTextAreaElement,
  fallback: string,
): { start: number; end: number; selected: string } {
  const start = textArea.selectionStart ?? 0
  const end = textArea.selectionEnd ?? 0
  const selected = textArea.value.slice(start, end) || fallback
  return { start, end, selected }
}

function replaceSelection(
  textArea: HTMLTextAreaElement,
  replacement: string,
  start: number,
  end: number,
) {
  textArea.focus()
  textArea.setSelectionRange(start, end)
  const changedByCommand =
    typeof document !== 'undefined' &&
    typeof document.execCommand === 'function' &&
    document.execCommand('insertText', false, replacement)

  if (!changedByCommand) {
    textArea.setRangeText(replacement, start, end, 'end')
  }
}

function insertSnippet(
  textArea: HTMLTextAreaElement,
  snippet: string,
  cursorOffset: number,
  start: number,
  end: number,
) {
  textArea.setRangeText(snippet, start, end, 'end')
  const cursor = start + cursorOffset
  textArea.setSelectionRange(cursor, cursor)
}

function lineStartIndex(value: string, index: number) {
  const lineBreakIndex = value.lastIndexOf('\n', Math.max(0, index - 1))
  return lineBreakIndex === -1 ? 0 : lineBreakIndex + 1
}

function lineEndIndex(value: string, index: number) {
  const i = value.indexOf('\n', index)
  return i === -1 ? value.length : i
}

const CALLOUT_ACTION_MAP: Partial<Record<MarkdownEditorAction, string>> = {
  styleBubble: 'bubble',
  styleThought: 'thought',
  styleQuote: 'quote',
  styleNote: 'note',
  styleSpark: 'spark',
}

const CALLOUT_HEADER_RE = /^>\s*\[!(bubble|thought|quote|note|spark)\](.*)$/i

type TextLine = {
  start: number
  end: number
  text: string
}

function splitLinesWithOffsets(value: string): TextLine[] {
  const lines: TextLine[] = []
  let pos = 0
  while (pos <= value.length) {
    const nl = value.indexOf('\n', pos)
    if (nl === -1) {
      lines.push({ start: pos, end: value.length, text: value.slice(pos) })
      break
    }
    lines.push({ start: pos, end: nl, text: value.slice(pos, nl) })
    pos = nl + 1
  }
  return lines
}

function findEnclosingCalloutBlock(
  value: string,
  cursorPos: number,
): {
  kind: string
  headerRest: string
  headerLine: TextLine
  blockStart: number
  blockEnd: number
  bodyLines: TextLine[]
} | null {
  const lines = splitLinesWithOffsets(value)
  if (lines.length === 0) return null

  let curIdx = lines.length - 1
  for (let i = 0; i < lines.length; i += 1) {
    if (cursorPos >= lines[i]!.start && cursorPos <= lines[i]!.end) {
      curIdx = i
      break
    }
  }

  // If the cursor is inside a contiguous blockquote (`>...`), walk upward to its first line.
  if (lines[curIdx]!.text.trimStart().startsWith('>')) {
    let startIdx = curIdx
    while (startIdx > 0 && lines[startIdx - 1]!.text.trimStart().startsWith('>')) {
      startIdx -= 1
    }
    let endIdx = curIdx
    while (endIdx + 1 < lines.length && lines[endIdx + 1]!.text.trimStart().startsWith('>')) {
      endIdx += 1
    }
    const match = lines[startIdx]!.text.trimStart().match(CALLOUT_HEADER_RE)
    if (match) {
      return {
        kind: (match[1] ?? '').toLowerCase(),
        headerRest: match[2] ?? '',
        headerLine: lines[startIdx]!,
        blockStart: lines[startIdx]!.start,
        blockEnd: lines[endIdx]!.end,
        bodyLines: lines.slice(startIdx + 1, endIdx + 1),
      }
    }
  }

  // Also detect when the entire draft is a single callout block at the top (e.g. cursor on trailing blank line).
  const firstNonEmpty = lines.findIndex((l) => l.text.trim() !== '')
  if (firstNonEmpty >= 0 && curIdx >= firstNonEmpty) {
    const match = lines[firstNonEmpty]!.text.trimStart().match(CALLOUT_HEADER_RE)
    if (match) {
      let endIdx = firstNonEmpty
      while (endIdx + 1 < lines.length && lines[endIdx + 1]!.text.trimStart().startsWith('>')) {
        endIdx += 1
      }
      const trailingOnlyBlank = lines.slice(endIdx + 1).every((l) => l.text.trim() === '')
      if (trailingOnlyBlank) {
        return {
          kind: (match[1] ?? '').toLowerCase(),
          headerRest: match[2] ?? '',
          headerLine: lines[firstNonEmpty]!,
          blockStart: lines[firstNonEmpty]!.start,
          blockEnd: lines[endIdx]!.end,
          bodyLines: lines.slice(firstNonEmpty + 1, endIdx + 1),
        }
      }
    }
  }

  return null
}

export function detectActiveCalloutStyle(value: string, cursorPos: number): string | null {
  return findEnclosingCalloutBlock(value, cursorPos)?.kind ?? null
}

function applyCalloutStyle(textArea: HTMLTextAreaElement, kind: string) {
  const value = textArea.value
  const start = textArea.selectionStart ?? 0
  const end = textArea.selectionEnd ?? 0

  if (start !== end) {
    const selected = value.slice(start, end)
    const cleanSelected = selected.replace(
      /^>\s*\[!(?:bubble|thought|quote|note|spark)\][^\n]*\n?/i,
      '',
    )
    const quotedBody = cleanSelected
      .split(/\r?\n/)
      .map((line) => {
        const stripped = line.replace(/^>\s?/, '')
        return stripped.trim() === '' ? '>' : `> ${stripped}`
      })
      .join('\n')
    const needsLeadBreak = start > 0 && value[start - 1] !== '\n'
    const prefix = needsLeadBreak ? '\n' : ''
    const block = `${prefix}> [!${kind}]\n${quotedBody}\n`
    replaceSelection(textArea, block, start, end)
    return
  }

  const enclosing = findEnclosingCalloutBlock(value, start)
  if (enclosing) {
    if (enclosing.kind === kind) {
      // Clicking the active style toggles it off and unwraps back to plain text.
      const unwrapped = enclosing.bodyLines
        .map((line) => line.text.replace(/^\s*>\s?/, ''))
        .join('\n')
      replaceSelection(textArea, unwrapped, enclosing.blockStart, enclosing.blockEnd)
      const nextCursor = enclosing.blockStart + unwrapped.length
      textArea.setSelectionRange(nextCursor, nextCursor)
      return
    }

    // Switching to another style replaces the callout header in-place without stacking.
    const replacedHeader = `> [!${kind}]${enclosing.headerRest}`
    const delta = replacedHeader.length - (enclosing.headerLine.end - enclosing.headerLine.start)
    replaceSelection(textArea, replacedHeader, enclosing.headerLine.start, enclosing.headerLine.end)
    const bodyIsEmpty = enclosing.bodyLines.every(
      (l) => l.text.replace(/^\s*>\s?/, '').trim() === '',
    )
    if (bodyIsEmpty) {
      const nextCursor = enclosing.blockEnd + delta
      textArea.setSelectionRange(nextCursor, nextCursor)
    } else {
      const nextCursor = Math.max(enclosing.headerLine.start + replacedHeader.length, start + delta)
      textArea.setSelectionRange(nextCursor, nextCursor)
    }
    return
  }

  const from = lineStartIndex(value, start)
  const to = lineEndIndex(value, end)
  const currentLine = value.slice(from, to)

  if (currentLine.trim() !== '') {
    const block = `> [!${kind}]\n> ${currentLine.replace(/^>\s*/, '')}`
    replaceSelection(textArea, block, from, to)
    const cursor = from + block.length
    textArea.setSelectionRange(cursor, cursor)
    return
  }

  const prefix = start > 0 && value[start - 1] !== '\n' ? '\n' : ''
  const template = `${prefix}> [!${kind}]\n> `
  replaceSelection(textArea, template, start, end)
  const cursor = start + template.length
  textArea.setSelectionRange(cursor, cursor)
}

export function applyMarkdownAction(textArea: HTMLTextAreaElement, action: MarkdownEditorAction) {
  const value = textArea.value
  const start = textArea.selectionStart ?? 0
  const end = textArea.selectionEnd ?? 0

  const calloutKind = CALLOUT_ACTION_MAP[action]
  if (calloutKind) {
    applyCalloutStyle(textArea, calloutKind)
    textArea.dispatchEvent(new Event('input', { bubbles: true }))
    textArea.focus()
    return
  }

  switch (action) {
    case 'bold': {
      if (start !== end) {
        const picked = ensureSelection(textArea, '')
        replaceSelection(textArea, `**${picked.selected}**`, picked.start, picked.end)
        break
      }
      insertSnippet(textArea, '****', 2, start, end)
      break
    }
    case 'italic': {
      if (start !== end) {
        const picked = ensureSelection(textArea, '')
        replaceSelection(textArea, `*${picked.selected}*`, picked.start, picked.end)
        break
      }
      insertSnippet(textArea, '**', 1, start, end)
      break
    }
    case 'inlineCode': {
      if (start !== end) {
        const picked = ensureSelection(textArea, '')
        replaceSelection(textArea, `\`${picked.selected}\``, picked.start, picked.end)
        break
      }
      insertSnippet(textArea, '``', 1, start, end)
      break
    }
    case 'heading': {
      const from = lineStartIndex(value, start)
      const to = lineEndIndex(value, end)
      const line = value.slice(from, to)
      const normalized = line.startsWith('## ') ? line : `## ${line}`
      replaceSelection(textArea, normalized, from, to)
      if (!line) {
        const cursor = from + 3
        textArea.setSelectionRange(cursor, cursor)
      }
      break
    }
    case 'quote': {
      const from = lineStartIndex(value, start)
      const to = lineEndIndex(value, end)
      const line = value.slice(from, to)
      const normalized = line.startsWith('> ') ? line : `> ${line}`
      replaceSelection(textArea, normalized, from, to)
      if (!line) {
        const cursor = from + 2
        textArea.setSelectionRange(cursor, cursor)
      }
      break
    }
    case 'unorderedList': {
      const from = lineStartIndex(value, start)
      const to = lineEndIndex(value, end)
      const line = value.slice(from, to)
      const normalized = line.startsWith('- ') ? line : `- ${line}`
      replaceSelection(textArea, normalized, from, to)
      if (!line) {
        const cursor = from + 2
        textArea.setSelectionRange(cursor, cursor)
      }
      break
    }
    case 'taskList': {
      const from = lineStartIndex(value, start)
      const to = lineEndIndex(value, end)
      const line = value.slice(from, to)
      const normalized = /^- \[(?: |x|X)\]\s/.test(line) ? line : `- [ ] ${line}`
      replaceSelection(textArea, normalized, from, to)
      if (!line) {
        const cursor = from + 6
        textArea.setSelectionRange(cursor, cursor)
      }
      break
    }
    case 'orderedList': {
      const from = lineStartIndex(value, start)
      const to = lineEndIndex(value, end)
      const line = value.slice(from, to)
      const normalized = /^\d+\.\s/.test(line) ? line : `1. ${line}`
      replaceSelection(textArea, normalized, from, to)
      if (!line) {
        const cursor = from + 3
        textArea.setSelectionRange(cursor, cursor)
      }
      break
    }
    case 'codeBlock': {
      const picked = ensureSelection(textArea, '')
      const block = `\n\`\`\`\n${picked.selected}\n\`\`\`\n`
      replaceSelection(textArea, block, picked.start, picked.end)
      if (!picked.selected) {
        const cursor = picked.start + 5
        textArea.setSelectionRange(cursor, cursor)
      }
      break
    }
    case 'link': {
      if (start !== end) {
        const picked = ensureSelection(textArea, '')
        const markdownLink = `[${picked.selected}]()`
        replaceSelection(textArea, markdownLink, picked.start, picked.end)
        break
      }
      insertSnippet(textArea, '[]()', 1, start, end)
      break
    }
  }

  textArea.dispatchEvent(new Event('input', { bubbles: true }))
  textArea.focus()
}

/**
 * Handles high-frequency editing shortcuts inside the Markdown textarea:
 * - Cmd/Ctrl+B / I / E formatting
 * - Tab / Shift+Tab indentation
 * - Enter auto-continuation for bullet, ordered, task lists and callout/blockquotes
 */
export function handleMarkdownTextareaKeydown(
  textArea: HTMLTextAreaElement,
  event: KeyboardEvent,
): boolean {
  if (event.isComposing) return false

  const mod = (event.metaKey || event.ctrlKey) && !event.altKey
  const key = event.key.toLowerCase()

  if (mod && !event.shiftKey) {
    if (key === 'b') {
      event.preventDefault()
      applyMarkdownAction(textArea, 'bold')
      return true
    }
    if (key === 'i') {
      event.preventDefault()
      applyMarkdownAction(textArea, 'italic')
      return true
    }
    if (key === 'e') {
      event.preventDefault()
      applyMarkdownAction(textArea, 'inlineCode')
      return true
    }
  }

  if (event.key === 'Tab' && !event.metaKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault()
    const value = textArea.value
    const start = textArea.selectionStart ?? 0
    const end = textArea.selectionEnd ?? 0
    if (event.shiftKey) {
      const from = lineStartIndex(value, start)
      const line = value.slice(from, lineEndIndex(value, end))
      if (line.startsWith('  ')) {
        replaceSelection(textArea, line.slice(2), from, from + line.length)
        const nextPos = Math.max(from, start - 2)
        textArea.setSelectionRange(nextPos, nextPos)
        textArea.dispatchEvent(new Event('input', { bubbles: true }))
      }
    } else {
      replaceSelection(textArea, '  ', start, end)
      textArea.dispatchEvent(new Event('input', { bubbles: true }))
    }
    return true
  }

  if (
    event.key === 'Enter' &&
    !event.shiftKey &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey
  ) {
    const start = textArea.selectionStart ?? 0
    const end = textArea.selectionEnd ?? 0
    if (start !== end) return false

    const value = textArea.value
    const from = lineStartIndex(value, start)
    const beforeCursor = value.slice(from, start)

    // Task list: `- [ ] item` or `- [x] item`
    const taskMatch = beforeCursor.match(/^(\s*[-*]\s+)\[[ xX]\]\s+(.*)$/)
    if (taskMatch) {
      event.preventDefault()
      if ((taskMatch[2] ?? '').trim() === '') {
        replaceSelection(textArea, '', from, start)
      } else {
        replaceSelection(textArea, `\n${taskMatch[1]}[ ] `, start, end)
      }
      textArea.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    }

    // Unordered list: `- item` or `* item`
    const bulletMatch = beforeCursor.match(/^(\s*[-*]\s+)(.*)$/)
    if (bulletMatch) {
      event.preventDefault()
      if ((bulletMatch[2] ?? '').trim() === '') {
        replaceSelection(textArea, '', from, start)
      } else {
        replaceSelection(textArea, `\n${bulletMatch[1]}`, start, end)
      }
      textArea.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    }

    // Ordered list: `1. item`
    const orderedMatch = beforeCursor.match(/^(\s*)(\d+)\.\s+(.*)$/)
    if (orderedMatch) {
      event.preventDefault()
      if ((orderedMatch[3] ?? '').trim() === '') {
        replaceSelection(textArea, '', from, start)
      } else {
        const nextNum = Number(orderedMatch[2]) + 1
        replaceSelection(textArea, `\n${orderedMatch[1]}${nextNum}. `, start, end)
      }
      textArea.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    }

    // Callout / blockquote continuation: `> text`
    const quoteMatch = beforeCursor.match(/^(\s*>\s*)(.*)$/)
    if (quoteMatch) {
      const rest = quoteMatch[2] ?? ''
      if (/^\[!(bubble|thought|quote|note|spark)\]/i.test(rest)) {
        event.preventDefault()
        replaceSelection(textArea, '\n> ', start, end)
        textArea.dispatchEvent(new Event('input', { bubbles: true }))
        return true
      }
      if (rest.trim() === '') {
        event.preventDefault()
        replaceSelection(textArea, '', from, start)
        textArea.dispatchEvent(new Event('input', { bubbles: true }))
        return true
      }
      event.preventDefault()
      replaceSelection(textArea, `\n${quoteMatch[1]}`, start, end)
      textArea.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    }
  }

  return false
}
