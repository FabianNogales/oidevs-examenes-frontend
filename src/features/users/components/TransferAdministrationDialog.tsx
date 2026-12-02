import { useState } from 'react'
import { Modal } from '@/shared/components/ui/Modal/Modal'
import { Button } from '@/shared/components/ui/Button/Button'
import { Input } from '@/shared/components/ui/Input/Input'

interface TransferAdministrationDialogProps {
  isOpen: boolean
  targetName: string
  loading: boolean
  error: string | null
  onConfirm: (password: string) => void
  onCancel: () => void
}

/** Only one account can be administrator: handing it over removes the role from the current administrator. */
export function TransferAdministrationDialog({ isOpen, targetName, loading, error, onConfirm, onCancel }: TransferAdministrationDialogProps) {
  const [password, setPassword] = useState('')
  const close = () => { if (!loading) { setPassword(''); onCancel() } }
  return (
    <Modal
      isOpen={isOpen}
      size="sm"
      title="Transferir administración"
      description={`${targetName} pasará a ser el único administrador del sistema. Tú perderás el rol de administrador y deberás iniciar sesión nuevamente.`}
      onClose={close}
      footer={<>
        <Button type="button" variant="secondary" disabled={loading} onClick={close}>Cancelar</Button>
        <Button type="button" variant="danger" disabled={loading || password.length === 0}
          onClick={() => onConfirm(password)}>{loading ? 'Transfiriendo…' : 'Transferir administración'}</Button>
      </>}
    >
      <form onSubmit={(event) => { event.preventDefault(); if (password && !loading) onConfirm(password) }}>
        <Input label="Confirma con tu contraseña" type="password" autoComplete="current-password" value={password}
          maxLength={255} disabled={loading} error={error ?? undefined} onChange={(event) => setPassword(event.target.value)} />
      </form>
    </Modal>
  )
}
