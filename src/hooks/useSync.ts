// src/hooks/useSync.ts — Estado reativo e controle do motor de sincronização cloud (Pro)
import { useCallback, useSyncExternalStore } from 'react'
import { useAuth } from '@/context/AuthContext'
import {
  getSyncState,
  subscribeSyncState,
  syncWithCloud,
} from '@/services/sync'

export function useSync() {
  const { user, isPro } = useAuth()
  const syncState = useSyncExternalStore(subscribeSyncState, getSyncState, getSyncState)

  const syncNow = useCallback(async () => {
    if (!user || !isPro) return { ok: false, pulled: 0, pushed: 0 }
    return syncWithCloud(user.id, { force: true })
  }, [user, isPro])

  return {
    status: !user || !isPro ? 'free' : syncState.status,
    isSyncing: syncState.isSyncing,
    lastSyncAt: syncState.lastSyncAt,
    lastError: syncState.lastError,
    pendingCount: syncState.pendingCount,
    pendingResolution: syncState.pendingResolution,
    isPaused: false,
    syncNow,
    triggerSync: syncNow,
    pauseSync: () => {},
    resumeSync: syncNow,
    overrideCloud: async () => ({ success: true }),
    overrideLocal: async () => ({ success: true }),
    togglePause: () => {},
  }
}
