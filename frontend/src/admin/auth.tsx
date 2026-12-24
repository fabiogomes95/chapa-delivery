// Sessão do painel: quem está logado, entrar e sair.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Spinner } from '../components/ui'
import { api, getToken, setToken, setUnauthorizedHandler } from '../lib/api'
import type { User } from '../lib/types'

interface AuthCtx {
  user: User | null
  login: (email: string, password: string) => Promise<void>
  logout: () => void
}

const Ctx = createContext<AuthCtx | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(!getToken())

  const logout = useCallback(() => { setToken(null); setUser(null) }, [])

  useEffect(() => {
    setUnauthorizedHandler(logout)
    if (!getToken()) return
    api<User>('/api/admin/auth/me').then(setUser).catch(logout).finally(() => setReady(true))
  }, [logout])

  const login = useCallback(async (email: string, password: string) => {
    const res = await api<{ access_token: string; user: User }>('/api/admin/auth/login', {
      method: 'POST', json: { email, password },
    })
    setToken(res.access_token)
    setUser(res.user)
  }, [])

  if (!ready) return <Spinner />
  return <Ctx.Provider value={{ user, login, logout }}>{children}</Ctx.Provider>
}

export function useAuth(): AuthCtx {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAuth fora do AuthProvider')
  return c
}

export function RequireAuth({ children, owner }: { children: ReactNode; owner?: boolean }) {
  const { user } = useAuth()
  const loc = useLocation()
  if (!user) return <Navigate to="/painel/entrar" replace state={{ from: loc.pathname }} />
  if (owner && user.role !== 'owner') return <Navigate to="/painel" replace />
  return <>{children}</>
}
