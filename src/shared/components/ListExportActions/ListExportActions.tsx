import { useEffect, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { Button } from '@/shared/components/ui/Button/Button'
import { downloadListReport, type ExportColumn } from '@/shared/utils/listReport'
import styles from './ListExportActions.module.css'

export interface ListExportActionsProps<T> {
  /** Report title, e.g. "Reporte de estudiantes". */
  title: string
  columns: readonly ExportColumn<T>[]
  /** Loads every row that matches the current filters (all pages). */
  load: () => Promise<T[]>
  /** Human readable filter summary printed on the report. */
  details?: string[]
  disabled?: boolean
}

/** "Exportar CSV / PDF" for any list: the report includes every filtered record, not only the visible page. */
export function ListExportActions<T>({ title, columns, load, details, disabled }: ListExportActionsProps<T>) {
  const [busy, setBusy] = useState<'csv' | 'pdf' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const mounted = useRef(true)
  useEffect(() => () => { mounted.current = false }, [])

  async function run(format: 'csv' | 'pdf') {
    if (busy) return
    setBusy(format)
    setError(null)
    try {
      const rows = await load()
      if (!mounted.current) return
      downloadListReport({ title, columns, rows, details: details?.filter(Boolean) }, format)
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error && cause.message ? cause.message : 'No se pudo generar el reporte.')
    } finally {
      if (mounted.current) setBusy(null)
    }
  }

  return (
    <div className={styles.root} aria-busy={busy !== null}>
      <div className={styles.actions} role="group" aria-label={`Exportar ${title.toLowerCase()}`}>
        <Button type="button" size="sm" variant="secondary" disabled={disabled || busy !== null} onClick={() => void run('csv')}>
          <Download size={16} aria-hidden="true" /> {busy === 'csv' ? 'Generando…' : 'Exportar CSV'}
        </Button>
        <Button type="button" size="sm" variant="secondary" disabled={disabled || busy !== null} onClick={() => void run('pdf')}>
          <Download size={16} aria-hidden="true" /> {busy === 'pdf' ? 'Generando…' : 'Exportar PDF'}
        </Button>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  )
}
