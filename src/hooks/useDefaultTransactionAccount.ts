import { useSyncExternalStore } from 'react'
import type { Account } from '@/types'

const storageKey = 'fin_default_transaction_account'

function readPreference() {
  return localStorage.getItem(storageKey) ?? ''
}

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange)
  window.addEventListener(storageKey, onChange)
  return () => {
    window.removeEventListener('storage', onChange)
    window.removeEventListener(storageKey, onChange)
  }
}

export function setDefaultTransactionAccount(id: string) {
  if (id) localStorage.setItem(storageKey, id)
  else localStorage.removeItem(storageKey)
  window.dispatchEvent(new Event(storageKey))
}

export function useDefaultTransactionAccount(activeAccounts: Account[] = []) {
  const preference = useSyncExternalStore(subscribe, readPreference)
  const selected = activeAccounts.find(account => account.id === preference)
  const firstChecking = activeAccounts.filter(account => account.type === 'checking')
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())[0]
  return { preference: selected?.id ?? '', accountId: selected?.id ?? firstChecking?.id, firstChecking }
}
