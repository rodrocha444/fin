// src/utils/platform.ts — Abstração de plataforma (Web PWA vs Capacitor Android/iOS),
// resolução de URL de API cross-origin, Bearer token mobile e exportação nativa de arquivos.
import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

const MOBILE_TOKEN_KEY = 'fin_mobile_bearer_token_v1'
const CUSTOM_API_URL_KEY = 'fin_api_base_url'

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform()
}

export function getNativePlatform(): 'android' | 'ios' | 'web' {
  const p = Capacitor.getPlatform()
  if (p === 'android' || p === 'ios') return p
  return 'web'
}

/**
 * Retorna a origem base da API (`/api/*`).
 * - Web/PWA: `''` (mesma origem do Cloudflare Worker)
 * - Capacitor Android/iOS: `VITE_API_BASE_URL` (ex.: `https://fin.seudominio.com`)
 */
export function getApiBaseUrl(): string {
  const envUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || ''
  if (!isNativeApp()) {
    // Em dev, sempre usa same-origin (/api via proxy do Vite) para permitir Web + dev:all no mesmo Vite
    if (import.meta.env.DEV) return ''
    return envUrl ? envUrl.replace(/\/+$/, '') : ''
  }
  try {
    const override = localStorage.getItem(CUSTOM_API_URL_KEY)?.trim()
    if (override) return override.replace(/\/+$/, '')
  } catch {
    // silencioso
  }
  return envUrl.replace(/\/+$/, '')
}

export function isCloudApiConfigured(): boolean {
  if (!isNativeApp()) return true
  return getApiBaseUrl().length > 0
}

export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const base = getApiBaseUrl()
  return base ? `${base}${normalizedPath}` : normalizedPath
}

// ── Bearer Token exclusivo para WebViews nativas (bloqueio de cookies 3rd-party) ──

export function getMobileAuthToken(): string | null {
  if (!isNativeApp()) return null
  try {
    return localStorage.getItem(MOBILE_TOKEN_KEY)
  } catch {
    return null
  }
}

export function setMobileAuthToken(token: string | null): void {
  if (!isNativeApp()) return
  try {
    if (!token) localStorage.removeItem(MOBILE_TOKEN_KEY)
    else localStorage.setItem(MOBILE_TOKEN_KEY, token)
  } catch {
    // silencioso
  }
}

/**
 * Wrapper unificado de `fetch` para `/api/*` compatível com Web (same-origin cookies)
 * e Capacitor Android/iOS (cross-origin + Bearer token).
 */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const native = isNativeApp()
  if (native && !isCloudApiConfigured()) {
    throw new Error('Servidor cloud não configurado neste build mobile (VITE_API_BASE_URL).')
  }

  const headers = new Headers(init.headers)
  if (native) {
    const token = getMobileAuthToken()
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`)
    }
  }

  const res = await fetch(apiUrl(path), {
    ...init,
    credentials: native ? 'include' : (init.credentials ?? 'same-origin'),
    headers,
  })

  if (native) {
    const refreshedToken = res.headers.get('set-auth-token')
    if (refreshedToken) {
      setMobileAuthToken(refreshedToken)
    }
  }

  return res
}

/**
 * Exporta/baixa um arquivo JSON de forma compatível com navegadores Desktop/Mobile
 * e WebViews nativas do Capacitor (Android/iOS via Filesystem + Share sheet).
 */
export async function saveOrShareJsonFile(filename: string, jsonContent: string): Promise<void> {
  if (isNativeApp()) {
    const written = await Filesystem.writeFile({
      path: filename,
      data: jsonContent,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    })
    await Share.share({
      title: filename,
      url: written.uri,
      dialogTitle: 'Salvar ou compartilhar backup',
    })
    return
  }

  const blob = new Blob([jsonContent], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
