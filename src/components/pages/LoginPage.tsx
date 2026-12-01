// src/components/pages/LoginPage.tsx — Página de Autenticação (Login / Cadastro / Recuperação)
import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Lock, Mail, Eye, EyeOff, LogIn, UserPlus, KeyRound, AlertCircle, CheckCircle2, Sun, Moon } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { useTheme } from '@/context/ThemeContext'
import Logo from '@/components/atoms/Logo'

type AuthMode = 'login' | 'register' | 'forgot'

// Controle de acesso: auto-cadastro público habilitado
const ALLOW_PUBLIC_REGISTRATION = true

export default function LoginPage() {
  const { user, signIn, signUp, resendConfirmation, resetPassword, isConfigured, authError, clearAuthError } = useAuth()
  const { resolvedTheme, toggleTheme } = useTheme()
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
    const from = (location.state as { from?: { pathname?: string } })?.from?.pathname || '/budget'
    return <Navigate to={from} replace />
  }

  const switchMode = (nextMode: AuthMode) => {
    setErrorMsg(null)
    setSuccessMsg(null)
    setPendingConfirmationEmail(null)
    setPassword('')
    setConfirmPassword('')
    clearAuthError()
    setMode(nextMode)
  }

  const parseErrorMessage = (err: unknown): string => {
    console.error('Erro na autenticação:', err)
    if (!err || typeof err !== 'object') return 'Ocorreu um erro inesperado.'
    const msg = (err as { message?: string }).message || ''
    const lower = msg.toLowerCase()
    if (msg.includes('Invalid login credentials')) return 'E-mail ou senha incorretos.'
    if (msg.includes('Email not confirmed')) return 'E-mail ainda não confirmado. Verifique sua caixa de entrada ou reenvie o link abaixo.'
    if (msg.includes('User already registered')) return 'Este e-mail já está cadastrado.'
    if (msg.includes('Password should be at least')) return 'A senha deve ter pelo menos 8 caracteres.'
    if (msg.includes('Signups not allowed') || msg.includes('Signup is disabled')) return 'O cadastro de novas contas está desabilitado no servidor.'
    if (msg.includes('Unable to validate email address')) return 'Informe um endereço de e-mail válido.'
    if (lower.includes('rate limit')) return 'Muitas tentativas. Aguarde alguns instantes.'
    if (
      lower.includes('load failed') ||
      lower.includes('failed to fetch') ||
      lower.includes('networkerror') ||
      lower.includes('network request failed')
    ) {
      return 'Falha de conexão com o Supabase (Load failed). Verifique a rede/VPN do dispositivo ou o envio de e-mail (SMTP) no painel do Supabase.'
    }
    return msg || 'Falha ao autenticar. Tente novamente.'
  }

  const handleResendConfirmation = async () => {
    if (!pendingConfirmationEmail || resendingConfirmation) return
    setErrorMsg(null)
    try {
      setResendingConfirmation(true)
      await resendConfirmation(pendingConfirmationEmail)
      setSuccessMsg(`Novo link de confirmação enviado para ${pendingConfirmationEmail}. Verifique sua caixa de entrada.`)
    } catch (err) {
      setErrorMsg(parseErrorMessage(err))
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
      setErrorMsg('Informe seu e-mail.')
      return
    }

    if (mode === 'forgot') {
      try {
        setLoading(true)
        await resetPassword(email)
        setSuccessMsg('E-mail de recuperação enviado com sucesso! Verifique sua caixa de entrada.')
      } catch (err) {
        setErrorMsg(parseErrorMessage(err))
      } finally {
        setLoading(false)
      }
      return
    }

    if (!password) {
      setErrorMsg('Informe sua senha.')
      return
    }

    if (mode === 'register') {
      if (password.length < 8) {
        setErrorMsg('A senha deve ter pelo menos 8 caracteres.')
        return
      }
      if (password !== confirmPassword) {
        setErrorMsg('As senhas digitadas não coincidem.')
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
          setSuccessMsg(
            'Conta criada! Enviamos um link de confirmação para o seu e-mail. Confirme seu cadastro para entrar.'
          )
        } else {
          const from = (location.state as { from?: { pathname?: string } })?.from?.pathname || '/budget'
          navigate(from, { replace: true })
        }
      }
    } catch (err) {
      const rawMsg = (err as { message?: string })?.message || ''
      if (mode === 'login' && rawMsg.includes('Email not confirmed')) {
        setPendingConfirmationEmail(email.trim())
      }
      setErrorMsg(parseErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-center items-center px-4 py-12 sm:px-6 lg:px-8 relative">
      <button
        type="button"
        onClick={toggleTheme}
        title={resolvedTheme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
        className="absolute top-4 right-4 flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-medium text-slate-300 hover:text-slate-100 hover:border-slate-700 transition-colors cursor-pointer"
      >
        {resolvedTheme === 'dark' ? (
          <>
            <Sun className="w-3.5 h-3.5 text-amber-400" />
            <span>Tema Claro</span>
          </>
        ) : (
          <>
            <Moon className="w-3.5 h-3.5 text-indigo-400" />
            <span>Tema Escuro</span>
          </>
        )}
      </button>

      <div className="w-full max-w-md space-y-8">
        
        {/* Header / Logo */}
        <div className="flex flex-col items-center text-center">
          <Logo size="lg" />
          <h2 className="mt-6 text-2xl font-bold tracking-tight text-slate-100">
            {mode === 'login' && 'Entrar na sua conta'}
            {mode === 'register' && 'Criar uma nova conta'}
            {mode === 'forgot' && 'Recuperar acesso'}
          </h2>
          <p className="mt-2 text-xs text-slate-400">
            {mode === 'login' && 'Gerencie seus orçamentos e finanças com segurança'}
            {mode === 'register' && 'Comece seu planejamento financeiro de base zero'}
            {mode === 'forgot' && 'Enviaremos um link para você redefinir sua senha'}
          </p>
        </div>

        {!isConfigured && (
          <div className="bg-slate-900 border border-amber-800/60 rounded-2xl p-5 shadow-xl shadow-black/40 space-y-2">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
              <div>
                <span className="text-xs font-semibold text-amber-200 block">Supabase não configurado</span>
                <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                  As variáveis de ambiente <code className="text-amber-300 font-mono text-[10px]">VITE_SUPABASE_URL</code> e <code className="text-amber-300 font-mono text-[10px]">VITE_SUPABASE_ANON_KEY</code> não foram detectadas no build. Configure-as no arquivo <code className="text-slate-300 font-mono text-[10px]">.env</code> ou nos Secrets do GitHub Actions para autenticar.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Card do Formulário */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-xl shadow-black/40">
          
          {/* Mensagens de Alerta */}
          {displayedError && (
            <div className="mb-6 p-3.5 bg-red-950/50 border border-red-800/80 rounded-xl flex items-start gap-2.5 text-xs text-red-200">
              <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
              <span>{displayedError}</span>
            </div>
          )}

          {successMsg && (
            <div className="mb-6 p-3.5 bg-emerald-950/50 border border-emerald-800/80 rounded-xl flex items-start gap-2.5 text-xs text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {pendingConfirmationEmail && (
            <div className="mb-6 text-center">
              <button
                type="button"
                disabled={resendingConfirmation}
                onClick={handleResendConfirmation}
                className="text-xs font-medium text-indigo-400 hover:text-indigo-300 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {resendingConfirmation ? 'Reenviando confirmação...' : 'Reenviar e-mail de confirmação'}
              </button>
            </div>
          )}

          <form id="auth-form" name="auth-form" onSubmit={handleSubmit} className="space-y-4">
            
            {/* E-mail */}
            <div>
              <label htmlFor="email" className="block text-xs font-medium text-slate-300 mb-1.5">
                E-mail
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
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
                  placeholder="seu@email.com"
                  className="w-full bg-slate-950 border border-slate-700/80 rounded-xl pl-9 pr-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all"
                />
              </div>
            </div>

            {/* Senha (não exibida no modo forgot) */}
            {mode !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="password" className="block text-xs font-medium text-slate-300">
                    Senha
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-[11px] text-indigo-400 hover:text-indigo-300 transition-colors"
                    >
                      Esqueceu a senha?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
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
                    className="w-full bg-slate-950 border border-slate-700/80 rounded-xl pl-9 pr-10 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Ocultar senha' : 'Exibir senha'}
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-500 hover:text-slate-300 transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {mode === 'register' && (
                  <div className="flex items-center gap-2 mt-1.5 px-0.5">
                    <div className={`h-1 flex-1 rounded-full transition-colors ${password.length === 0 ? 'bg-slate-800' : password.length >= 8 ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                    <span className="text-[10px] text-slate-400">
                      {password.length >= 8 ? 'Tamanho seguro (8+ caracteres)' : 'Mínimo de 8 caracteres'}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Confirmar Senha (apenas no modo register) */}
            {mode === 'register' && (
              <div>
                <label htmlFor="confirmPassword" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Confirmar Senha
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500">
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
                    className="w-full bg-slate-950 border border-slate-700/80 rounded-xl pl-9 pr-10 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all"
                  />
                  <button
                    type="button"
                    aria-label={showConfirmPassword ? 'Ocultar confirmação de senha' : 'Exibir confirmação de senha'}
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-500 hover:text-slate-300 transition-colors"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {/* Botão de Submit */}
            <button
              type="submit"
              disabled={loading || !isConfigured}
              className="w-full mt-2 flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 disabled:opacity-50 text-white font-medium py-2.5 px-4 rounded-xl text-sm transition-all shadow-lg shadow-indigo-600/20 cursor-pointer"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  {mode === 'login' && (
                    <>
                      <LogIn className="w-4 h-4" />
                      <span>Entrar</span>
                    </>
                  )}
                  {mode === 'register' && (
                    <>
                      <UserPlus className="w-4 h-4" />
                      <span>Criar Conta</span>
                    </>
                  )}
                  {mode === 'forgot' && (
                    <>
                      <KeyRound className="w-4 h-4" />
                      <span>Enviar Link de Recuperação</span>
                    </>
                  )}
                </>
              )}
            </button>
          </form>

          {/* Alternar modos */}
          <div className="mt-6 pt-5 border-t border-slate-800/80 text-center">
            {mode === 'login' && ALLOW_PUBLIC_REGISTRATION && (
              <p className="text-xs text-slate-400">
                Não tem uma conta?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="font-medium text-indigo-400 hover:text-indigo-300 transition-colors"
                >
                  Cadastre-se gratuitamente
                </button>
              </p>
            )}

            {mode === 'register' && (
              <p className="text-xs text-slate-400">
                Já possui uma conta?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="font-medium text-indigo-400 hover:text-indigo-300 transition-colors"
                >
                  Fazer login
                </button>
              </p>
            )}

            {mode === 'forgot' && (
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="text-xs font-medium text-indigo-400 hover:text-indigo-300 transition-colors"
              >
                Voltar para o login
              </button>
            )}
          </div>
        </div>

      </div>
    </div>
  )
}
