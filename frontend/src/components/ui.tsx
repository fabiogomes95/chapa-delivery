import { useEffect, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'

type Variant = 'primary' | 'brand' | 'ghost' | 'danger' | 'quiet'

const variants: Record<Variant, string> = {
  // mostarda (accent) = a ação principal da tela (só uma por tela)
  primary: 'bg-accent text-accent-ink hover:brightness-95 font-bold',
  brand: 'bg-brand text-white hover:bg-brand-2 font-bold',
  ghost: 'border border-line bg-surface text-ink hover:bg-surface-2',
  danger: 'border border-danger/40 text-danger hover:bg-danger-soft',
  quiet: 'text-ink-2 hover:text-ink hover:bg-surface-2',
}

export function Button({ variant = 'ghost', className = '', busy, children, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || busy}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[15px] transition disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${className}`}
    >
      {busy && <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />}
      {children}
    </button>
  )
}

export function Field({ label, hint, error, children, className = '' }:
  { label: string; hint?: string; error?: string | null; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-sm font-bold text-ink">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-ink-3">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-danger">{error}</span>}
    </label>
  )
}

const inputCls = 'w-full min-h-11 rounded-xl border border-line bg-surface px-3 text-ink placeholder:text-ink-3 focus:border-brand focus:outline-none'

export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`${inputCls} ${p.className ?? ''}`} />
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={`${inputCls} ${p.className ?? ''}`} />
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) =>
  <textarea {...p} className={`${inputCls} py-2 ${p.className ?? ''}`} />

export function Toggle({ checked, onChange, label, disabled }:
  { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex min-h-11 items-center gap-3 text-left disabled:opacity-50"
    >
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${checked ? 'bg-brand' : 'bg-line'}`}>
        <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
      <span className="text-[15px]">{label}</span>
    </button>
  )
}

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null
  return <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{children}</p>
}

export function Spinner({ label = 'Carregando' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-ink-2" role="status">
      <span className="size-5 animate-spin rounded-full border-2 border-brand border-r-transparent" aria-hidden />
      {label}
    </div>
  )
}

/** Painel que sobe de baixo no celular e vira modal centrado no desktop. */
export function Sheet({ open, onClose, title, children, footer, wide }:
  { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    ref.current?.focus()
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 sm:items-center sm:p-6" onClick={onClose}>
      <div
        ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        onClick={e => e.stopPropagation()}
        className={`sheet-enter flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-surface outline-none sm:rounded-3xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}
      >
        <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-4">
          <h2 className="text-xl font-bold">{title}</h2>
          <button onClick={onClose} className="grid size-10 place-items-center rounded-full text-2xl text-ink-2 hover:bg-surface-2" aria-label="Fechar">×</button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="border-t border-line px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  )
}

export function Stepper({ value, onChange, min = 0, max = 50, label }:
  { value: number; onChange: (v: number) => void; min?: number; max?: number; label: string }) {
  return (
    <div className="inline-flex items-center rounded-xl border border-line" role="group" aria-label={label}>
      <button type="button" className="grid size-11 place-items-center text-xl text-brand disabled:text-ink-3"
        onClick={() => onChange(value - 1)} disabled={value <= min} aria-label="Diminuir">−</button>
      <span className="tabular w-8 text-center font-bold" aria-live="polite">{value}</span>
      <button type="button" className="grid size-11 place-items-center text-xl text-brand disabled:text-ink-3"
        onClick={() => onChange(value + 1)} disabled={value >= max} aria-label="Aumentar">+</button>
    </div>
  )
}
