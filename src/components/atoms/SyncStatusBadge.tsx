// src/components/atoms/SyncStatusBadge.tsx — Indicador visual Local-First (Free) & Cloud Sync (Pro)
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Cloud, CloudCheck, CloudOff, AlertCircle, HardDrive, RefreshCw } from 'lucide-react'
import { usePlan } from '@/hooks/usePlan'
import { useSync } from '@/hooks/useSync'
import { formatTime } from '@/utils/format'

interface SyncStatusBadgeProps {
  compact?: boolean
  showTime?: boolean
  interactive?: boolean
  className?: string
}

export default function SyncStatusBadge({
  compact = false,
  showTime = true,
  interactive = true,
  className = '',
}: SyncStatusBadgeProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { isPro } = usePlan()
  const { status, isSyncing, lastSyncAt, pendingCount, syncNow } = useSync()

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!interactive) return

    if (!isPro) {
      navigate('/settings')
    } else if (!isSyncing) {
      void syncNow()
    }
  }

  const timeLabel = lastSyncAt ? formatTime(lastSyncAt) : null

  // ── Modo Free (100% Local-First) ────────────────────────────────────────────
  if (!isPro) {
    if (compact) {
      return (
        <button
          onClick={handleClick}
          title={t('common.syncBadge.localTitleCompact')}
          className={`p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors ${className}`}
        >
          <HardDrive className="w-4 h-4" />
        </button>
      )
    }

    return (
      <button
        onClick={handleClick}
        title={t('common.syncBadge.localTitle')}
        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-slate-800/60 text-slate-300 border border-slate-700/60 hover:bg-slate-800 hover:text-slate-100 transition-all ${className}`}
      >
        <div className="flex items-center gap-1.5">
          <HardDrive className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
          <span>{t('common.syncBadge.localLabel')}</span>
        </div>
        <span className="text-[10px] text-indigo-400 font-semibold">{t('common.syncBadge.freeBadge')}</span>
      </button>
    )
  }

  // ── Modo Pro (Cloud Sync Ativo) ─────────────────────────────────────────────
  if (compact) {
    if (isSyncing) {
      return (
        <div title={t('common.syncBadge.syncingTitle')} className={`p-1.5 rounded-lg text-sky-400 bg-sky-950/40 border border-sky-800/40 ${className}`}>
          <RefreshCw className="w-4 h-4 animate-spin" />
        </div>
      )
    }

    if (status === 'needs_resolution') {
      return (
        <div
          title={t('common.syncBadge.needsResolutionTitle')}
          className={`p-1.5 rounded-lg text-amber-400 bg-amber-950/40 border border-amber-800/40 ${className}`}
        >
          <AlertCircle className="w-4 h-4" />
        </div>
      )
    }

    if (status === 'offline') {
      return (
        <button
          onClick={handleClick}
          title={t('common.syncBadge.offlineTitleCompact', { count: pendingCount })}
          className={`p-1.5 rounded-lg text-amber-400 hover:bg-slate-800 transition-colors ${className}`}
        >
          <CloudOff className="w-4 h-4" />
        </button>
      )
    }

    if (status === 'error') {
      return (
        <button
          onClick={handleClick}
          title={t('common.syncBadge.errorTitleCompact')}
          className={`p-1.5 rounded-lg text-rose-400 hover:bg-slate-800 transition-colors ${className}`}
        >
          <AlertCircle className="w-4 h-4" />
        </button>
      )
    }

    return (
      <button
        onClick={handleClick}
        title={timeLabel ? t('common.syncBadge.syncedTitleTime', { time: timeLabel }) : t('common.syncBadge.syncedTitle')}
        className={`p-1.5 rounded-lg text-emerald-400 hover:bg-slate-800 transition-colors flex items-center gap-1 ${className}`}
      >
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
        <CloudCheck className="w-4 h-4" />
      </button>
    )
  }

  if (isSyncing) {
    return (
      <div className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-sky-950/60 text-sky-300 border border-sky-700/50 shadow-sm ${className}`}>
        <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-400" />
        <span>{t('common.syncBadge.syncingLabel')}</span>
      </div>
    )
  }

  if (status === 'needs_resolution') {
    return (
      <div
        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-amber-950/50 text-amber-300 border border-amber-800/50 ${className}`}
        title={t('common.syncBadge.needsResolutionHint')}
      >
        <AlertCircle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
        <span>{t('common.syncBadge.needsResolutionLabel')}</span>
      </div>
    )
  }

  if (status === 'offline') {
    return (
      <button
        onClick={handleClick}
        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-amber-950/40 text-amber-300 border border-amber-800/40 hover:bg-amber-900/30 transition-all ${className}`}
        title={t('common.syncBadge.offlineTitle')}
      >
        <div className="flex items-center gap-1.5">
          <CloudOff className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
          <span>{t('common.syncBadge.offlineLabel')}</span>
        </div>
        {pendingCount > 0 && (
          <span className="text-[10px] text-amber-400 font-mono">{pendingCount}</span>
        )}
      </button>
    )
  }

  if (status === 'error') {
    return (
      <button
        onClick={handleClick}
        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-rose-950/40 text-rose-300 border border-rose-800/40 hover:bg-rose-900/30 transition-all ${className}`}
        title={t('common.syncBadge.errorTitle')}
      >
        <div className="flex items-center gap-1.5">
          <Cloud className="w-3.5 h-3.5 text-rose-400 flex-shrink-0" />
          <span>{t('common.syncBadge.errorLabel')}</span>
        </div>
      </button>
    )
  }

  return (
    <button
      onClick={handleClick}
      className={`group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-emerald-950/40 text-emerald-300 border border-emerald-800/40 hover:bg-emerald-900/30 transition-all ${className}`}
      title={t('common.syncBadge.syncedHint')}
    >
      <div className="flex items-center gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse flex-shrink-0" />
        <span className="font-semibold text-emerald-200">{t('common.syncBadge.cloudActive')}</span>
      </div>
      {showTime && timeLabel && (
        <span className="text-[10px] text-emerald-400/80 font-normal tabular-nums">
          {timeLabel}
        </span>
      )}
    </button>
  )
}
