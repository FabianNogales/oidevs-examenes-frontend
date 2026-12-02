import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { ConfirmDialog } from '@/shared/components/ConfirmDialog/ConfirmDialog'
import { DataTable } from '@/shared/components/DataTable/DataTable'
import { changeUserRole, getAdminUser, getUserRoles, roleLabel, transferAdministration } from '../api/adminUsersApi'
import { TransferAdministrationDialog } from '../components/TransferAdministrationDialog'
import type { AdminUserItem, UserRoleItem } from '../api/adminUsersApi'
import type { TableColumnDef } from '@/shared/components/DataTable/dataTable.types'
import { PageContainer } from '@/shared/components/ui/PageContainer/PageContainer'
import { PageHeader } from '@/shared/components/ui/PageHeader/PageHeader'
import { Button } from '@/shared/components/ui/Button/Button'
import { ButtonLink } from '@/shared/components/ui/Button/ButtonLink'
import { Badge } from '@/shared/components/ui/Badge/Badge'
import styles from './AdminUserRolesPage.module.css'

export function AdminUserRolesPage() {
  const id = Number(useParams().userId)
  const { user, clearSession, notify } = useAuth()
  const [version, setVersion] = useState(0)
  const [state, setState] = useState<{ id: number; account: AdminUserItem | null; roles: UserRoleItem[]; loading: boolean; error: string | null }>({ id, account: null, roles: [], loading: true, error: null })
  const [pending, setPending] = useState<(UserRoleItem & { userId: number }) | null>(null)
  const visible = state.id === id ? state : { account: null, roles: [], loading: true, error: null }
  const [busy, setBusy] = useState(false)
  const [transferOpen, setTransferOpen] = useState(false)
  const [transferError, setTransferError] = useState<string | null>(null)
  const inFlight = useRef(false)
  useEffect(() => {
    const controller = new AbortController()
    if (!Number.isSafeInteger(id) || id < 1) return
    Promise.all([getAdminUser(id, controller.signal), getUserRoles(id, controller.signal)]).then(([account, roles]) => {
      if (!controller.signal.aborted) setState({ id, account, roles, loading: false, error: null })
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setState({ id, account: null, roles: [], loading: false, error: error instanceof Error ? error.message : 'No se pudieron consultar los roles.' })
    })
    return () => controller.abort()
  }, [id, version])
  async function confirm() {
    if (!pending || pending.userId !== id || inFlight.current) return
    inFlight.current = true; setBusy(true)
    try {
      await changeUserRole(id, pending)
      notify('success', `Rol actualizado para la cuenta ${id}. Sus sesiones anteriores han sido revocadas.`)
      setPending(null)
      if (user?.id === id) { clearSession(); return }
      setState((current) => ({ ...current, loading: true })); setVersion((value) => value + 1)
    } catch (error) {
      setState((current) => current.id === id ? { ...current, error: error instanceof Error ? error.message : 'No se pudo modificar el rol.' } : current)
      setPending(null)
    } finally { inFlight.current = false; setBusy(false) }
  }
  async function transfer(password: string) {
    if (inFlight.current) return
    inFlight.current = true; setBusy(true); setTransferError(null)
    try {
      await transferAdministration(id, password)
      notify('success', 'Administración transferida. Inicia sesión nuevamente.')
      setTransferOpen(false)
      clearSession()
    } catch (error) {
      setTransferError(error instanceof Error ? error.message : 'No se pudo transferir la administración.')
    } finally { inFlight.current = false; setBusy(false) }
  }
  const isAdminRole = (role: UserRoleItem) => role.name === 'ADMINISTRADOR'
  const roleAction = (role: UserRoleItem) => {
    if (isAdminRole(role)) {
      if (role.assigned) return <Badge className={styles.cellBadge} tone="info" size="sm">Administrador único</Badge>
      return <Button type="button" size="sm" className={styles.cellAction} variant="secondary" disabled={busy || user?.id === id}
        onClick={() => { setTransferError(null); setTransferOpen(true) }}>Transferir administración</Button>
    }
    return <Button type="button" size="sm" className={styles.cellAction} variant={role.assigned ? 'danger' : 'secondary'} disabled={busy || (!role.assigned && role.status !== 'ACTIVE')} onClick={() => setPending({ ...role, userId: id })}>{role.assigned ? 'Retirar rol' : 'Asignar rol'}</Button>
  }
  const columns: readonly TableColumnDef<UserRoleItem>[] = [
    { id: 'name', header: 'Rol de cuenta', cell: (role) => roleLabel(role.name) },
    { id: 'assigned', header: 'Asignación actual', cell: (role) => <Badge className={styles.cellBadge} tone={role.assigned ? 'success' : 'neutral'} size="sm">{role.assigned ? 'Asignado' : 'Sin asignación activa'}</Badge> },
    { id: 'actions', header: 'Acciones', cell: roleAction },
  ]
  if (!Number.isSafeInteger(id) || id < 1) return <p role="alert">El identificador de cuenta no es válido.</p>
  return <PageContainer>
    <PageHeader title="Asignar o retirar roles"
      eyebrow={visible.account?.full_name ?? 'Cuenta seleccionada'}
      description="El rol de administrador es único: solo se cambia con «Transferir administración». Docente y Estudiante requieren su perfil académico activo. Los roles personalizados no requieren perfil. La colaboración temporal se gestiona por examen. Todo cambio revoca las sesiones anteriores."
      breadcrumbs={[{ label: 'Inicio', to: '/' }, { label: 'Asignaciones', to: '/admin/users/assignments' }, { label: 'Roles de cuenta' }]}
      actions={<ButtonLink variant="secondary" to="/admin/users/assignments">Volver a asignaciones</ButtonLink>} />
    <div className={styles.cardTable}>
      <DataTable searchMaxLength={50} columns={columns} data={visible.roles} loading={visible.loading} error={visible.error} entityLabel="roles"
        onRetry={() => { setState((current) => ({ ...current, loading: true, error: null })); setVersion((value) => value + 1) }} />
    </div>
    <ConfirmDialog isOpen={pending?.userId === id} title={pending?.assigned ? 'Retirar rol de cuenta' : 'Asignar rol de cuenta'}
      message={`${pending?.assigned ? 'Retirar' : 'Asignar'} ${pending ? roleLabel(pending.name) : ''} a esta cuenta. Se conservarán sus datos e historial y deberá iniciar sesión nuevamente.`}
      loading={busy} onConfirm={() => void confirm()} onCancel={() => { if (!busy) setPending(null) }} />
    <TransferAdministrationDialog isOpen={transferOpen} targetName={visible.account?.full_name ?? 'Esta cuenta'} loading={busy}
      error={transferError} onConfirm={(password) => void transfer(password)} onCancel={() => setTransferOpen(false)} />
  </PageContainer>
}
