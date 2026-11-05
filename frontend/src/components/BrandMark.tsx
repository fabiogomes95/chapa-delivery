/**
 * Símbolo da marca desenhado em traço: linha de batimento ("BPM") entrando no hambúrguer.
 * Fica no lugar do logo enquanto a loja não sobe a imagem oficial em Painel → Loja;
 * com logo_url preenchido, as telas mostram a imagem e este desenho some.
 */
export function BrandMark({ width = 180, className = '' }: { width?: number; className?: string }) {
  return (
    <svg role="img" aria-label="Símbolo da loja" width={width} height={width * 0.35} viewBox="0 0 200 70"
      fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M4 44h34l7-14 8 30 9-52 9 48 6-12h18" />
      <path d="M104 34a32 26 0 0 1 64 0z" />
      <path d="M100 41h72" />
      <path d="M104 48h64a6 6 0 0 1-6 7h-52a6 6 0 0 1-6-7z" />
    </svg>
  )
}

/** Logo da loja (se configurado) ou o símbolo em traço. */
export function StoreLogo({ url, size = 'lg' }: { url: string | null; size?: 'sm' | 'lg' }) {
  if (url) {
    const cls = size === 'lg' ? 'size-24 rounded-3xl' : 'size-10 rounded-xl'
    return <img src={url} alt="" className={`${cls} object-cover`} />
  }
  return <BrandMark width={size === 'lg' ? 180 : 56} className="text-metal" />
}
