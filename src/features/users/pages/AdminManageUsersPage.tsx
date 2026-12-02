import { useState, useEffect, useCallback, useRef } from 'react'
import { useLocation } from 'react-router'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { PortalDialog } from '@/shared/components/PortalDialog/PortalDialog'
import dialogBase from '@/shared/styles/dialogBase.module.css'
import detailDialog from './AdminDetailDialog.module.css'
import { AdminUserHistoryPage } from './AdminUserHistoryPage'
import { CreateStaffAccountDialog } from '../components/CreateStaffAccountDialog'
import { Button } from '@/shared/components/ui/Button/Button'
import { ButtonLink } from '@/shared/components/ui/Button/ButtonLink'
import { Badge } from '@/shared/components/ui/Badge/Badge'

import { ConfirmDialog } from '@/shared/components/ConfirmDialog/ConfirmDialog'
import {
  getAdminUsers,
  getAdminUser,
  updateAdminUserStatus,
  type AdminUserItem,
} from '@/features/users/api/adminUsersApi'

import { DataTable } from '@/shared/components/DataTable/DataTable'
import type {
  TableColumnDef,
  TablePaginationMeta,
} from '@/shared/components/DataTable/dataTable.types'
import tableStyles from '@/shared/components/DataTable/DataTable.module.css'

import styles from './AdminManageUsersPage.module.css'
import { PageContainer } from '@/shared/components/ui/PageContainer/PageContainer'
import { PageHeader } from '@/shared/components/ui/PageHeader/PageHeader'
import { ListExportActions } from '@/shared/components/ListExportActions/ListExportActions'
import { collectAllPages, searchDetail, statusLabel, type ExportColumn } from '@/shared/utils/listReport'

const PER_PAGE = 10

/**
 * Contrato declarativo de columnas y anchos para la tabla de Usuarios.
 * Incluye Código, Usuario (con CI), Correo Institucional, Rol actual y Estado.
 */
const USER_COLUMNS: readonly TableColumnDef<AdminUserItem>[] = [
  {
    id: 'code',
    header: 'Código',
    width: '14%',
    accessorKey: 'institutional_code',
  },
  {
    id: 'user',
    header: 'Usuario',
    width: '25%',
    cell: (user) => (
      <div>
        <span className={tableStyles.primaryText}>
          {user.last_names || user.first_names ? `${user.last_names} ${user.first_names}` : user.full_name}
        </span>
        {user.identity_number && (
          <span className={tableStyles.secondaryText}>
            CI: {user.identity_number}
          </span>
        )}
      </div>
    ),
  },
  {
    id: 'email',
    header: 'Correo Institucional',
    width: '26%',
    accessorKey: 'email',
  },
  {
    id: 'role',
    header: 'Rol actual',
    width: '14%',
    cell: (user) => (
      <span className={styles.roleLabel}>{user.role_label}</span>
    ),
  },
  {
    id: 'status',
    header: 'Estado',
    width: '11%',
    accessorKey: 'status',
  },
]

/** Estado legible de la cuenta o de un perfil; sin perfil se muestra como texto neutro. */
function StatusBadge({ status, feminine = false }: { status: string | null; feminine?: boolean }) {
  if (!status) return <>Sin perfil</>
  const value = status.toUpperCase()
  if (value === 'ACTIVE') return <Badge tone="success" size="sm">{feminine ? 'Activa' : 'Activo'}</Badge>
  if (value === 'INACTIVE') return <Badge tone="neutral" size="sm">{feminine ? 'Inactiva' : 'Inactivo'}</Badge>
  return <Badge tone="neutral" size="sm">{status}</Badge>
}

export function AdminManageUsersPage() {
  const path = useLocation().pathname
  return path === '/admin/users/history' ? <AdminUserHistoryPage /> : <ManageAccounts rolesView={path === '/admin/users/assignments'} />
}

const USER_EXPORT_COLUMNS: readonly ExportColumn<AdminUserItem>[] = [
  { header: 'Nombres', value: (row) => row.first_names },
  { header: 'Apellidos', value: (row) => row.last_names },
  { header: 'Correo', value: (row) => row.email },
  { header: 'CI', value: (row) => row.identity_number },
  { header: 'Código institucional', value: (row) => row.institutional_code },
  { header: 'Roles', value: (row) => row.role_label },
  { header: 'Estado', value: (row) => statusLabel(row.status, true) },
]

export function ManageAccounts({ rolesView = false }: { rolesView?: boolean } = {}) {
  const { user: currentUser, notify } = useAuth()
  const [searchTerm, setSearchTerm] = useState('')
  const [currentPage, setCurrentPage] = useState(1)

  const [users, setUsers] = useState<AdminUserItem[]>([])
  const [pagination, setPagination] = useState<TablePaginationMeta | null>(null)
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [creatingStaff, setCreatingStaff] = useState(false)

  // Estados para el cuadro de diálogo de confirmación de Activar/Desactivar
  const [pendingToggle, setPendingToggle] = useState<AdminUserItem | null>(null)
  const [toggling, setToggling] = useState(false)

  const [detail, setDetail] = useState<{ open: boolean; account: AdminUserItem | null; error: string | null }>({ open: false, account: null, error: null })
  const detailRequest = useRef<AbortController | null>(null)
  const mutationInFlight = useRef(false)
  useEffect(() => () => detailRequest.current?.abort(), [])
  function closeDetail() { detailRequest.current?.abort(); setDetail({ open: false, account: null, error: null }) }
  async function openDetail(account: AdminUserItem) {
    detailRequest.current?.abort()
    const controller = new AbortController(); detailRequest.current = controller
    setDetail({ open: true, account: null, error: null })
    try {
      const result = await getAdminUser(account.id, controller.signal)
      if (!controller.signal.aborted) setDetail({ open: true, account: result, error: null })
    } catch (error) {
      if (!controller.signal.aborted) setDetail({ open: true, account: null, error: error instanceof Error ? error.message : 'No se pudo consultar la cuenta.' })
    }
  }

  const requestIdRef = useRef(0)

  const loadUsers = useCallback(async (page: number, search: string) => {
    const requestId = ++requestIdRef.current

    try {
      setLoading(true)
      setErrorMessage(null)

      const result = await getAdminUsers({
        page,
        perPage: PER_PAGE,
        search,
      })

      if (requestId !== requestIdRef.current) return

      setUsers(result.users)
      setPagination({
        currentPage: result.meta.current_page,
        lastPage: result.meta.last_page,
        total: result.meta.total,
        from: result.meta.from,
        to: result.meta.to,
      })

      if (result.meta.last_page > 0 && page > result.meta.last_page) {
        setCurrentPage(result.meta.last_page)
      }
    } catch (error) {
      if (requestId !== requestIdRef.current) return

      setUsers([])
      setPagination(null)
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'No se pudieron cargar los usuarios.',
      )
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void Promise.resolve().then(() => {
      if (!cancelled) void loadUsers(currentPage, searchTerm)
    })
    return () => {
      cancelled = true
      requestIdRef.current += 1
    }
  }, [currentPage, searchTerm, loadUsers])

  const handleSearch = (query: string) => {
    setCurrentPage(1)
    if (query === searchTerm && currentPage === 1) {
      void loadUsers(1, query)
      return
    }
    setSearchTerm(query)
  }

  // Confirma el cambio global de cuenta y vuelve a consultar el listado.
  const handleConfirmToggle = async () => {
    if (!pendingToggle || mutationInFlight.current) return
    mutationInFlight.current = true

    const newStatus = pendingToggle.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'

    try {
      setToggling(true)
      setErrorMessage(null)

      const updated = await updateAdminUserStatus(
        pendingToggle.id,
        newStatus,
      )

      setUsers((prev) =>
        prev.map((user) =>
          user.id === updated.id ? { ...user, ...updated } : user,
        ),
      )
      notify('success', `Cuenta ${newStatus === 'ACTIVE' ? 'activada' : 'desactivada'} correctamente.`)
      await loadUsers(currentPage, searchTerm)
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'No se pudo cambiar el estado del usuario.',
      )
    } finally {
      setToggling(false)
      mutationInFlight.current = false
      setPendingToggle(null)
    }
  }

  const pendingWillDeactivate = pendingToggle?.status === 'ACTIVE'
  const pendingName = pendingToggle
    ? `${pendingToggle.first_names} ${pendingToggle.last_names}`
    : ''

  return (
    <PageContainer>
      <PageHeader
        title={rolesView ? 'Asignar roles a cuentas' : 'Gestión de usuarios'}
        description={rolesView
          ? 'Selecciona una cuenta para asignar, retirar o reactivar roles de cuenta. La colaboración temporal se gestiona por examen.'
          : 'Cuentas institucionales. El estado de cuenta es global y no modifica el estado particular de sus perfiles. Los roles se administran por separado en Asignar roles a cuentas.'}
        breadcrumbs={[
          { label: 'Inicio', to: '/' },
          { label: 'Usuarios', to: '/admin/users/manage' },
          { label: rolesView ? 'Asignar roles a cuentas' : 'Gestionar usuarios' },
        ]}
        actions={<>
          <ListExportActions title={rolesView ? 'Reporte de roles por cuenta' : 'Reporte de usuarios'} columns={USER_EXPORT_COLUMNS}
            details={[searchDetail(searchTerm)]}
            load={() => collectAllPages<AdminUserItem>(async (page) => {
              const result = await getAdminUsers({ page, perPage: 100, search: searchTerm })
              return { data: result.users, lastPage: result.meta.last_page }
            })} />
          {!rolesView ? <Button onClick={() => setCreatingStaff(true)}>Crear cuenta de personal</Button> : null}
        </>}
      />

      <>
        <DataTable<AdminUserItem> searchMaxLength={50}
          columns={USER_COLUMNS}
          data={users}
          loading={loading}
          error={errorMessage}
          pagination={pagination}
          entityLabel="usuarios"
          searchPlaceholder="Buscar por nombre, apellido, correo o código institucional"
          onSearch={handleSearch}
          onPageChange={setCurrentPage}
          onRetry={() => void loadUsers(currentPage, searchTerm)}
          viewActionLabel={rolesView ? 'Gestionar roles' : 'Ver detalle'}
          getProfilePath={rolesView ? (account) => `/admin/users/${account.id}/roles` : undefined}
          onViewProfile={rolesView ? undefined : (account) => void openDetail(account)}
          onToggleStatus={rolesView ? undefined : (account) => {
            if (account.id === currentUser?.id) { notify('error', 'No puedes desactivar tu propia cuenta.'); return }
            setPendingToggle(account)
          }}
          emptyTitle="No se encontraron usuarios"
          emptyDescription={
            searchTerm
              ? 'Prueba con otro nombre, correo o código institucional.'
              : 'Todavía no existen usuarios registrados en el sistema.'
          }
        />
      </>
      {detail.open && <PortalDialog title="Detalle de cuenta" onClose={closeDetail} closeOnBackdrop
        className={detailDialog.dialog} closeClassName={dialogBase.closeButton}>
        {detail.error ? <p role="alert">{detail.error}</p> : detail.account ? <div className={detailDialog.content}>
          <section className={detailDialog.section} aria-labelledby="account-detail-account">
            <h3 id="account-detail-account" className={detailDialog.sectionTitle}>Cuenta</h3>
            <dl className={detailDialog.details}>
              <div className={detailDialog.wide}><dt>Nombre</dt><dd>{detail.account.full_name}</dd></div>
              <div><dt>Código institucional</dt><dd>{detail.account.institutional_code ?? 'No registrado'}</dd></div>
              <div><dt>CI</dt><dd>{detail.account.identity_number ?? 'No registrado'}</dd></div>
              <div className={detailDialog.wide}><dt>Correo</dt><dd>{detail.account.email}</dd></div>
              <div><dt>Estado global</dt><dd><StatusBadge status={detail.account.status} feminine /></dd></div>
              <div><dt>Roles permanentes</dt><dd>{detail.account.role_label}</dd></div>
            </dl>
          </section>
          <section className={detailDialog.section} aria-labelledby="account-detail-profiles">
            <h3 id="account-detail-profiles" className={detailDialog.sectionTitle}>Perfiles</h3>
            <dl className={detailDialog.details}>
              <div><dt>Perfil docente</dt><dd><StatusBadge status={detail.account.teacher_status} /></dd></div>
              <div><dt>Perfil estudiantil</dt><dd><StatusBadge status={detail.account.student_status} /></dd></div>
            </dl>
          </section>
          <div className={detailDialog.actions}>
            {detail.account.teacher_id && <ButtonLink variant="secondary" to={`/admin/teachers/${detail.account.teacher_id}`} onClick={closeDetail}>Ver perfil docente</ButtonLink>}
            {detail.account.student_id && <ButtonLink variant="secondary" to={`/admin/students/${detail.account.student_id}`} onClick={closeDetail}>Ver perfil estudiantil</ButtonLink>}
            <ButtonLink to={`/admin/users/${detail.account.id}/roles`} onClick={closeDetail}>Asignar o retirar roles</ButtonLink>
          </div>
        </div> : <p role="status">Cargando cuenta…</p>}
      </PortalDialog>}

      {creatingStaff && <CreateStaffAccountDialog onClose={() => setCreatingStaff(false)} onCreated={(account) => {
        setCreatingStaff(false)
        notify('success', `Cuenta de personal creada para ${account.full_name}. Debe cambiar su contraseña en el primer acceso.`)
        void loadUsers(currentPage, searchTerm)
      }} />}

      {/* Cuadro de diálogo de confirmación para Activar / Desactivar */}
      <ConfirmDialog
        isOpen={pendingToggle !== null}
        title={pendingWillDeactivate ? 'Desactivar cuenta' : 'Activar cuenta'}
        message={
          pendingWillDeactivate
            ? `¿Seguro que deseas desactivar la cuenta de ${pendingName}? El usuario no podrá acceder al sistema hasta que la actives nuevamente.`
            : `¿Seguro que deseas activar la cuenta de ${pendingName}? El usuario podrá volver a acceder al sistema.`
        }
        confirmLabel={pendingWillDeactivate ? 'Sí, desactivar' : 'Sí, activar'}
        variant={pendingWillDeactivate ? 'danger' : 'success'}
        loading={toggling}
        onConfirm={handleConfirmToggle}
        onCancel={() => setPendingToggle(null)}
      />
    </PageContainer>
  )
}
