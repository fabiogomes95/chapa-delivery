// Bairros atendidos, com taxa e tempo extra de entrega.
import { useCallback, useEffect, useState } from 'react'
import { useConfirm } from '../components/ConfirmDialog'
import { Button, ErrorNote, Input, Spinner, Toggle } from '../components/ui'
import { api } from '../lib/api'
import { decimal } from '../lib/format'
import type { AdminZone } from '../lib/types'

type Draft = Omit<AdminZone, 'id'> & { id?: string }
const blank = (n: number): Draft => ({ name: '', fee: '', extra_minutes: 0, is_active: true, sort_order: n })

export default function ZonesPage() {
  const confirm = useConfirm()
  const [zones, setZones] = useState<AdminZone[] | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => api<AdminZone[]>('/api/admin/zones').then(setZones).catch(e => setError(e.message)), [])
  useEffect(() => { load() }, [load])

  const save = async (z: Draft) => {
    setError(null)
    try {
      const body = { ...z, fee: decimal(z.fee) || '0', extra_minutes: Number(z.extra_minutes) }
      delete (body as { id?: string }).id
      await api(z.id ? `/api/admin/zones/${z.id}` : '/api/admin/zones', { method: z.id ? 'PUT' : 'POST', json: body })
      setDraft(null); load()
    } catch (e) { setError((e as Error).message) }
  }
  const remove = async (z: AdminZone) => {
    if (!await confirm({ title: `Parar de entregar em ${z.name}?`, message: 'O bairro sai da lista do checkout.', action: 'Remover bairro' })) return
    setError(null)
    try { await api(`/api/admin/zones/${z.id}`, { method: 'DELETE' }) } catch (e) { setError((e as Error).message) }
    load()
  }

  if (!zones) return error ? <div className="p-5"><ErrorNote>{error}</ErrorNote></div> : <Spinner />

  return (
    <div className="mx-auto max-w-3xl px-5 py-6 lg:px-8">
      <h1 className="text-[1.9rem] uppercase">Bairros e taxa de entrega</h1>
      <p className="mt-1 text-ink-2">O cliente escolhe o bairro no checkout e vê a taxa na hora. “Minutos a mais” soma ao tempo de preparo na previsão.</p>

      <div className="mt-6 overflow-x-auto rounded-2xl bg-surface">
        <table className="w-full text-left">
          <thead className="border-b border-line text-sm text-ink-2">
            <tr><th className="px-4 py-3">Bairro</th><th className="px-2">Taxa (R$)</th><th className="px-2">Minutos a mais</th><th className="px-2">Ativo</th><th /></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {zones.map(z => draft?.id === z.id
              ? <EditRow key={z.id} d={draft} set={setDraft} onSave={() => save(draft)} onCancel={() => setDraft(null)} />
              : (
                <tr key={z.id} className={z.is_active ? '' : 'text-ink-3'}>
                  <td className="px-4 py-3 font-bold">{z.name}</td>
                  <td className="tabular px-2">{Number(z.fee).toFixed(2).replace('.', ',')}</td>
                  <td className="tabular px-2">{z.extra_minutes}</td>
                  <td className="px-2">{z.is_active ? 'Sim' : 'Pausado'}</td>
                  <td className="px-2 text-right whitespace-nowrap">
                    <Button variant="quiet" className="min-h-9" onClick={() => setDraft(z)}>Editar</Button>
                    <Button variant="quiet" className="min-h-9 text-danger" onClick={() => remove(z)}>Remover</Button>
                  </td>
                </tr>
              ))}
            {draft && !draft.id && <EditRow d={draft} set={setDraft} onSave={() => save(draft)} onCancel={() => setDraft(null)} />}
          </tbody>
        </table>
        {zones.length === 0 && !draft && <p className="px-4 py-6 text-ink-2">Nenhum bairro ainda. Sem bairros, a loja só aceita retirada.</p>}
      </div>
      {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}
      {!draft && <Button variant="brand" className="mt-4" onClick={() => setDraft(blank(zones.length))}>Adicionar bairro</Button>}
    </div>
  )
}

function EditRow({ d, set, onSave, onCancel }: { d: Draft; set: (d: Draft) => void; onSave: () => void; onCancel: () => void }) {
  return (
    <tr className="bg-brand-soft">
      <td className="px-2 py-2"><Input aria-label="Bairro" autoFocus value={d.name} onChange={e => set({ ...d, name: e.target.value })} /></td>
      <td className="px-2"><Input aria-label="Taxa" inputMode="decimal" className="w-24" value={d.fee} onChange={e => set({ ...d, fee: e.target.value })} /></td>
      <td className="px-2"><Input aria-label="Minutos a mais" type="number" className="w-20" value={d.extra_minutes} onChange={e => set({ ...d, extra_minutes: Number(e.target.value) })} /></td>
      <td className="px-2"><Toggle checked={d.is_active} onChange={v => set({ ...d, is_active: v })} label="" /></td>
      <td className="px-2 text-right whitespace-nowrap">
        <Button variant="brand" className="min-h-9" onClick={onSave}>Salvar</Button>
        <Button variant="quiet" className="min-h-9" onClick={onCancel}>Cancelar</Button>
      </td>
    </tr>
  )
}
