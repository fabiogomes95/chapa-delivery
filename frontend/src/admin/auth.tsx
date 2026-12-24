// Sessão do painel: quem está logado, entrar e sair.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Button, ErrorNote, Spinner } from '../components/ui'
import { api, ApiError, getToken, setToken, setUnauthorizedHandler } from '../lib/api'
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

  const [error, setError] = useState<string | null>(null)

  const logout = useCallback(() => { setToken(null); setUser(null) }, [])

  // Só o 401 encerra a sessão (tratado em lib/api). Internet caída não pode deslogar a cozinha.
  const restore = useCallback(() => {
    if (!getToken()) return
    setError(null)
    api<User>('/api/admin/auth/me')
      .then(u => { setUser(u); setReady(true) })
      .catch(e => { if (e instanceof ApiError && e.status === 401) setReady(true); else setError((e as Error).message) })
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(logout)
    restore()
  }, [logout, restore])

  const login = useCallback(async (email: string, password: string) => {
    const res = await api<{ access_token: string; user: User }>('/api/admin/auth/login', {
      method: 'POST', json: { email, password },
    })
    setToken(res.access_token)
    setUser(res.user)
  }, [])

  if (error) {
    return (
      <div className="mx-auto grid max-w-sm gap-3 p-5">
        <ErrorNote>{error}</ErrorNote>
        <Button onClick={restore}>Tentar de novo</Button>
      </div>
    )
  }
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
