// src/components/organisms/MobileTabBar.tsx — Tab bar flutuante (Floating Dock) para navegação mobile
import type { ComponentType } from 'react'
import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

export interface TabBarItem {
  to: string
  search?: string
  label: string
  shortLabel?: string
  icon: ComponentType<{ className?: string }>
}

interface MobileTabBarProps {
  items: TabBarItem[]
}

export default function MobileTabBar({ items }: MobileTabBarProps) {
  const { t } = useTranslation()
  return (
    <div className="lg:hidden flex-shrink-0 bg-slate-950 px-3 pt-1.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] print:hidden">
      <nav
        aria-label={t('common.nav.mainAria')}
        className="mobile-tab-dock max-w-md mx-auto grid grid-flow-col auto-cols-fr gap-0.5 p-1 rounded-[26px] min-[360px]:gap-1 min-[360px]:p-1.5"
      >
        {items.map(({ to, search, label, shortLabel, icon: Icon }) => (
          <NavLink
            key={to}
            to={{ pathname: to, search }}
            aria-label={shortLabel ? label : undefined}
            className={({ isActive }) =>
              `mobile-tab-item flex min-w-0 flex-col items-center justify-center gap-1 py-2 px-0.5 rounded-[20px] transition-all duration-200 active:scale-95 select-none ${
                isActive ? 'active' : ''
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  className={`w-5 h-5 transition-transform duration-200 ${
                    isActive ? 'scale-105 stroke-[2.2]' : 'stroke-[1.75]'
                  }`}
                />
                <span
                  className={`max-w-full truncate text-[9.5px] leading-none tracking-tight min-[360px]:text-[10.5px] ${
                    isActive ? 'font-semibold' : 'font-medium'
                  }`}
                >
                  {shortLabel ?? label}
                </span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
