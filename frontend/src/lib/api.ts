// Cliente HTTP mínimo. O backend devolve erros de negócio como
// {"error": "CODE", "message": "texto pronto pra mostrar"} e erros de validação
// do Pydantic como {"detail": [...]} — os dois viram ApiError.message legível.

const TOKEN_KEY = 'delivery_admin_token'

export class ApiError extends Error {
  status: number
  code: string | null
  constructor(status: number, message: string, code: string | null = null) {
    super(message)
    this.status = status
    this.code = code
  }
}

export function getToken(): string | null {
  try { return localStorage.getItem(TOKEN_KEY) } catch { return null }
}
export function setToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch { /* modo privado — segue só em memória */ }
}

function messageFrom(status: number, body: unknown): string {
  if (body && typeof body === 'object') {
    const b = body as Record<string, unknown>
    if (typeof b.message === 'string') return b.message
    if (Array.isArray(b.detail) && b.detail.length) {
      const first = b.detail[0] as { msg?: string }
      // Só as mensagens escritas por nós vêm em português; as da biblioteca, em inglês.
      return first.msg?.startsWith('Value error, ')
        ? first.msg.slice('Value error, '.length)
        : 'Confira os dados preenchidos e tente de novo.'
    }
    if (typeof b.detail === 'string') return b.detail
  }
  if (status === 429) return 'Muitas tentativas seguidas. Espere um minuto e tente de novo.'
  if (status >= 500) return 'O servidor não respondeu como esperado. Tente de novo em instantes.'
  return 'Não foi possível concluir a ação.'
}

let onUnauthorized: (() => void) | null = null
export function setUnauthorizedHandler(fn: () => void) { onUnauthorized = fn }

export async function api<T>(path: string, init: RequestInit & { json?: unknown; auth?: boolean } = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.json !== undefined) headers.set('Content-Type', 'application/json')
  const token = getToken()
  if (init.auth !== false && token && path.startsWith('/api/admin')) headers.set('Authorization', `Bearer ${token}`)

  let res: Response
  try {
    res = await fetch(path, { ...init, headers, body: init.json !== undefined ? JSON.stringify(init.json) : init.body })
  } catch {
    throw new ApiError(0, 'Sem conexão com a internet. Confira o sinal e tente de novo.')
  }
  if (res.status === 204) return undefined as T
  const body = await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 401 && path.startsWith('/api/admin') && !path.endsWith('/login')) onUnauthorized?.()
    throw new ApiError(res.status, messageFrom(res.status, body), (body as { error?: string } | null)?.error ?? null)
  }
  return body as T
}
