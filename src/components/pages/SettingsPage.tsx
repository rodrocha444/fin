import { useState, useRef, useEffect, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation, Trans } from 'react-i18next'
import {
  ArrowLeft,
  Trash2,
  Download, Upload, Database, CheckCircle2,
  Copy, Check, AlertCircle, Loader2,
  LogOut, LogIn, User as UserIcon,
  Smartphone, Cloud, RefreshCw, Crown, RotateCcw,
  Globe, Coins,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { usePlan } from '@/hooks/usePlan'
import { useSync } from '@/hooks/useSync'
import ProGateCard from '@/components/molecules/ProGateCard'
import { apiFetch, saveOrShareJsonFile } from '@/utils/platform'
import { useFinancialData } from '@/context/FinancialDataContext'
import { downloadDatabaseBackup, importDatabase, type DatabaseBackup } from '@/services/api/backup'
import { copyToClipboard } from '@/utils/clipboard'
import { useConfirm } from '@/context/ConfirmContext'
import { usePwaInstall } from '@/hooks/usePwaInstall'
import ResetDatabaseModal from '@/components/organisms/ResetDatabaseModal'
import AccountingPeriodCard from '@/components/organisms/AccountingPeriodCard'
import Select from '@/components/atoms/Select'
import Logo from '@/components/atoms/Logo'
import { formatCurrency, formatDateTime, formatTime } from '@/utils/format'
import {
  CURRENCY_OPTIONS,
  LANGUAGE_OPTIONS,
  useLocalePreferences,
  type AppCurrency,
  type AppLanguage,
} from '@/utils/localePreferences'
import { APP_VERSION, BUILD_DATE } from '@/version'

import { useAccounts } from '@/hooks/useAccounts'
import { useDefaultTransactionAccount, setDefaultTransactionAccount } from '@/hooks/useDefaultTransactionAccount'

export default function SettingsPage() {
  const { t } = useTranslation()
  const activeAccounts = useAccounts()
  const { preference, firstChecking } = useDefaultTransactionAccount(activeAccounts)
  const { language, currency, setLanguage, setCurrency } = useLocalePreferences()
  const { refetch } = useFinancialData()

  const languageSelectOptions = useMemo(
    () => LANGUAGE_OPTIONS.map(opt => ({ value: opt.code, label: opt.nativeLabel })),
    []
  )

  const currencySelectOptions = useMemo(
    () =>
      CURRENCY_OPTIONS.map(opt => ({
        value: opt.code,
        label: `${opt.code} (${opt.symbol}) — ${language === 'en' ? opt.nameEn : language === 'es' ? opt.nameEs : opt.namePt}`,
        triggerLabel: `${opt.code} (${opt.symbol})`,
      })),
    [language]
  )

  const [copiedBackupStatus, setCopiedBackupStatus] = useState(false)

  const [backupStatus, setBackupStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [isExporting, setIsExporting] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [showResetModal, setShowResetModal] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const confirm = useConfirm()
  const { user, signOut } = useAuth()
  const { isPro, canSyncCloud, canUseCloudBackup } = usePlan()
  const { status: syncStatus, isSyncing, lastSyncAt, lastError: syncError, pendingCount, syncNow } = useSync()
  const navigate = useNavigate()

  const [cloudBackups, setCloudBackups] = useState<Array<{ key: string; size: number; uploaded: string }>>([])
  const [isLoadingCloudBackups, setIsLoadingCloudBackups] = useState(false)
  const [cloudBackupsError, setCloudBackupsError] = useState<string | null>(null)
  const [isCreatingCloudBackup, setIsCreatingCloudBackup] = useState(false)
  const [restoringCloudKey, setRestoringCloudKey] = useState<string | null>(null)

  const loadCloudBackups = async () => {
    if (!canUseCloudBackup) return
    setIsLoadingCloudBackups(true)
    setCloudBackupsError(null)
    try {
      const res = await apiFetch('/api/backups')
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null
        throw new Error(body?.error || `HTTP ${res.status}`)
      }
      const list = (await res.json()) as Array<{ key: string; size: number; uploaded: string }>
      setCloudBackups(Array.isArray(list) ? list : [])
    } catch (err: any) {
      setCloudBackupsError(
        typeof navigator !== 'undefined' && navigator.onLine === false
          ? t('settings.data.offlineListError')
          : err?.message || t('settings.data.loadCloudError')
      )
    } finally {
      setIsLoadingCloudBackups(false)
    }
  }

  useEffect(() => {
    if (canUseCloudBackup) {
      void loadCloudBackups()
    }
  }, [canUseCloudBackup])

  const handleCreateCloudBackup = async () => {
    if (!canUseCloudBackup || isCreatingCloudBackup) return
    setIsCreatingCloudBackup(true)
    setBackupStatus(null)
    try {
      // Garante envio das mutações pendentes antes do backup no R2
      const syncRes = await syncNow()
      if (!syncRes.ok) {
        throw new Error(t('settings.data.syncBeforeBackupError'))
      }
      const res = await apiFetch('/api/backups', { method: 'POST' })
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null
        throw new Error(body?.error || `HTTP ${res.status}`)
      }
      await loadCloudBackups()
      setBackupStatus({ type: 'success', message: t('settings.data.createCloudSuccess') })
    } catch (err: any) {
      setBackupStatus({ type: 'error', message: err?.message || t('settings.data.createCloudError') })
    } finally {
      setIsCreatingCloudBackup(false)
    }
  }

  const handleDownloadCloudBackup = async (key: string) => {
    try {
      const res = await apiFetch(`/api/backups/download?key=${encodeURIComponent(key)}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const jsonText = await res.text()
      const filename = key.split('/').pop() || 'fin_cloud_backup.json'
      await saveOrShareJsonFile(filename, jsonText)
    } catch (err: any) {
      setBackupStatus({ type: 'error', message: err?.message || t('settings.data.downloadCloudError') })
    }
  }

  const handleRestoreCloudBackup = async (key: string, uploaded: string) => {
    if (restoringCloudKey || isImporting) return
    const formattedDate = formatDateTime(uploaded)
    const ok = await confirm({
      title: t('settings.data.restoreCloudTitle'),
      message: t('settings.data.restoreCloudMsg', { date: formattedDate }),
      confirmText: t('settings.data.restoreCloudConfirm'),
      cancelText: t('common.actions.cancel'),
      variant: 'warning',
    })
    if (!ok) return

    setRestoringCloudKey(key)
    setBackupStatus(null)
    try {
      const res = await apiFetch(`/api/backups/download?key=${encodeURIComponent(key)}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const text = await res.text()
      let backupData: DatabaseBackup
      try {
        backupData = JSON.parse(text) as DatabaseBackup
      } catch {
        throw new Error(t('settings.data.restoreCloudInvalidJson'))
      }

      try {
        await downloadDatabaseBackup()
      } catch (backupErr) {
        console.warn('Aviso: Falha ao gerar backup preventivo:', backupErr)
      }

      const result = await importDatabase(backupData)
      await refetch()
      const syncRes = canSyncCloud ? await syncNow() : null

      setBackupStatus({
        type: 'success',
        message:
          syncRes && !syncRes.ok
            ? t('settings.data.restoreCloudPending', { records: result.totalRecords })
            : t('settings.data.restoreCloudSuccess', { records: result.totalRecords, tables: result.importedTables.length }),
      })
    } catch (err: any) {
      setBackupStatus({ type: 'error', message: err?.message || t('settings.data.restoreCloudError') })
    } finally {
      setRestoringCloudKey(null)
    }
  }

  const handleDeleteCloudBackup = async (key: string) => {
    const ok = await confirm({
      title: t('settings.data.deleteCloudTitle'),
      message: t('settings.data.deleteCloudMsg'),
      confirmText: t('common.actions.delete'),
      cancelText: t('common.actions.cancel'),
      variant: 'danger',
    })
    if (!ok) return
    try {
      const res = await apiFetch(`/api/backups?key=${encodeURIComponent(key)}`, {
        method: 'DELETE',
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setCloudBackups((prev) => prev.filter((b) => b.key !== key))
    } catch (err: any) {
      setBackupStatus({ type: 'error', message: err?.message || t('settings.data.deleteCloudError') })
    }
  }

  const { canInstall, isIos, hasNativePrompt, promptInstall } = usePwaInstall()

  const handleLogout = async () => {
    const ok = await confirm({
      title: t('auth.signOut.title'),
      message: t('auth.signOut.message'),
      confirmText: t('auth.signOut.confirm'),
      cancelText: t('common.actions.cancel'),
      variant: 'danger',
    })
    if (ok) {
      await signOut({ clearLocalData: true })
      navigate('/login', { replace: true })
    }
  }

  const handleExport = async () => {
    try {
      setIsExporting(true)
      setBackupStatus(null)
      await downloadDatabaseBackup()
      setBackupStatus({ type: 'success', message: t('settings.data.exportSuccess') })
    } catch (e: any) {
      setBackupStatus({ type: 'error', message: e?.message || t('settings.data.exportError') })
    } finally {
      setIsExporting(false)
    }
  }

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.size > 25 * 1024 * 1024) {
      setBackupStatus({ type: 'error', message: t('settings.data.fileTooLarge') })
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }

    try {
      const ok = await confirm({
        title: t('settings.data.importConfirmTitle'),
        message: canSyncCloud
          ? t('settings.data.importConfirmCloud')
          : t('settings.data.importConfirmLocal'),
        confirmText: t('settings.data.importConfirmButton'),
        variant: 'warning',
      })
      if (!ok) {
        if (fileInputRef.current) fileInputRef.current.value = ''
        return
      }

      setIsImporting(true)
      setBackupStatus(null)

      // 1. Gera e baixa backup de segurança preventivo
      try {
        await downloadDatabaseBackup()
      } catch (backupErr) {
        console.warn('Aviso: Falha ao gerar backup preventivo:', backupErr)
      }

      // 2. Lê e valida o JSON
      const text = await file.text()
      let backupData: DatabaseBackup
      try {
        backupData = JSON.parse(text) as DatabaseBackup
      } catch {
        throw new Error(t('settings.data.invalidJsonError'))
      }

      const result = await importDatabase(backupData)
      await refetch()
      const syncRes = canSyncCloud ? await syncNow() : null

      setBackupStatus({
        type: 'success',
        message:
          syncRes && !syncRes.ok
            ? t('settings.data.importSuccessPending', { records: result.totalRecords, tables: result.importedTables.length })
            : t('settings.data.importSuccess', { records: result.totalRecords, tables: result.importedTables.length }),
      })
    } catch (err: any) {
      setBackupStatus({ type: 'error', message: err?.message || t('settings.data.importError') })
    } finally {
      setIsImporting(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  return (
    <div className="fade-in">

      {/* Header */}
      <div className="px-3 sm:px-6 py-3 border-b border-slate-800 bg-slate-900 sticky top-0 z-10 space-y-2">
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/"
            className="btn-ghost inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-slate-100 py-1.5 px-2.5 -ml-2.5 rounded-lg"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('common.actions.back')}</span>
          </Link>
        </div>
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-slate-100">{t('settings.header.title')}</h1>
          <p className="text-xs text-slate-500">
            {t('settings.header.subtitle')}
          </p>
        </div>
      </div>

      <div className="p-3 sm:p-6 space-y-4 max-w-2xl">
        <div className="space-y-4">
            {/* ── Card Sessão / Conta de Usuário & Plano ───────────────── */}
            <div className="card settings-card p-5 space-y-4 border border-slate-800">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                    <UserIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-semibold text-slate-200">{t('settings.account.title')}</h2>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          isPro
                            ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                            : 'bg-slate-800 text-slate-300 border-slate-700'
                        }`}
                      >
                        {isPro && <Crown className="w-3 h-3" />}
                        {isPro ? t('settings.account.proPlan') : t('settings.account.freePlan')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {isPro
                        ? t('settings.account.proSubtitle')
                        : t('settings.account.freeSubtitle')}
                    </p>
                  </div>
                </div>

                {user ? (
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="btn-secondary py-1.5 px-3 text-xs flex items-center gap-1.5 text-rose-400 hover:text-rose-300 hover:bg-rose-950/30 hover:border-rose-800/60"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{t('settings.account.signOutButton')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigate('/login')}
                    className="btn-primary py-1.5 px-3 text-xs font-semibold flex items-center gap-1.5"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>{t('settings.account.signInProButton')}</span>
                  </button>
                )}
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between py-1.5 gap-1">
                  <span className="text-slate-400 font-medium">{t('settings.account.emailLabel')}</span>
                  <span className="text-slate-200 font-mono">
                    {user?.email || t('settings.account.guestEmail')}
                  </span>
                </div>

                {canSyncCloud && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between py-2 px-3 rounded-xl bg-slate-950 border border-slate-800 gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Cloud className={`w-4 h-4 flex-shrink-0 ${syncStatus === 'error' ? 'text-rose-400' : syncStatus === 'offline' ? 'text-amber-400' : 'text-emerald-400'}`} />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-200">
                          {isSyncing
                            ? t('settings.account.syncing')
                            : syncStatus === 'error'
                              ? t('settings.account.syncError')
                              : syncStatus === 'offline'
                                ? t('settings.account.syncOffline')
                                : t('settings.account.syncOk')}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {syncError
                            ? syncError
                            : lastSyncAt
                              ? `${t('settings.account.lastSync', { time: formatTime(lastSyncAt) })}${pendingCount > 0 ? t('settings.account.pendingInline', { count: pendingCount }) : ''}`
                              : pendingCount > 0
                                ? t('settings.account.pendingChanges', { count: pendingCount })
                                : t('settings.account.waitingFirstSync')}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void syncNow()}
                      disabled={isSyncing}
                      className="btn-secondary py-1.5 px-3 text-xs flex items-center gap-1.5 flex-shrink-0"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                      <span>{t('settings.account.syncNow')}</span>
                    </button>
                  </div>
                )}

                {!isPro && (
                  <ProGateCard
                    compact
                    title={t('settings.account.proGateTitle')}
                    description={t('settings.account.proGateDesc')}
                  />
                )}
              </div>
            </div>

            {/* ── Card Idioma e Moeda (Independentes) ─────────────────── */}
            <div className="card settings-card p-5 space-y-4 border border-slate-800">
              <div className="flex items-center gap-2.5 pb-3 border-b border-slate-800">
                <div className="p-2 rounded-xl bg-indigo-950 text-indigo-400 border border-indigo-800/60">
                  <Globe className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-200">{t('settings.preferences.title')}</h2>
                  <p className="text-xs text-slate-500">{t('settings.preferences.subtitle')}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="label text-[11px]">{t('settings.preferences.languageLabel')}</label>
                  <Select
                    value={language}
                    onChange={(val) => setLanguage(val as AppLanguage)}
                    options={languageSelectOptions}
                    searchable={false}
                    size="sm"
                    icon={<Globe className="w-3.5 h-3.5 text-indigo-400" />}
                    aria-label={t('settings.preferences.languageLabel')}
                  />
                </div>

                <div>
                  <label className="label text-[11px]">{t('settings.preferences.currencyLabel')}</label>
                  <Select
                    value={currency}
                    onChange={(val) => setCurrency(val as AppCurrency)}
                    options={currencySelectOptions}
                    searchable={true}
                    size="sm"
                    icon={<Coins className="w-3.5 h-3.5 text-emerald-400" />}
                    aria-label={t('settings.preferences.currencyLabel')}
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs">
                <span className="text-[11px] text-slate-400 leading-relaxed">
                  {t('settings.preferences.currencyHint')}
                </span>
                <span className="text-xs font-mono font-semibold text-emerald-400 whitespace-nowrap flex-shrink-0">
                  {formatCurrency(1234.56)}
                </span>
              </div>
            </div>

            <div className="card settings-card p-5">
              <label className="label" htmlFor="default-transaction-account">{t('common.quickEntry.account')}</label>
              <Select
                id="default-transaction-account"
                value={preference}
                onChange={setDefaultTransactionAccount}
                disabled={!activeAccounts?.length}
                emptyOptionLabel={firstChecking
                  ? t('common.quickEntry.automaticAccount', { name: firstChecking.name })
                  : t('common.quickEntry.chooseEachTime')}
                options={(activeAccounts ?? []).map(account => ({ value: account.id!, label: account.name }))}
              />
            </div>

            {/* ── Card PWA & Experiência do Usuário ── */}
            {canInstall && (
              <div className="card settings-card p-5 space-y-4 border border-slate-800">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                      <Smartphone className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-slate-200">{t('settings.appInstall.title')}</h2>
                      <p className="text-xs text-slate-500">{t('settings.appInstall.subtitle')}</p>
                    </div>
                  </div>

                  {hasNativePrompt && (
                    <button
                      type="button"
                      onClick={promptInstall}
                      className="btn-primary text-xs py-1.5 px-3 font-semibold flex items-center gap-1.5 shadow-md shadow-indigo-950/40 flex-shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{t('settings.appInstall.installButton')}</span>
                    </button>
                  )}
                </div>

                {isIos && (
                  <div className="p-3 rounded-xl bg-indigo-950/30 border border-indigo-500/30 text-xs text-slate-300 space-y-1">
                    <p className="font-semibold text-indigo-300 flex items-center gap-1.5">
                      <Smartphone className="w-4 h-4" />
                      <span>{t('settings.appInstall.iosTitle')}</span>
                    </p>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      <Trans
                        i18nKey="settings.appInstall.iosDesc"
                        components={{ 1: <strong />, 3: <strong /> }}
                      />
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Card Data de Início do Controle */}
            <AccountingPeriodCard />

            {/* Card Gerenciamento de Dados */}
            <div className="card settings-card p-5 space-y-4 border border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-200">{t('settings.data.title')}</h2>
                  <p className="text-xs text-slate-500">
                    {canSyncCloud
                      ? t('settings.data.subtitleCloud')
                      : t('settings.data.subtitleLocal')}
                  </p>
                </div>
              </div>

              {backupStatus && (
                <div className={`p-3 rounded-xl text-xs flex items-center justify-between gap-2 ${
                  backupStatus.type === 'success'
                    ? 'bg-emerald-950/40 border border-emerald-800/60 text-emerald-300'
                    : 'bg-rose-950/40 border border-rose-800/60 text-rose-300'
                }`}>
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {backupStatus.type === 'success' ? <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> : <AlertCircle className="w-4 h-4 flex-shrink-0" />}
                    <span className="break-words">{backupStatus.message}</span>
                  </div>
                  {backupStatus.type === 'error' && (
                    <button
                      type="button"
                      onClick={async () => {
                        const success = await copyToClipboard(backupStatus.message)
                        if (success) {
                          setCopiedBackupStatus(true)
                          setTimeout(() => setCopiedBackupStatus(false), 2000)
                        }
                      }}
                      className="p-1.5 px-2.5 rounded-xl bg-rose-900/40 hover:bg-rose-900/60 border border-rose-700/50 text-rose-200 text-[11px] font-medium flex items-center gap-1.5 flex-shrink-0 transition-colors active:scale-95 touch-manipulation"
                      title={t('settings.data.copyErrorTooltip')}
                    >
                      {copiedBackupStatus ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedBackupStatus ? t('common.actions.copied') : t('settings.data.copyError')}</span>
                    </button>
                  )}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  onClick={handleExport}
                  disabled={isExporting}
                  className="btn-secondary flex-1 flex items-center justify-center gap-2 py-2.5 text-xs font-medium"
                >
                  <Download className="w-4 h-4 text-indigo-400" />
                  {isExporting ? t('settings.data.exporting') : t('settings.data.exportJson')}
                </button>

                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isImporting || Boolean(restoringCloudKey)}
                  className="btn-secondary flex-1 flex items-center justify-center gap-2 py-2.5 text-xs font-medium hover:text-emerald-300 hover:border-emerald-700/50 transition-colors disabled:opacity-60"
                >
                  {isImporting ? (
                    <Loader2 className="w-4 h-4 text-emerald-400 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4 text-emerald-400" />
                  )}
                  {isImporting ? t('settings.data.importing') : t('settings.data.importRestore')}
                </button>

                <button
                  onClick={() => setShowResetModal(true)}
                  className="btn-secondary flex-1 flex items-center justify-center gap-2 py-2.5 text-xs font-medium text-rose-400 hover:text-rose-300 hover:bg-rose-950/30 hover:border-rose-800/60 transition-colors"
                >
                  <Trash2 className="w-4 h-4 text-rose-400" />
                  {t('settings.data.resetDb')}
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </div>

              {/* Backup em Nuvem (R2 — Exclusivo Pro) */}
              <div className="pt-3 border-t border-slate-800/80 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                      <Cloud className="w-3.5 h-3.5 text-indigo-400" />
                      <span>{t('settings.data.cloudTitle')}</span>
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {t('settings.data.cloudSubtitle')}
                    </p>
                  </div>
                  {canUseCloudBackup && (
                    <button
                      type="button"
                      onClick={handleCreateCloudBackup}
                      disabled={isCreatingCloudBackup}
                      className="btn-secondary py-1.5 px-3 text-xs font-medium flex items-center gap-1.5 flex-shrink-0"
                    >
                      {isCreatingCloudBackup ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Cloud className="w-3.5 h-3.5 text-indigo-400" />
                      )}
                      <span>{isCreatingCloudBackup ? t('settings.data.savingCloud') : t('settings.data.saveCloud')}</span>
                    </button>
                  )}
                </div>

                {canUseCloudBackup ? (
                  isLoadingCloudBackups ? (
                    <p className="text-xs text-slate-500">{t('settings.data.loadingCloud')}</p>
                  ) : cloudBackupsError ? (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-rose-950/30 border border-rose-800/50 text-xs text-rose-300">
                      <span className="truncate">{cloudBackupsError}</span>
                      <button
                        type="button"
                        onClick={() => void loadCloudBackups()}
                        className="text-[11px] font-medium text-rose-200 hover:text-white underline flex-shrink-0"
                      >
                        {t('common.actions.retry')}
                      </button>
                    </div>
                  ) : cloudBackups.length === 0 ? (
                    <p className="text-xs text-slate-500">{t('settings.data.emptyCloud')}</p>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {cloudBackups.map((b) => (
                        <div
                          key={b.key}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="text-slate-200 font-mono text-[11px] truncate">
                              {formatDateTime(b.uploaded)}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {(b.size / 1024).toFixed(1)} KB
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleRestoreCloudBackup(b.key, b.uploaded)}
                              disabled={isImporting || Boolean(restoringCloudKey)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-300 hover:bg-emerald-950/30 transition-colors disabled:opacity-50"
                              title={t('settings.data.restoreTooltip')}
                            >
                              {restoringCloudKey === b.key ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                              ) : (
                                <RotateCcw className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDownloadCloudBackup(b.key)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-300 hover:bg-slate-800/70 transition-colors"
                              title={t('settings.data.downloadTooltip')}
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteCloudBackup(b.key)}
                              disabled={restoringCloudKey === b.key}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-950/30 transition-colors disabled:opacity-50"
                              title={t('settings.data.deleteTooltip')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                ) : (
                  <ProGateCard
                    compact
                    title={t('settings.data.cloudGateTitle')}
                    description={t('settings.data.cloudGateDesc')}
                  />
                )}
              </div>
            </div>
        </div>

        {/* Modal de confirmação para Zerar Banco com countdown de 10s */}
        <ResetDatabaseModal
          isOpen={showResetModal}
          onClose={() => setShowResetModal(false)}
          onSuccess={(info) => {
            setBackupStatus({
              type: 'success',
              message: canSyncCloud
                ? info?.cloudSynced
                  ? t('settings.data.resetSuccessCloud')
                  : t('settings.data.resetSuccessCloudPending')
                : t('settings.data.resetSuccessLocal'),
            })
          }}
        />

        {/* Card Sobre / Identidade Visual e Versão */}
        <div className="card settings-card p-5 border border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <Logo size="md" />
            <span className="text-xs font-mono text-indigo-400 bg-indigo-950/60 border border-indigo-800/50 px-2.5 py-1 rounded-full font-semibold">
              v{APP_VERSION}
            </span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            {t('settings.about.description')}
          </p>
          <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-mono">
            <span>{t('settings.about.appVersion')} <strong className="text-slate-400">v{APP_VERSION}</strong></span>
            <span>{t('settings.about.updatedAt')} <strong className="text-slate-400">{BUILD_DATE}</strong></span>
          </div>
        </div>
      </div>
    </div>
  )
}
