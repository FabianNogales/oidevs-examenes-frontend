import { useId, useState } from 'react'
import { Dropdown } from '@/shared/components/ui/Dropdown'
import { SearchBar } from '@/shared/components/ui/SearchBar'
import { useCourseOfferings } from '../hooks/useCourseOfferings'
import { useOfferingPeriods } from '../hooks/useOfferingPeriods'
import { CourseOfferingsTable } from './CourseOfferingsTable'
import { OfferingRecordDialog } from './OfferingRecordDialog'
import type { CourseOfferingStatus } from '../types/courseOffering.types'
import styles from '../pages/AdminCourseOfferingsPage.module.css'
import { ListExportActions } from '@/shared/components/ListExportActions/ListExportActions'
import { collectAllPages, searchDetail, statusLabel, type ExportColumn } from '@/shared/utils/listReport'
import { getCourseOfferings } from '../api/courseOfferingsApi'
import type { CourseOffering } from '../types/courseOffering.types'

const OFFERING_EXPORT_COLUMNS: readonly ExportColumn<CourseOffering>[] = [
  { header: 'Periodo', value: (offering) => offering.academic_term.name },
  { header: 'Código', value: (offering) => offering.subject.code },
  { header: 'Materia', value: (offering) => offering.subject.name },
  { header: 'Docente', value: (offering) => `${offering.teacher.last_names} ${offering.teacher.first_names}` },
  { header: 'Inscritos', value: (offering) => offering.enrollments_count },
  { header: 'Exámenes', value: (offering) => offering.exams_count },
  { header: 'Estado', value: (offering) => statusLabel(offering.status, true) },
]

export function CourseOfferingsPanel({
  teacherId,
  editable = false,
  onBusy,
}: {
  teacherId?: number
  editable?: boolean
  onBusy?: (busy: boolean) => void
}) {
  const { state, reload } = useOfferingPeriods()
  if (!state)
    return (
      <p className={styles.state} role="status">
        Cargando periodos académicos…
      </p>
    )
  if (state.status === 'error')
    return (
      <div className={styles.state} role="alert">
        <p>{state.message}</p>
        <button className={styles.secondaryButton} onClick={reload}>
          Reintentar
        </button>
      </div>
    )
  return (
    <OfferingCatalog
      teacherId={teacherId}
      periods={state.periods}
      editable={editable}
      onBusy={onBusy}
      key={teacherId ?? 'all'}
    />
  )
}

function OfferingCatalog({
  teacherId,
  periods,
  editable,
  onBusy,
}: {
  teacherId?: number
  periods: import('../types/courseOffering.types').OfferingPeriod[]
  editable: boolean
  onBusy?: (busy: boolean) => void
}) {
  const id = useId()
  const [termId, setTermId] = useState(() => {
    const active = periods.filter((period) => period.status === 'ACTIVE')
    return active.length === 1 ? String(active[0].id) : ''
  })
  const [status, setStatus] = useState<CourseOfferingStatus | ''>('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [selection, setSelection] = useState<{
    id: number
    mode: 'edit' | 'status'
  } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const { state, reload } = useCourseOfferings({
    page,
    search,
    status,
    academic_term_id: termId,
    teacher_id: teacherId,
  })
  function handleSearch(nextSearch: string) {
    setSearch(nextSearch)
    setPage(1)
    reload()
  }
  const response = state?.status === 'ready' ? state.response : null
  return (
    <section
      className={styles.card}
      aria-label={
        teacherId ? 'Materias del docente' : 'Materias asignadas a docentes'
      }
    >
      {notice && (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      )}
      {editable && selection && (
        <OfferingRecordDialog
          key={`${selection.id}-${selection.mode}`}
          {...selection}
          periods={periods}
          onClose={() => setSelection(null)}
          onBusy={(busy) => onBusy?.(busy)}
          onSaved={() => {
            setSelection(null)
            setNotice('La asignación se actualizó correctamente.')
            setPage(1)
            reload()
          }}
        />
      )}
      <div className={styles.searchBar}>
        <SearchBar
          id={`${id}-search`}
          value={searchInput}
          onChange={setSearchInput}
          onSubmit={handleSearch}
          onClear={() => {
            setSearchInput('')
            setSearch('')
            setPage(1)
          }}
          label={`Buscar materia${!teacherId ? ' o docente' : ''}`}
          placeholder={
            teacherId
              ? 'Buscar por código o nombre de materia'
              : 'Buscar por materia o docente'
          }
          showClear={Boolean(search)}
        />
        <div className={styles.filterGroup} role="group" aria-label="Filtros">
          <label className={styles.filter} htmlFor={`${id}-term`}>
            Periodo académico
            <Dropdown<string | number>
              id={`${id}-term`}
              value={termId}
              options={[
                { value: '', label: 'Todos los periodos' },
                ...periods.map((period) => ({
                  value: period.id,
                  label: `${period.name}${period.status === 'INACTIVE' ? ' — Inactivo' : ' — Activo'}`,
                })),
              ]}
              onChange={(nextTerm) => {
                setTermId(String(nextTerm))
                setPage(1)
              }}
            />
          </label>
          <label className={styles.filter} htmlFor={`${id}-status`}>
            Estado de la asignación
            <Dropdown<CourseOfferingStatus | ''>
              id={`${id}-status`}
              value={status}
              options={[
                { value: '', label: 'Todos los estados' },
                { value: 'ACTIVE', label: 'Activa' },
                { value: 'INACTIVE', label: 'Inactiva' },
              ]}
              onChange={(nextStatus) => {
                setStatus(nextStatus)
                setPage(1)
              }}
            />
          </label>
        </div>
      </div>
      <ListExportActions title={teacherId ? 'Reporte de materias del docente' : 'Reporte de materias asignadas a docentes'}
        columns={OFFERING_EXPORT_COLUMNS}
        details={[searchDetail(search), termId ? `Periodo: ${periods.find((period) => String(period.id) === termId)?.name ?? termId}` : 'Periodo: todos',
          status ? `Estado: ${statusLabel(status, true)}` : '']}
        load={() => collectAllPages<CourseOffering>(async (nextPage) => {
          const result = await getCourseOfferings({ page: nextPage, search, status, academic_term_id: termId, teacher_id: teacherId },
            new AbortController().signal)
          return { data: result.data, lastPage: result.meta.last_page }
        })} />
      <p className={styles.hint}>
        Cada asignación vincula un docente, una materia y un periodo. Las
        asignaciones inactivas conservan su historial.
      </p>
      {!state && (
        <div className={styles.state} role="status">
          Cargando asignaciones…
        </div>
      )}
      {state?.status === 'error' && (
        <div className={styles.state} role="alert">
          <p>{state.message}</p>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={reload}
          >
            Reintentar
          </button>
        </div>
      )}
      {response &&
        (response.data.length ? (
          <CourseOfferingsTable
            offerings={response.data}
            showTeacher={!teacherId}
            onAction={
              editable ? (id, mode) => setSelection({ id, mode }) : undefined
            }
          />
        ) : (
          <div className={styles.state} role="status">
            <h2 className={styles.stateTitle}>
              No hay asignaciones para esta consulta
            </h2>
            <p>Revisa el periodo, el estado o la búsqueda seleccionados.</p>
          </div>
        ))}
      {response && (
        <nav
          className={styles.pagination}
          aria-label="Paginación de asignaciones"
        >
          <p>
            {response.meta.total} asignaciones · Página{' '}
            {response.meta.current_page} de {response.meta.last_page}
          </p>
          <div>
            <button
              type="button"
              className={styles.secondaryButton}
              disabled={page <= 1}
              onClick={() => setPage((value) => value - 1)}
            >
              Anterior
            </button>
            <button
              type="button"
              className={styles.secondaryButton}
              disabled={page >= response.meta.last_page}
              onClick={() => setPage((value) => value + 1)}
            >
              Siguiente
            </button>
          </div>
        </nav>
      )}
    </section>
  )
}
