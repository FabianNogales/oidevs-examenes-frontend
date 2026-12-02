import { useCallback, useId, useRef, useState } from 'react'
import { PortalHistory } from '@/features/portal-shared/components/PortalHistory'
import { AdminStatusBadge } from '@/features/portal-shared/components/AdminStatusBadge'
import { ConfirmDialog } from '@/shared/components/ConfirmDialog/ConfirmDialog'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { getPortalAccess } from '@/features/portal-shared/utils/portalAccess'
import type { TableColumnDef } from '@/shared/components/DataTable/dataTable.types'
import {
  PortalAdminCollection,
  type PortalRow,
} from '@/features/portal-shared/components/PortalAdminCollection'
import { PortalFeedback, PortalModal } from '@/features/portal-shared/components/PortalUi'
import { usePortalResource } from '@/features/portal-shared/hooks/usePortalResource'
import type { PortalQuery } from '@/features/portal-shared/api/portalApi'
import { getInformationContent, listInformation } from '@/features/portal-information/api/informationApi'
import { InformationEditor } from '@/features/portal-information/components/InformationEditor'
import type { AdminInformation, FaqDraft, InformationKind, SectionDraft } from '@/features/portal-information/types/information.types'
import { PageContainer } from '@/shared/components/ui/PageContainer/PageContainer'
import { Dropdown } from '@/shared/components/ui/Dropdown/Dropdown'
import styles from '@/features/portal-shared/components/portalShared.module.css'
import adminStyles from './adminInformation.module.css'
import type { ExportColumn } from '@/shared/utils/listReport'

function draftTitle(item: AdminInformation): string {
  const draft = item.draft as Partial<SectionDraft & FaqDraft>
  return draft.title ?? draft.question ?? ''
}

function draftBody(item: AdminInformation): string {
  const draft = item.draft as Partial<SectionDraft & FaqDraft>
  return draft.description ?? draft.answer ?? ''
}

const INFORMATION_EXPORT_COLUMNS: readonly ExportColumn<AdminInformation>[] = [
  { header: 'Orden', value: (item) => item.draft.sort_order },
  { header: 'Título o pregunta', value: draftTitle },
  { header: 'Contenido', value: draftBody },
  { header: 'Publicado', value: (item) => (item.is_published ? 'Sí' : 'No') },
  { header: 'Cambios sin publicar', value: (item) => (item.has_unpublished_changes ? 'Sí' : 'No') },
]

const columns: readonly TableColumnDef<PortalRow<AdminInformation>>[] = [
  {
    id: 'title',
    header: 'Contenido',
    cell: ({ item }) =>
      'title' in item.draft ? item.draft.title : item.draft.question,
  },
  {
    id: 'visible',
    header: 'Visibilidad',
    cell: ({ item }) => (
      <AdminStatusBadge
        status={item.is_published ? 'PUBLISHED' : 'UNPUBLISHED'}
      />
    ),
  },
  {
    id: 'changes',
    header: 'Borrador guardado',
    cell: ({ item }) =>
      item.has_unpublished_changes ? (
        <AdminStatusBadge status="PENDING_CHANGES" />
      ) : (
        'Sin cambios pendientes'
      ),
  },
]

function UnsavedInformationDialog({
  open,
  onContinue,
  onDiscard,
}: {
  open: boolean
  onContinue: () => void
  onDiscard: () => void
}) {
  return (
    <ConfirmDialog
      native
      isOpen={open}
      title="¿Descartar los cambios?"
      message="La información que no hayas guardado se perderá."
      cancelLabel="Seguir editando"
      confirmLabel="Descartar cambios"
      variant="danger"
      onCancel={onContinue}
      onConfirm={onDiscard}
    />
  )
}

function InformationDialog({
  canManage,
  kind,
  id,
  onClose,
  onSaved,
}: {
  canManage: boolean
  kind: InformationKind
  id: number | null
  onClose: () => void
  onSaved: (item: AdminInformation) => void
}) {
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  const [editorState, setEditorState] = useState({
    label:
      id === null
        ? kind === 'sections'
          ? 'Crear información'
          : 'Crear FAQ'
        : 'Guardar borrador',
    disabled: true,
  })
  const [historyVersion, setHistoryVersion] = useState(0)
  const initialId = useRef(id).current
  const formId = useId()
  const requestClose = () => {
    if (busy) return
    if (dirty) setConfirmClose(true)
    else onClose()
  }
  const load = useCallback(
    (signal: AbortSignal) =>
      initialId === null
        ? Promise.resolve(null)
        : getInformationContent(kind, initialId, signal),
    [kind, initialId],
  )
  const result = usePortalResource(load)
  return (
    <>
      <PortalModal
        drawer
        title={
          id === null
            ? kind === 'sections'
              ? 'Crear información'
              : 'Crear pregunta frecuente'
            : kind === 'sections'
              ? 'Gestionar sección'
              : 'Gestionar FAQ'
        }
        onClose={requestClose}
        busy={busy}
        closeBlocked={confirmClose}
        footer={
          <>
            <button type="button" disabled={busy} onClick={requestClose}>
              Cancelar
            </button>
            <button
              type="submit"
              form={formId}
              className={styles.primary}
              disabled={busy || editorState.disabled}
            >
              {editorState.label}
            </button>
          </>
        }
      >
        {canManage && id !== null ? (
          <PortalHistory
            key={`${id}-${historyVersion}`}
            resource={`information/${kind}`}
            id={id}
          />
        ) : null}
        <PortalFeedback {...result} retry={result.reload} />
        {!result.loading && !result.error ? (
          <InformationEditor
            canManage={canManage}
            kind={kind}
            initial={result.data}
            onBusy={setBusy}
            onSaved={(item) => {
              setHistoryVersion((current) => current + 1)
              onSaved(item)
            }}
            onDirty={setDirty}
            onStateChange={setEditorState}
            formId={formId}
          />
        ) : null}
        <UnsavedInformationDialog
          open={confirmClose}
          onContinue={() => setConfirmClose(false)}
          onDiscard={onClose}
        />
      </PortalModal>
    </>
  )
}

export function AdminInformationPage({ initialKind = 'sections' }: { initialKind?: InformationKind } = {}) {
  const { user, notify } = useAuth()
  const { isAdministrator: canManage } = getPortalAccess(user, initialKind)
  const allowedKinds = (['sections', 'faqs'] as const).filter((entry) => getPortalAccess(user, entry).canEdit)
  const [selectedKind, setKind] = useState<InformationKind>(initialKind)
  const kind = allowedKinds.includes(selectedKind) ? selectedKind : (allowedKinds[0] ?? initialKind)
  const [published, setPublished] = useState('')
  const visibilitySelect = useRef<HTMLElement>(null)
  const [version, setVersion] = useState(0)
  const [selected, setSelected] = useState<{
    kind: InformationKind
    id: number | null
    dialogKey: string
  } | null>(null)
  const load = useCallback(
    (query: PortalQuery, signal: AbortSignal) =>
      listInformation(
        kind,
        {
          ...query,
          ...(published !== ''
            ? { is_published: Number(published) as 0 | 1 }
            : {}),
        },
        signal,
      ),
    [kind, published],
  )
  return (
    <PageContainer>
      <PortalAdminCollection
        headerVariant="page"
        resetPageKey={`${kind}-${published}`}
        title="Gestión de información y FAQ"
        description="Administra las secciones institucionales y las preguntas frecuentes del portal."
        className={`${styles.informationAdminPage} ${adminStyles.pageReset}`}
        searchLayout="wide"
        searchPlaceholder="Buscar información"
        createLabel={
          kind === 'sections'
            ? '+ Crear información'
            : '+ Crear pregunta frecuente'
        }
        filterLayout="below"
        exportColumns={INFORMATION_EXPORT_COLUMNS}
        exportDetails={[
          kind === 'sections' ? 'Tipo: Información institucional' : 'Tipo: Preguntas frecuentes',
          published === '' ? '' : `Publicación: ${published === '1' ? 'Publicados' : 'No publicados'}`,
        ].filter(Boolean)}
        columns={columns}
        version={version}
        load={load}
        onSelect={(id) => setSelected({ kind, id, dialogKey: `${kind}-${id}` })}
        onCreate={
          canManage
            ? () => setSelected({ kind, id: null, dialogKey: `${kind}-new` })
            : undefined
        }
        filters={
          <>
            <label className={styles.field}>
              Tipo de contenido
              <Dropdown
                value={kind}
                options={[
                  { value: 'sections', label: 'Secciones institucionales' },
                  { value: 'faqs', label: 'Preguntas frecuentes' },
                ].filter((entry) => allowedKinds.includes(entry.value as InformationKind))}
                onChange={(nextValue) =>
                  setKind(nextValue as InformationKind)
                }
              />
            </label>
            <label className={styles.field}>
              Visibilidad
              <Dropdown
                triggerRef={visibilitySelect}
                value={published}
                options={[
                  { value: '', label: 'Todas' },
                  { value: '1', label: 'Publicado' },
                  { value: '0', label: 'Despublicado' },
                ]}
                onChange={(nextValue) => setPublished(nextValue)}
              />
            </label>
            {/* "Tipo de contenido" is the view selector, not a filter: only
                Visibilidad is cleared, and the search keeps DataTable's "Limpiar". */}
            {published !== '' ? (
              <button
                type="button"
                className={adminStyles.clearFilters}
                onClick={() => {
                  setPublished('')
                  // The button disappears: keep focus on the reset filter.
                  visibilitySelect.current?.focus()
                }}
              >
                Limpiar filtros
              </button>
            ) : null}
          </>
        }
      >
        {kind === 'sections' ? (
          <p className={styles.informationSectionNote}>
            Guardar contenido publicado actualiza el portal público. Guardar
            un borrador conserva su estado sin publicar.
          </p>
        ) : null}
      </PortalAdminCollection>
      {selected ? (
        <InformationDialog
          canManage={canManage}
          key={selected.dialogKey}
          kind={selected.kind}
          id={selected.id}
          onClose={() => setSelected(null)}
          onSaved={(item) => {
            setSelected((current) =>
              current ? { ...current, id: item.id } : current,
            )
            setVersion((current) => current + 1)
            notify('success', 'El contenido fue guardado.')
          }}
        />
      ) : null}
    </PageContainer>
  )
}
