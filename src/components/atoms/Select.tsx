// src/components/atoms/Select.tsx — Componente Select personalizado unificado (sem <select> nativo)
import React, { useState, useRef, useEffect, useMemo, useCallback, useId } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { ChevronDown, Check, Search, X } from 'lucide-react'

export interface SelectOption {
  value: string
  label: string
  /** Grupo opcional ao usar a prop plana `options` */
  group?: string
  /** Texto mais curto exibido no botão gatilho quando selecionado */
  triggerLabel?: string
  /** Descrição opcional exibida abaixo do label no menu */
  description?: string
  disabled?: boolean
}

export interface SelectGroup {
  label: string
  options: SelectOption[]
}

export interface SelectProps {
  id?: string
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  /** Lista simples de opções */
  options?: SelectOption[]
  /** Opções agrupadas (compatível com options e emptyOptionLabel) */
  groups?: SelectGroup[]
  /** Texto exibido quando nenhuma opção está selecionada */
  placeholder?: string
  /** Quando definido, adiciona uma opção selecionável com valor "" no topo (ex: "Sem categoria") */
  emptyOptionLabel?: string
  disabled?: boolean
  required?: boolean
  /** Densidade visual */
  size?: 'xs' | 'sm' | 'md'
  /** Estilo visual do gatilho */
  variant?: 'default' | 'subtle' | 'ghost'
  /** Ícone opcional à esquerda no gatilho */
  icon?: React.ReactNode
  /** Habilita busca no menu ('auto' ativa com >= 8 opções) */
  searchable?: boolean | 'auto'
  searchPlaceholder?: string
  emptySearchMessage?: string
  /** Largura mínima do menu dropdown em px */
  dropdownMinWidth?: number
  /** Alinhamento horizontal do menu relativo ao gatilho */
  align?: 'left' | 'right'
  className?: string
  triggerClassName?: string
  'aria-label'?: string
  'data-autofocus'?: boolean
}

interface FlatItem {
  option: SelectOption
  groupLabel?: string
}

interface DropdownPosition {
  top?: number
  bottom?: number
  left: number
  width: number
  maxHeight: number
  openUpward: boolean
}

function normalizeSearch(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'px-2 py-1 text-[13px] min-h-[30px] rounded-xl gap-1',
  sm: 'px-2.5 py-1.5 text-[15px] min-h-[38px] rounded-xl gap-1.5',
  md: 'px-3.5 py-2.5 text-base min-h-[44px] rounded-xl gap-2',
}

const VARIANT_CLASSES: Record<'default' | 'subtle' | 'ghost', string> = {
  default:
    'bg-slate-900/80 border border-slate-700 text-slate-100 hover:border-slate-600 focus-visible:ring-2 focus-visible:ring-indigo-500/50 focus-visible:border-indigo-500',
  subtle:
    'bg-slate-950/80 border border-slate-800 text-slate-200 hover:border-slate-700 focus-visible:ring-2 focus-visible:ring-indigo-500/50 focus-visible:border-indigo-500',
  ghost:
    'bg-transparent border border-transparent text-slate-200 hover:text-slate-100 focus-visible:ring-2 focus-visible:ring-indigo-500/40',
}

export default function Select({
  id,
  value,
  onChange,
  onBlur,
  options,
  groups,
  placeholder,
  emptyOptionLabel,
  disabled = false,
  required = false,
  size = 'md',
  variant = 'default',
  icon,
  searchable = 'auto',
  searchPlaceholder,
  emptySearchMessage,
  dropdownMinWidth,
  align = 'left',
  className = '',
  triggerClassName = '',
  'aria-label': ariaLabel,
  'data-autofocus': dataAutofocus,
}: SelectProps) {
  const { t } = useTranslation()
  const resolvedPlaceholder = placeholder ?? t('common.actions.select')
  const resolvedSearchPlaceholder = searchPlaceholder ?? t('common.actions.search')
  const resolvedEmptySearchMessage = emptySearchMessage ?? t('common.actions.noOptionsFound')
  const [isOpen, setIsOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [highlightedIndex, setHighlightedIndex] = useState(-1)
  const [position, setPosition] = useState<DropdownPosition | null>(null)

  const triggerRef = useRef<HTMLButtonElement>(null)
  const backdropRef = useRef<HTMLDivElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const optionRefs = useRef<Map<number, HTMLButtonElement>>(new Map())

  const generatedId = useId()
  const listboxId = `${id || generatedId}-listbox`

  // Constrói lista completa de itens (para lookup e navegação por teclado)
  const allItems = useMemo<FlatItem[]>(() => {
    const items: FlatItem[] = []
    if (emptyOptionLabel !== undefined) {
      items.push({ option: { value: '', label: emptyOptionLabel } })
    }
    if (options) {
      const groupedMap = new Map<string, SelectOption[]>()
      const ungrouped: SelectOption[] = []
      for (const opt of options) {
        if (opt.group) {
          const list = groupedMap.get(opt.group)
          if (list) list.push(opt)
          else groupedMap.set(opt.group, [opt])
        } else {
          ungrouped.push(opt)
        }
      }
      for (const opt of ungrouped) {
        items.push({ option: opt })
      }
      for (const [groupLabel, groupOpts] of groupedMap.entries()) {
        for (const opt of groupOpts) {
          items.push({ option: opt, groupLabel })
        }
      }
    }
    if (groups) {
      for (const grp of groups) {
        for (const opt of grp.options) {
          items.push({ option: opt, groupLabel: grp.label })
        }
      }
    }
    return items
  }, [emptyOptionLabel, options, groups])

  const showSearch = useMemo(() => {
    if (searchable === true) return true
    if (searchable === false) return false
    return allItems.length >= 8
  }, [searchable, allItems.length])

  // Itens filtrados pela busca
  const filteredItems = useMemo<FlatItem[]>(() => {
    const q = normalizeSearch(searchQuery)
    if (!q) return allItems
    return allItems.filter(item => {
      if (normalizeSearch(item.option.label).includes(q)) return true
      if (item.option.description && normalizeSearch(item.option.description).includes(q)) return true
      if (item.groupLabel && normalizeSearch(item.groupLabel).includes(q)) return true
      return false
    })
  }, [allItems, searchQuery])

  // Agrupa os itens filtrados para renderização mantendo a ordem original
  const renderedSections = useMemo(() => {
    const sections: Array<{ groupLabel?: string; items: Array<{ item: FlatItem; flatIdx: number }> }> = []
    filteredItems.forEach((item, flatIdx) => {
      const last = sections[sections.length - 1]
      if (last && last.groupLabel === item.groupLabel) {
        last.items.push({ item, flatIdx })
      } else {
        sections.push({ groupLabel: item.groupLabel, items: [{ item, flatIdx }] })
      }
    })
    return sections
  }, [filteredItems])

  const selectedOption = useMemo(() => {
    return allItems.find(item => item.option.value === value)?.option
  }, [allItems, value])

  const closeMenu = useCallback(
    (returnFocus = false) => {
      setIsOpen(false)
      setSearchQuery('')
      setHighlightedIndex(-1)
      if (returnFocus) {
        triggerRef.current?.focus()
      }
      onBlur?.()
    },
    [onBlur]
  )

  const selectOption = useCallback(
    (opt: SelectOption) => {
      if (opt.disabled) return
      onChange(opt.value)
      closeMenu(true)
    },
    [onChange, closeMenu]
  )

  // Calcula posição do dropdown via portal para nunca ser cortado por overflow
  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger) return

    const rect = trigger.getBoundingClientRect()
    const viewportW = window.innerWidth
    const viewportH = window.innerHeight
    const margin = 8
    const gap = 4

    const desiredWidth = Math.max(rect.width, dropdownMinWidth ?? 0)
    const width = Math.min(desiredWidth, viewportW - margin * 2)

    let left = align === 'right' ? rect.right - width : rect.left
    if (left + width > viewportW - margin) {
      left = viewportW - margin - width
    }
    if (left < margin) {
      left = margin
    }

    const spaceBelow = viewportH - rect.bottom - margin - gap
    const spaceAbove = rect.top - margin - gap
    const estimatedNeeded = Math.min(320, allItems.length * 38 + (showSearch ? 52 : 16))
    const openUpward = spaceBelow < Math.min(estimatedNeeded, 200) && spaceAbove > spaceBelow

    const availableSpace = openUpward ? spaceAbove : spaceBelow
    const maxHeight = Math.max(120, Math.min(320, availableSpace))

    const top = openUpward ? undefined : rect.bottom + gap
    const bottom = openUpward ? viewportH - rect.top + gap : undefined

    setPosition({ top, bottom, left, width, maxHeight, openUpward })
  }, [align, dropdownMinWidth, allItems.length, showSearch])

  const openMenu = useCallback(() => {
    if (disabled) return
    updatePosition()
    setIsOpen(true)
    setSearchQuery('')
    const currentIdx = allItems.findIndex(i => i.option.value === value && !i.option.disabled)
    setHighlightedIndex(currentIdx >= 0 ? currentIdx : allItems.findIndex(i => !i.option.disabled))
  }, [disabled, updatePosition, allItems, value])

  const toggleMenu = useCallback(() => {
    if (isOpen) {
      closeMenu(false)
    } else {
      openMenu()
    }
  }, [isOpen, closeMenu, openMenu])

  // Atualiza posição ao redimensionar ou rolar
  useEffect(() => {
    if (!isOpen) return
    updatePosition()

    const handleScrollOrResize = (e: Event) => {
      // Ignora scroll interno da própria lista do dropdown
      if (dropdownRef.current && e.target instanceof Node && dropdownRef.current.contains(e.target)) {
        return
      }
      updatePosition()
    }

    window.addEventListener('resize', handleScrollOrResize)
    window.addEventListener('scroll', handleScrollOrResize, true)
    return () => {
      window.removeEventListener('resize', handleScrollOrResize)
      window.removeEventListener('scroll', handleScrollOrResize, true)
    }
  }, [isOpen, updatePosition])

  // Fecha ao clicar/tocar fora (fallback para elementos com z-index superior ao backdrop)
  useEffect(() => {
    if (!isOpen) return

    const isInsideSelect = (target: Node | null) =>
      !target ||
      triggerRef.current?.contains(target) ||
      dropdownRef.current?.contains(target) ||
      backdropRef.current?.contains(target)

    const blockOutsideDown = (e: Event) => {
      if (isInsideSelect(e.target as Node | null)) return
      e.stopPropagation()
    }

    const handleOutsideClick = (e: Event) => {
      if (isInsideSelect(e.target as Node | null)) return
      e.preventDefault()
      e.stopPropagation()
      closeMenu(false)
    }

    document.addEventListener('pointerdown', blockOutsideDown, true)
    document.addEventListener('mousedown', blockOutsideDown, true)
    document.addEventListener('click', handleOutsideClick, true)
    return () => {
      document.removeEventListener('pointerdown', blockOutsideDown, true)
      document.removeEventListener('mousedown', blockOutsideDown, true)
      document.removeEventListener('click', handleOutsideClick, true)
    }
  }, [isOpen, closeMenu])

  // Garante scroll até o item destacado
  useEffect(() => {
    if (!isOpen || highlightedIndex < 0) return
    const el = optionRefs.current.get(highlightedIndex)
    el?.scrollIntoView({ block: 'nearest' })
  }, [isOpen, highlightedIndex])

  // Ajusta destaque quando a busca muda
  useEffect(() => {
    if (!isOpen) return
    const firstEnabled = filteredItems.findIndex(i => !i.option.disabled)
    setHighlightedIndex(firstEnabled)
  }, [searchQuery, isOpen, filteredItems])

  // Navegação por teclado em fase capture (evita que Escape feche o Modal pai)
  useEffect(() => {
    if (!isOpen) return

    const moveHighlight = (direction: 1 | -1) => {
      if (filteredItems.length === 0) return
      let next = highlightedIndex
      for (let step = 0; step < filteredItems.length; step++) {
        next = (next + direction + filteredItems.length) % filteredItems.length
        if (!filteredItems[next].option.disabled) {
          setHighlightedIndex(next)
          return
        }
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        closeMenu(true)
        return
      }

      if (e.key === 'ArrowDown') {
        e.preventDefault()
        e.stopPropagation()
        moveHighlight(1)
        return
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault()
        e.stopPropagation()
        moveHighlight(-1)
        return
      }

      if (e.key === 'Home') {
        if (document.activeElement === searchInputRef.current) return
        e.preventDefault()
        const idx = filteredItems.findIndex(i => !i.option.disabled)
        if (idx >= 0) setHighlightedIndex(idx)
        return
      }

      if (e.key === 'End') {
        if (document.activeElement === searchInputRef.current) return
        e.preventDefault()
        for (let i = filteredItems.length - 1; i >= 0; i--) {
          if (!filteredItems[i].option.disabled) {
            setHighlightedIndex(i)
            break
          }
        }
        return
      }

      if (e.key === 'Enter') {
        e.preventDefault()
        e.stopPropagation()
        if (highlightedIndex >= 0 && filteredItems[highlightedIndex]) {
          selectOption(filteredItems[highlightedIndex].option)
        }
        return
      }

      if (e.key === ' ' && document.activeElement !== searchInputRef.current) {
        e.preventDefault()
        e.stopPropagation()
        if (highlightedIndex >= 0 && filteredItems[highlightedIndex]) {
          selectOption(filteredItems[highlightedIndex].option)
        }
        return
      }

      if (e.key === 'Tab') {
        closeMenu(false)
      }
    }

    document.addEventListener('keydown', handleKeyDown, true)
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [isOpen, filteredItems, highlightedIndex, closeMenu, selectOption])

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return
    if (!isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault()
      openMenu()
    }
  }

  const displayLabel = selectedOption
    ? selectedOption.triggerLabel ?? selectedOption.label
    : resolvedPlaceholder

  const isPlaceholder = !selectedOption || selectedOption.value === ''

  return (
    <div className={`relative ${className}`}>
      {/* Input oculto para validação HTML5 de formulários com required */}
      {required && (
        <input
          type="text"
          value={value}
          onChange={() => {}}
          required
          disabled={disabled}
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only pointer-events-none"
        />
      )}

      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-controls={isOpen ? listboxId : undefined}
        aria-label={ariaLabel}
        data-autofocus={dataAutofocus ? '' : undefined}
        disabled={disabled}
        onClick={toggleMenu}
        onKeyDown={handleTriggerKeyDown}
        className={`w-full flex items-center justify-between text-left transition-all duration-150 outline-none select-none cursor-pointer disabled:bg-slate-800/40 disabled:text-slate-500 disabled:border-slate-800/80 disabled:cursor-not-allowed ${SIZE_CLASSES[size]} ${VARIANT_CLASSES[variant]} ${
          isOpen ? 'border-indigo-500 ring-2 ring-indigo-500/30' : ''
        } ${triggerClassName}`}
      >
        <span className="flex items-center gap-1.5 min-w-0 flex-1">
          {icon && <span className="flex-shrink-0 flex items-center">{icon}</span>}
          <span
            className={`truncate ${
              isPlaceholder && value === '' && emptyOptionLabel === undefined
                ? 'text-slate-400 font-normal'
                : ''
            }`}
          >
            {displayLabel}
          </span>
        </span>

        <ChevronDown
          className={`w-4 h-4 text-slate-400 flex-shrink-0 transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-indigo-400' : ''
          }`}
        />
      </button>

      {isOpen &&
        position &&
        createPortal(
          <>
            {/* Backdrop escurecido para destacar o menu e absorver o clique externo sem acionar a interface atrás */}
            <div
              ref={backdropRef}
              aria-hidden="true"
              className="fixed inset-0 z-[199] bg-black/70"
              onPointerDown={e => {
                e.stopPropagation()
              }}
              onMouseDown={e => {
                e.preventDefault()
                e.stopPropagation()
              }}
              onTouchEnd={e => {
                e.preventDefault()
                e.stopPropagation()
                closeMenu(false)
              }}
              onClick={e => {
                e.preventDefault()
                e.stopPropagation()
                closeMenu(false)
              }}
            />

            <div
              ref={dropdownRef}
              id={listboxId}
              role="listbox"
              style={{
                position: 'fixed',
                top: position.top,
                bottom: position.bottom,
                left: position.left,
                width: position.width,
                maxHeight: position.maxHeight,
              }}
              onClick={e => e.stopPropagation()}
              className="z-[200] flex flex-col bg-slate-800 border border-slate-600/80 ring-1 ring-white/10 rounded-xl shadow-[0_20px_50px_rgba(0,0,0,0.92)] overflow-hidden fade-in"
            >
            {/* Campo de busca opcional */}
            {showSearch && (
              <div className="p-1.5 border-b border-slate-700 flex-shrink-0">
                <div className="relative flex items-center">
                  <Search className="w-4 h-4 text-slate-500 absolute left-2.5 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder={resolvedSearchPlaceholder}
                    className="w-full bg-slate-950/90 border border-slate-700 focus:border-indigo-500/70 rounded-lg pl-8 pr-7 py-2 text-base sm:text-[15px] text-slate-100 placeholder-slate-500 outline-none transition-colors"
                    autoComplete="off"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('')
                        searchInputRef.current?.focus()
                      }}
                      className="absolute right-2 text-slate-500 hover:text-slate-300 p-0.5"
                      aria-label={t('common.actions.clearSearch')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Lista rolável de opções */}
            <div className="overflow-y-auto overscroll-contain p-1 flex-1">
              {filteredItems.length === 0 ? (
                <div className="px-3 py-4 text-center text-sm text-slate-500">
                  {resolvedEmptySearchMessage}
                </div>
              ) : (
                renderedSections.map((section, sIdx) => (
                  <div
                    key={section.groupLabel ?? `section-${sIdx}`}
                    role={section.groupLabel ? 'group' : undefined}
                    aria-label={section.groupLabel}
                    className={
                      sIdx > 0
                        ? section.groupLabel
                          ? 'mt-1.5 pt-1.5 border-t border-slate-700/80'
                          : 'mt-1'
                        : ''
                    }
                  >
                    {section.groupLabel && (
                      <div className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-indigo-300/80 select-none">
                        {section.groupLabel}
                      </div>
                    )}
                    {section.items.map(({ item, flatIdx }) => {
                      const opt = item.option
                      const isSelected = opt.value === value
                      const isHighlighted = flatIdx === highlightedIndex

                      return (
                        <button
                          key={`${section.groupLabel ?? ''}-${opt.value}-${flatIdx}`}
                          ref={el => {
                            if (el) optionRefs.current.set(flatIdx, el)
                            else optionRefs.current.delete(flatIdx)
                          }}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          disabled={opt.disabled}
                          onMouseEnter={() => {
                            if (!opt.disabled) setHighlightedIndex(flatIdx)
                          }}
                          onClick={() => selectOption(opt)}
                          className={`w-full flex items-center justify-between gap-2 ${
                            section.groupLabel ? 'pl-3.5 pr-2.5' : 'px-2.5'
                          } py-2.5 rounded-lg text-left text-base sm:text-sm transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                            isSelected
                              ? 'bg-indigo-600/20 text-indigo-300 font-semibold'
                              : isHighlighted
                              ? 'bg-slate-700 text-slate-100'
                              : opt.value === ''
                              ? 'text-slate-400 hover:bg-slate-700/80 hover:text-slate-200'
                              : 'text-slate-200 hover:bg-slate-700/80 hover:text-slate-100'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <span className="block truncate">{opt.label}</span>
                            {opt.description && (
                              <span className="block text-xs text-slate-400 font-normal truncate mt-0.5">
                                {opt.description}
                              </span>
                            )}
                          </div>
                          {isSelected && (
                            <Check className="w-4 h-4 text-indigo-400 flex-shrink-0" />
                          )}
                        </button>
                      )
                    })}
                  </div>
                ))
              )}
            </div>
          </div>
          </>,
          document.body
        )}
    </div>
  )
}
