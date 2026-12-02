import type { EntryProcessingResult } from '../types/entryRegistration.types'

export const ENTRY_RESULT_LABELS: Record<EntryProcessingResult, string> = {
  AUTHORIZED: 'Ingreso autorizado',
  INVALID_QR: 'QR inválido',
  WRONG_EXAM: 'QR de otro examen',
  DENIED: 'Ingreso no autorizado',
  ALREADY_REGISTERED: 'Ingreso ya registrado',
}

export function entryResultTone(
  result: EntryProcessingResult,
): 'positive' | 'negative' | 'pending' {
  if (result === 'AUTHORIZED') return 'positive'
  if (result === 'ALREADY_REGISTERED') return 'pending'
  return 'negative'
}
