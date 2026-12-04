// src/components/atoms/Logo.tsx — Identidade visual (Logo & Ícone) do Fin
import { useTranslation } from 'react-i18next'

interface LogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl'
  variant?: 'full' | 'icon'
  className?: string
}

export default function Logo({ size = 'md', variant = 'full', className = '' }: LogoProps) {
  const { t } = useTranslation()
  const iconSizes = {
    sm: 'w-7 h-7',
    md: 'w-9 h-9',
    lg: 'w-11 h-11',
    xl: 'w-16 h-16',
  }

  const textSizes = {
    sm: 'text-base',
    md: 'text-lg',
    lg: 'text-2xl',
    xl: 'text-3xl',
  }

  return (
    <div className={`flex items-center gap-2.5 select-none ${className}`}>
      {/* Símbolo / Ícone (alinhado ao ícone do app PWA) */}
      <div
        className={`${iconSizes[size]} rounded-xl overflow-hidden border border-slate-800 flex-shrink-0 bg-black`}
      >
        <img
          src="/pwa-192x192.png"
          alt="Fin"
          className="w-full h-full object-cover block"
          draggable={false}
        />
      </div>

      {/* Tipografia da Marca */}
      {variant === 'full' && (
        <div className="flex flex-col">
          <div className="flex items-center tracking-tight font-extrabold leading-none">
            <span className={`text-slate-100 ${textSizes[size]}`}>Fin</span>
          </div>
          {size !== 'sm' && (
            <span className="text-[10px] text-slate-500 font-semibold tracking-wider uppercase mt-0.5">
              {t('common.brand.tagline')}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
