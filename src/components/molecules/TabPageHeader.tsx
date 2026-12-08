// src/components/molecules/TabPageHeader.tsx — Cabeçalho unificado para as 4 páginas da tab bar
import type { ReactNode } from 'react'

const TAB_HEADER_BUTTON_BASE_CLASS =
  'inline-flex h-10 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-200 transition-colors hover:bg-slate-700 hover:text-white active:scale-95 cursor-pointer'

export const TAB_HEADER_ICON_BUTTON_CLASS = `${TAB_HEADER_BUTTON_BASE_CLASS} w-10`

export const TAB_HEADER_ACTION_BUTTON_CLASS = `${TAB_HEADER_BUTTON_BASE_CLASS} gap-1.5 px-3 text-xs font-semibold`

interface TabPageHeaderProps {
  title?: ReactNode
  subtitle?: ReactNode
  leading?: ReactNode
  actions?: ReactNode
  className?: string
}

export default function TabPageHeader({
  title,
  subtitle,
  leading,
  actions,
  className = '',
}: TabPageHeaderProps) {
  return (
    <header
      className={`sticky top-0 z-20 flex h-14 flex-shrink-0 items-center justify-between gap-2.5 border-b border-slate-800 bg-slate-900 px-4 ${className}`}
    >
      <div className="flex min-w-0 flex-1 items-center">
        {leading ?? (
          <div className="flex min-w-0 flex-col justify-center">
            <h1 className="truncate text-base font-bold leading-tight text-slate-100">
              {title}
            </h1>
            {subtitle && (
              <div className="truncate text-xs leading-tight text-slate-400">
                {subtitle}
              </div>
            )}
          </div>
        )}
      </div>

      {actions && (
        <div className="flex flex-shrink-0 items-center gap-2">
          {actions}
        </div>
      )}
    </header>
  )
}
