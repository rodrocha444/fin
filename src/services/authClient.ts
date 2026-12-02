// src/services/authClient.ts — Cliente Better Auth (sessão via cookie httpOnly, same-origin)
import { createAuthClient } from 'better-auth/react'

export const authClient = createAuthClient({
  baseURL: typeof window !== 'undefined' ? window.location.origin : undefined,
  basePath: '/api/auth',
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
