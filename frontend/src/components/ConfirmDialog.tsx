// Pergunta de confirmação do painel, no lugar do confirm() do navegador.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from './ui'

interface Question { title: string; message?: string; action: string }
type Ask = (q: Question) => Promise<boolean>

const Ctx = createContext<Ask | null>(null)

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<{ question: Question; answer: (ok: boolean) => void } | null>(null)
  const ask = useCallback<Ask>(question => new Promise(answer => setPending({ question, answer })), [])
  return (
    <Ctx.Provider value={ask}>
      {children}
      {pending && <ConfirmDialog question={pending.question} onAnswer={ok => { setPending(null); pending.answer(ok) }} />}
    </Ctx.Provider>
  )
}

export function useConfirm(): Ask {
  const ask = useContext(Ctx)
  if (!ask) throw new Error('useConfirm fora do ConfirmProvider')
  return ask
}

function ConfirmDialog({ question: q, onAnswer }: { question: Question; onAnswer: (ok: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal() }, [])
  return (
    <dialog
      ref={ref} aria-labelledby="confirm-title"
      onClose={e => onAnswer(e.currentTarget.returnValue === 'sim')}
      // Sem isto o Esc chegaria ao Sheet aberto atrás e fecharia os dois.
      onKeyDown={e => { if (e.key === 'Escape') e.stopPropagation() }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-[28px] bg-surface p-5 text-ink ring-1 ring-line backdrop:bg-black/60"
    >
      <h2 id="confirm-title" className="text-xl font-bold">{q.title}</h2>
      {q.message && <p className="mt-2 text-ink-2">{q.message}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button autoFocus onClick={() => ref.current?.close()}>Cancelar</Button>
        <Button variant="danger" onClick={() => ref.current?.close('sim')}>{q.action}</Button>
      </div>
    </dialog>
  )
}
