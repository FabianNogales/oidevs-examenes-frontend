import { downloadBlob } from './downloadBlob'

export interface ExportColumn<T> {
  header: string
  value: (row: T) => string | number | null | undefined
}

export interface ListReport<T> {
  title: string
  /** Lines shown under the title: filters, author, etc. */
  details?: string[]
  columns: readonly ExportColumn<T>[]
  rows: readonly T[]
}

export interface PageResult<T> {
  data: T[]
  lastPage: number
}

const MAX_PAGES = 200

/** Reads every page of a paginated list so the report contains all filtered results, not only the visible page. */
export async function collectAllPages<T>(load: (page: number) => Promise<PageResult<T>>): Promise<T[]> {
  const rows: T[] = []
  let page = 1
  let lastPage: number
  do {
    const result = await load(page)
    rows.push(...result.data)
    lastPage = Math.max(1, result.lastPage)
    page += 1
  } while (page <= lastPage && page <= MAX_PAGES)
  return rows
}

function cellText(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return ''
  return String(value).replace(/\s+/g, ' ').trim()
}

/** Neutralises spreadsheet formulas (CSV injection) the same way as the backend reports. */
function csvCell(value: string): string {
  const safe = /^[\s]*[=+@-]/.test(value) || /^[\t\r\n]/.test(value) ? `'${value}` : value
  return /[",\r\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function slugify(title: string): string {
  return title.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'reporte'
}

function stamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function buildCsv<T>(report: ListReport<T>, generatedAt = new Date()): string {
  const lines = [
    [report.title],
    [`Generado: ${stamp(generatedAt)}`],
    ...(report.details ?? []).map((line) => [line]),
    [`Total de registros: ${report.rows.length}`],
    [],
    report.columns.map((column) => column.header),
    ...report.rows.map((row) => report.columns.map((column) => cellText(column.value(row)))),
  ]
  // BOM so Excel opens accents correctly.
  return '﻿' + lines.map((cells) => cells.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

/* ---------- PDF (landscape A4, standard fonts, no external libraries) ---------- */

const PAGE_W = 841.89
const PAGE_H = 595.28
const MARGIN = 36
const FONT_SIZE = 8
const CHAR_W = FONT_SIZE * 0.6 // Courier advance width
const LINE_H = 11
const USABLE_CHARS = Math.floor((PAGE_W - MARGIN * 2) / CHAR_W)

function winAnsi(text: string): string {
  // Keep Latin-1 (accents, ñ, ¿, ¡); anything else becomes '?'.
  let out = ''
  for (const char of text.normalize('NFC')) {
    const code = char.codePointAt(0) ?? 63
    out += code < 256 ? char : '?'
  }
  return out.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
}

function columnWidths<T>(report: ListReport<T>): number[] {
  const widths = report.columns.map((column, index) => {
    const longest = report.rows.reduce((max, row) => Math.max(max, cellText(report.columns[index].value(row)).length), 0)
    return Math.max(4, Math.min(40, Math.max(column.header.length, longest)))
  })
  const gaps = (widths.length - 1) * 2
  let total = widths.reduce((sum, width) => sum + width, 0) + gaps
  while (total > USABLE_CHARS) {
    const widest = widths.indexOf(Math.max(...widths))
    if (widths[widest] <= 4) break
    widths[widest] -= 1
    total -= 1
  }
  return widths
}

function wrap(text: string, width: number): string[] {
  if (text.length <= width) return [text]
  const lines: string[] = []
  let rest = text
  while (rest.length > width) {
    let cut = rest.lastIndexOf(' ', width)
    if (cut < width / 2) cut = width
    lines.push(rest.slice(0, cut).trimEnd())
    rest = rest.slice(cut).trimStart()
  }
  if (rest) lines.push(rest)
  return lines
}

function tableLines<T>(report: ListReport<T>): { header: string; rows: string[][] } {
  const widths = columnWidths(report)
  const join = (cells: string[]) => cells.map((cell, index) => cell.padEnd(widths[index])).join('  ').trimEnd()
  const header = join(report.columns.map((column, index) => column.header.slice(0, widths[index])))
  const rows = report.rows.map((row) => {
    const wrapped = report.columns.map((column, index) => wrap(cellText(column.value(row)), widths[index]))
    const height = Math.max(1, ...wrapped.map((cell) => cell.length))
    return Array.from({ length: height }, (_, line) => join(wrapped.map((cell) => cell[line] ?? '')))
  })
  return { header, rows }
}

export function buildPdf<T>(report: ListReport<T>, generatedAt = new Date()): Uint8Array {
  const { header, rows } = tableLines(report)
  const intro = [`Generado: ${stamp(generatedAt)}`, ...(report.details ?? []), `Total de registros: ${report.rows.length}`]
  const bottom = MARGIN + 20
  const firstCapacity = Math.floor((PAGE_H - MARGIN - 24 - intro.length * LINE_H - 10 - bottom) / LINE_H) - 1
  const capacity = Math.floor((PAGE_H - MARGIN - 24 - bottom) / LINE_H) - 1
  const pages: string[][][] = []
  let current: string[][] = []
  let used = 0
  for (const block of rows.length ? rows : [['No hay registros con los filtros aplicados.']]) {
    const limit = pages.length === 0 ? firstCapacity : capacity
    if (current.length && used + block.length > limit) {
      pages.push(current)
      current = []
      used = 0
    }
    current.push(block.slice(0, capacity))
    used += Math.min(block.length, capacity)
  }
  pages.push(current)

  const objects: string[] = []
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>'
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>'
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
  objects[5] = '<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>'
  const kids: string[] = []
  pages.forEach((blocks, index) => {
    const pageId = 6 + index * 2
    const contentId = pageId + 1
    kids.push(`${pageId} 0 R`)
    let y = PAGE_H - MARGIN
    let stream = `BT /F2 14 Tf ${MARGIN} ${y - 10} Td (${winAnsi(report.title)}) Tj ET\n`
    y -= 24
    if (index === 0) {
      for (const line of intro) {
        y -= LINE_H
        stream += `BT /F1 ${FONT_SIZE} Tf ${MARGIN} ${y} Td (${winAnsi(line)}) Tj ET\n`
      }
      y -= 10
    }
    y -= LINE_H
    stream += `BT /F3 ${FONT_SIZE} Tf ${MARGIN} ${y} Td (${winAnsi(header)}) Tj ET\n`
    stream += `0.6 G ${MARGIN} ${y - 3} m ${PAGE_W - MARGIN} ${y - 3} l S 0 G\n`
    for (const block of blocks) {
      for (const line of block) {
        y -= LINE_H
        stream += `BT /F1 ${FONT_SIZE} Tf ${MARGIN} ${y} Td (${winAnsi(line)}) Tj ET\n`
      }
    }
    stream += `BT /F1 7 Tf ${MARGIN} ${MARGIN - 10} Td (${winAnsi(`EIDA | ${report.title} | Página ${index + 1} de ${pages.length}`)}) Tj ET\n`
    const bytes = latin1Length(stream)
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentId} 0 R >>`
    objects[contentId] = `<< /Length ${bytes} >>\nstream\n${stream}endstream`
  })
  objects[2] = `<< /Type /Pages /Count ${pages.length} /Kids [${kids.join(' ')}] >>`

  let pdf = '%PDF-1.4\n%âãÏÓ\n'
  const offsets: number[] = []
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = latin1Length(pdf)
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`
  }
  const xref = latin1Length(pdf)
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`
  for (let id = 1; id < objects.length; id += 1) pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`
  pdf += `trailer << /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return toLatin1(pdf)
}

function latin1Length(text: string): number {
  return text.length
}

function toLatin1(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i) & 0xff
  return bytes
}

export function downloadListReport<T>(report: ListReport<T>, format: 'csv' | 'pdf'): void {
  const date = new Date()
  const name = `${slugify(report.title)}-${date.toISOString().slice(0, 10)}.${format}`
  if (format === 'csv') {
    downloadBlob(new Blob([buildCsv(report, date)], { type: 'text/csv;charset=utf-8' }), name)
  } else {
    const bytes = buildPdf(report, date)
    downloadBlob(new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' }), name)
  }
}

export function statusLabel(status: string | null | undefined, feminine = false): string {
  const value = String(status ?? '').toUpperCase()
  if (value === 'ACTIVE') return feminine ? 'Activa' : 'Activo'
  if (value === 'INACTIVE') return feminine ? 'Inactiva' : 'Inactivo'
  return status ?? ''
}

export function searchDetail(search: string | null | undefined, label = 'Búsqueda'): string {
  const value = (search ?? '').trim()
  return value ? `${label}: ${value}` : ''
}
