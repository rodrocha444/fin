// worker/env.ts — Bindings do Worker (ver wrangler.jsonc)
export interface Env {
  DB: D1Database
  BACKUPS: R2Bucket
  ASSETS: Fetcher
  BETTER_AUTH_SECRET: string
  BETTER_AUTH_URL?: string
  TRUSTED_ORIGINS?: string
  RESEND_API_KEY?: string
  RESEND_FROM?: string
  /** Quantidade máxima de usuários processados por execução do cron (default: 3 no Free; aumente p/ 25–50 no Paid) */
  BACKUP_BATCH_SIZE?: string
}
