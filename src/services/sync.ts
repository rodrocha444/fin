// src/services/sync.ts — Motor de sincronização bidirecional (Dexie ↔ Cloudflare Worker/D1)
// Com coordenação multi-abas (Web Locks), paginação incremental, isolamento entre contas e backoff.
import {
  ackSyncedItems,
  applyRemoteChanges,
  clearLocalDatabase,
  enqueueAllLocalRecordsForSync,
  getLocalDataSummary,
  getLocalRecordsForSyncBatch,
  getPendingSyncCount,
  getPendingSyncItems,
  getSyncMeta,
  pruneOldTombstones,
  setSyncMeta,
  type LocalDataSummary,
} from '@/services/localDb'
import { clearUserSessionData } from '@/utils/sessionCleanup'
import { notifyDataChanged } from '@/services/api/events'
import { apiFetch, isCloudApiConfigured } from '@/utils/platform'

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error' | 'offline' | 'free' | 'needs_resolution'
export type SyncConflictStrategy = 'merge' | 'cloud_only'

export interface PendingSyncResolution {
  userId: string
  prevUserId: string | null
  summary: LocalDataSummary
}

export interface SyncCycleResult {
  ok: boolean
  pulled: number
  pushed: number
  needsResolution?: boolean
}

export interface SyncState {
  status: SyncStatus
  isSyncing: boolean
  lastSyncAt: Date | null
  lastError: string | null
  pendingCount: number
  pendingResolution: PendingSyncResolution | null
}

const META_LAST_PULLED_AT = 'last_pulled_at'
const META_SYNC_USER_ID = 'sync_user_id'
const HYDRATED_USER_STORAGE_KEY = 'fin_sync_hydrated_user_v1'
const PUSH_BATCH_SIZE = 150
const MAX_PULL_PAGES = 50
const SYNC_TIMEOUT_MS = 25_000

export function isUserCloudHydrated(userId: string): boolean {
  try {
    return localStorage.getItem(HYDRATED_USER_STORAGE_KEY) === userId
  } catch {
    return false
  }
}

export function markUserCloudHydrated(userId: string | null): void {
  try {
    if (!userId) localStorage.removeItem(HYDRATED_USER_STORAGE_KEY)
    else localStorage.setItem(HYDRATED_USER_STORAGE_KEY, userId)
  } catch {
    // silencioso
  }
}

let state: SyncState = {
  status: 'idle',
  isSyncing: false,
  lastSyncAt: null,
  lastError: null,
  pendingCount: 0,
  pendingResolution: null,
}

const listeners = new Set<() => void>()
let activeSyncPromise: Promise<SyncCycleResult> | null = null
let pendingResyncRequest: { userId: string; conflictStrategy?: SyncConflictStrategy } | null = null
let consecutiveFailures = 0
let nextAllowedAutoSyncAt = 0
let compactedThisSession = false

function setState(patch: Partial<SyncState>) {
  state = { ...state, ...patch }
  listeners.forEach((fn) => fn())
}

export function getSyncState(): SyncState {
  return state
}

export function subscribeSyncState(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function setSyncFreeMode() {
  setState({
    status: 'free',
    isSyncing: false,
    lastError: null,
    pendingResolution: null,
  })
  scheduleTombstoneCompaction(false)
}

export function clearPendingSyncResolution() {
  setState({
    status: state.status === 'needs_resolution' ? 'idle' : state.status,
    isSyncing: false,
    lastError: null,
    pendingResolution: null,
  })
}

function scheduleTombstoneCompaction(isProSynced: boolean) {
  if (compactedThisSession || typeof window === 'undefined') return
  compactedThisSession = true
  const run = () => {
    void pruneOldTombstones(isProSynced).catch(() => {})
  }
  if ('requestIdleCallback' in window) {
    ;(window as any).requestIdleCallback(run, { timeout: 10_000 })
  } else {
    setTimeout(run, 5_000)
  }
}

async function fetchWithTimeout(path: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), SYNC_TIMEOUT_MS)
  try {
    return await apiFetch(path, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

async function pushPendingChanges(): Promise<number> {
  const pending = await getPendingSyncItems()
  if (pending.length === 0) return 0

  let totalPushed = 0

  for (let i = 0; i < pending.length; i += PUSH_BATCH_SIZE) {
    const chunk = pending.slice(i, i + PUSH_BATCH_SIZE)
    const batchRecords = await getLocalRecordsForSyncBatch(chunk)

    const items: Array<{ table: string; record: Record<string, unknown> }> = []
    const ackCandidates: Array<{ key: string; updated_at: string }> = []

    for (const { entry, record } of batchRecords) {
      if (record) {
        items.push({ table: entry.table, record })
      }
      ackCandidates.push({ key: entry.key, updated_at: entry.updated_at })
    }

    if (items.length > 0) {
      const res = await fetchWithTimeout('/api/sync/push', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      })

      if (res.status === 401 || res.status === 403) {
        const body = (await res.json().catch(() => null)) as { error?: { message?: string; code?: string } } | null
        const err = new Error(body?.error?.message || 'Sincronização indisponível para esta conta.')
        ;(err as any).code = body?.error?.code || String(res.status)
        throw err
      }

      if (!res.ok) {
        throw new Error(`Falha no envio de alterações (HTTP ${res.status})`)
      }

      const json = (await res.json()) as { applied?: number; error?: { message: string; code?: string } | null }
      if (json.error) {
        const err = new Error(json.error.message)
        ;(err as any).code = json.error.code
        throw err
      }
      totalPushed += json.applied ?? items.length
    }

    // Remove da fila APENAS itens que não sofreram nova mutação local durante o envio HTTP
    await ackSyncedItems(ackCandidates)
  }

  return totalPushed
}

async function pullRemoteChanges(initialSince: string | null): Promise<{ pulled: number; serverTime: string }> {
  let cursorSince = initialSince
  let cursorOffset = 0
  let totalPulled = 0
  let finalServerTime = new Date().toISOString()

  for (let page = 0; page < MAX_PULL_PAGES; page++) {
    const params = new URLSearchParams()
    if (cursorSince) params.set('since', cursorSince)
    if (cursorOffset > 0) params.set('offset', String(cursorOffset))
    const qs = params.toString()

    const res = await fetchWithTimeout(`/api/sync/pull${qs ? `?${qs}` : ''}`, {
      method: 'GET',
      credentials: 'same-origin',
    })

    if (res.status === 401 || res.status === 403) {
      const body = (await res.json().catch(() => null)) as { error?: { message?: string; code?: string } } | null
      const err = new Error(body?.error?.message || 'Sincronização indisponível para esta conta.')
      ;(err as any).code = body?.error?.code || String(res.status)
      throw err
    }

    if (!res.ok) {
      throw new Error(`Falha ao baixar alterações da nuvem (HTTP ${res.status})`)
    }

    const json = (await res.json()) as {
      serverTime: string
      changes: Record<string, Record<string, unknown>[]>
      hasMore?: boolean
      nextSince?: string | null
      nextOffset?: number
      error?: { message: string; code?: string } | null
    }
    if (json.error) {
      const err = new Error(json.error.message)
      ;(err as any).code = json.error.code
      throw err
    }

    if (page === 0) {
      finalServerTime = json.serverTime
    }

    totalPulled += await applyRemoteChanges(json.changes ?? {})

    if (!json.hasMore) break
    cursorSince = json.nextSince ?? cursorSince
    cursorOffset = json.nextOffset ?? 0
  }

  return { pulled: totalPulled, serverTime: finalServerTime }
}

async function runSyncCycleInternal(
  userId: string,
  conflictStrategy?: SyncConflictStrategy
): Promise<SyncCycleResult> {
  setState({ status: 'syncing', isSyncing: true, lastError: null })

  try {
    const prevUserId = await getSyncMeta(META_SYNC_USER_ID)
    let lastPulledAt = await getSyncMeta(META_LAST_PULLED_AT)

    if (prevUserId !== userId) {
      lastPulledAt = null
      const localSummary = await getLocalDataSummary()

      if (localSummary.total > 0) {
        if (!conflictStrategy) {
          // SEGURANÇA: nunca mesclar nem descartar dados locais automaticamente sem confirmação do usuário
          setState({
            status: 'needs_resolution',
            isSyncing: false,
            lastError: null,
            pendingResolution: {
              userId,
              prevUserId,
              summary: localSummary,
            },
          })
          return { ok: false, pulled: 0, pushed: 0, needsResolution: true }
        }

        if (conflictStrategy === 'cloud_only') {
          await clearLocalDatabase()
          clearUserSessionData()
        } else {
          await enqueueAllLocalRecordsForSync()
        }
      } else if (prevUserId && prevUserId !== userId) {
        // Banco local sem dados ativos, mas havia sessão anterior: limpa metadados/preferências residuais
        await clearLocalDatabase()
        clearUserSessionData()
      }

      await setSyncMeta(META_SYNC_USER_ID, userId)
    }

    const pushed = await pushPendingChanges()
    const { pulled, serverTime } = await pullRemoteChanges(lastPulledAt)

    await setSyncMeta(META_LAST_PULLED_AT, serverTime)
    markUserCloudHydrated(userId)

    consecutiveFailures = 0
    nextAllowedAutoSyncAt = 0

    const pendingCount = await getPendingSyncCount()
    setState({
      status: 'synced',
      isSyncing: false,
      lastSyncAt: new Date(),
      lastError: null,
      pendingCount,
      pendingResolution: null,
    })

    if (pulled > 0 || prevUserId !== userId) {
      notifyDataChanged('all', 'refresh')
    }

    scheduleTombstoneCompaction(true)
    return { ok: true, pulled, pushed }
  } catch (err: any) {
    const pendingCount = await getPendingSyncCount().catch(() => 0)
    if (err?.code === 'PRO_REQUIRED') {
      setState({
        status: 'free',
        isSyncing: false,
        lastError: null,
        pendingCount,
        pendingResolution: null,
      })
      return { ok: false, pulled: 0, pushed: 0 }
    }

    consecutiveFailures = Math.min(consecutiveFailures + 1, 6)
    const backoffMs = Math.min(60_000, 1_000 * 2 ** consecutiveFailures)
    nextAllowedAutoSyncAt = Date.now() + backoffMs

    const isAbort = err?.name === 'AbortError'
    const message = isAbort
      ? 'Tempo limite de sincronização excedido.'
      : err instanceof Error
        ? err.message
        : 'Erro ao sincronizar com a nuvem'

    setState({
      status: typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'error',
      isSyncing: false,
      lastError: message,
      pendingCount,
    })
    return { ok: false, pulled: 0, pushed: 0 }
  }
}

/**
 * Executa sincronização bidirecional coordenada entre abas (Web Locks API) com re-execução automática
 * se novas mutações locais ocorrerem durante o voo.
 */
export async function syncWithCloud(
  userId: string,
  options?: { force?: boolean; conflictStrategy?: SyncConflictStrategy }
): Promise<SyncCycleResult> {
  const force = Boolean(options?.force)
  const conflictStrategy = options?.conflictStrategy

  if (!isCloudApiConfigured()) {
    setSyncFreeMode()
    return { ok: false, pulled: 0, pushed: 0 }
  }

  // Se já existe decisão pendente para este usuário e nenhuma estratégia foi informada, aguarda o usuário
  if (!conflictStrategy && state.pendingResolution?.userId === userId) {
    return { ok: false, pulled: 0, pushed: 0, needsResolution: true }
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const pendingCount = await getPendingSyncCount().catch(() => 0)
    setState({ status: 'offline', isSyncing: false, pendingCount })
    return { ok: false, pulled: 0, pushed: 0 }
  }

  if (!force && !conflictStrategy && Date.now() < nextAllowedAutoSyncAt) {
    return { ok: false, pulled: 0, pushed: 0 }
  }

  if (activeSyncPromise) {
    pendingResyncRequest = {
      userId,
      conflictStrategy: conflictStrategy ?? pendingResyncRequest?.conflictStrategy,
    }
    return activeSyncPromise
  }

  const executeWithOptionalWebLock = async (): Promise<SyncCycleResult> => {
    if (typeof navigator !== 'undefined' && navigator.locks?.request) {
      return navigator.locks.request(
        'fin_cloud_sync_lock',
        { ifAvailable: true },
        async (lock) => {
          // Outra aba já está sincronizando; ela notificará via BroadcastChannel ao concluir
          if (!lock) return { ok: true, pulled: 0, pushed: 0 }
          return runSyncCycleInternal(userId, conflictStrategy)
        }
      )
    }
    return runSyncCycleInternal(userId, conflictStrategy)
  }

  activeSyncPromise = executeWithOptionalWebLock().finally(() => {
    activeSyncPromise = null
    const next = pendingResyncRequest
    pendingResyncRequest = null
    if (next) {
      void syncWithCloud(next.userId, {
        force: Boolean(next.conflictStrategy),
        conflictStrategy: next.conflictStrategy,
      })
    }
  })

  return activeSyncPromise
}

/**
 * Resolve explicitamente o conflito entre dados locais e conta em nuvem após confirmação do usuário.
 */
export async function resolveSyncConflict(strategy: SyncConflictStrategy): Promise<SyncCycleResult> {
  const pending = state.pendingResolution
  if (!pending) {
    return { ok: false, pulled: 0, pushed: 0 }
  }
  return syncWithCloud(pending.userId, { force: true, conflictStrategy: strategy })
}
