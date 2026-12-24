// Alerta sonoro de pedido novo, gerado com Web Audio (sem arquivo de som).
// Navegadores só liberam áudio depois de um clique do usuário — por isso o
// painel mostra "Ativar som" até a pessoa clicar uma vez.

let ctx: AudioContext | null = null

export async function unlockSound(): Promise<boolean> {
  try {
    ctx ??= new AudioContext()
    await ctx.resume()
    return soundReady()
  } catch { return false }
}

export const soundReady = () => ctx?.state === 'running'

export function ding(): void {
  if (!ctx || ctx.state !== 'running') return
  const now = ctx.currentTime
  // duas notas subindo, repetidas 2x — dá pra ouvir de longe com a cozinha barulhenta
  ;[0, 0.5].forEach(offset => {
    ;[[880, 0], [1320, 0.16]].forEach(([freq, d]) => {
      const osc = ctx!.createOscillator()
      const gain = ctx!.createGain()
      osc.type = 'triangle'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, now + offset + d)
      gain.gain.exponentialRampToValueAtTime(0.35, now + offset + d + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + d + 0.3)
      osc.connect(gain).connect(ctx!.destination)
      osc.start(now + offset + d)
      osc.stop(now + offset + d + 0.32)
    })
  })
}
