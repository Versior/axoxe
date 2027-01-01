// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 lin-snow

import markdownit, { type MarkdownIt } from 'markdown-it'

type HighlightJsModule = (typeof import('./markdown-highlight'))['default']

let hljsInstance: HighlightJsModule | null = null
let hljsPromise: Promise<HighlightJsModule> | null = null

async function ensureHighlighter(): Promise<HighlightJsModule> {
  if (hljsInstance) return hljsInstance
  if (!hljsPromise) {
    hljsPromise = import('./markdown-highlight').then((mod) => {
      hljsInstance = mod.default
      return mod.default
    })
  }
  return hljsPromise
}

const CODE_BLOCK_COLLAPSE_THRESHOLD = 18
const CODE_BLOCK_COLLAPSED_LINES = 10
const EXPAND_PLACEHOLDER = '__ECHO_MD_EXPAND__'
const COLLAPSE_PLACEHOLDER = '__ECHO_MD_COLLAPSE__'
const COPY_PLACEHOLDER = '__ECHO_MD_COPY__'
const COPIED_PLACEHOLDER = '__ECHO_MD_COPIED__'
const TASK_CHECKBOX_LABEL_PLACEHOLDER = '__ECHO_MD_TASK_CHECKBOX_LABEL__'
const STYLE_BUBBLE_PLACEHOLDER = '__ECHO_MD_STYLE_BUBBLE__'
const STYLE_THOUGHT_PLACEHOLDER = '__ECHO_MD_STYLE_THOUGHT__'
const STYLE_QUOTE_PLACEHOLDER = '__ECHO_MD_STYLE_QUOTE__'
const STYLE_NOTE_PLACEHOLDER = '__ECHO_MD_STYLE_NOTE__'
const STYLE_SPARK_PLACEHOLDER = '__ECHO_MD_STYLE_SPARK__'
const ECHO_REF_FALLBACK_PLACEHOLDER = '__ECHO_MD_ECHO_REF_FALLBACK__'
const TASK_LIST_MARKER_RE = /^\[( |x|X)\]\s+/
const CALLOUT_MARKER_RE = /^\[!(bubble|thought|quote|note|spark)\](?:[ \t]+([^\n]*))?(?:\n|$)/i
const ECHO_REF_TOKEN_RE = /^\[\[echo:([A-Za-z0-9_-]{4,64})(?:\|([^\]]*))?\]\]/
const CODE_FENCE_RE = /(^|\n)\s{0,3}(```|~~~)/
const CODE_LANG_TOKEN_RE = /^[A-Za-z0-9_+#.-]+$/
const MEDIA_FILE_EXT_RE = /\.(?:png|jpe?g|gif|webp|avif|svg|ico|mp4|webm|mov|mp3|wav|ogg|m4a|pdf)$/i
const RENDER_CACHE_MAX_SIZE = 120
const renderCache = new Map<string, string>()

function escapeHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function getLineCount(code: string): number {
  if (!code) return 0
  return code.split(/\r?\n/).length
}

function renderCodeBlock(code: string, rendered: string, language?: string): string {
  const lineCount = getLineCount(code)
  const isCollapsible = lineCount >= CODE_BLOCK_COLLAPSE_THRESHOLD
  // The fence info string is attacker-controlled (guest comments included) and
  // lands in an attribute here. Only a conservative language token may be
  // emitted; anything else drops the class rather than escaping it, because a
  // `"` in the class value would otherwise start a new attribute.
  const langName = language?.trim() ?? ''
  const langRaw = langName || 'text'
  const languageClass = CODE_LANG_TOKEN_RE.test(langName) ? ` language-${langName}` : ''
  const pre = `<pre><code class="hljs${languageClass}">${rendered}</code></pre>`

  const langLabel = escapeHtml(langRaw)
  const header =
    `<div class="code-block__header">` +
    `<span class="code-block__lang">${langLabel}</span>` +
    `<div class="code-block__actions">` +
    (isCollapsible
      ? `<button type="button" class="code-block-toggle" data-expand-label="${EXPAND_PLACEHOLDER}" data-collapse-label="${COLLAPSE_PLACEHOLDER}" aria-expanded="false">${EXPAND_PLACEHOLDER}</button>`
      : '') +
    `<button type="button" class="code-block-copy" data-copy-label="${COPY_PLACEHOLDER}" data-copied-label="${COPIED_PLACEHOLDER}">${COPY_PLACEHOLDER}</button>` +
    `</div>` +
    `</div>`

  const classes = ['code-block']
  const styleAttr = isCollapsible ? ` style="--code-max-lines:${CODE_BLOCK_COLLAPSED_LINES};"` : ''
  if (isCollapsible) {
    classes.push('code-block--collapsible', 'code-block--collapsed')
  }

  return `<div class="${classes.join(' ')}"${styleAttr}>${header}<div class="code-block__body">${pre}</div></div>`
}

function appendClass(
  token: { attrJoin: (name: string, value: string) => void },
  className: string,
): void {
  token.attrJoin('class', className)
}

function taskListPlugin(md: MarkdownIt): void {
  md.core.ruler.after('inline', 'echo_task_list', (state) => {
    const { tokens } = state

    for (let i = 0; i < tokens.length; i += 1) {
      const listItemToken = tokens[i]
      if (listItemToken.type !== 'list_item_open') continue

      let inlineTokenIndex = -1
      for (let j = i + 1; j < tokens.length; j += 1) {
        const token = tokens[j]
        if (token.type === 'list_item_close') break
        if (token.type === 'inline') {
          inlineTokenIndex = j
          break
        }
      }
      if (inlineTokenIndex < 0) continue

      const inlineToken = tokens[inlineTokenIndex]
      const firstChild = inlineToken.children?.[0]
      if (!firstChild || firstChild.type !== 'text') continue

      const markerMatch = firstChild.content.match(TASK_LIST_MARKER_RE)
      if (!markerMatch) continue

      const checked = markerMatch[1].toLowerCase() === 'x'
      firstChild.content = firstChild.content.slice(markerMatch[0].length)
      inlineToken.content = inlineToken.content.replace(TASK_LIST_MARKER_RE, '')

      appendClass(listItemToken, 'task-list-item')

      const checkbox = new state.Token('html_inline', '', 0)
      checkbox.content = `<input class="task-list-item-checkbox" type="checkbox" aria-label="${TASK_CHECKBOX_LABEL_PLACEHOLDER}" disabled${checked ? ' checked' : ''}> `
      inlineToken.children?.unshift(checkbox)
    }
  })
}

const CALLOUT_META: Record<string, { icon: string; placeholder: string }> = {
  bubble: { icon: '💬', placeholder: STYLE_BUBBLE_PLACEHOLDER },
  thought: { icon: '☁', placeholder: STYLE_THOUGHT_PLACEHOLDER },
  quote: { icon: '❝', placeholder: STYLE_QUOTE_PLACEHOLDER },
  note: { icon: '✎', placeholder: STYLE_NOTE_PLACEHOLDER },
  spark: { icon: '✦', placeholder: STYLE_SPARK_PLACEHOLDER },
}

function thoughtStylePlugin(md: MarkdownIt): void {
  md.core.ruler.after('block', 'echo_thought_styles', (state) => {
    const { tokens } = state

    for (let i = 0; i < tokens.length; i += 1) {
      const openToken = tokens[i]
      if (openToken.type !== 'blockquote_open') continue

      const pOpen = tokens[i + 1]
      const inlineToken = tokens[i + 2]
      if (
        !pOpen ||
        pOpen.type !== 'paragraph_open' ||
        !inlineToken ||
        inlineToken.type !== 'inline'
      ) {
        continue
      }

      const match = inlineToken.content.match(CALLOUT_MARKER_RE)
      if (!match) continue

      const kind = (match[1] ?? '').toLowerCase()
      const meta = CALLOUT_META[kind]
      if (!meta) continue

      const customTitle = (match[2] ?? '').trim()
      const remainder = inlineToken.content.slice(match[0].length)

      appendClass(openToken, 'echo-callout')
      appendClass(openToken, `echo-callout--${kind}`)

      const headerToken = new state.Token('html_block', '', 0)
      const titleHtml = customTitle ? escapeHtml(customTitle) : meta.placeholder
      headerToken.content = `<div class="echo-callout__head"><span class="echo-callout__icon" aria-hidden="true">${meta.icon}</span><span class="echo-callout__title">${titleHtml}</span></div>\n`

      if (remainder.trim() === '') {
        // The first paragraph held only the `[!kind]` marker line: replace it with the badge.
        const pCloseIdx = i + 3
        if (tokens[pCloseIdx]?.type === 'paragraph_close') {
          tokens.splice(i + 1, 3, headerToken)
        } else {
          inlineToken.content = ''
          tokens.splice(i + 1, 0, headerToken)
        }
      } else {
        inlineToken.content = remainder
        tokens.splice(i + 1, 0, headerToken)
      }
    }
  })
}

function echoRefPlugin(md: MarkdownIt): void {
  md.inline.ruler.before('link', 'echo_ref_chip', (state, silent) => {
    const slice = state.src.slice(state.pos)
    if (!slice.startsWith('[[echo:')) return false

    const match = slice.match(ECHO_REF_TOKEN_RE)
    if (!match) return false

    if (!silent) {
      const id = match[1] ?? ''
      const rawLabel = (match[2] ?? '').trim()
      const labelHtml = rawLabel ? escapeHtml(rawLabel) : ECHO_REF_FALLBACK_PLACEHOLDER
      const token = state.push('html_inline', '', 0)
      token.content = `<a class="echo-ref-chip" href="/echo/${encodeURIComponent(id)}" data-echo-ref="${escapeHtml(id)}"><span class="echo-ref-chip__mark" aria-hidden="true">↗</span><span class="echo-ref-chip__text">${labelHtml}</span></a>`
    }

    state.pos += match[0].length
    return true
  })
}

function markHighlightPlugin(md: MarkdownIt): void {
  md.inline.ruler.before('emphasis', 'echo_mark_highlight', (state, silent) => {
    const start = state.pos
    if (state.src.charCodeAt(start) !== 0x3d || state.src.charCodeAt(start + 1) !== 0x3d) {
      return false
    }
    const end = state.src.indexOf('==', start + 2)
    if (end <= start + 2) return false
    const inner = state.src.slice(start + 2, end)
    if (!inner.trim() || inner.includes('\n')) return false

    if (!silent) {
      const open = state.push('mark_open', 'mark', 1)
      open.attrSet('class', 'md-mark')
      const text = state.push('text', '', 0)
      text.content = inner
      state.push('mark_close', 'mark', -1)
    }

    state.pos = end + 2
    return true
  })
}

function isPreviewableStandaloneURL(rawHref: string): boolean {
  try {
    const parsed = new URL(rawHref)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
    const host = parsed.hostname.toLowerCase()
    if (!host || host === 'localhost' || host === '127.0.0.1' || host === '::1') return false
    if (MEDIA_FILE_EXT_RE.test(parsed.pathname)) return false
    return true
  } catch {
    return false
  }
}

function formatLinkCardHost(rawHref: string): string {
  try {
    return new URL(rawHref).hostname.replace(/^www\./, '')
  } catch {
    return rawHref
  }
}

/**
 * Turns a top-level paragraph that contains only a single standalone HTTP(S)
 * URL (bare link or `[url](url)`) into a semantic link-preview card placeholder.
 * Inline links and custom-text links (`[label](url)`) stay normal anchors.
 */
function standaloneLinkCardPlugin(md: MarkdownIt): void {
  md.core.ruler.after('inline', 'echo_standalone_link_card', (state) => {
    const { tokens } = state
    for (let i = 0; i < tokens.length - 2; i += 1) {
      const open = tokens[i]
      const inline = tokens[i + 1]
      const close = tokens[i + 2]
      if (
        open.type !== 'paragraph_open' ||
        open.level !== 0 ||
        inline.type !== 'inline' ||
        close.type !== 'paragraph_close'
      ) {
        continue
      }

      const children = inline.children ?? []
      if (children.length !== 3) continue
      const [linkOpen, textTok, linkClose] = children
      if (
        linkOpen.type !== 'link_open' ||
        textTok.type !== 'text' ||
        linkClose.type !== 'link_close'
      ) {
        continue
      }

      const href = String(linkOpen.attrGet('href') ?? '').trim()
      const label = textTok.content.trim()
      // Only upgrade bare URLs (or `[url](url)` where label equals href).
      const isBareLink =
        linkOpen.markup === 'linkify' ||
        label === href ||
        label.replace(/\/$/, '') === href.replace(/\/$/, '')
      if (!isBareLink || !isPreviewableStandaloneURL(href)) continue

      const host = formatLinkCardHost(href)
      const safeHref = escapeHtml(href)
      const safeHost = escapeHtml(host)
      const cardToken = new state.Token('html_block', '', 0)
      cardToken.content =
        `<a class="echo-link-card" href="${safeHref}" data-link-preview="${safeHref}" target="_blank" rel="noopener noreferrer">` +
        `<span class="echo-link-card__body">` +
        `<span class="echo-link-card__title">${safeHost}</span>` +
        `<span class="echo-link-card__url">${safeHref}</span>` +
        `<span class="echo-link-card__source"><span class="echo-link-card__domain">${safeHost}</span><span class="echo-link-card__arrow" aria-hidden="true">↗</span></span>` +
        `</span>` +
        `</a>\n`

      tokens.splice(i, 3, cardToken)
    }
  })
}

function getFromRenderCache(key: string): string | undefined {
  const value = renderCache.get(key)
  if (!value) return undefined
  renderCache.delete(key)
  renderCache.set(key, value)
  return value
}

function setRenderCache(key: string, value: string): void {
  if (renderCache.has(key)) {
    renderCache.delete(key)
  } else if (renderCache.size >= RENDER_CACHE_MAX_SIZE) {
    const oldest = renderCache.keys().next().value
    if (oldest) renderCache.delete(oldest)
  }
  renderCache.set(key, value)
}

const markdown: MarkdownIt = markdownit({
  html: false,
  linkify: true,
  typographer: false,
  langPrefix: 'language-',
  highlight(str: string, lang: string): string {
    const language = lang?.trim()
    if (hljsInstance && language && hljsInstance.getLanguage(language)) {
      try {
        const rendered = hljsInstance.highlight(str, {
          language,
          ignoreIllegals: true,
        }).value
        return renderCodeBlock(str, rendered, language)
      } catch {}
    }

    return renderCodeBlock(str, escapeHtml(str), language)
  },
})
markdown.use(thoughtStylePlugin)
markdown.use(echoRefPlugin)
markdown.use(markHighlightPlugin)
markdown.use(taskListPlugin)
markdown.use(standaloneLinkCardPlugin)

type TableRule = NonNullable<MarkdownIt['renderer']['rules']['table_open']>

const originalTableOpen: TableRule =
  markdown.renderer.rules.table_open ??
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

const originalTableClose: TableRule =
  markdown.renderer.rules.table_close ??
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

markdown.renderer.rules.table_open = (...args: Parameters<TableRule>) =>
  `<div class="md-table-wrap">${originalTableOpen(...args)}`

markdown.renderer.rules.table_close = (...args: Parameters<TableRule>) =>
  `${originalTableClose(...args)}</div>`

type LinkOpenRule = NonNullable<MarkdownIt['renderer']['rules']['link_open']>

const originalLinkOpen: LinkOpenRule =
  markdown.renderer.rules.link_open ??
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

markdown.renderer.rules.link_open = (...args: Parameters<LinkOpenRule>) => {
  const [tokens, idx, options, env, self] = args
  const token = tokens[idx]
  const href = String(token.attrGet('href') ?? '')

  if (/^https?:\/\//i.test(href)) {
    token.attrSet('target', '_blank')
    token.attrSet('rel', 'noopener noreferrer')
  }

  return originalLinkOpen(tokens, idx, options, env, self)
}

export type MarkdownLabels = {
  expandLabel?: string
  collapseLabel?: string
  copyLabel?: string
  copiedLabel?: string
  taskCheckboxLabel?: string
  styleBubbleLabel?: string
  styleThoughtLabel?: string
  styleQuoteLabel?: string
  styleNoteLabel?: string
  styleSparkLabel?: string
  echoRefFallbackLabel?: string
}

type ResolvedLabels = {
  cacheKey: string
  expandLabel: string
  collapseLabel: string
  copyLabel: string
  copiedLabel: string
  taskCheckboxLabel: string
  styleBubbleLabel: string
  styleThoughtLabel: string
  styleQuoteLabel: string
  styleNoteLabel: string
  styleSparkLabel: string
  echoRefFallbackLabel: string
}

function resolveLabels(source: string, labels?: MarkdownLabels): ResolvedLabels {
  const expandLabel = escapeHtml(String(labels?.expandLabel || 'Expand'))
  const collapseLabel = escapeHtml(String(labels?.collapseLabel || 'Collapse'))
  const copyLabel = escapeHtml(String(labels?.copyLabel || 'Copy'))
  const copiedLabel = escapeHtml(String(labels?.copiedLabel || 'Copied'))
  const taskCheckboxLabel = escapeHtml(String(labels?.taskCheckboxLabel || 'Task item'))
  const styleBubbleLabel = escapeHtml(String(labels?.styleBubbleLabel || 'Bubble'))
  const styleThoughtLabel = escapeHtml(String(labels?.styleThoughtLabel || 'Thought'))
  const styleQuoteLabel = escapeHtml(String(labels?.styleQuoteLabel || 'Quote'))
  const styleNoteLabel = escapeHtml(String(labels?.styleNoteLabel || 'Note'))
  const styleSparkLabel = escapeHtml(String(labels?.styleSparkLabel || 'Insight'))
  const echoRefFallbackLabel = escapeHtml(String(labels?.echoRefFallbackLabel || 'Linked Echo'))
  return {
    expandLabel,
    collapseLabel,
    copyLabel,
    copiedLabel,
    taskCheckboxLabel,
    styleBubbleLabel,
    styleThoughtLabel,
    styleQuoteLabel,
    styleNoteLabel,
    styleSparkLabel,
    echoRefFallbackLabel,
    cacheKey: [
      source,
      expandLabel,
      collapseLabel,
      copyLabel,
      copiedLabel,
      taskCheckboxLabel,
      styleBubbleLabel,
      styleThoughtLabel,
      styleQuoteLabel,
      styleNoteLabel,
      styleSparkLabel,
      echoRefFallbackLabel,
    ].join('\u241f'),
  }
}

function renderHtml(source: string, labels: ResolvedLabels): string {
  return markdown
    .render(source)
    .replaceAll(EXPAND_PLACEHOLDER, labels.expandLabel)
    .replaceAll(COLLAPSE_PLACEHOLDER, labels.collapseLabel)
    .replaceAll(COPY_PLACEHOLDER, labels.copyLabel)
    .replaceAll(COPIED_PLACEHOLDER, labels.copiedLabel)
    .replaceAll(TASK_CHECKBOX_LABEL_PLACEHOLDER, labels.taskCheckboxLabel)
    .replaceAll(STYLE_BUBBLE_PLACEHOLDER, labels.styleBubbleLabel)
    .replaceAll(STYLE_THOUGHT_PLACEHOLDER, labels.styleThoughtLabel)
    .replaceAll(STYLE_QUOTE_PLACEHOLDER, labels.styleQuoteLabel)
    .replaceAll(STYLE_NOTE_PLACEHOLDER, labels.styleNoteLabel)
    .replaceAll(STYLE_SPARK_PLACEHOLDER, labels.styleSparkLabel)
    .replaceAll(ECHO_REF_FALLBACK_PLACEHOLDER, labels.echoRefFallbackLabel)
}

/** Whether the source contains fenced code that wants the lazy highlighter. */
export function needsHighlight(source: string): boolean {
  return CODE_FENCE_RE.test(source)
}

export function isHighlighterReady(): boolean {
  return hljsInstance !== null
}

/**
 * Renders without waiting for the lazy highlighter chunk. Markdown layout is
 * identical with or without highlighting (only spans change), so callers can
 * paint the final line boxes immediately and swap in the coloured HTML later.
 * Un-highlighted fenced code is deliberately not cached so the async pass can
 * still fill the shared cache with the highlighted version.
 */
export function renderMarkdownSync(source: string, labels?: MarkdownLabels): string {
  if (!source) return ''
  const resolved = resolveLabels(source, labels)
  const cached = getFromRenderCache(resolved.cacheKey)
  if (cached) return cached

  const html = renderHtml(source, resolved)
  if (!needsHighlight(source) || hljsInstance) {
    setRenderCache(resolved.cacheKey, html)
  }
  return html
}

export async function renderMarkdown(source: string, labels?: MarkdownLabels): Promise<string> {
  if (!source) return ''
  const resolved = resolveLabels(source, labels)
  const cached = getFromRenderCache(resolved.cacheKey)
  if (cached) return cached

  if (needsHighlight(source)) {
    await ensureHighlighter()
  }

  const html = renderHtml(source, resolved)
  setRenderCache(resolved.cacheKey, html)
  return html
}
