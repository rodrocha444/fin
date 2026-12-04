// src/App.tsx — Aplicação Principal com Code-Splitting e TanStack Query
import { lazy, Suspense } from 'react'
import { HashRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import Layout from '@/components/templates/Layout'
import { AuthProvider, useAuth } from '@/context/AuthContext'
import { FinancialDataProvider } from '@/context/FinancialDataContext'
import { ConfirmProvider } from '@/context/ConfirmContext'
import { useNativeAppLifecycle } from '@/hooks/useNativeAppLifecycle'

// Code-splitting das páginas para redução do bundle inicial
const LoginPage = lazy(() => import('@/components/pages/LoginPage'))
const BudgetPage = lazy(() => import('@/components/pages/BudgetPage'))
const SpendingPage = lazy(() => import('@/components/pages/SpendingPage'))
const CategoriesPage = lazy(() => import('@/components/pages/CategoriesPage'))
const AccountsPage = lazy(() => import('@/components/pages/AccountsPage'))
const AccountDetailPage = lazy(() => import('@/components/pages/AccountDetailPage'))
const DebtAccountPage = lazy(() => import('@/components/pages/DebtAccountPage'))
const ReportsPage = lazy(() => import('@/components/pages/ReportsPage'))
const SettingsPage = lazy(() => import('@/components/pages/SettingsPage'))

import PasswordRecoveryModal from '@/components/organisms/PasswordRecoveryModal'
import SyncConflictModal from '@/components/organisms/SyncConflictModal'

function PageFallback() {
  const { t } = useTranslation()
  return (
    <div className="flex-1 flex items-center justify-center min-h-[50vh]">
      <div className="flex flex-col items-center gap-3 text-slate-400">
        <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
        <span className="text-xs font-medium tracking-wide">{t('common.status.loading')}</span>
      </div>
    </div>
  )
}

function SpendingRedirect() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: '/spending', search }} replace />
}

function AppRouter() {
  const { isLoading } = useAuth()
  useNativeAppLifecycle()

  // Aguarda a inicialização da sessão (Better Auth) antes de montar o HashRouter
  if (isLoading) {
    return <PageFallback />
  }

  return (
    <HashRouter>
      <Suspense fallback={<PageFallback />}>
        <Routes>
          {/* Rota pública de Autenticação (opcional — usada para ativar sync cloud / plano Pro) */}
          <Route path="/login" element={<LoginPage />} />

          {/* Rotas principais (Local-First: funcionam 100% offline no modo Free sem login obrigatório) */}
          <Route path="/" element={<Layout />}>
            <Route index element={<Navigate to="/budget" replace />} />
            <Route path="budget" element={<BudgetPage />} />
            <Route path="budget/accrual" element={<SpendingRedirect />} />
            <Route path="budget/categories" element={<CategoriesPage />} />
            <Route path="spending" element={<SpendingPage />} />
            <Route path="accounts" element={<AccountsPage />} />
            <Route path="accounts/:id" element={<AccountDetailPage />} />
            <Route path="accounts/debt/:id" element={<DebtAccountPage />} />
            <Route path="transactions" element={<Navigate to="/accounts" replace />} />
            <Route path="debts" element={<Navigate to="/accounts" replace />} />
            <Route path="debts/:id" element={<DebtAccountPage />} />
            <Route path="scheduled" element={<Navigate to="/budget" replace />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>

          {/* Fallback de rotas desconhecidas */}
          <Route path="*" element={<Navigate to="/budget" replace />} />
        </Routes>
      </Suspense>
    </HashRouter>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <ConfirmProvider>
        <FinancialDataProvider>
          <PasswordRecoveryModal />
          <SyncConflictModal />
          <AppRouter />
        </FinancialDataProvider>
      </ConfirmProvider>
    </AuthProvider>
  )
}
