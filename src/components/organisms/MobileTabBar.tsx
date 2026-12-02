// src/components/organisms/MobileTabBar.tsx — Tab bar flutuante (Floating Dock) para navegação mobile
import type { ComponentType } from 'react'
import { NavLink } from 'react-router-dom'

export interface TabBarItem {
  to: string
  label: string
  icon: ComponentType<{ className?: string }>
}

interface MobileTabBarProps {
  items: TabBarItem[]
}

export default function MobileTabBar({ items }: MobileTabBarProps) {
  return (
    <div className="lg:hidden flex-shrink-0 bg-slate-950 px-3 pt-1.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] print:hidden">
      <nav
        aria-label="Navegação principal"
        className="mobile-tab-dock max-w-md mx-auto grid grid-cols-4 gap-1 p-1.5 rounded-[26px]"
      >
        {items.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `mobile-tab-item flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-[20px] transition-all duration-200 active:scale-95 select-none ${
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
                  className={`text-[10.5px] leading-none tracking-tight ${
                    isActive ? 'font-semibold' : 'font-medium'
                  }`}
                >
                  {label}
                </span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
