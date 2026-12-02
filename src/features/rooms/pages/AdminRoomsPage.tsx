import { PageContainer } from '@/shared/components/ui/PageContainer/PageContainer'
import { PageHeader } from '@/shared/components/ui/PageHeader/PageHeader'
import { ListExportActions } from '@/shared/components/ListExportActions/ListExportActions'
import { collectAllPages, searchDetail, statusLabel, type ExportColumn } from '@/shared/utils/listReport'
import { getAdminRooms } from '../api/adminRoomsApi'
import type { Room as ExportRoom } from '../types/room.types'
import { useCallback, useState } from 'react'
import { Button } from '@/shared/components/ui/Button/Button'
import { ButtonLink } from '@/shared/components/ui/Button/ButtonLink'
import { Dropdown } from '@/shared/components/ui/Dropdown/Dropdown'
import { SearchBar } from '@/shared/components/ui/SearchBar'
import { Snackbar } from '@/shared/components/Snackbar'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { getHomeRouteForUser } from '@/features/auth/utils/authRoutes'
import { getRoomAccess } from '../utils/roomAccess'
import type { AuthNotice } from '@/features/auth/types/auth'
import { RoomDialog } from '../components/RoomDialog'
import { RoomStatusDialog } from '../components/RoomStatusDialog'
import { RoomsTable } from '../components/RoomsTable'
import { useAdminRooms } from '../hooks/useAdminRooms'
import type {
  Room,
  RoomDialogSelection,
  RoomsQuery,
  RoomStatus,
} from '../types/room.types'
import styles from './AdminRoomsPage.module.css'

const ROOM_EXPORT_COLUMNS: readonly ExportColumn<ExportRoom>[] = [
  { header: 'Código', value: (room) => room.code },
  { header: 'Nombre', value: (room) => room.name },
  { header: 'Ubicación', value: (room) => room.location },
  { header: 'Piso', value: (room) => room.floor },
  { header: 'Capacidad', value: (room) => room.capacity },
  { header: 'Estado', value: (room) => statusLabel(room.status, true) },
]

export function AdminRoomsPage() {
  const { user } = useAuth()
  const access = getRoomAccess(user)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState<RoomsQuery>({
    page: 1,
    search: '',
    status: '',
  })
  const rooms = useAdminRooms(query)
  const [selection, setSelection] = useState<RoomDialogSelection | null>(null)
  const [notice, setNotice] = useState<AuthNotice | null>(null)
  const [statusRoom, setStatusRoom] = useState<Room | null>(null)
  const dismissNotice = useCallback(() => setNotice(null), [])

  function handleSaved(room: Room, created: boolean) {
    setSelection(null)
    setNotice({
      id: Date.now(),
      type: 'success',
      message: `Aula ${room.code} ${created ? 'registrada' : 'actualizada'} correctamente.`,
    })
    if (created && query.page !== 1) changeQuery({ ...query, page: 1 })
    else rooms.reload()
  }

  function handleStatusChanged(room: Room) {
    setStatusRoom(null)
    setNotice({
      id: Date.now(),
      type: 'success',
      message: `Aula ${room.code} ${room.status === 'ACTIVE' ? 'activada' : 'desactivada'} correctamente.`,
    })
    if (query.status && query.page > 1 && rooms.result?.data.length === 1)
      changeQuery({ ...query, page: query.page - 1 })
    else rooms.reload()
  }

  function changeQuery(next: RoomsQuery) {
    if (
      next.page === query.page &&
      next.search === query.search &&
      next.status === query.status
    )
      return
    rooms.markLoading()
    setQuery(next)
  }

  function handleSearch(nextSearch: string) {
    if (query.page === 1 && query.search === nextSearch) {
      rooms.reload()
      return
    }
    changeQuery({ ...query, search: nextSearch, page: 1 })
  }

  const filtered = Boolean(query.search || query.status)
  const meta = rooms.result?.meta

  return (
    <PageContainer labelledBy="rooms-title">
      <PageHeader
        title="Gestión de aulas"
        titleId="rooms-title"
        focusableTitle
        eyebrow={access.isAdministrator ? 'Administrador' : 'Personal'}
        description="Consulta y administra las aulas o ambientes disponibles en el sistema."
        breadcrumbs={[
          { label: 'Inicio', to: access.isAdministrator ? '/admin' : user ? getHomeRouteForUser(user) : '/' },
          { label: 'Aulas' },
          { label: 'Gestionar aulas' },
        ]}
        actions={
          <>
            <ListExportActions title="Reporte de aulas" columns={ROOM_EXPORT_COLUMNS}
              details={[searchDetail(query.search), query.status ? `Estado: ${statusLabel(query.status, true)}` : '']}
              load={() => collectAllPages<ExportRoom>(async (page) => {
                const result = await getAdminRooms({ ...query, page }, new AbortController().signal)
                return { data: result.data, lastPage: result.meta.last_page }
              })} />
            {access.isAdministrator && <ButtonLink to="/admin/rooms/import">+ Importar aulas (CSV)</ButtonLink>}
            {access.canCreate && <Button onClick={() => setSelection({ mode: 'create' })}>
              + Registrar aula
            </Button>}
          </>
        }
      />
      <div className={styles.card}>
        <div className={styles.searchBar}>
          <SearchBar
            id="rooms-search"
            value={search}
            onChange={setSearch}
            onSubmit={handleSearch}
            onClear={() => {
              setSearch('')
              changeQuery({ ...query, page: 1, search: '' })
            }}
            placeholder="Buscar por nombre o código de aula"
            label="Buscar aulas"
            showClear={Boolean(query.search)}
          />
          <div className={styles.filterGroup} role="group" aria-label="Filtros">
            <label className={styles.filter}>
              Estado
              <Dropdown
                value={query.status}
                options={[
                  { value: '', label: 'Todos' },
                  { value: 'ACTIVE', label: 'Activos' },
                  { value: 'INACTIVE', label: 'Inactivos' },
                ]}
                onChange={(nextValue) =>
                  changeQuery({
                    ...query,
                    page: 1,
                    status: nextValue as RoomStatus | '',
                  })
                }
              />
            </label>
            {filtered && (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch('')
                  changeQuery({ page: 1, search: '', status: '' })
                }}
              >
                Limpiar filtros
              </Button>
            )}
          </div>
        </div>
        <p className={styles.hint}>
          El estado indica si el aula está habilitada. La disponibilidad
          corresponde al momento de la consulta.
        </p>
        <div aria-busy={rooms.status === 'loading'}>
          {rooms.status === 'loading' && (
            <div className={styles.state} role="status">
              Cargando aulas…
            </div>
          )}
          {rooms.status === 'error' && (
            <div className={styles.state} role="alert">
              <h2>No se pudieron cargar las aulas</h2>
              <p>{rooms.error}</p>
              <Button onClick={rooms.reload}>Reintentar</Button>
            </div>
          )}
          {rooms.status === 'ready' &&
            (rooms.result.data.length ? (
              <RoomsTable
                rooms={rooms.result.data}
                onDetail={(roomId) =>
                  setSelection({ mode: 'detail', roomId })
                }
                onEdit={access.canEdit ? (roomId) => setSelection({ mode: 'edit', roomId }) : undefined}
                onStatusChange={access.isAdministrator ? setStatusRoom : undefined}
              />
            ) : (
              <div className={styles.state} role="status">
                <h2>
                  {filtered
                    ? 'No se encontraron aulas'
                    : 'No hay aulas registradas'}
                </h2>
                <p>
                  {filtered
                    ? 'Prueba con otro nombre, código o estado.'
                    : 'Las aulas registradas aparecerán aquí.'}
                </p>
              </div>
            ))}
        </div>
        {rooms.status === 'ready' && meta && meta.total > 0 && (
          <nav className={styles.pagination} aria-label="Paginación de aulas">
            <p role="status">
              {meta.from ?? 0}–{meta.to ?? 0} de {meta.total} aulas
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
        <RoomDialog
          key={
            selection.mode === 'create'
              ? 'create'
              : `${selection.mode}-${selection.roomId}`
          }
          selection={selection}
          canView={access.canView}
          canCreate={access.canCreate}
          canEdit={access.canEdit}
          onClose={() => setSelection(null)}
          onSaved={handleSaved}
        />
      )}
      <Snackbar notice={notice} onDismiss={dismissNotice} />
      {access.isAdministrator && statusRoom && (
        <RoomStatusDialog
          room={statusRoom}
          onClose={() => setStatusRoom(null)}
          onChanged={handleStatusChanged}
        />
      )}
    </PageContainer>
  )
}
