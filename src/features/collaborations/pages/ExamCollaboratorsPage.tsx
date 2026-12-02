import { useId, useState } from 'react'
import { SearchBar } from '@/shared/components/ui/SearchBar'
import { Link, useParams } from 'react-router'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { useExamDetail } from '@/features/exams/hooks/useExamDetail'
import {
  assignExamCollaborator,
  revokeExamCollaborator,
} from '../api/collaborationsApi'
import { AssignCollaboratorModal } from '../components/AssignCollaboratorModal'
import { CollaborationExamCard } from '../components/CollaborationExamCard'
import { CollaboratorDetailModal } from '../components/CollaboratorDetailModal'
import { CollaboratorsTable } from '../components/CollaboratorsTable'
import { RevokeCollaboratorModal } from '../components/RevokeCollaboratorModal'
import { useExamCollaborators } from '../hooks/useExamCollaborators'
import { useMyCollaborations } from '../hooks/useMyCollaborations'
import type { ExamCollaborator } from '../types/collaboration.types'
import { normalizeCollaborationSearch } from '../utils/collaborationFormat'
import { PageContainer } from '@/shared/components/ui/PageContainer/PageContainer'
import { PageHeader } from '@/shared/components/ui/PageHeader/PageHeader'
import pageStyles from '@/features/exams/pages/TeacherExamsPage.module.css'
import styles from './Collaborations.module.css'
import { ListExportActions } from '@/shared/components/ListExportActions/ListExportActions'
import { searchDetail, type ExportColumn } from '@/shared/utils/listReport'
import type { ExamCollaborator as ExportCollaborator } from '../types/collaboration.types'

const COLLABORATOR_EXPORT_COLUMNS: readonly ExportColumn<ExportCollaborator>[] = [
  { header: 'Colaborador', value: (item) => item.display_name },
  { header: 'CI', value: (item) => item.identity_number },
  { header: 'Correo', value: (item) => item.email },
  { header: 'Asignado el', value: (item) => item.assigned_at ? new Date(item.assigned_at).toLocaleString('es-BO', { timeZone: 'America/La_Paz' }) : '' },
  { header: 'Asignado por', value: (item) => item.assigned_by_name },
]

const titleId = 'exam-collaborators-title'

type ModalState =
  | { type: 'assign' }
  | { type: 'view' | 'revoke'; collaborator: ExamCollaborator }
  | null

function ExamCollaboratorsContent({ examId }: { examId: string | undefined }) {
  const {
    exam,
    isLoading,
    errorMessage,
    reload: loadExams,
  } = useExamDetail(examId)
  const list = useExamCollaborators(exam?.id ?? null)
  const { notify } = useAuth()
  const { reload: reloadMyCollaborations } = useMyCollaborations()
  const [query, setQuery] = useState('')
  const [modal, setModal] = useState<ModalState>(null)
  const searchId = useId()
  const search = normalizeCollaborationSearch(query)
  const filtered = list.collaborators.filter((item) =>
    normalizeCollaborationSearch(
      `${item.display_name} ${item.identity_number} ${item.email}`,
    ).includes(search),
  )

  async function assign(userId: number) {
    if (!exam) return
    await assignExamCollaborator(exam.id, userId)
    setModal(null)
    notify('success', 'La autorización temporal fue asignada.')
    list.reload()
    reloadMyCollaborations()
  }

  async function revoke(collaborator: ExamCollaborator) {
    if (!exam) return
    await revokeExamCollaborator(exam.id, collaborator.user_id)
    setModal(null)
    notify('success', 'La autorización temporal fue revocada.')
    list.reload()
    reloadMyCollaborations()
  }

  return (
    <main>
      <PageContainer labelledBy={titleId}>
        <PageHeader
          title="Colaboradores temporales"
          titleId={titleId}
          description="Gestiona a los usuarios autorizados para colaborar en este examen."
          breadcrumbs={[
            { label: 'Mis exámenes', to: '/teacher/exams' },
            { label: 'Colaboradores' },
          ]}
          actions={exam ? <ListExportActions title="Reporte de colaboradores temporales" columns={COLLABORATOR_EXPORT_COLUMNS}
            details={[`Examen: ${exam.name}`, exam.subject_name ? `Materia: ${exam.subject_name}` : '', searchDetail(query)]}
            disabled={list.loading || Boolean(list.error)} load={async () => filtered} /> : undefined}
        />
        <section className={`${pageStyles.content} ${pageStyles.contentFull}`}>
          {isLoading ? (
            <p role="status">Cargando examen…</p>
          ) : errorMessage ? (
            <section className={pageStyles.state} role="alert">
              <p>{errorMessage}</p>
              <button type="button" onClick={() => void loadExams()}>
                Reintentar
              </button>
            </section>
          ) : !exam ? (
            <section className={pageStyles.state}>
              <p>El examen no está disponible para tu cuenta.</p>
              <Link to="/teacher/exams">Volver a Mis exámenes</Link>
            </section>
          ) : (
            <>
              <CollaborationExamCard exam={exam} />
              <section
                className={styles.section}
                aria-labelledby="assigned-collaborators-title"
              >
                <div className={styles.sectionHeader}>
                  <h2 id="assigned-collaborators-title">
                    Colaboradores asignados
                  </h2>
                  <button
                    type="button"
                    className={styles.primaryButton}
                    onClick={() => setModal({ type: 'assign' })}
                  >
                    + Asignar colaborador
                  </button>
                </div>
                <div className={styles.search}>
                  <SearchBar maxLength={50}
                    id={searchId}
                    label="Buscar colaboradores"
                    showLabel
                    placeholder="Buscar por nombre, CI o correo..."
                    value={query}
                    onChange={setQuery}
                  />
                </div>
                {list.error ? (
                  <p className={styles.error} role="alert">
                    {list.error}{' '}
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      onClick={list.reload}
                    >
                      Reintentar
                    </button>
                  </p>
                ) : null}
                <CollaboratorsTable
                  collaborators={filtered}
                  loading={list.loading}
                  emptyMessage={
                    list.error
                      ? 'No se pudieron consultar los colaboradores.'
                      : search
                        ? 'No se encontraron colaboradores.'
                        : 'Aún no hay colaboradores asignados a este examen.'
                  }
                  onView={(collaborator) =>
                    setModal({ type: 'view', collaborator })
                  }
                  onRevoke={(collaborator) =>
                    setModal({ type: 'revoke', collaborator })
                  }
                />
              </section>
              {modal?.type === 'assign' ? (
                <AssignCollaboratorModal
                  key={exam.id}
                  examId={exam.id}
                  assignedUserIds={list.collaborators.map((item) => item.user_id)}
                  onClose={() => setModal(null)}
                  onAssign={assign}
                />
              ) : null}
              {modal?.type === 'view' ? (
                <CollaboratorDetailModal
                  collaborator={modal.collaborator}
                  examName={exam.name}
                  onClose={() => setModal(null)}
                />
              ) : null}
              {modal?.type === 'revoke' ? (
                <RevokeCollaboratorModal
                  collaborator={modal.collaborator}
                  onClose={() => setModal(null)}
                  onRevoke={() => revoke(modal.collaborator)}
                />
              ) : null}
            </>
          )}
        </section>
      </PageContainer>
    </main>
  )
}

export function ExamCollaboratorsPage() {
  const { examId } = useParams()
  return <ExamCollaboratorsContent key={examId} examId={examId} />
}
