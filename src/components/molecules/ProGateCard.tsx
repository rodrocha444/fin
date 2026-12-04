// src/components/molecules/ProGateCard.tsx — Paywall/Gate para recursos exclusivos do Plano Pro
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Crown, Cloud, BarChart3, ShieldCheck, LogIn, RefreshCw } from 'lucide-react'
import { usePlan } from '@/hooks/usePlan'

interface ProGateCardProps {
  title: string
  description: string
  compact?: boolean
}

export default function ProGateCard({ title, description, compact = false }: ProGateCardProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { isAuthenticated, refreshPlan } = usePlan()
  const [refreshing, setRefreshing] = useState(false)

  const handleRefresh = async () => {
    setRefreshing(true)
    try {
      await refreshPlan()
    } finally {
      setRefreshing(false)
    }
  }

  if (compact) {
    return (
      <div className="p-4 rounded-xl bg-slate-950/80 border border-indigo-500/30 space-y-3">
        <div className="flex items-start gap-2.5">
          <div className="p-2 rounded-lg bg-indigo-500/15 text-indigo-400 border border-indigo-500/25 flex-shrink-0">
            <Crown className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-xs font-semibold text-slate-100">{title}</h3>
            <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">{description}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!isAuthenticated ? (
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="btn-primary py-1.5 px-3 text-xs font-semibold flex items-center gap-1.5"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{t('common.proGate.signInActivate')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="btn-secondary py-1.5 px-3 text-xs font-medium flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? t('common.proGate.checkingPlan') : t('common.proGate.checkStatus')}</span>
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 sm:p-6 max-w-xl mx-auto mt-6 fade-in">
      <div className="card p-6 sm:p-8 bg-slate-900 border border-slate-800 space-y-6 text-center">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
          <Crown className="w-6 h-6" />
        </div>

        <div className="space-y-2">
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
            {t('common.proGate.exclusiveBadge')}
          </span>
          <h1 className="text-lg sm:text-xl font-semibold text-slate-100">{title}</h1>
          <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">{description}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-left">
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-1">
            <Cloud className="w-4 h-4 text-indigo-400" />
            <p className="text-xs font-semibold text-slate-200">{t('common.proGate.featureSyncTitle')}</p>
            <p className="text-[11px] text-slate-500">{t('common.proGate.featureSyncDesc')}</p>
          </div>
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-1">
            <BarChart3 className="w-4 h-4 text-emerald-400" />
            <p className="text-xs font-semibold text-slate-200">{t('common.proGate.featureReportsTitle')}</p>
            <p className="text-[11px] text-slate-500">{t('common.proGate.featureReportsDesc')}</p>
          </div>
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-1">
            <ShieldCheck className="w-4 h-4 text-amber-400" />
            <p className="text-xs font-semibold text-slate-200">{t('common.proGate.featureBackupTitle')}</p>
            <p className="text-[11px] text-slate-500">{t('common.proGate.featureBackupDesc')}</p>
          </div>
        </div>

        <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2.5">
          {!isAuthenticated ? (
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="btn-primary w-full sm:w-auto py-2.5 px-5 text-xs font-semibold flex items-center justify-center gap-2"
            >
              <LogIn className="w-4 h-4" />
              <span>{t('common.proGate.signInPro')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="btn-primary w-full sm:w-auto py-2.5 px-5 text-xs font-semibold flex items-center justify-center gap-2"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? t('common.proGate.checkingSub') : t('common.proGate.checkStatus')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('/budget')}
            className="btn-secondary w-full sm:w-auto py-2.5 px-4 text-xs font-medium"
          >
            {t('common.proGate.backToBudget')}
          </button>
        </div>
      </div>
    </div>
  )
}
