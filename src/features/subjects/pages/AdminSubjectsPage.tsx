import { PageContainer } from '@/shared/components/ui/PageContainer/PageContainer'
import { PageHeader } from '@/shared/components/ui/PageHeader/PageHeader'
import { ListExportActions } from '@/shared/components/ListExportActions/ListExportActions'
import { collectAllPages, searchDetail, statusLabel, type ExportColumn } from '@/shared/utils/listReport'
import { getAdminSubjects } from '../api/adminSubjectsApi'
import { useCallback, useState } from 'react'
import { Snackbar } from '@/shared/components/Snackbar'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { getHomeRouteForUser } from '@/features/auth/utils/authRoutes'
import { getModuleAccess } from '@/features/roles/utils/moduleAccess'
import type { AuthNotice } from '@/features/auth/types/auth'
import { SubjectDialog } from '../components/SubjectDialog'
import { SubjectStatusDialog } from '../components/SubjectStatusDialog'
import { AdminSubjectsTable } from '../components/AdminSubjectsTable'
import { useAdminSubjects, useSubjectCareers } from '../hooks/useAdminSubjects'
import type {
  AdminSubject,
  SubjectDialogSelection,
  SubjectsQuery,
  SubjectStatus,
} from '../types/adminSubject.types'
import styles from './AdminSubjectsPage.module.css'
import { Button } from '@/shared/components/ui/Button/Button'
import { ButtonLink } from '@/shared/components/ui/Button/ButtonLink'
import { Dropdown } from '@/shared/components/ui/Dropdown/Dropdown'
import { SearchBar } from '@/shared/components/ui/SearchBar'

const INITIAL_QUERY: SubjectsQuery = {
  page: 1,
  search: '',
  status: '',
  career_id: '',
}

const SUBJECT_EXPORT_COLUMNS: readonly ExportColumn<AdminSubject>[] = [
  { header: 'Código', value: (subject) => subject.code },
  { header: 'Materia', value: (subject) => subject.name },
  { header: 'Carreras', value: (subject) => subject.careers.map((career) => career.name).join(', ') },
  { header: 'Estado', value: (subject) => statusLabel(subject.status, true) },
]

export function AdminSubjectsPage() {
  const { user } = useAuth()
  const access = getModuleAccess(user, 'subjects')
  const [query, setQuery] = useState<SubjectsQuery>(INITIAL_QUERY)
  const [search, setSearch] = useState('')
  const catalog = useAdminSubjects(query)
  const careers = useSubjectCareers()
  const [selection, setSelection] = useState<SubjectDialogSelection | null>(
    null,
  )
  const [statusSubject, setStatusSubject] = useState<AdminSubject | null>(null)
  const [notice, setNotice] = useState<AuthNotice | null>(null)
  const dismissNotice = useCallback(() => setNotice(null), [])
  function saved(subject: AdminSubject, created: boolean) {
    setSelection(null)
    setNotice({
      id: Date.now(),
      type: 'success',
      message: `Materia ${subject.code} ${created ? 'registrada' : 'actualizada'} correctamente.`,
    })
    if (query.page > 1) changeQuery({ ...query, page: 1 })
    else catalog.reload()
  }
  function statusChanged(subject: AdminSubject) {
    setStatusSubject(null)
    setNotice({
      id: Date.now(),
      type: 'success',
      message: `Materia ${subject.code} ${subject.status === 'ACTIVE' ? 'activada' : 'desactivada'} correctamente.`,
    })
    if (query.status && query.page > 1 && catalog.result?.data.length === 1)
      changeQuery({ ...query, page: query.page - 1 })
    else catalog.reload()
  }
  function changeQuery(next: SubjectsQuery) {
    if (JSON.stringify(next) === JSON.stringify(query)) {
      catalog.reload()
      return
    }
    catalog.markLoading()
    setQuery(next)
  }
  const filtered = Boolean(query.search || query.status || query.career_id)
  const meta = catalog.result?.meta
  return (
    <PageContainer labelledBy="subjects-title">
      <PageHeader
        title="Gestión de materias"
        titleId="subjects-title"
        focusableTitle
        eyebrow={access.isAdministrator ? 'Administrador' : 'Personal'}
        description="Consulta y administra el catálogo de materias por carrera."
        breadcrumbs={[
          { label: 'Inicio', to: access.isAdministrator ? '/admin' : user ? getHomeRouteForUser(user) : '/' },
          { label: 'Materias' },
          { label: 'Gestionar materias' },
        ]}
        actions={
          <>
            <ListExportActions title="Reporte de materias" columns={SUBJECT_EXPORT_COLUMNS}
              details={[searchDetail(query.search), query.status ? `Estado: ${statusLabel(query.status, true)}` : '',
                query.career_id ? `Carrera: ${careers.careers.find((career) => String(career.id) === query.career_id)?.name ?? query.career_id}` : '']}
              load={() => collectAllPages<AdminSubject>(async (page) => {
                const result = await getAdminSubjects({ ...query, page }, new AbortController().signal)
                return { data: result.data, lastPage: result.meta.last_page }
              })} />
            {access.isAdministrator && <ButtonLink to="/admin/subjects/import">
              + Importar materias (CSV)
            </ButtonLink>}
            {access.canCreate && <Button
              variant="secondary"
              onClick={() => setSelection({ mode: 'create' })}
            >
              + Registrar materia
            </Button>}
          </>
        }
      />
      <div className={styles.card}>
        <div className={styles.searchBar}>
          <SearchBar
            id="subjects-search"
            value={search}
            onChange={setSearch}
            onSubmit={(nextSearch) =>
              changeQuery({ ...query, page: 1, search: nextSearch })
            }
            onClear={() => {
              setSearch('')
              changeQuery({ ...query, page: 1, search: '' })
            }}
            placeholder="Buscar por nombre o código de materia"
            label="Buscar materias"
            showClear={Boolean(query.search)}
          />
          <div className={styles.filterGroup} role="group" aria-label="Filtros">
            <label className={styles.filter}>
              Carrera
              <Dropdown
                value={String(query.career_id ?? '')}
                disabled={!careers.loaded || Boolean(careers.error)}
                options={[
                  {
                    value: '',
                    label: careers.loaded
                      ? 'Todas las carreras'
                      : 'Cargando carreras…',
                  },
                  ...careers.careers.map((career) => ({
                    value: String(career.id),
                    label: `${career.name}${
                      career.status === 'INACTIVE' ? ' (inactiva)' : ''
                    }`,
                  })),
                ]}
                onChange={(nextValue) =>
                  changeQuery({
                    ...query,
                    career_id: nextValue,
                    page: 1,
                  })
                }
              />
            </label>
            <label className={styles.filter}>
              Estado
              <Dropdown
                value={query.status}
                options={[
                  { value: '', label: 'Todos los estados' },
                  { value: 'ACTIVE', label: 'Activos' },
                  { value: 'INACTIVE', label: 'Inactivos' },
                ]}
                onChange={(nextValue) =>
                  changeQuery({
                    ...query,
                    status: nextValue as SubjectStatus | '',
                    page: 1,
                  })
                }
              />
            </label>
            {filtered && (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch('')
                  changeQuery(INITIAL_QUERY)
                }}
              >
                Limpiar filtros
              </Button>
            )}
          </div>
        </div>
        {careers.error && (
          <div className={styles.state} role="alert">
            <p>
              {careers.error} Puedes consultar el catálogo sin filtrar por
              carrera.
            </p>
            <Button
              variant="secondary"
              onClick={careers.reload}
            >
              Reintentar carreras
            </Button>
          </div>
        )}
        <div aria-busy={catalog.status === 'loading'}>
          {catalog.status === 'loading' && (
            <div className={styles.state} role="status">
              Cargando materias…
            </div>
          )}
          {catalog.status === 'error' && (
            <div className={styles.state} role="alert">
              <h2>No se pudo cargar el catálogo</h2>
              <p>{catalog.error}</p>
              <Button
                onClick={catalog.reload}
              >
                Reintentar
              </Button>
            </div>
          )}
          {catalog.status === 'ready' &&
            (catalog.result.data.length ? (
              <AdminSubjectsTable
                subjects={catalog.result.data}
                onDetail={(subjectId) => setSelection({ mode: 'detail', subjectId })}
                onEdit={access.canEdit ? (subjectId) =>
                  setSelection({ mode: 'edit', subjectId })
                  : undefined}
                onStatusChange={access.isAdministrator ? setStatusSubject : undefined}
              />
            ) : (
              <div className={styles.state} role="status">
                <h2>
                  {filtered
                    ? 'No se encontraron materias'
                    : 'No hay materias registradas'}
                </h2>
                <p>
                  {filtered
                    ? 'Prueba con otro nombre, código, carrera o estado.'
                    : 'Las materias registradas aparecerán aquí.'}
                </p>
              </div>
            ))}
        </div>
        {catalog.status === 'ready' && meta && meta.total > 0 && (
          <nav
            className={styles.pagination}
            aria-label="Paginación de materias"
          >
            <p role="status">
              {meta.from ?? 0}–{meta.to ?? 0} de {meta.total} materias
            </p>
            <div>
              <Button
                variant="secondary"
                disabled={meta.current_page <= 1}
                onClick={() =>
                  changeQuery({ ...query, page: meta.current_page - 1 })
                }
              >
                Anterior
              </Button>
              <span>
                Página {meta.current_page} de {meta.last_page}
              </span>
              <Button
                variant="secondary"
                disabled={meta.current_page >= meta.last_page}
                onClick={() =>
                  changeQuery({ ...query, page: meta.current_page + 1 })
                }
              >
                Siguiente
              </Button>
            </div>
          </nav>
        )}
      </div>
      {selection && (
        <SubjectDialog
          key={
            selection.mode === 'create'
              ? 'create'
              : `${selection.mode}-${selection.subjectId}`
          }
          selection={selection}
          onClose={() => setSelection(null)}
          onSaved={saved}
        />
      )}
      {access.isAdministrator && statusSubject && (
        <SubjectStatusDialog
          subject={statusSubject}
          onClose={() => setStatusSubject(null)}
          onChanged={statusChanged}
        />
      )}
      <Snackbar notice={notice} onDismiss={dismissNotice} />
    </PageContainer>
  )
}
