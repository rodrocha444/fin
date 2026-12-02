// src/utils/accountingPeriod.ts — Gerenciamento e sincronização nuvem do Início do Período Contábil
import { useSyncExternalStore } from 'react'
import { getDbClient } from '@/services/db'

const STORAGE_KEY = 'fin_accounting_start_date'
const EVENT_KEY = 'fin_accounting_period_changed'
const LEGACY_EVENT_KEY = 'finplan_accounting_period_changed'
const SYSTEM_PAYEE_ID = 'system_accounting_period'

let inFlightSync: Promise<string | null> | null = null
let cachedStartDate: string | null | undefined = undefined

function formatDateYMD(d: Date): string {
  const y = d.getFullYear()
  const m = d.getMonth() + 1
  const day = d.getDate()
  return `${y}-${m < 10 ? '0' : ''}${m}-${day < 10 ? '0' : ''}${day}`
}

/**
 * Retorna o ID isolado por usuário no formato system_accounting_period_<uid>
 */
async function getSystemPayeeId(): Promise<string> {
  const client = getDbClient()
  if (!client) return SYSTEM_PAYEE_ID
  try {
    const { data } = await client.auth.getSession()
    const uid = data.session?.user?.id
    return uid ? `system_accounting_period_${uid}` : SYSTEM_PAYEE_ID
  } catch {
    return SYSTEM_PAYEE_ID
  }
}

/**
 * Obtém a data configurada como início do período contábil (formato YYYY-MM-DD) ou null
 */
export function getAccountingStartDate(): string | null {
  if (typeof window === 'undefined') return null
  if (cachedStartDate !== undefined) return cachedStartDate
  const val = localStorage.getItem(STORAGE_KEY)
  cachedStartDate = !val || val.trim() === '' ? null : val.trim()
  return cachedStartDate
}

/**
 * Aplica localmente a data de início contábil recebida do backend (ex.: /api/bootstrap)
 */
export function applyRemoteAccountingStartDate(remoteDate: string | null | undefined): string | null {
  const clean = remoteDate?.trim() || null
  if (clean) {
    const localDate = getAccountingStartDate()
    if (clean !== localDate && typeof window !== 'undefined') {
      cachedStartDate = clean
      localStorage.setItem(STORAGE_KEY, clean)
      window.dispatchEvent(new CustomEvent(EVENT_KEY, { detail: { date: clean } }))
      window.dispatchEvent(new CustomEvent(LEGACY_EVENT_KEY, { detail: { date: clean } }))
    }
    return clean
  }
  return getAccountingStartDate()
}

/**
 * Sincroniza a data de início contábil do backend para o dispositivo local
 */
export function syncAccountingStartDateWithRemote(): Promise<string | null> {
  if (inFlightSync) return inFlightSync

  inFlightSync = (async () => {
    const client = getDbClient()
    if (!client) return getAccountingStartDate()

    try {
      const targetId = await getSystemPayeeId()

      // Busca o registro do usuário (seja pelo ID com UID ou legado)
      const { data } = await (client.from('payees') as any)
        .select('*')
        .like('id', 'system_accounting_period%')
        .limit(1)
        .maybeSingle()

      if (data && data.name) {
        const remoteDate = String(data.name).trim()
        const localDate = getAccountingStartDate()
        if (remoteDate !== localDate) {
          cachedStartDate = remoteDate
          localStorage.setItem(STORAGE_KEY, remoteDate)
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent(EVENT_KEY, { detail: { date: remoteDate } }))
            window.dispatchEvent(new CustomEvent(LEGACY_EVENT_KEY, { detail: { date: remoteDate } }))
          }
        }

        // Se o registro estava com ID legado, migra para o ID isolado por UID
        if (data.id !== targetId && targetId !== SYSTEM_PAYEE_ID) {
          await (client.from('payees') as any).upsert({
            id: targetId,
            name: remoteDate,
            created_at: data.created_at || new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          await (client.from('payees') as any).delete().eq('id', data.id)
        }

        return remoteDate
      } else {
        // Se não há no remoto, mas temos local, sincroniza para o remoto com o ID único
        const localDate = getAccountingStartDate()
        if (localDate) {
          await (client.from('payees') as any).upsert({
            id: targetId,
            name: localDate,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
        }
      }
    } catch {
      // Silencioso em caso de falha transitória de rede
    }

    return getAccountingStartDate()
  })().finally(() => {
    inFlightSync = null
  })

  return inFlightSync
}

/**
 * Salva ou remove a data de início do período contábil localmente e no backend
 */
export async function setAccountingStartDate(date: string | null): Promise<void> {
  const clean = date?.trim() || null

  if (typeof window !== 'undefined') {
    cachedStartDate = clean
    if (!clean) {
      localStorage.removeItem(STORAGE_KEY)
    } else {
      localStorage.setItem(STORAGE_KEY, clean)
    }
    window.dispatchEvent(new CustomEvent(EVENT_KEY, { detail: { date: clean } }))
    window.dispatchEvent(new CustomEvent(LEGACY_EVENT_KEY, { detail: { date: clean } }))
  }

  const client = getDbClient()
  if (client) {
    try {
      const targetId = await getSystemPayeeId()
      if (clean) {
        await (client.from('payees') as any).upsert({
          id: targetId,
          name: clean,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        // Remove ID legado se diferente do targetId
        if (targetId !== SYSTEM_PAYEE_ID) {
          await (client.from('payees') as any).delete().eq('id', SYSTEM_PAYEE_ID)
        }
      } else {
        await (client.from('payees') as any).delete().like('id', 'system_accounting_period%')
      }
    } catch (err) {
      console.warn('Falha ao sincronizar período contábil no backend:', err)
    }
  }
}

/**
 * Retorna o mês inicial (YYYY-MM) a partir da data de início contábil, ou null se não configurado
 */
export function getAccountingStartMonth(): string | null {
  const dateStr = getAccountingStartDate()
  if (!dateStr) return null
  return dateStr.substring(0, 7)
}

/**
 * Verifica se uma data específica é anterior ao início do período contábil
 */
export function isDateBeforeAccountingStart(date: Date | string | null | undefined): boolean {
  if (!date) return false
  const startStr = getAccountingStartDate()
  if (!startStr) return false

  const targetStr = typeof date === 'string'
    ? (date.length >= 10 ? date.substring(0, 10) : formatDateYMD(new Date(date)))
    : formatDateYMD(date)

  return targetStr < startStr
}

/**
 * Verifica se um mês (YYYY-MM) é anterior ao mês do início contábil
 */
export function isMonthBeforeAccountingStart(monthKey: string): boolean {
  const startMonth = getAccountingStartMonth()
  if (!startMonth) return false
  return monthKey < startMonth
}

function subscribeAccountingPeriod(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {}

  const handleStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === null) {
      cachedStartDate = undefined
      onStoreChange()
    }
  }

  window.addEventListener(EVENT_KEY, onStoreChange)
  window.addEventListener(LEGACY_EVENT_KEY, onStoreChange)
  window.addEventListener('storage', handleStorage)

  return () => {
    window.removeEventListener(EVENT_KEY, onStoreChange)
    window.removeEventListener(LEGACY_EVENT_KEY, onStoreChange)
    window.removeEventListener('storage', handleStorage)
  }
}

/**
 * Hook reativo leve para ler a data de início contábil sem disparar chamadas de rede extras
 */
export function useAccountingStartDate(): string | null {
  return useSyncExternalStore(subscribeAccountingPeriod, getAccountingStartDate, () => null)
}

/**
 * Hook React reativo para ler e atualizar a data de início do período contábil
 */
export function useAccountingPeriod() {
  const startDate = useAccountingStartDate()

  const updateStartDate = (newDate: string | null) => {
    void setAccountingStartDate(newDate)
  }

  return {
    startDate,
    startMonth: startDate ? startDate.substring(0, 7) : null,
    hasRestriction: Boolean(startDate),
    setStartDate: updateStartDate,
  }
}
