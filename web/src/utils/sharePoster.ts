// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2025-2026 lin-snow

export interface SharePosterOptions {
  siteName: string
  author: string
  dateText: string
  content: string
  shareUrl: string
  accentColor?: string
  fileName?: string
}

function cleanPosterText(markdown: string): string[] {
  const cleaned = markdown
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/^```[^\n]*\n?|\n?```$/g, '').trim())
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\[\[echo:[A-Za-z0-9_-]{4,64}(?:\|([^\]]*))?\]\]/g, (_, label) =>
      label ? `↗ ${label}` : '↗ Echo',
    )
    .replace(/^\s*>\s*\[!(?:bubble|thought|quote|note|spark)\]\s*/gim, '')
    .replace(/^\s*>\s?/gm, '“ ')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/==([^=]+)==/g, '$1')
    .replace(/[*_`~]/g, '')
    .trim()

  const paragraphs = cleaned
    .split(/\n{2,}/)
    .map((p) => p.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean)

  return paragraphs.length > 0 ? paragraphs : ['']
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const ch of text) {
    const candidate = line + ch
    if (ctx.measureText(candidate).width > maxWidth && line.length > 0) {
      lines.push(line)
      line = ch
    } else {
      line = candidate
    }
  }
  if (line) lines.push(line)
  return lines
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

export async function exportEchoSharePoster(opts: SharePosterOptions): Promise<void> {
  const width = 840
  const outerPad = 48
  const cardPadX = 52
  const cardPadY = 48
  const contentWidth = width - outerPad * 2 - cardPadX * 2
  const dpr = 2

  const measureCanvas = document.createElement('canvas')
  const mctx = measureCanvas.getContext('2d')
  if (!mctx) throw new Error('Canvas 2D context unavailable')

  const bodyFont =
    '400 28px "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", system-ui, sans-serif'
  const lineHeight = 46
  const paragraphGap = 20
  const maxLines = 22

  mctx.font = bodyFont
  const paragraphs = cleanPosterText(opts.content)
  const renderedBlocks: string[][] = []
  let totalLines = 0
  for (const para of paragraphs) {
    if (totalLines >= maxLines) break
    const wrapped = wrapLines(mctx, para, contentWidth)
    const remaining = maxLines - totalLines
    if (wrapped.length > remaining) {
      const sliced = wrapped.slice(0, remaining)
      const last = sliced[sliced.length - 1] ?? ''
      sliced[sliced.length - 1] = `${last.slice(0, Math.max(0, last.length - 1))}…`
      renderedBlocks.push(sliced)
      totalLines += sliced.length
      break
    }
    renderedBlocks.push(wrapped)
    totalLines += wrapped.length
  }

  const headerHeight = 64
  const footerHeight = 82
  const bodyHeight = Math.max(
    120,
    totalLines * lineHeight + Math.max(0, renderedBlocks.length - 1) * paragraphGap,
  )
  const cardHeight = cardPadY * 2 + headerHeight + bodyHeight + footerHeight
  const totalHeight = cardHeight + outerPad * 2

  const canvas = document.createElement('canvas')
  canvas.width = width * dpr
  canvas.height = totalHeight * dpr
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context unavailable')
  ctx.scale(dpr, dpr)

  const accent = opts.accentColor || '#d96b1f'

  // Warm paper backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, width, totalHeight)
  bgGrad.addColorStop(0, '#f4f0e8')
  bgGrad.addColorStop(1, '#ebe4d8')
  ctx.fillStyle = bgGrad
  ctx.fillRect(0, 0, width, totalHeight)

  // Card surface
  const cardX = outerPad
  const cardY = outerPad
  const cardW = width - outerPad * 2
  ctx.save()
  ctx.shadowColor = 'rgba(38, 35, 31, 0.08)'
  ctx.shadowBlur = 28
  ctx.shadowOffsetY = 12
  drawRoundedRect(ctx, cardX, cardY, cardW, cardHeight, 22)
  ctx.fillStyle = '#fbfaf7'
  ctx.fill()
  ctx.restore()

  drawRoundedRect(ctx, cardX, cardY, cardW, cardHeight, 22)
  ctx.strokeStyle = 'rgba(38, 35, 31, 0.09)'
  ctx.lineWidth = 1.5
  ctx.stroke()

  // Top brand header
  const textX = cardX + cardPadX
  let cursorY = cardY + cardPadY

  ctx.beginPath()
  ctx.arc(textX + 7, cursorY + 14, 7, 0, Math.PI * 2)
  ctx.fillStyle = accent
  ctx.fill()

  ctx.font = '700 24px "Songti SC", "STSong", Georgia, serif'
  ctx.fillStyle = '#26231f'
  ctx.fillText(opts.siteName || 'AXOXE', textX + 24, cursorY + 22)

  ctx.font = '500 18px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.fillStyle = '#8a8277'
  const dateW = ctx.measureText(opts.dateText).width
  ctx.fillText(opts.dateText, cardX + cardW - cardPadX - dateW, cursorY + 21)

  cursorY += headerHeight

  // Body paragraphs
  ctx.font = bodyFont
  ctx.fillStyle = '#2b2723'
  for (const lines of renderedBlocks) {
    for (const line of lines) {
      ctx.fillText(line, textX, cursorY + 28)
      cursorY += lineHeight
    }
    cursorY += paragraphGap
  }

  // Footer divider + signature
  const footerY = cardY + cardHeight - cardPadY - 34
  ctx.save()
  ctx.setLineDash([5, 5])
  ctx.strokeStyle = 'rgba(38, 35, 31, 0.14)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(textX, footerY - 22)
  ctx.lineTo(cardX + cardW - cardPadX, footerY - 22)
  ctx.stroke()
  ctx.restore()

  ctx.font = '600 18px "PingFang SC", system-ui, sans-serif'
  ctx.fillStyle = '#5c564e'
  ctx.fillText(`@ ${opts.author}`, textX, footerY + 8)

  ctx.font = '400 16px ui-monospace, SFMono-Regular, Menlo, monospace'
  ctx.fillStyle = accent
  const displayUrl = opts.shareUrl.replace(/^https?:\/\//i, '')
  const urlW = ctx.measureText(displayUrl).width
  ctx.fillText(displayUrl, cardX + cardW - cardPadX - urlW, footerY + 8)

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to generate poster image'))),
      'image/png',
    )
  })
  const objectUrl = URL.createObjectURL(blob)
  try {
    const a = document.createElement('a')
    a.href = objectUrl
    a.download = opts.fileName || 'axoxe-card.png'
    a.click()
  } finally {
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
  }
}
