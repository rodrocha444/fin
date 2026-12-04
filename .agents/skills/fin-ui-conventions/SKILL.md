---
name: fin-ui-conventions
description: Criar ou editar componentes, páginas, modais e hooks React para web e Android.
---

# Interface

- Siga o Atomic Design em `src/components/`. Use `atoms/Modal` para formulários em diálogo e `@/context/ConfirmContext` para confirmações e alertas.
- Tema OLED com fundo preto, superfícies sólidas `bg-slate-950` ou `bg-slate-900` e `border-slate-800`. Sobre rolagem, use containers opacos. Para paridade com Android WebView, não use `filter`, `backdrop-filter`, utilitários equivalentes ou estilos exclusivos de `html.native`.
- Reutilize hooks TanStack Query v5 em `src/hooks/`, contextos em `src/context/` e tipos em `src/types/index.ts`.
- Cadastre textos em `src/i18n/locales/` conforme o check de tradução em `AGENTS.md`. Formate moeda e datas com `src/utils/format.ts`.
