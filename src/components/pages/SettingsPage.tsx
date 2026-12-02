import { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Trash2,
  Download, Upload, Database, CheckCircle2,
  Copy, Check, AlertCircle, Loader2,
  CalendarRange, CalendarCheck, ShieldAlert, LogOut, LogIn, User as UserIcon,
  Smartphone, Cloud, RefreshCw, Crown,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { usePlan } from '@/hooks/usePlan'
import { useSync } from '@/hooks/useSync'
import ProGateCard from '@/components/molecules/ProGateCard'
import { apiFetch, saveOrShareJsonFile } from '@/utils/platform'
import { useFinancialData } from '@/context/FinancialDataContext'
import { downloadDatabaseBackup, importDatabase, type DatabaseBackup } from '@/services/api/backup'
import { copyToClipboard } from '@/utils/clipboard'
import { useConfirm, useAlert } from '@/context/ConfirmContext'
import { useAccountingPeriod } from '@/utils/accountingPeriod'
import { formatDate } from '@/utils/format'
import { usePwaInstall } from '@/hooks/usePwaInstall'
import ResetDatabaseModal from '@/components/organisms/ResetDatabaseModal'
import Logo from '@/components/atoms/Logo'
import { APP_VERSION, BUILD_DATE } from '@/version'

export default function SettingsPage() {
  const { refetch } = useFinancialData()
  const { startDate, setStartDate: updateAccountingStartDate } = useAccountingPeriod()

  const [inputStartDate, setInputStartDate] = useState(startDate || '')

  useEffect(() => {
    setInputStartDate(startDate || '')
  }, [startDate])

  const [copiedBackupStatus, setCopiedBackupStatus] = useState(false)

  const [backupStatus, setBackupStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [isExporting, setIsExporting] = useState(false)
  const [showResetModal, setShowResetModal] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const confirm = useConfirm()
  const showAlert = useAlert()
  const { user, signOut } = useAuth()
  const { isPro, canSyncCloud, canUseCloudBackup } = usePlan()
  const { status: syncStatus, isSyncing, lastSyncAt, lastError: syncError, pendingCount, syncNow } = useSync()
  const navigate = useNavigate()

  const [cloudBackups, setCloudBackups] = useState<Array<{ key: string; size: number; uploaded: string }>>([])
  const [isLoadingCloudBackups, setIsLoadingCloudBackups] = useState(false)
  const [isCreatingCloudBackup, setIsCreatingCloudBackup] = useState(false)

  const loadCloudBackups = async () => {
    if (!canUseCloudBackup) return
    setIsLoadingCloudBackups(true)
    try {
      const res = await apiFetch('/api/backups')
      if (res.ok) {
        const list = (await res.json()) as Array<{ key: string; size: number; uploaded: string }>
        setCloudBackups(Array.isArray(list) ? list : [])
      }
    } catch {
      // silencioso offline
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
      // Garante envio das mutações pendentes antes do snapshot no R2
      await syncNow()
      const res = await apiFetch('/api/backups', { method: 'POST' })
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null
        throw new Error(body?.error || `HTTP ${res.status}`)
      }
      await loadCloudBackups()
      setBackupStatus({ type: 'success', message: 'Backup em nuvem criado com sucesso!' })
    } catch (err: any) {
      setBackupStatus({ type: 'error', message: err?.message || 'Erro ao criar backup em nuvem.' })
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
      setBackupStatus({ type: 'error', message: err?.message || 'Erro ao baixar backup da nuvem.' })
    }
  }

  const handleDeleteCloudBackup = async (key: string) => {
    const ok = await confirm({
      title: 'Excluir Backup na Nuvem',
      message: 'Deseja remover permanentemente este backup armazenado na nuvem?',
      confirmText: 'Excluir',
      cancelText: 'Cancelar',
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
      setBackupStatus({ type: 'error', message: err?.message || 'Erro ao excluir backup.' })
    }
  }

  const { canInstall, isIos, hasNativePrompt, promptInstall } = usePwaInstall()

  const handleLogout = async () => {
    const ok = await confirm({
      title: 'Sair da Conta',
      message: 'Ao sair, sua sessão será encerrada e os dados locais deste dispositivo serão limpos. Seus dados na nuvem permanecem salvos na sua conta. Deseja continuar?',
      confirmText: 'Sair',
      cancelText: 'Cancelar',
      variant: 'danger',
    })
    if (ok) {
      await signOut({ clearLocalData: true })
      navigate('/login', { replace: true })
    }
  }

  const handleSaveAccountingPeriod = async () => {
    if (!inputStartDate) return

    const ok = await confirm({
      title: 'Alterar Início do Período Contábil?',
      message: `Você está prestes a definir a data ${formatDate(inputStartDate)} como o marco inicial de todo o Fin.\n\nTodos os cálculos de orçamentos, sobras acumuladas e relatórios serão recalculados a partir desta data.\n\nAguarde o término do tempo de segurança (10s) para confirmar.`,
      confirmText: 'Confirmar alteração',
      cancelText: 'Cancelar',
      variant: 'warning',
      countdownSeconds: 10,
    })

    if (!ok) return

    updateAccountingStartDate(inputStartDate)
    refetch()
    await showAlert({
      title: 'Período Contábil Atualizado',
      message: `O marco inicial contábil foi definido para ${formatDate(inputStartDate)} com sucesso.`,
      variant: 'success',
    })
  }

  const handleResetAccountingPeriod = async () => {
    const ok = await confirm({
      title: 'Redefinir Início do Período Contábil?',
      message: `Deseja remover a data de início contábil e voltar a considerar todo o histórico financeiro desde o início dos tempos?\n\nAguarde a contagem de 10 segundos para confirmar.`,
      confirmText: 'Confirmar redefinição',
      cancelText: 'Cancelar',
      variant: 'warning',
      countdownSeconds: 10,
    })

    if (!ok) return

    updateAccountingStartDate(null)
    setInputStartDate('')
    refetch()
    await showAlert({
      title: 'Período Contábil Redefinido',
      message: 'O marco inicial foi removido. Todo o histórico financeiro agora está ativo.',
      variant: 'info',
    })
  }

  const handleExport = async () => {
    try {
      setIsExporting(true)
      setBackupStatus(null)
      await downloadDatabaseBackup()
      setBackupStatus({ type: 'success', message: 'Backup exportado com sucesso!' })
    } catch (e: any) {
      setBackupStatus({ type: 'error', message: e?.message || 'Erro ao exportar dados.' })
    } finally {
      setIsExporting(false)
    }
  }

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.size > 25 * 1024 * 1024) {
      setBackupStatus({ type: 'error', message: 'O arquivo de backup excede o tamanho máximo permitido de 25 MB.' })
      if (fileInputRef.current) fileInputRef.current.value = ''
      return
    }

    try {
      const ok = await confirm({
        title: 'Importar Backup?',
        message: 'Atenção: A importação irá substituir os dados atuais na nuvem. Um download de backup preventivo dos seus dados atuais será realizado antes da substituição. Deseja continuar?',
        confirmText: 'Baixar Backup e Importar',
        variant: 'warning',
      })
      if (!ok) {
        if (fileInputRef.current) fileInputRef.current.value = ''
        return
      }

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
        throw new Error('O arquivo selecionado não é um JSON de backup válido.')
      }

      const result = await importDatabase(backupData)
      await refetch()

      setBackupStatus({
        type: 'success',
        message: `Importação concluída! ${result.totalRecords} registros restaurados em ${result.importedTables.length} tabelas.`,
      })
    } catch (err: any) {
      setBackupStatus({ type: 'error', message: err?.message || 'Falha ao importar backup.' })
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  return (
    <div className="fade-in">

      {/* Header */}
      <div className="px-3 sm:px-6 py-3 border-b border-slate-800 bg-slate-900 sticky top-0 z-10">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-slate-100">Configurações</h1>
          <p className="text-xs text-slate-500">
            Sua conta, preferências, período contábil e dados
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
                      <h2 className="text-sm font-semibold text-slate-200">Sua Conta & Plano</h2>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          isPro
                            ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                            : 'bg-slate-800 text-slate-300 border-slate-700'
                        }`}
                      >
                        {isPro && <Crown className="w-3 h-3" />}
                        {isPro ? 'Plano Pro' : 'Plano Free (Local)'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {isPro
                        ? 'Sincronização em nuvem, relatórios e backups automáticos ativos'
                        : 'Dados salvos localmente neste navegador (100% offline)'}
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
                    <span>Sair da Conta</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigate('/login')}
                    className="btn-primary py-1.5 px-3 text-xs font-semibold flex items-center gap-1.5"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Entrar / Plano Pro</span>
                  </button>
                )}
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between py-1.5 gap-1">
                  <span className="text-slate-400 font-medium">E-mail:</span>
                  <span className="text-slate-200 font-mono">
                    {user?.email || 'Modo convidado (sem conta vinculada)'}
                  </span>
                </div>

                {canSyncCloud && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between py-2 px-3 rounded-xl bg-slate-950/70 border border-slate-800/80 gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Cloud className={`w-4 h-4 flex-shrink-0 ${syncStatus === 'error' ? 'text-rose-400' : syncStatus === 'offline' ? 'text-amber-400' : 'text-emerald-400'}`} />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-200">
                          {isSyncing
                            ? 'Sincronizando com a nuvem…'
                            : syncStatus === 'error'
                              ? 'Erro na sincronização'
                              : syncStatus === 'offline'
                                ? 'Offline (alterações na fila local)'
                                : 'Sincronizado com a nuvem'}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {syncError
                            ? syncError
                            : lastSyncAt
                              ? `Último sync: ${lastSyncAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}${pendingCount > 0 ? ` · ${pendingCount} pendente(s)` : ''}`
                              : pendingCount > 0
                                ? `${pendingCount} alteração(ões) aguardando envio`
                                : 'Aguardando primeira sincronização'}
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
                      <span>Sincronizar</span>
                    </button>
                  </div>
                )}

                {!isPro && (
                  <ProGateCard
                    compact
                    title="Ative a Sincronização Cloud (Plano Pro)"
                    description="Sincronize seus dados entre dispositivos, acesse relatórios completos e tenha backups automáticos diários na nuvem."
                  />
                )}
              </div>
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
                      <h2 className="text-sm font-semibold text-slate-200">Aplicativo</h2>
                      <p className="text-xs text-slate-500">Instale como aplicativo no dispositivo</p>
                    </div>
                  </div>

                  {hasNativePrompt && (
                    <button
                      type="button"
                      onClick={promptInstall}
                      className="btn-primary text-xs py-1.5 px-3 font-semibold flex items-center gap-1.5 shadow-md shadow-indigo-950/40 flex-shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Instalar App</span>
                    </button>
                  )}
                </div>

                {isIos && (
                  <div className="p-3 rounded-xl bg-indigo-950/30 border border-indigo-500/30 text-xs text-slate-300 space-y-1">
                    <p className="font-semibold text-indigo-300 flex items-center gap-1.5">
                      <Smartphone className="w-4 h-4" />
                      <span>Instalar no iPhone / iPad</span>
                    </p>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Abra no Safari, toque no botão <strong>Compartilhar</strong> e depois em <strong>Adicionar à Tela de Início</strong> para ter o app em tela cheia com alta velocidade.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Card Início do Período Contábil */}
            <div className="card settings-card p-5 space-y-4 border border-slate-800">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                    <CalendarRange className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-slate-200">Início do Período Contábil</h2>
                    <p className="text-xs text-slate-500">Defina o marco temporal inicial para orçamentos, sobras e relatórios</p>
                  </div>
                </div>

                <div>
                  {startDate ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                      <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse" />
                      Ativo desde: {formatDate(startDate)}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-800 text-slate-400 border border-slate-700/60">
                      Todo o histórico ativo
                    </span>
                  )}
                </div>
              </div>

              <p className="text-xs text-slate-400 leading-relaxed">
                Ao configurar uma data de início, transações e movimentações anteriores a essa data são consideradas pré-período e isoladas dos cálculos de sobras mensais, orçamentos e relatórios contábeis ativos.
              </p>

              <div className="p-3.5 rounded-xl bg-amber-500/5 border border-amber-500/20 flex items-start gap-2.5 text-xs text-amber-300/90">
                <ShieldAlert className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-amber-300">Proteção contra alterações acidentais</p>
                  <p className="text-[11px] text-amber-300/80 leading-normal">
                    Modificar esta data altera a base de cálculo de todo o histórico financeiro. Qualquer alteração ou remoção exige confirmação com contagem regressiva de segurança de 10 segundos.
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                <div className="flex-1">
                  <label className="label text-[11px]">Data de Início Contábil</label>
                  <input
                    type="date"
                    value={inputStartDate}
                    onChange={e => setInputStartDate(e.target.value)}
                    className="input-base text-xs font-mono"
                    style={{ colorScheme: 'dark' }}
                  />
                </div>

                <div className="flex items-center gap-2 self-end sm:self-auto pt-0 sm:pt-4">
                  <button
                    type="button"
                    onClick={handleSaveAccountingPeriod}
                    disabled={!inputStartDate || inputStartDate === startDate}
                    className="btn-primary py-2 px-3.5 text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-indigo-600/20 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <CalendarCheck className="w-3.5 h-3.5" />
                    <span>Salvar Data</span>
                  </button>

                  {startDate && (
                    <button
                      type="button"
                      onClick={handleResetAccountingPeriod}
                      className="btn-ghost py-2 px-3 text-xs text-slate-400 hover:text-rose-400 border border-slate-800 hover:border-rose-900/50"
                      title="Remover data inicial e considerar todo o histórico"
                    >
                      Redefinir
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Card Gerenciamento de Dados */}
            <div className="card settings-card p-5 space-y-4 border border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-200">Gerenciamento de Dados</h2>
                  <p className="text-xs text-slate-500">Exporte, restaure ou resete todos os dados do banco local com segurança</p>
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
                      title="Copiar erro para a área de transferência"
                    >
                      {copiedBackupStatus ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedBackupStatus ? 'Copiado!' : 'Copiar erro'}</span>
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
                  {isExporting ? 'Exportando…' : 'Exportar Backup (JSON)'}
                </button>

                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-secondary flex-1 flex items-center justify-center gap-2 py-2.5 text-xs font-medium hover:text-emerald-300 hover:border-emerald-700/50 transition-colors"
                >
                  <Upload className="w-4 h-4 text-emerald-400" />
                  Importar / Restaurar
                </button>

                <button
                  onClick={() => setShowResetModal(true)}
                  className="btn-secondary flex-1 flex items-center justify-center gap-2 py-2.5 text-xs font-medium text-rose-400 hover:text-rose-300 hover:bg-rose-950/30 hover:border-rose-800/60 transition-colors"
                >
                  <Trash2 className="w-4 h-4 text-rose-400" />
                  Zerar Banco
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
                      <span>Backups na Nuvem (Automático & Histórico)</span>
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Cópias automáticas diárias com retenção dos últimos 14 snapshots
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
                      <span>{isCreatingCloudBackup ? 'Salvando…' : 'Salvar na Nuvem'}</span>
                    </button>
                  )}
                </div>

                {canUseCloudBackup ? (
                  isLoadingCloudBackups ? (
                    <p className="text-xs text-slate-500">Carregando backups na nuvem…</p>
                  ) : cloudBackups.length === 0 ? (
                    <p className="text-xs text-slate-500">Nenhum snapshot em nuvem encontrado ainda.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {cloudBackups.map((b) => (
                        <div
                          key={b.key}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950/70 border border-slate-800/80 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="text-slate-200 font-mono text-[11px] truncate">
                              {new Date(b.uploaded).toLocaleString('pt-BR')}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {(b.size / 1024).toFixed(1)} KB
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleDownloadCloudBackup(b.key)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-300 hover:bg-slate-800/70 transition-colors"
                              title="Baixar snapshot"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteCloudBackup(b.key)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-950/30 transition-colors"
                              title="Excluir snapshot"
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
                    title="Backups Automáticos em Nuvem"
                    description="No plano Free seus backups são manuais (JSON). Assine o Plano Pro para snapshots automáticos diários na nuvem."
                  />
                )}
              </div>
            </div>
        </div>

        {/* Modal de confirmação para Zerar Banco com countdown de 10s */}
        <ResetDatabaseModal
          isOpen={showResetModal}
          onClose={() => setShowResetModal(false)}
          onSuccess={() => {
            setBackupStatus({
              type: 'success',
              message: 'Banco de dados zerado e redefinido com sucesso.',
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
            Fin é um aplicativo moderno de finanças pessoais focado em orçamento por envelope, gestão completa de cartões de crédito, contas bancárias e relatórios de evolução patrimonial.
          </p>
          <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-mono">
            <span>Versão da aplicação: <strong className="text-slate-400">v{APP_VERSION}</strong></span>
            <span>Atualização: <strong className="text-slate-400">{BUILD_DATE}</strong></span>
          </div>
        </div>
      </div>
    </div>
  )
}
