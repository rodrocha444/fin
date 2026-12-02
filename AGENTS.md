# Diretrizes & Regras para Agentes

## 1. Comunicação & Eficiência de Tokens

- **Objetividade Extrema:** Respostas diretas ao ponto, sem preâmbulos ("Com certeza...", "Entendido...").
- **Alta Densidade de Informação:** Foque no que foi feito, decisões de arquitetura e arquivos alterados, sem omitir detalhes técnicos críticos.

## 2. Mapa do Código (`src/`)

- `types/index.ts`: tipos compartilhados.
- `services/`: cliente/schema Supabase e camada `api/` (CRUD/auth/backup Supabase, eventos em `events.ts` e cálculos em `budget.ts`/`issues.ts`).
- `hooks/`: TanStack Query v5.
- `context/`: `ConfirmContext.tsx` (`useConfirm`, `useAlert`), `FinancialDataContext.tsx`.
- `utils/`: `format.ts`, `invoices.ts`, `accountingRegime.ts`.
- `components/`: Atomic Design (`atoms/`, `molecules/`, `organisms/`, `templates/`, `pages/`).

## 3. Regras Invioláveis (sempre ativas)

- **Modais:** apenas `useConfirm()`/`useAlert()` (nunca `window.confirm`/`alert`).
- **Reatividade:** disparar `notifyDataChanged(...)` em mutations de `services/api/`.
- **Commits locais:** livres. **PROIBIDO** rodar `npm run lint`/`npm run build` durante o desenvolvimento.
- **`git push` é ESTRITAMENTE PROIBIDO sem ordem textual explícita do usuário.** Ao ser ordenado, seguir a skill `fin-release-push`.

## 4. Skills (carregar sob demanda)

- `fin-budget-rules`: regras de orçamento base zero, transferências, cartão, contas on/off-budget.
- `fin-ui-conventions`: Padrões de UI e componentes do projeto fin. Use ao criar ou editar componentes, páginas, modais ou hooks.
- `fin-supabase-mcp`: uso dos MCPs `supabase` (read-only) e `context7` para inspeção de banco/RLS/logs e documentação de libs.
- `fin-release-push`: lint → build → bump de `src/version.ts` → commit → push.

## 5. MCPs Disponíveis

- **`supabase` (somente leitura):** conectado ao projeto do `fin` em modo `--read-only`. Use para inspecionar schema/RLS/migrations/logs/advisors (`list_tables`, `execute_sql`, `query_logs`, `get_advisors`, `generate_typescript_types`). Para mudanças de schema/RLS, entregue o SQL pronto ao usuário (não há escrita via MCP).
- **`context7`:** use (`resolve-library-id` → `query-docs`) para consultar documentação oficial atualizada de bibliotecas da stack (TanStack Query v5, Supabase JS, Vite, Tailwind, etc.) antes de usar APIs incertas.
