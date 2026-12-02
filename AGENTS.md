# Diretrizes & Regras para Agentes

## 1. Comunicação & Eficiência de Tokens

- **Objetividade Extrema:** Respostas diretas ao ponto, sem preâmbulos ("Com certeza...", "Entendido...").
- **Alta Densidade de Informação:** Foque no que foi feito, decisões de arquitetura e arquivos alterados, sem omitir detalhes técnicos críticos.

## 2. Mapa do Código (`src/`)

- `types/index.ts`: tipos compartilhados.
- `services/`: `db.ts` (query builder → `POST /api/db`), `authClient.ts` (Better Auth) e camada `api/` (CRUD/auth/backup, eventos em `events.ts` e cálculos em `budget.ts`/`issues.ts`).
- `worker/` (raiz): Cloudflare Worker (Hono) — `index.ts` rotas, `auth.ts` Better Auth, `db.ts` compilador SQL D1 com escopo `user_id`, `backups.ts` (R2 + cron), `schema.ts` whitelist. `migrations/` = SQL D1 (`wrangler d1 migrations`). Toda infra via `wrangler` (`wrangler.jsonc`).
- `hooks/`: TanStack Query v5.
- `context/`: `ConfirmContext.tsx` (`useConfirm`, `useAlert`), `FinancialDataContext.tsx`.
- `utils/`: `format.ts`, `invoices.ts`, `accountingRegime.ts`.
- `components/`: Atomic Design (`atoms/`, `molecules/`, `organisms/`, `templates/`, `pages/`).

## 3. Regras Invioláveis (sempre ativas)

- **Modais:** apenas `useConfirm()`/`useAlert()` (nunca `window.confirm`/`alert`).
- **Reatividade:** disparar `notifyDataChanged(...)` em mutations de `services/api/`.
- **Orçamento / Disponível a Orçar (Regime de Caixa):** o objetivo do Disponível a Orçar é indicar quanto vai **realmente sobrar na conta corrente no último dia do mês**, considerando apenas compromissos de pagamento **daquele mês** (envelopes positivos + faturas que vencem no mês; compras no cartão após `statementClosingDay` pertencem à fatura do mês seguinte).
- **Início dos Relatórios (`accountingStartDate`):** atua **exclusivamente** em relatórios e gráficos. Nunca aplicar esse filtro em saldos de contas, faturas (`invoices.ts`) ou orçamento (`budget.ts`).
- **Commits locais:** livres. **PROIBIDO** rodar `npm run lint`/`npm run build` durante o desenvolvimento.
- **`git push` é ESTRITAMENTE PROIBIDO sem ordem textual explícita do usuário.** Ao ser ordenado, seguir a skill `fin-release-push`.

## 4. Skills (carregar sob demanda)

- `fin-budget-rules`: regras de orçamento base zero, transferências, cartão, contas on/off-budget.
- `fin-ui-conventions`: Padrões de UI e componentes do projeto fin. Use ao criar ou editar componentes, páginas, modais ou hooks.
- `fin-release-push`: lint → build → bump de `src/version.ts` → commit → push.

## 5. MCPs Disponíveis

- **`context7`:** use (`resolve-library-id` → `query-docs`) para consultar documentação oficial atualizada de bibliotecas da stack (TanStack Query v5, Hono, Better Auth, Cloudflare Workers/D1, Vite, Tailwind, etc.) antes de usar APIs incertas.
