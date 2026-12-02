import { useEffect, useRef, useState, type ReactNode } from 'react'
import { DataTable } from '@/shared/components/DataTable/DataTable'
import type { BaseTableEntity, TableColumnDef } from '@/shared/components/DataTable/dataTable.types'
import { PortalDialog } from '@/shared/components/PortalDialog/PortalDialog'
import dialogBase from '@/shared/styles/dialogBase.module.css'
import detailDialog from './AdminDetailDialog.module.css'
import { listAuditEvents, readAuditEvent, listCareers, readCareer } from '@/features/users/api/adminReadApi'
import type { AuditEvent, Career, ReadPage as PageResult, ReadQuery } from '@/features/users/api/adminReadApi'
import { PageContainer } from '@/shared/components/ui/PageContainer/PageContainer'
import { PageHeader } from '@/shared/components/ui/PageHeader/PageHeader'
import { auditActionLabel, auditContextRows, auditEntityLabel } from '../utils/auditPresentation'
import { ListExportActions } from '@/shared/components/ListExportActions/ListExportActions'
import { collectAllPages, searchDetail, statusLabel, type ExportColumn } from '@/shared/utils/listReport'

function AuditContext({ title, context }: { title: string; context: AuditEvent['old_context'] }) {
  const rows = auditContextRows(context)
  return <section><h3>{title}</h3>{rows.length ? <dl className={detailDialog.details}>{rows.map((item) =>
    <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl>
    : <p>No hay información adicional registrada para este momento del evento.</p>}</section>
}

function ReadPage<T extends BaseTableEntity & { id: number }>({ title, label, columns, exportColumns, list, detail, renderDetail, searchable = false, description }: {
  title: string; label: string; columns: readonly TableColumnDef<T>[]; exportColumns: readonly ExportColumn<T>[]; list: (query: ReadQuery, signal: AbortSignal) => Promise<PageResult<T>>;
  detail: (id: number, signal: AbortSignal) => Promise<T>; renderDetail: (entry: T) => ReactNode; searchable?: boolean; description?: string;
}) {
  const [query, setQuery] = useState({ page: 1, search: '', version: 0 })
  const key = JSON.stringify(query)
  const [result, setResult] = useState<{ key: string; value: PageResult<T> | null; error: string | null }>({ key: '', value: null, error: null })
  const [selected, setSelected] = useState<{ open: boolean; value: T | null; error: string | null }>({ open: false, value: null, error: null })
  const activeDetail = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    list(query, controller.signal).then((value) => {
      if (!controller.signal.aborted) setResult({ key, value, error: null })
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ key, value: null, error: 'No se pudo cargar la información. Verifica tu acceso y vuelve a intentar.' })
    })
    return () => controller.abort()
  }, [key, query, list])
  useEffect(() => () => activeDetail.current?.abort(), [])

  function closeDetail() { activeDetail.current?.abort(); setSelected({ open: false, value: null, error: null }) }
  async function openDetail(item: T) {
    activeDetail.current?.abort()
    const controller = new AbortController(); activeDetail.current = controller
    setSelected({ open: true, value: null, error: null })
    try {
      const value = await detail(item.id, controller.signal)
      if (!controller.signal.aborted) setSelected({ open: true, value, error: null })
    } catch (cause) {
      if (!controller.signal.aborted) setSelected({ open: true, value: null, error: cause instanceof Error ? cause.message : 'No se pudo cargar el detalle.' })
    }
  }
  const loading = result.key !== key
  const content = <>
    <DataTable<T> columns={columns} data={loading ? [] : result.value?.data ?? []} loading={loading}
      viewActionLabel="Ver detalle"
      error={loading ? null : result.error} entityLabel={label}
      pagination={loading || !result.value ? null : { currentPage: result.value.meta.current_page, lastPage: result.value.meta.last_page,
        total: result.value.meta.total, from: result.value.meta.from, to: result.value.meta.to }}
      onPageChange={(page) => setQuery((current) => ({ ...current, page }))}
      onSearch={searchable ? (search) => setQuery((current) => ({ ...current, page: 1, search, version: current.version + 1 })) : undefined}
      searchPlaceholder="Buscar por código o nombre"
      onRetry={() => setQuery((current) => ({ ...current, version: current.version + 1 }))}
      onViewProfile={(item) => void openDetail(item)} emptyTitle={`No se encontraron ${label}`} emptyDescription="No hay registros para esta consulta." />
    {selected.open && <PortalDialog title="Detalle del registro" onClose={closeDetail} closeOnBackdrop
      className={detailDialog.dialog} closeClassName={dialogBase.closeButton}>
      {selected.error ? <p role="alert">{selected.error}</p> : selected.value ? renderDetail(selected.value) : <p role="status">Cargando detalle…</p>}
    </PortalDialog>}
  </>
  return <PageContainer>
    <PageHeader title={title} description={description} breadcrumbs={[{ label: 'Inicio', to: '/' }, { label: title }]}
      actions={<ListExportActions title={`Reporte de ${title.toLowerCase()}`} columns={exportColumns} details={[searchDetail(query.search)]}
        load={() => collectAllPages<T>(async (page) => {
          const value = await list({ page, search: query.search }, new AbortController().signal)
          return { data: value.data, lastPage: value.meta.last_page }
        })} />} />
    {content}
  </PageContainer>
}

const careerColumns: readonly TableColumnDef<Career>[] = [
  { id: 'code', header: 'Código', accessorKey: 'code' }, { id: 'name', header: 'Carrera', accessorKey: 'name' },
  { id: 'status', header: 'Estado', cell: (row) => statusLabel(row.status, true) },
]
const careerExport: readonly ExportColumn<Career>[] = [
  { header: 'Código', value: (row) => row.code }, { header: 'Carrera', value: (row) => row.name },
  { header: 'Estado', value: (row) => statusLabel(row.status, true) },
]
const auditExport: readonly ExportColumn<AuditEvent>[] = [
  { header: 'Evento', value: (row) => row.id }, { header: 'Actor (ID)', value: (row) => row.actor_id ?? 'No registrado' },
  { header: 'Acción', value: (row) => auditActionLabel(row.action) },
  { header: 'Registro relacionado', value: (row) => `${auditEntityLabel(row.entity_type)} · ${row.entity_id ?? 'Sin ID individual'}` },
  { header: 'Fecha', value: (row) => row.created_at ? new Date(row.created_at).toLocaleString('es-BO', { timeZone: 'America/La_Paz' }) : 'No registrada' },
]
const auditColumns: readonly TableColumnDef<AuditEvent>[] = [
  { id: 'id', header: 'Evento', accessorKey: 'id' }, { id: 'actor', header: 'Actor (ID)', cell: (row) => row.actor_id ?? 'No registrado' },
  { id: 'action', header: 'Acción', cell: (row) => auditActionLabel(row.action) }, { id: 'entity', header: 'Registro relacionado', cell: (row) => `${auditEntityLabel(row.entity_type)} · ${row.entity_id ?? 'Sin ID individual'}` },
  { id: 'date', header: 'Fecha', cell: (row) => row.created_at ? new Date(row.created_at).toLocaleString('es-BO', { timeZone: 'America/La_Paz' }) : 'No registrada' },
]

export function AdminReadPage({ kind }: { kind: 'careers' | 'audit-logs' }) {
  return kind === 'careers' ? <ReadPage<Career> title="Carreras" label="carreras" columns={careerColumns} exportColumns={careerExport} list={listCareers} detail={readCareer} searchable
    description="Consulta del catálogo. Incluye carreras activas e inactivas."
    renderDetail={(row) => <dl><dt>Código</dt><dd>{row.code}</dd><dt>Nombre</dt><dd>{row.name}</dd><dt>Estado</dt><dd>{row.status === 'ACTIVE' ? 'Activa' : 'Inactiva'}</dd></dl>} /> : <ReadPage<AuditEvent> title="Auditoría" description="Consulta las acciones registradas y sus responsables. El total cuenta eventos, no registros únicos: una operación puede generar varios eventos." label="eventos" columns={auditColumns} exportColumns={auditExport} list={listAuditEvents} detail={readAuditEvent}
    renderDetail={(row) => <><dl><dt>Evento</dt><dd>{row.id}</dd><dt>Actor (ID)</dt><dd>{row.actor_id ?? 'No registrado'}</dd>
      <dt>Acción</dt><dd>{auditActionLabel(row.action)}</dd><dt>Registro relacionado</dt><dd>{auditEntityLabel(row.entity_type)} · {row.entity_id ?? 'Sin ID individual'}</dd>
      <dt>Fecha</dt><dd>{row.created_at ? new Date(row.created_at).toLocaleString('es-BO', { timeZone: 'America/La_Paz' }) : 'No registrada'}</dd></dl>
      <AuditContext title="Información anterior" context={row.old_context} />
      <AuditContext title="Información registrada" context={row.new_context} />
      <details className={detailDialog.reference}><summary>Referencia técnica del evento</summary><p>Este código permite identificar el evento al solicitar soporte.</p><code>{row.action}</code><p>Tipo de registro: {row.entity_type}</p></details></>} />
}
