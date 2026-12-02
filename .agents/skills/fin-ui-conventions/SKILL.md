---
name: fin-ui-conventions
description: Padrões de UI e componentes do projeto fin. Use ao criar ou editar componentes, páginas, modais ou hooks.
---

# Padrões de UI e Código

- **Tema:** escuro OLED/Preto — `bg-slate-950`/`bg-slate-900` com fundo `#000000`, `border-slate-800`.
- **Modais:** exclusivamente `useConfirm()` e `useAlert()` de `@/context/ConfirmContext`. Nunca `window.confirm`/`alert`.
- **Componentes:** Atomic Design em `src/components/` (`atoms/`, `molecules/`, `organisms/`, `templates/`, `pages/`).
- **Dados:** hooks TanStack Query v5 em `src/hooks/`; contexto em `src/context/`.
- **Formatação:** moeda/datas via `src/utils/format.ts`.
- **Tipos:** compartilhados em `src/types/index.ts`.
- **Docs de libs:** em caso de dúvida sobre APIs de TanStack Query v5, React Hook Form, Tailwind ou Recharts, consultar via MCP `context7` (`resolve-library-id` → `query-docs`).
