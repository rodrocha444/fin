// src/services/authClient.ts — Cliente Better Auth (Web cookie httpOnly + Capacitor Bearer token)
import { createAuthClient } from 'better-auth/react'
import {
  getApiBaseUrl,
  getMobileAuthToken,
  isNativeApp,
  setMobileAuthToken,
} from '@/utils/platform'

function resolveAuthBaseUrl(): string | undefined {
  const apiBase = getApiBaseUrl()
  if (apiBase) return apiBase
  return typeof window !== 'undefined' ? window.location.origin : undefined
}

export const authClient = createAuthClient({
  baseURL: resolveAuthBaseUrl(),
  basePath: '/api/auth',
  fetchOptions: {
    credentials: isNativeApp() ? 'include' : 'same-origin',
    auth: {
      type: 'Bearer',
      token: () => getMobileAuthToken() ?? undefined,
    },
    onSuccess: (ctx) => {
      if (isNativeApp()) {
        const token = ctx.response.headers.get('set-auth-token')
        if (token) setMobileAuthToken(token)
      }
    },
  },
})

export interface AuthUser {
  id: string
  email: string
  name: string
  emailVerified: boolean
  image?: string | null
}

export interface AuthSession {
  user: AuthUser
  expiresAt: string
}
