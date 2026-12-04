// src/components/pages/LoginPage.tsx — Página de Autenticação (Login / Cadastro / Recuperação)
import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Lock, Mail, Eye, EyeOff, LogIn, UserPlus, KeyRound, AlertCircle, CheckCircle2, ArrowLeft, Globe } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { parseAuthErrorMessage } from '@/services/api/auth'
import { useLocalePreferences } from '@/utils/localePreferences'
import Logo from '@/components/atoms/Logo'

type AuthMode = 'login' | 'register' | 'forgot'

// Controle de acesso: auto-cadastro público habilitado
const ALLOW_PUBLIC_REGISTRATION = true

export default function LoginPage() {
  const { t } = useTranslation()
  const { language, setLanguage } = useLocalePreferences()
  const { user, signIn, signUp, resendConfirmation, resetPassword, authError, clearAuthError } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  const [mode, setMode] = useState<AuthMode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [resendingConfirmation, setResendingConfirmation] = useState(false)
  const [pendingConfirmationEmail, setPendingConfirmationEmail] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  const displayedError = errorMsg || authError

  // Redireciona se já estiver autenticado
  if (user) {
    const from =
      mode === 'register'
        ? '/budget'
        : (location.state as { from?: { pathname?: string } })?.from?.pathname || '/budget'
    return <Navigate to={from} replace />
  }

  const switchMode = (nextMode: AuthMode) => {
    setErrorMsg(null)
    setSuccessMsg(null)
    setPendingConfirmationEmail(null)
    setPassword('')
    setConfirmPassword('')
    clearAuthError()
    if (nextMode === 'register' && location.state) {
      navigate(location.pathname, { replace: true, state: null })
    }
    setMode(nextMode)
  }

  const handleResendConfirmation = async () => {
    if (!pendingConfirmationEmail || resendingConfirmation) return
    setErrorMsg(null)
    try {
      setResendingConfirmation(true)
      await resendConfirmation(pendingConfirmationEmail)
      setSuccessMsg(t('auth.login.resendSuccess', { email: pendingConfirmationEmail }))
    } catch (err) {
      setErrorMsg(parseAuthErrorMessage(err))
    } finally {
      setResendingConfirmation(false)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setSuccessMsg(null)
    setPendingConfirmationEmail(null)
    clearAuthError()

    if (!email.trim()) {
      setErrorMsg(t('auth.login.emailRequired'))
      return
    }

    if (mode === 'forgot') {
      try {
        setLoading(true)
        await resetPassword(email)
        setSuccessMsg(t('auth.login.resetSuccess'))
      } catch (err) {
        setErrorMsg(parseAuthErrorMessage(err))
      } finally {
        setLoading(false)
      }
      return
    }

    if (!password) {
      setErrorMsg(t('auth.login.passwordRequired'))
      return
    }

    if (mode === 'register') {
      if (password.length < 8) {
        setErrorMsg(t('auth.login.passwordMinError'))
        return
      }
      if (password !== confirmPassword) {
        setErrorMsg(t('auth.login.passwordMismatch'))
        return
      }
    }

    try {
      setLoading(true)
      if (mode === 'login') {
        await signIn(email, password)
        const from = (location.state as { from?: { pathname?: string } })?.from?.pathname || '/budget'
        navigate(from, { replace: true })
      } else {
        const { needsEmailConfirmation } = await signUp(email, password)
        if (needsEmailConfirmation) {
          setPendingConfirmationEmail(email.trim())
          setPassword('')
          setConfirmPassword('')
          setSuccessMsg(t('auth.login.registerConfirmSuccess'))
        } else {
          navigate('/budget', { replace: true })
        }
      }
    } catch (err) {
      const rawMsg = (err as { message?: string })?.message || ''
      if (mode === 'login' && rawMsg.includes('Email not confirmed')) {
        setPendingConfirmationEmail(email.trim())
      }
      setErrorMsg(parseAuthErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="h-full overflow-y-auto bg-slate-950 fade-in pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="min-h-full flex flex-col justify-center items-center px-4 py-8 sm:px-6">
        <div className="w-full max-w-md space-y-6">

          {/* Seletor rápido de idioma */}
          <div className="flex justify-end">
            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-semibold">
              <Globe className="w-3.5 h-3.5 text-slate-400 ml-1.5 mr-0.5" />
              <button
                type="button"
                onClick={() => setLanguage('pt-BR')}
                className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                  language === 'pt-BR' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                PT-BR
              </button>
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                  language === 'en' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLanguage('es')}
                className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                  language === 'es' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                ES
              </button>
            </div>
          </div>

          {/* Header / Logo */}
          <div className="flex flex-col items-center text-center">
            <Logo size="lg" />
            <h1 className="mt-5 text-xl sm:text-2xl font-bold tracking-tight text-slate-100">
              {mode === 'login' && t('auth.login.titleLogin')}
              {mode === 'register' && t('auth.login.titleRegister')}
              {mode === 'forgot' && t('auth.login.titleForgot')}
            </h1>
            <p className="mt-1.5 text-xs text-slate-400">
              {mode === 'login' && t('auth.login.subtitleLogin')}
              {mode === 'register' && t('auth.login.subtitleRegister')}
              {mode === 'forgot' && t('auth.login.subtitleForgot')}
            </p>
          </div>

          {/* Card do Formulário */}
          <div className="auth-card rounded-2xl border border-slate-800 p-5 sm:p-6 shadow-sm">

            {/* Seletor de Modo (alinhado ao segmented control do Orçamento) */}
            {mode !== 'forgot' && ALLOW_PUBLIC_REGISTRATION && (
              <div className="w-full grid grid-cols-2 p-0.5 rounded-lg bg-slate-900 border border-slate-700/80 shadow-inner mb-5">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`w-full py-1.5 text-center text-xs font-bold rounded-md transition-all cursor-pointer ${
                    mode === 'login'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t('auth.login.tabLogin')}
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={`w-full py-1.5 text-center text-xs font-bold rounded-md transition-all cursor-pointer ${
                    mode === 'register'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t('auth.login.tabRegister')}
                </button>
              </div>
            )}

            {/* Mensagens de Alerta */}
            {displayedError && (
              <div className="mb-5 p-3.5 bg-rose-950/60 border border-rose-500/30 rounded-xl flex items-start gap-2.5 text-xs text-rose-200">
                <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
                <span>{displayedError}</span>
              </div>
            )}

            {successMsg && (
              <div className="mb-5 p-3.5 bg-emerald-950/60 border border-emerald-500/30 rounded-xl flex items-start gap-2.5 text-xs text-emerald-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            {pendingConfirmationEmail && (
              <div className="mb-5 text-center">
                <button
                  type="button"
                  disabled={resendingConfirmation}
                  onClick={handleResendConfirmation}
                  className="text-xs font-medium text-indigo-400 hover:text-indigo-300 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {resendingConfirmation ? t('auth.login.resendingConfirmation') : t('auth.login.resendConfirmation')}
                </button>
              </div>
            )}

            <form id="auth-form" name="auth-form" onSubmit={handleSubmit} className="space-y-4">

              {/* E-mail */}
              <div>
                <label htmlFor="email" className="label">
                  {t('auth.login.emailLabel')}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <Mail className="w-4 h-4" />
                  </div>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    inputMode="email"
                    required
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t('auth.login.emailPlaceholder')}
                    className="input-base pl-10"
                  />
                </div>
              </div>

              {/* Senha (não exibida no modo forgot) */}
              {mode !== 'forgot' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="password" className="label mb-0">
                      {t('auth.login.passwordLabel')}
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        className="text-[11px] font-medium text-indigo-400 hover:text-indigo-300 transition-colors cursor-pointer"
                      >
                        {t('auth.login.forgotLink')}
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      id="password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="input-base pl-10 pr-10"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? t('auth.login.hidePasswordAria') : t('auth.login.showPasswordAria')}
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-500 hover:text-slate-300 transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {mode === 'register' && (
                    <div className="flex items-center gap-2 mt-1.5 px-0.5">
                      <div className={`h-1 flex-1 rounded-full transition-colors ${password.length === 0 ? 'bg-slate-800' : password.length >= 8 ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                      <span className="text-[10px] text-slate-400">
                        {password.length >= 8 ? t('auth.login.passwordStrong') : t('auth.login.passwordMinHint')}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Confirmar Senha (apenas no modo register) */}
              {mode === 'register' && (
                <div>
                  <label htmlFor="confirmPassword" className="label">
                    {t('auth.login.confirmPasswordLabel')}
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      id="confirmPassword"
                      name="confirmPassword"
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="input-base pl-10 pr-10"
                    />
                    <button
                      type="button"
                      aria-label={showConfirmPassword ? t('auth.login.hideConfirmAria') : t('auth.login.showConfirmAria')}
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-500 hover:text-slate-300 transition-colors cursor-pointer"
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {/* Botão de Submit */}
              <button
                type="submit"
                disabled={loading}
                className="btn-primary w-full mt-2 gap-2 font-semibold disabled:opacity-50 cursor-pointer"
              >
                {loading ? (
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    {mode === 'login' && (
                      <>
                        <LogIn className="w-4 h-4" />
                        <span>{t('auth.login.submitLogin')}</span>
                      </>
                    )}
                    {mode === 'register' && (
                      <>
                        <UserPlus className="w-4 h-4" />
                        <span>{t('auth.login.submitRegister')}</span>
                      </>
                    )}
                    {mode === 'forgot' && (
                      <>
                        <KeyRound className="w-4 h-4" />
                        <span>{t('auth.login.submitForgot')}</span>
                      </>
                    )}
                  </>
                )}
              </button>
            </form>

            {/* Ações secundárias */}
            <div className="mt-5 pt-4 border-t border-slate-800/80 space-y-3 text-center">
              {mode === 'forgot' && (
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex items-center justify-center gap-1.5 text-xs font-medium text-indigo-400 hover:text-indigo-300 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{t('auth.login.backToLogin')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => navigate('/budget')}
                className="w-full py-2.5 px-3 rounded-xl border border-slate-800 bg-slate-950 hover:border-slate-700 text-xs font-medium text-slate-300 hover:text-slate-100 transition-colors active:scale-[0.99] cursor-pointer"
              >
                {t('auth.login.continueLocal')}
              </button>
            </div>
          </div>

        </div>
      </div>
    </div>
  )
}
