import { useId, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { SearchBar } from '@/shared/components/ui/SearchBar'
import { DataTable } from '@/shared/components/DataTable/DataTable'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { ExamCard } from '@/features/exams/components/ExamCard'
import { useExamDetail } from '@/features/exams/hooks/useExamDetail'
import {
  EligibilityApiError,
  bulkUpdateExamEligibilities,
  getBulkEligibilityNotice,
  updateExamEligibility,
} from '../api/eligibilitiesApi'
import { EligibilityTable } from '../components/EligibilityTable'
import { BulkEligibilitiesModal } from '../components/BulkEligibilitiesModal'
import { ManageEligibilityModal } from '../components/ManageEligibilityModal'
import { useExamEligibilities } from '../hooks/useExamEligibilities'
import type {
  BulkEligibilityResult,
  ExamEligibility,
  EligibilityStatus,
  UpdateEligibilityPayload,
} from '../types/eligibility.types'
import {
  getEligibilityStudentName,
  normalizeEligibilitySearch,
} from '../utils/eligibilityDisplay'
import pageStyles from '@/features/exams/pages/TeacherExamsPage.module.css'
import sharedStyles from '@/features/collaborations/pages/Collaborations.module.css'
import { PageContainer } from '@/shared/components/ui/PageContainer/PageContainer'
import { PageHeader } from '@/shared/components/ui/PageHeader/PageHeader'
import { Dropdown } from '@/shared/components/ui/Dropdown'
import styles from './Eligibilities.module.css'
import { ListExportActions } from '@/shared/components/ListExportActions/ListExportActions'
import { searchDetail, type ExportColumn } from '@/shared/utils/listReport'
import { ELIGIBILITY_LABELS as EXPORT_ELIGIBILITY_LABELS } from '../utils/eligibilityDisplay'

const ELIGIBILITY_EXPORT_COLUMNS: readonly ExportColumn<ExamEligibility>[] = [
  { header: 'Código SIS', value: (item) => item.sis_code },
  { header: 'CI', value: (item) => item.identity_number },
  { header: 'Apellidos', value: (item) => item.last_names },
  { header: 'Nombres', value: (item) => item.first_names },
  { header: 'Estado', value: (item) => EXPORT_ELIGIBILITY_LABELS[item.status] ?? item.status },
  { header: 'Motivo', value: (item) => item.reason },
  { header: 'Observaciones', value: (item) => item.observations },
  { header: 'Evaluado por', value: (item) => item.evaluated_by },
]

// Page heading id (the table section already uses exam-eligibilities-title).
const titleId = 'eligibilities-page-title'

const PAGE_SIZE = 10

function ExamEligibilitiesContent({ examId }: { examId: number }) {
  const { search: originSearch } = useLocation()
  const examsPath = `/teacher/exams${originSearch}`
  const examPath = `/teacher/exams/${examId}${originSearch}`
  const {
    exam,
    isLoading: examLoading,
    errorMessage: examError,
    reload: loadExams,
  } = useExamDetail(examId)
  const list = useExamEligibilities(examId)
  const { notify } = useAuth()
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [statusFilter, setStatusFilter] = useState<'ALL' | EligibilityStatus>(
    'ALL',
  )
  const [selected, setSelected] = useState<ExamEligibility | null>(null)
  const [bulkOpen, setBulkOpen] = useState(false)
  const searchId = useId()
  const filterId = useId()
  const search = normalizeEligibilitySearch(query)
  const counts = list.items.reduce(
    (result, item) => {
      if (item.status === 'ELIGIBLE') result.eligible += 1
      if (item.status === 'INELIGIBLE') result.ineligible += 1
      return result
    },
    { eligible: 0, ineligible: 0 },
  )
  const filtered = list.items.filter(
    (item) =>
      (statusFilter === 'ALL' || item.status === statusFilter) &&
      normalizeEligibilitySearch(
        `${getEligibilityStudentName(item)} ${item.sis_code}`,
      ).includes(search),
  )
  const showCounts = !list.loading && !list.error
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const startIndex = (currentPage - 1) * PAGE_SIZE
  const pageItems = filtered.slice(startIndex, startIndex + PAGE_SIZE)
  const examLabel = exam?.name ?? `Examen #${examId}`

  async function save(
    studentId: number,
    payload: UpdateEligibilityPayload,
    signal: AbortSignal,
  ) {
    try {
      await updateExamEligibility(examId, studentId, payload, signal)
    } catch (cause) {
      if (
        !signal.aborted &&
        !(
          cause instanceof EligibilityApiError &&
          [409, 422].includes(cause.status ?? 0)
        )
      ) {
        notify(
          'error',
          cause instanceof Error
            ? cause.message
            : 'No se pudo guardar la habilitación.',
        )
      }
      throw cause
    }
    if (signal.aborted) return
    setSelected(null)
    notify('success', 'La habilitación del estudiante fue actualizada.')
    void list.reload()
  }

  async function processFile(
    file: File,
    signal: AbortSignal,
  ): Promise<BulkEligibilityResult> {
    let result: BulkEligibilityResult
    try {
      result = await bulkUpdateExamEligibilities(examId, file, signal)
    } catch (cause) {
      if (!signal.aborted) {
        notify(
          cause instanceof EligibilityApiError && cause.outcomeUnknown
            ? 'info'
            : 'error',
          cause instanceof Error
            ? cause.message
            : 'No se pudo procesar el archivo.',
        )
      }
      throw cause
    }
    if (!signal.aborted) {
      if (result.updated_rows > 0) void list.reload()
      const notice = getBulkEligibilityNotice(result)
      notify(notice.type, notice.message)
    }
    return result
  }

  return (
    <main>
      <PageContainer labelledBy={titleId}>
        <PageHeader
          title="Habilitaciones del examen"
          titleId={titleId}
          description="Consulta y gestiona el estado de habilitación de los estudiantes para este examen."
          breadcrumbs={[
            { label: 'Mis exámenes', to: examsPath },
            { label: 'Habilitaciones' },
          ]}
          actions={
            <div className={styles.headerActions}>
              <ListExportActions title="Reporte de habilitaciones" columns={ELIGIBILITY_EXPORT_COLUMNS}
                details={[`Examen: ${examLabel}`, statusFilter !== 'ALL' ? `Estado: ${EXPORT_ELIGIBILITY_LABELS[statusFilter]}` : '', searchDetail(query)]}
                disabled={list.loading || Boolean(list.error)} load={async () => filtered} />
              <Link
                className={styles.automationButton}
                to={`/teacher/exams/${examId}/eligibilities/automatic${originSearch}`}
              >
                Habilitación automática
              </Link>
              <Link className={styles.backLink} to={examPath}>
                Volver al examen
              </Link>
            </div>
          }
        />
        <section className={`${pageStyles.content} ${pageStyles.contentFull}`}>
          {examLoading ? (
            <p role="status">Cargando información del examen…</p>
          ) : examError ? (
            <div role="alert">
              <p className={sharedStyles.error}>{examError}</p>
              <button
                type="button"
                className={sharedStyles.secondaryButton}
                onClick={() => void loadExams()}
              >
                Reintentar información del examen
              </button>
            </div>
          ) : exam ? (
            <ExamCard
              subjectName={exam.subject_name}
              subjectCode={exam.subject_code}
              examName={exam.name}
              examDate={exam.exam_date}
              examTime={exam.start_time}
              durationMinutes={exam.duration_minutes}
              roomName={exam.room?.name}
              roomCode={exam.room?.code}
              evaluationType={exam.evaluation_type}
              status={exam.status}
              academicTermName={exam.academic_term_name}
            />
          ) : (
            <p className={sharedStyles.note}>
              La información general del examen no está disponible para tu
              cuenta.
            </p>
          )}
          {list.manualReviewConditions?.trim() ? (
            <aside
              className={styles.manualReviewNote}
              aria-labelledby="manual-review-conditions-title"
            >
              <h2 id="manual-review-conditions-title">
                Condiciones de revisión manual
              </h2>
              <p>{list.manualReviewConditions}</p>
              <p>
                Esta condición debe ser verificada manualmente por el docente.
              </p>
            </aside>
          ) : null}
          <section
            className={sharedStyles.section}
            aria-labelledby="exam-eligibilities-title"
          >
            <div className={sharedStyles.sectionHeader}>
              <h2 id="exam-eligibilities-title">Estudiantes del examen</h2>
              <button
                type="button"
                className={sharedStyles.primaryButton}
                onClick={() => setBulkOpen(true)}
              >
                Cargar habilitaciones
              </button>
            </div>
            <div
              className={styles.counters}
              aria-label="Totales del examen"
              aria-live="polite"
              aria-busy={list.loading}
            >
              <div className={`${styles.counter} ${styles.eligible}`}>
                Habilitados:{' '}
                <strong>{showCounts ? counts.eligible : '—'}</strong>
              </div>
              <div className={`${styles.counter} ${styles.ineligible}`}>
                Inhabilitados:{' '}
                <strong>{showCounts ? counts.ineligible : '—'}</strong>
              </div>
            </div>
            <div className={styles.filters}>
              <div className={styles.field}>
                <SearchBar maxLength={50}
                  id={searchId}
                  label="Buscar estudiante"
                  showLabel
                  placeholder="Buscar por nombre, apellido o SIS..."
                  value={query}
                  onChange={(nextQuery) => {
                    setQuery(nextQuery)
                    setPage(1)
                  }}
                />
              </div>
              <div className={styles.field} role="group" aria-label="Filtros">
                <label htmlFor={filterId}>Habilitación</label>
                <Dropdown<'ALL' | EligibilityStatus>
                  id={filterId}
                  value={statusFilter}
                  options={[
                    { value: 'ALL', label: 'Todos' },
                    { value: 'ELIGIBLE', label: 'Habilitados' },
                    { value: 'INELIGIBLE', label: 'Inhabilitados' },
                  ]}
                  onChange={(nextStatus) => {
                    setStatusFilter(nextStatus)
                    setPage(1)
                  }}
                />
              </div>
            </div>
            {list.error ? (
              <div role="alert">
                <p className={sharedStyles.error}>{list.error}</p>
                <button
                  type="button"
                  className={sharedStyles.secondaryButton}
                  onClick={() => void list.reload()}
                >
                  Reintentar
                </button>
              </div>
            ) : null}
            <EligibilityTable
              items={pageItems}
              startIndex={startIndex}
              loading={list.loading}
              emptyMessage={
                list.error
                  ? 'No se pudieron consultar las habilitaciones.'
                  : list.items.length === 0
                    ? 'No hay estudiantes asociados a este examen.'
                    : 'No se encontraron estudiantes con los filtros seleccionados.'
              }
              onManage={setSelected}
            />
            {!list.loading && !list.error && totalPages > 1 ? (
              <nav
                className={styles.pagination}
                aria-label="Paginación de habilitaciones"
              >
                <button
                  type="button"
                  className={sharedStyles.secondaryButton}
                  disabled={currentPage === 1}
                  onClick={() => setPage(currentPage - 1)}
                >
                  Anterior
                </button>
                <span role="status" aria-live="polite" aria-atomic="true">
                  Página {currentPage} de {totalPages}
                </span>
                <button
                  type="button"
                  className={sharedStyles.secondaryButton}
                  disabled={currentPage === totalPages}
                  onClick={() => setPage(currentPage + 1)}
                >
                  Siguiente
                </button>
              </nav>
            ) : null}
          </section>
          {!list.loading && !list.error && (list.studentsWithoutDecision?.length ?? 0) > 0 ? (
            <section className={sharedStyles.section} aria-labelledby="students-without-decision-title">
              <h2 id="students-without-decision-title">Inscritos sin decisión para este examen ({list.studentsWithoutDecision.length})</h2>
              <p>Estos estudiantes están inscritos en la materia, pero no tienen una decisión de habilitación en este examen. Las inscripciones posteriores no alteran automáticamente el historial de un examen concluido. No se cuentan como habilitados ni inhabilitados.</p>
              <DataTable loading={false} data={list.studentsWithoutDecision} entityLabel="estudiantes sin decisión"
                columns={[
                  { id: 'sis', header: 'SIS', accessorKey: 'sis_code' },
                  { id: 'name', header: 'Estudiante', cell: (student) => `${student.last_names} ${student.first_names}` },
                  { id: 'decision', header: 'Habilitación', cell: () => 'Sin decisión registrada' },
                ]} />
            </section>
          ) : null}
          {selected ? (
            <ManageEligibilityModal
              key={selected.id}
              examId={examId}
              examLabel={examLabel}
              eligibility={selected}
              onClose={() => setSelected(null)}
              onSave={save}
            />
          ) : null}
          {bulkOpen ? (
            <BulkEligibilitiesModal
              examLabel={examLabel}
              onClose={() => setBulkOpen(false)}
              onProcess={processFile}
              listLoading={list.loading}
              listError={list.error}
              onReload={list.reload}
              onReview={() => {
                setBulkOpen(false)
                void list.reload()
              }}
            />
          ) : null}
        </section>
      </PageContainer>
    </main>
  )
}

export function ExamEligibilitiesPage() {
  const { examId } = useParams()
  const { search } = useLocation()
  const id = Number(examId)
  if (!Number.isSafeInteger(id) || id <= 0) {
    return (
      <main>
        <PageContainer labelledBy={titleId}>
          <PageHeader title="Habilitaciones del examen" titleId={titleId} />
          <section
            className={`${pageStyles.content} ${pageStyles.contentFull}`}
          >
            <p>El identificador del examen no es válido.</p>
            <Link to={`/teacher/exams${search}`}>Volver a Mis exámenes</Link>
          </section>
        </PageContainer>
      </main>
    )
  }
  // Reset filters/modal and abort HU12 requests when navigating to another exam.
  return <ExamEligibilitiesContent key={id} examId={id} />
}
