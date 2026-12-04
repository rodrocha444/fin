// src/components/organisms/ProtectedRoute.tsx — Proteção de rotas autenticadas
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/context/AuthContext'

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

export default function ProtectedRoute() {
  const { user, isLoading, isConfigured, didSignOut } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return <PageFallback />
  }

  // Se não houver configuração do backend ou usuário autenticado, direciona para o login
  if (!isConfigured || !user) {
    return <Navigate to="/login" state={didSignOut ? undefined : { from: location }} replace />
  }

  return <Outlet />
}
