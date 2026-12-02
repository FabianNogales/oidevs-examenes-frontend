import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ExamCard } from '@/features/exams/components/ExamCard'
import { ExamTools } from '@/features/exams/components/ExamTools'
import { ExamsSkeleton } from '@/features/exams/components/ExamsSkeleton'
import { useManagedExams } from '@/features/exams/hooks/useManagedExams'
import {
  EXAM_VIEWS,
  type ExamView,
} from '@/features/exams/api/examManagementApi'
import { PageContainer } from '@/shared/components/ui/PageContainer/PageContainer'
import { PageHeader } from '@/shared/components/ui/PageHeader/PageHeader'
import { ListExportActions } from '@/shared/components/ListExportActions/ListExportActions'
import { collectAllPages, searchDetail, type ExportColumn } from '@/shared/utils/listReport'
import { getManagedExams, type ManagedExam } from '../api/examManagementApi'
import { examDisplayStatus, examStatusLabel } from '../utils/examDisplayStatus'
import { Dropdown } from '@/shared/components/ui/Dropdown'
import { SearchBar } from '@/shared/components/ui/SearchBar'
import management from './ExamManagement.module.css'

import styles from './TeacherExamsPage.module.css'

const titleId = 'teacher-exams-title'

const EVALUATION_LABELS: Record<string, string> = { partial: 'Parcial', final: 'Final', makeup: 'Segunda instancia', recovery: 'Recuperatorio' }
const VIEW_LABELS: Record<string, string> = { upcoming: 'Próximos y en curso', past: 'Anteriores', cancelled: 'Cancelados', all: 'Todos' }
const EXAM_EXPORT_COLUMNS: readonly ExportColumn<ManagedExam>[] = [
  { header: 'Examen', value: (exam) => exam.name },
  { header: 'Código', value: (exam) => exam.subject_code },
  { header: 'Materia', value: (exam) => exam.subject_name },
  { header: 'Periodo', value: (exam) => exam.academic_term_name },
  { header: 'Tipo', value: (exam) => EVALUATION_LABELS[String(exam.evaluation_type ?? '')] ?? exam.evaluation_type },
  { header: 'Fecha', value: (exam) => exam.exam_date },
  { header: 'Hora', value: (exam) => exam.start_time?.slice(0, 5) },
  { header: 'Duración (min)', value: (exam) => exam.duration_minutes },
  { header: 'Aula', value: (exam) => exam.room ? `${exam.room.code} ${exam.room.name}` : '' },
  { header: 'Estado', value: (exam) => examStatusLabel(examDisplayStatus(exam)) },
]

export function TeacherExamsPage() {
  const [params, setParams] = useSearchParams()
  const view = EXAM_VIEWS.includes(params.get('view') as ExamView)
    ? (params.get('view') as ExamView)
    : 'upcoming'
  const search = params.get('search') ?? ''
  const [searchInput, setSearchInput] = useState(search)
  const rawPage = Number(params.get('page') ?? 1)
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1
  const {
    result,
    loading: isLoading,
    error: errorMessage,
    reload: loadExams,
  } = useManagedExams({ view, search, page })
  const exams = result?.data ?? []
  function updateFilters(nextView: ExamView, nextSearch: string, nextPage = 1) {
    setParams(
      {
        view: nextView,
        ...(nextSearch ? { search: nextSearch } : {}),
        page: String(nextPage),
      },
      { replace: true },
    )
  }

  return (
    <main>
      <PageContainer labelledBy={titleId}>
        <PageHeader
          title="Mis exámenes"
          titleId={titleId}
          description="Consulta tus exámenes por materia, fecha y estado."
          breadcrumbs={[
            { label: 'Inicio', to: '/' },
            { label: 'Mis exámenes' },
          ]}
          actions={<ListExportActions title="Reporte de mis exámenes" columns={EXAM_EXPORT_COLUMNS}
            details={[`Mostrar: ${VIEW_LABELS[view] ?? view}`, searchDetail(search)]}
            load={() => collectAllPages<ManagedExam>(async (nextPage) => {
              const result = await getManagedExams({ view, search, page: nextPage }, new AbortController().signal)
              return { data: result.data, lastPage: result.meta.last_page }
            })} />}
        />
        <section className={`${styles.content} ${styles.contentFull}`}>
          <div className={management.filters}>
            <SearchBar
              name="search"
              value={searchInput}
              onChange={setSearchInput}
              onSubmit={(nextSearch) => updateFilters(view, nextSearch)}
              onClear={() => {
                setSearchInput('')
                updateFilters(view, '')
              }}
              label="Buscar examen o materia"
              showLabel
              placeholder="Nombre del examen, materia o código"
            />
            <div role="group" aria-label="Filtros de exámenes">
              <label htmlFor="exam-view">
                Mostrar
                <Dropdown<ExamView>
                  id="exam-view"
                  value={view}
                  options={[
                    { value: 'upcoming', label: 'Próximos y en curso' },
                    { value: 'past', label: 'Anteriores' },
                    { value: 'cancelled', label: 'Cancelados' },
                    { value: 'all', label: 'Todos' },
                  ]}
                  onChange={(nextView) => updateFilters(nextView, search)}
                />
              </label>
            </div>
          </div>
          {result?.legacy ? (
            <p className={management.notice} role="status">
              El servidor aún no dispone del historial completo. Solo se
              muestran los registros de la consulta actual de próximos exámenes.
            </p>
          ) : null}
          {isLoading && !result ? <ExamsSkeleton /> : null}

          {errorMessage ? (
            <section className={styles.state} role="alert">
              <h2>No se pudieron cargar los exámenes</h2>
              <p>{errorMessage}</p>
              <button
                type="button"
                onClick={() => void loadExams()}
                disabled={isLoading}
              >
                {isLoading ? 'Reintentando…' : 'Reintentar'}
              </button>
            </section>
          ) : null}

          {!errorMessage && exams.length > 0 ? (
            <section
              aria-label="Exámenes del docente"
              aria-busy={isLoading}
              className={styles.list}
            >
              {exams.map((exam) => (
                <ExamCard
                  key={exam.id}
                  subjectCode={exam.subject_code}
                  subjectName={exam.subject_name}
                  examName={exam.name}
                  examDate={exam.exam_date}
                  examTime={exam.start_time}
                  durationMinutes={exam.duration_minutes}
                  roomName={exam.room?.name}
                  roomCode={exam.room?.code}
                  evaluationType={exam.evaluation_type}
                  status={exam.status}
                  academicTermName={exam.academic_term_name}
                >
                  <Link to={`/teacher/exams/${exam.id}?${params.toString()}`}>
                    Ver detalle
                  </Link>
                  <ExamTools examId={exam.id} />
                </ExamCard>
              ))}
            </section>
          ) : null}

          {!isLoading &&
          !errorMessage &&
          !(result?.legacy && view !== 'upcoming') &&
          exams.length === 0 ? (
            <section className={styles.state}>
              <h2>No hay exámenes para esta consulta.</h2>
              <p>Prueba con otro filtro o nombre de examen o materia.</p>
            </section>
          ) : null}
          {!isLoading && !errorMessage && result && !result.legacy ? (
            <nav
              className={management.pagination}
              aria-label="Páginas de exámenes"
            >
              <span role="status">
                {result.meta.total} exámenes · Página {result.meta.current_page}{' '}
                de {Math.max(1, result.meta.last_page)}
              </span>
              <button
                type="button"
                disabled={result.meta.current_page <= 1}
                onClick={() =>
                  updateFilters(view, search, result.meta.current_page - 1)
                }
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={result.meta.current_page >= result.meta.last_page}
                onClick={() =>
                  updateFilters(view, search, result.meta.current_page + 1)
                }
              >
                Siguiente
              </button>
            </nav>
          ) : null}
        </section>
      </PageContainer>
    </main>
  )
}
