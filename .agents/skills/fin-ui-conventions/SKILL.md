---
name: fin-ui-conventions
description: Padrões de UI e componentes do projeto fin. Use ao criar ou editar componentes, páginas, modais ou hooks.
---

# Padrões de UI e Código

- **Tema:** escuro OLED/Preto — `bg-slate-950`/`bg-slate-900` com fundo `#000000`, `border-slate-800`.
- **Paridade Web + Nativo (Capacitor/Android):** proibido usar `backdrop-filter` (`backdrop-blur-*`), `filter` CSS (`drop-shadow-*`, `blur-*`, `filter: ...`) e superfícies translúcidas em cards/containers sobre scroll (usar fundos sólidos como `bg-slate-900`/`bg-slate-950`). Evita artefatos/corrupção de GPU em WebViews Android e garante visual idêntico entre Web e app nativo. Não criar regras CSS exclusivas para `html.native`.
- **Modais:** exclusivamente `useConfirm()` e `useAlert()` de `@/context/ConfirmContext`. Nunca `window.confirm`/`alert`.
- **Componentes:** Atomic Design em `src/components/` (`atoms/`, `molecules/`, `organisms/`, `templates/`, `pages/`).
- **Dados:** hooks TanStack Query v5 em `src/hooks/`; contexto em `src/context/`.
- **Formatação:** moeda/datas via `src/utils/format.ts`.
- **Tipos:** compartilhados em `src/types/index.ts`.
- **Docs de libs:** em caso de dúvida sobre APIs de TanStack Query v5, React Hook Form, Tailwind ou Recharts, consultar via MCP `context7` (`resolve-library-id` → `query-docs`).
