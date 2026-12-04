// src/components/templates/Layout.tsx — Template principal de Layout da aplicação
import { useState, useMemo } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  LayoutGrid,
  Receipt,
  Wallet,
  BarChart3,
  Settings,
  LogOut,
  User,
  Plus,
} from 'lucide-react'
import Logo from '@/components/atoms/Logo'
import SyncStatusBadge from '@/components/atoms/SyncStatusBadge'
import { useAuth } from '@/context/AuthContext'
import { useFinancialData } from '@/context/FinancialDataContext'
import { useConfirm } from '@/context/ConfirmContext'
import TransactionForm from '@/components/organisms/TransactionForm'
import PwaInstallPrompt from '@/components/organisms/PwaInstallPrompt'
import MobileTabBar from '@/components/organisms/MobileTabBar'
import { APP_VERSION } from '@/version'

const TAB_BAR_ROUTES = new Set(['/budget', '/spending', '/accounts', '/reports', '/settings'])

export default function Layout() {
  const { t } = useTranslation()
  const { user, signOut } = useAuth()
  const { isInitialSyncing } = useFinancialData()
  const confirm = useConfirm()
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const normalizedPath = pathname.replace(/\/+$/, '') || '/'
  const monthSearch = normalizedPath === '/budget' || normalizedPath === '/spending' ? search : ''
  const showTabBar = TAB_BAR_ROUTES.has(normalizedPath)

  const navItems = useMemo(
    () => [
      { to: '/budget', search: monthSearch, label: t('common.nav.budget'), icon: LayoutGrid },
      {
        to: '/spending',
        search: monthSearch,
        label: t('budget.spending.title'),
        shortLabel: t('common.nav.spending'),
        icon: Receipt,
      },
      { to: '/accounts', label: t('common.nav.accounts'), icon: Wallet },
      { to: '/reports', label: t('common.nav.reports'), icon: BarChart3 },
      { to: '/settings', label: t('common.nav.settings'), icon: Settings },
    ],
    [t, monthSearch]
  )

  const [showQuickAddModal, setShowQuickAddModal] = useState(false)

  const handleLogout = async () => {
    const confirmed = await confirm({
      title: t('auth.signOut.title'),
      message: t('auth.signOut.message'),
      confirmText: t('auth.signOut.confirm'),
      cancelText: t('common.actions.cancel'),
      variant: 'danger',
    })

    if (confirmed) {
      await signOut({ clearLocalData: true })
      navigate('/login', { replace: true })
    }
  }

  return (
    <div className="flex h-full pt-[env(safe-area-inset-top)] print:block print:h-auto">

      {/* ── Sidebar (apenas desktop, lg+) ─────────────────── */}
      <aside className="hidden lg:flex w-56 flex-shrink-0 flex-col bg-slate-900 border-r border-slate-800 print:hidden">
        {/* Logo */}
        <div className="px-4 py-4 border-b border-slate-800/80">
          <Logo size="sm" />
        </div>

        {/* Botão de Ação Rápida no Desktop */}
        <div className="px-3 pt-3 pb-1">
          <button
            type="button"
            disabled={isInitialSyncing}
            onClick={() => setShowQuickAddModal(true)}
            className="btn-primary w-full py-2 px-3 text-xs font-semibold flex items-center justify-center gap-1.5 shadow-lg shadow-indigo-950/40 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Plus className="w-4 h-4" />
            <span>{t('common.nav.newTransaction')}</span>
          </button>
        </div>

        {/* Nav desktop */}
        <nav className="flex-1 px-2 py-2 space-y-0.5 overflow-y-auto">
          {navItems.map(({ to, search, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={{ pathname: to, search }}
              className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
            >
              <Icon className="w-4 h-4 flex-shrink-0" />
              {label}
            </NavLink>
          ))}
        </nav>

        {/* Rodapé da Sidebar: Usuário, Status e Versão */}
        <div className="p-3 border-t border-slate-800 space-y-3">
          {user && (
            <div className="flex items-center justify-between gap-2 px-2 py-1.5 bg-slate-950/60 rounded-xl border border-slate-800/60">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-6 h-6 rounded-full bg-indigo-950 border border-indigo-700/60 flex items-center justify-center flex-shrink-0 text-indigo-400">
                  <User className="w-3.5 h-3.5" />
                </div>
                <span className="text-[11px] text-slate-300 truncate font-medium" title={user.email ?? ''}>
                  {user.email}
                </span>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title={t('common.nav.signOutTitle')}
                className="text-slate-500 hover:text-red-400 p-1 rounded-lg hover:bg-red-950/30 transition-colors flex-shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <SyncStatusBadge className="w-full justify-between" />
          <div className="flex items-center justify-between px-1 text-[11px] text-slate-500">
            <span>Fin v{APP_VERSION}</span>
          </div>
        </div>
      </aside>

      {/* ── Conteúdo ─────────────────────────────────────── */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden print:overflow-visible print:h-auto print:block relative">

        {/* Área de conteúdo */}
        <main className="flex-1 overflow-y-auto bg-slate-950 print:p-0 print:m-0 print:overflow-visible print:h-auto print:bg-white print:block">
          <div className="h-full print:h-auto print:p-0 print:m-0">
            {isInitialSyncing ? (
              <div
                className="flex flex-col items-center justify-center h-full min-h-[60vh] px-4 text-center"
                aria-busy="true"
                aria-label={t('common.nav.initialSyncAria')}
              >
                <div className="w-9 h-9 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mb-4" />
                <p className="text-sm font-medium text-slate-200">
                  {t('common.nav.initialSyncTitle')}
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  {t('common.nav.initialSyncSubtitle')}
                </p>
              </div>
            ) : (
              <Outlet />
            )}
          </div>
        </main>

        {/* ── Bottom Nav mobile ─────────────────── */}
        {showTabBar && <MobileTabBar items={navItems} />}
      </div>

      {/* Modal de Transação Rápida Global */}
      {showQuickAddModal && (
        <TransactionForm
          onClose={() => setShowQuickAddModal(false)}
        />
      )}

      {/* Banner de Instalação PWA */}
      <PwaInstallPrompt />
    </div>
  )
}
