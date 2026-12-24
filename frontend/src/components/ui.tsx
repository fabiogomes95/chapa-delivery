// Peças básicas da interface, usadas na loja e no painel.
import { useEffect, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'

type Variant = 'primary' | 'brand' | 'ghost' | 'danger' | 'quiet'

const variants: Record<Variant, string> = {
  // mostarda (accent) = a ação principal da tela (só uma por tela)
  primary: 'bg-accent text-accent-ink hover:brightness-95',
  brand: 'bg-metal text-metal-ink hover:brightness-90',
  ghost: 'bg-surface text-ink ring-1 ring-inset ring-line hover:bg-surface-2',
  danger: 'text-danger ring-1 ring-inset ring-danger/40 hover:bg-danger-soft',
  quiet: 'text-ink-2 hover:text-ink hover:bg-surface-2',
}

export function Button({ variant = 'ghost', className = '', busy, children, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || busy}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl px-4 text-[15px] font-bold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 ${variants[variant]} ${className}`}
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
      <span className="mb-1.5 block text-sm font-bold text-ink">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-ink-2">{hint}</span>}
      {error && <span className="mt-1 block text-xs font-bold text-danger">{error}</span>}
    </label>
  )
}

// Campo sem borda dura: fundo levemente mais escuro que o card e um anel fino.
// No foco o anel vira tijolo — dá pra ver onde se está digitando sem "caixa" pesada.
const inputCls = 'w-full min-h-12 rounded-2xl border-0 bg-page px-4 text-ink ring-1 ring-inset ring-line placeholder:text-ink-3 focus:ring-2 focus:ring-brand focus:outline-none'

export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`${inputCls} ${p.className ?? ''}`} />
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={`${inputCls} ${p.className ?? ''}`} />
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) =>
  <textarea {...p} className={`${inputCls} resize-none py-3 ${p.className ?? ''}`} />

export function Toggle({ checked, onChange, label, disabled }:
  { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex min-h-11 items-center gap-3 text-left disabled:opacity-50"
    >
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${checked ? 'bg-ok' : 'bg-line'}`}>
        <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
      <span className="text-[15px] font-bold">{label}</span>
    </button>
  )
}

/** Escolha entre 2 ou 3 opções lado a lado (Entrega × Retirada). */
export function Segmented<T extends string>({ value, onChange, options, label }:
  { value: T; onChange: (v: T) => void; options: { value: T; label: string; disabled?: boolean }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-2xl bg-page p-1">
      {options.map(o => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={`min-h-11 rounded-xl px-3 font-bold transition disabled:opacity-40 ${
            value === o.value ? 'bg-surface text-ink shadow-sm' : 'text-ink-2 hover:text-ink'}`}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Card branco arredondado — o bloco de construção das telas do cliente. */
export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-3xl bg-surface p-4 shadow-card ${className}`}>{children}</section>
}

/** Ícone de hambúrguer em traço — usado no espaço da foto quando o item não tem imagem. */
export function BurgerIcon({ size = 28 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 11a8 8 0 0 1 16 0z" /><path d="M3 14h18" /><path d="M4 17h16a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z" />
    </svg>
  )
}

/** Foto do item, ou um espaço neutro com ícone (a grade não "pula" quando falta foto). */
export function Photo({ src, className = '', iconSize = 28, dim }: { src: string | null; className?: string; iconSize?: number; dim?: boolean }) {
  if (src) return <img src={src} alt="" loading="lazy" className={`object-cover ${dim ? 'opacity-60 grayscale' : ''} ${className}`} />
  return (
    <div className={`grid place-items-center bg-photo text-photo-ink ${dim ? 'opacity-60' : ''} ${className}`} aria-hidden>
      <BurgerIcon size={iconSize} />
    </div>
  )
}

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null
  return <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-sm font-bold text-danger">{children}</p>
}

export function Spinner({ label = 'Carregando' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-ink-2" role="status">
      <span className="size-5 animate-spin rounded-full border-2 border-brand border-r-transparent" aria-hidden />
      {label}
    </div>
  )
}

/**
 * Painel que sobe de baixo no celular e vira modal centrado no desktop.
 * bare = sem cabeçalho: quem chama desenha o topo (ex.: foto do item com o X por cima).
 */
export function Sheet({ open, onClose, title, children, footer, wide, bare }:
  { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean; bare?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  // onClose costuma ser uma função nova a cada render. Se o efeito de abrir dependesse dela,
  // um pedido chegando puxaria o foco para cá e tiraria o cursor do campo em uso.
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose }, [onClose])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    ref.current?.focus()
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [open])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[2px] sm:items-center sm:p-6" onClick={onClose}>
      <div
        ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        onClick={e => e.stopPropagation()}
        className={`sheet-enter flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-surface outline-none sm:rounded-[28px] ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}
      >
        {!bare && (
          <div className="flex items-center justify-between gap-4 px-5 pt-5 pb-2">
            <h2 className="text-xl font-bold">{title}</h2>
            <CloseButton onClick={onClose} />
          </div>
        )}
        <div className={`overflow-y-auto ${bare ? '' : 'px-5 py-3'}`}>{children}</div>
        {footer && <div className="px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgb(42_30_25/0.06)]">{footer}</div>}
      </div>
    </div>
  )
}

export function CloseButton({ onClick, className = '' }: { onClick: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} aria-label="Fechar"
      className={`grid size-11 shrink-0 place-items-center rounded-full bg-surface text-ink hover:bg-surface-2 ${className}`}>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
  )
}

export function Stepper({ value, onChange, min = 0, max = 50, label, size = 'md' }:
  { value: number; onChange: (v: number) => void; min?: number; max?: number; label: string; size?: 'md' | 'lg' }) {
  const h = size === 'lg' ? 'h-14 w-11' : 'h-11 w-10'
  return (
    <div className="inline-flex items-center rounded-2xl bg-page" role="group" aria-label={label}>
      <button type="button" className={`grid ${h} place-items-center text-xl text-brand disabled:text-ink-3`}
        onClick={() => onChange(value - 1)} disabled={value <= min} aria-label="Diminuir">−</button>
      <span className="tabular w-7 text-center font-bold" aria-live="polite">{value}</span>
      <button type="button" className={`grid ${h} place-items-center text-xl text-brand disabled:text-ink-3`}
        onClick={() => onChange(value + 1)} disabled={value >= max} aria-label="Aumentar">+</button>
    </div>
  )
}
