// src/components/templates/Layout.tsx — Template principal de Layout da aplicação
import { useState, useEffect } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutGrid,
  Wallet,
  BarChart3,
  Settings,
  LogOut,
  User,
  Plus,
  Sun,
  Moon,
} from 'lucide-react'
import Logo from '@/components/atoms/Logo'
import SyncStatusBadge from '@/components/atoms/SyncStatusBadge'
import { useAuth } from '@/context/AuthContext'
import { useTheme } from '@/context/ThemeContext'
import { useFinancialData } from '@/context/FinancialDataContext'
import { useConfirm } from '@/context/ConfirmContext'
import TransactionForm from '@/components/organisms/TransactionForm'
import PwaInstallPrompt from '@/components/organisms/PwaInstallPrompt'
import OnboardingWizardModal from '@/components/organisms/OnboardingWizardModal'
import { APP_VERSION } from '@/version'

const NAV = [
  { to: '/budget', label: 'Orçamento', icon: LayoutGrid },
  { to: '/accounts', label: 'Contas', icon: Wallet },
  { to: '/reports', label: 'Relatórios', icon: BarChart3 },
  { to: '/settings', label: 'Config.', icon: Settings },
]

const TAB_BAR_ROUTES = new Set(NAV.map(item => item.to))

export default function Layout() {
  const { user, signOut } = useAuth()
  const { resolvedTheme, toggleTheme } = useTheme()
  const { accounts, isLoading } = useFinancialData()
  const confirm = useConfirm()
  const navigate = useNavigate()
  const { pathname } = useLocation()

  const normalizedPath = pathname.replace(/\/+$/, '') || '/'
  const showTabBar = TAB_BAR_ROUTES.has(normalizedPath)

  const [showQuickAddModal, setShowQuickAddModal] = useState(false)
  const [showOnboarding, setShowOnboarding] = useState(false)

  // Verifica se é primeiro acesso de novo usuário (sem contas cadastradas)
  useEffect(() => {
    if (isLoading || !user) return
    const completed =
      localStorage.getItem(`fin_onboarding_completed_${user.id}`) ||
      localStorage.getItem(`finplan_onboarding_completed_${user.id}`) ||
      localStorage.getItem('fin_onboarding_completed') ||
      localStorage.getItem('finplan_onboarding_completed')

    if (!completed && accounts && accounts.length === 0) {
      const timer = setTimeout(() => {
        setShowOnboarding(true)
      }, 500)
      return () => clearTimeout(timer)
    }
  }, [isLoading, user, accounts])

  const handleLogout = async () => {
    const confirmed = await confirm({
      title: 'Sair da Conta',
      message: 'Deseja realmente encerrar sua sessão no Fin?',
      confirmText: 'Sair',
      cancelText: 'Cancelar',
      variant: 'danger',
    })

    if (confirmed) {
      await signOut()
      navigate('/login', { replace: true })
    }
  }

  return (
    <div className="flex h-full print:block print:h-auto">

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
            onClick={() => setShowQuickAddModal(true)}
            className="btn-primary w-full py-2 px-3 text-xs font-semibold flex items-center justify-center gap-1.5 shadow-lg shadow-indigo-950/40"
          >
            <Plus className="w-4 h-4" />
            <span>Nova Transação</span>
          </button>
        </div>

        {/* Nav desktop */}
        <nav className="flex-1 px-2 py-2 space-y-0.5 overflow-y-auto">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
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
                title="Encerrar sessão"
                className="text-slate-500 hover:text-red-400 p-1 rounded-lg hover:bg-red-950/30 transition-colors flex-shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <SyncStatusBadge className="w-full justify-between" />
          <div className="flex items-center justify-between px-1 text-[11px] text-slate-500">
            <span>Fin v{APP_VERSION}</span>
            <button
              type="button"
              onClick={toggleTheme}
              title={resolvedTheme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
              className="flex items-center gap-1 px-2 py-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 transition-colors cursor-pointer"
            >
              {resolvedTheme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span>Claro</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Escuro</span>
                </>
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* ── Conteúdo ─────────────────────────────────────── */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden print:overflow-visible print:h-auto print:block relative">

        {/* Área de conteúdo */}
        <main className="flex-1 overflow-y-auto bg-slate-950 print:p-0 print:m-0 print:overflow-visible print:h-auto print:bg-white print:block">
          <div className="h-full print:h-auto print:p-0 print:m-0">
            <Outlet />
          </div>
        </main>

        {/* ── Bottom Nav mobile (apenas nas 4 páginas principais) ─────────────────── */}
        {showTabBar && (
          <nav className="lg:hidden flex items-center bg-slate-900 border-t border-slate-800 flex-shrink-0 pb-5 print:hidden">
            {NAV.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `flex-1 flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium transition-colors ${isActive
                    ? 'text-indigo-400'
                    : 'text-slate-500 hover:text-slate-300'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon className={`w-5 h-5 ${isActive ? 'text-indigo-400' : ''}`} />
                    <span>{label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        )}
      </div>

      {/* Modal de Transação Rápida Global */}
      {showQuickAddModal && (
        <TransactionForm
          onClose={() => setShowQuickAddModal(false)}
        />
      )}

      {/* Banner de Instalação PWA */}
      <PwaInstallPrompt />

      {/* Onboarding Guiado para Novos Usuários */}
      <OnboardingWizardModal
        isOpen={showOnboarding}
        onClose={() => setShowOnboarding(false)}
      />
    </div>
  )
}
