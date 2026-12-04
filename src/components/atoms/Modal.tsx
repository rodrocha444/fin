// src/components/atoms/Modal.tsx — Componente base reutilizável de Modal e Bottom Sheet com Focus Trap
import React, { useEffect, useCallback, useRef, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'

export interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title?: React.ReactNode
  description?: string
  icon?: React.ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full'
  children: React.ReactNode
  footer?: React.ReactNode
  headerRight?: React.ReactNode
  hideCloseButton?: boolean
  closeOnOverlayClick?: boolean
  closeOnEsc?: boolean
  className?: string
  headerClassName?: string
  contentClassName?: string
  initialFocusRef?: React.RefObject<HTMLElement | null>
  zIndex?: string
}

const SIZE_CLASSES = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-md',
  lg: 'sm:max-w-lg',
  xl: 'sm:max-w-xl',
  '2xl': 'sm:max-w-2xl',
  full: 'sm:max-w-4xl',
}

let modalStack: string[] = []
const modalStackListeners = new Set<() => void>()

function subscribeModalStack(listener: () => void) {
  modalStackListeners.add(listener)
  return () => {
    modalStackListeners.delete(listener)
  }
}

function getModalStackSnapshot() {
  return modalStack
}

/** Indica se há ao menos um Modal aberto (usado pelo botão Voltar físico do Android). */
export function hasOpenModal(): boolean {
  return modalStack.length > 0
}

const FOCUSABLE_SELECTORS = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) return []
  const elements = Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTORS)
  )
  return elements.filter(el => {
    return (
      el.offsetParent !== null &&
      !el.hasAttribute('disabled') &&
      el.getAttribute('aria-hidden') !== 'true'
    )
  })
}

export default function Modal({
  isOpen,
  onClose,
  title,
  description,
  icon,
  size = 'md',
  children,
  footer,
  headerRight,
  hideCloseButton = false,
  closeOnOverlayClick = true,
  closeOnEsc = true,
  className = '',
  headerClassName = '',
  contentClassName = '',
  initialFocusRef,
  zIndex,
}: ModalProps) {
  const { t } = useTranslation()
  const dialogRef = useRef<HTMLDivElement>(null)
  const previousActiveElementRef = useRef<HTMLElement | null>(null)
  const modalIdRef = useRef<string>('')
  if (!modalIdRef.current) {
    modalIdRef.current = 'modal_' + Math.random().toString(36).substring(2, 9)
  }

  const stack = useSyncExternalStore(subscribeModalStack, getModalStackSnapshot, () => [])

  // Registra modal na pilha de modais ativos
  useEffect(() => {
    if (isOpen) {
      const id = modalIdRef.current
      if (!modalStack.includes(id)) {
        modalStack = [...modalStack, id]
        modalStackListeners.forEach(listener => listener())
      }
      return () => {
        modalStack = modalStack.filter(item => item !== id)
        modalStackListeners.forEach(listener => listener())
      }
    }
  }, [isOpen])

  // Captura o elemento ativo anterior e define o foco inicial no modal
  useEffect(() => {
    if (isOpen) {
      const activeEl = document.activeElement as HTMLElement | null
      previousActiveElementRef.current = activeEl?.matches(':focus-visible') ? activeEl : null

      const focusTimer = setTimeout(() => {
        if (!dialogRef.current) return

        if (initialFocusRef?.current) {
          initialFocusRef.current.focus()
          return
        }

        // Procura elemento com autofocus explícito
        const autofocusElement = dialogRef.current.querySelector<HTMLElement>(
          '[autofocus], [data-autofocus]'
        )
        if (autofocusElement) {
          autofocusElement.focus()
          return
        }

        // Mantém o foco no container do diálogo (evita destacar o botão X ou primeiro controle)
        dialogRef.current.focus({ preventScroll: true })
      }, 50)

      return () => clearTimeout(focusTimer)
    } else if (previousActiveElementRef.current) {
      previousActiveElementRef.current.focus?.({ preventScroll: true })
      previousActiveElementRef.current = null
    }
  }, [isOpen, initialFocusRef])

  // Gerenciamento de teclado: Escape e Focus Trap com Tab / Shift+Tab
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!isOpen || !dialogRef.current) return

      // Se há modais empilhados, apenas o do topo responde aos atalhos de teclado
      if (modalStack.length > 0 && modalStack[modalStack.length - 1] !== modalIdRef.current) {
        return
      }

      if (closeOnEsc && e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
        return
      }

      if (e.key === 'Tab') {
        const focusables = getFocusableElements(dialogRef.current)
        if (focusables.length === 0) {
          e.preventDefault()
          dialogRef.current.focus()
          return
        }

        const firstElement = focusables[0]
        const lastElement = focusables[focusables.length - 1]
        const activeElement = document.activeElement as HTMLElement | null

        // Se o foco de alguma forma escapou para fora do modal, redireciona para dentro
        if (!dialogRef.current.contains(activeElement)) {
          e.preventDefault()
          firstElement.focus()
          return
        }

        if (e.shiftKey) {
          // Shift + Tab: se estiver no primeiro elemento, move para o último
          if (activeElement === firstElement || activeElement === dialogRef.current) {
            e.preventDefault()
            lastElement.focus()
          }
        } else {
          // Tab: se estiver no último elemento, volta para o primeiro
          if (activeElement === lastElement) {
            e.preventDefault()
            firstElement.focus()
          }
        }
      }
    },
    [isOpen, closeOnEsc, onClose]
  )

  useEffect(() => {
    if (!isOpen) return

    document.addEventListener('keydown', handleKeyDown)
    // Trava o scroll do body para evitar rolagem de fundo
    const originalStyle = window.getComputedStyle(document.body).overflow
    document.body.style.overflow = 'hidden'

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      if (modalStack.length <= 1) {
        document.body.style.overflow = originalStyle
      }
    }
  }, [isOpen, handleKeyDown])

  if (!isOpen) return null

  const currentStackIndex = stack.indexOf(modalIdRef.current)
  const stackIndex = currentStackIndex >= 0 ? currentStackIndex : stack.length
  const computedNumericZIndex = 50 + stackIndex * 10

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{ zIndex: computedNumericZIndex }}
      className={`fixed inset-0 bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200 print:static print:p-0 print:m-0 print:bg-transparent print:z-auto print:block print:w-full print:h-auto ${zIndex || ''}`}
      onClick={e => {
        if (closeOnOverlayClick && e.target === e.currentTarget) {
          onClose()
        }
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={`modal-surface border-t sm:border border-slate-700/80 rounded-t-3xl sm:rounded-2xl w-full ${SIZE_CLASSES[size]} shadow-2xl sheet-up sm:fade-in max-h-[92dvh] flex flex-col overflow-hidden relative outline-none print:static print:max-h-none print:max-w-none print:w-full print:h-auto print:overflow-visible print:border-none print:shadow-none print:rounded-none print:bg-white print:p-0 print:m-0 print:block print:transform-none ${className}`}
      >
        {/* Handle tátil no mobile */}
        <div className="flex justify-center pt-3 pb-1 sm:hidden flex-shrink-0 cursor-grab print:hidden">
          <div className="w-12 h-1.5 bg-slate-700 rounded-full" />
        </div>

        {/* Cabeçalho do Modal (se houver título ou botão fechar) */}
        {(title || !hideCloseButton || headerRight) && (
          <div className={`flex items-center justify-between border-b border-slate-800/80 flex-shrink-0 print:hidden ${headerClassName || 'px-5 py-4'}`}>
            <div className="flex items-center gap-2.5 min-w-0 pr-2">
              {icon && <div className="flex-shrink-0">{icon}</div>}
              <div className="min-w-0">
                {typeof title === 'string' ? (
                  <h2 className="font-semibold text-slate-100 text-base sm:text-lg truncate">
                    {title}
                  </h2>
                ) : (
                  title
                )}
                {description && (
                  <p className="text-xs text-slate-400 mt-0.5 truncate">{description}</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              {headerRight}
              {!hideCloseButton && (
                <button
                  type="button"
                  onClick={onClose}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-200 hover:bg-slate-800 active:bg-slate-700 transition-colors"
                  aria-label={t('common.actions.close')}
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Conteúdo principal */}
        <div className={`flex-1 overflow-y-auto ${!footer && !contentClassName.includes('pb-') ? 'pb-[env(safe-area-inset-bottom)] sm:pb-0' : ''} print:overflow-visible print:h-auto print:p-0 print:m-0 print:block ${contentClassName}`}>
          {children}
        </div>

        {/* Rodapé opcional */}
        {footer && (
          <div className="px-5 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:py-3.5 border-t border-slate-800/80 bg-slate-950/40 flex-shrink-0 print:hidden">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}
