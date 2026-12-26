import { act, useCallback, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useControlForm, type ControlFormValues } from './useControlForm'

// Le composant de test n'affiche rien : un conteneur minimal suffit, sans dépendance jsdom.
function fakeContainer(): Element {
  const node = { nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', addEventListener() {}, removeEventListener() {} }
  const doc = { nodeType: 9, addEventListener() {}, removeEventListener() {}, activeElement: null, defaultView: globalThis }
  // Cast : React n'utilise ici que ces champs.
  return { ...node, ownerDocument: doc } as unknown as Element
}

interface Row { id: string; status: 'draft' | 'submitted'; conformity_level: string | null; evidence_notes: null; observations: null }
const row = (id: string, conformity_level: string | null, status: Row['status'] = 'draft'): Row =>
  ({ id, status, conformity_level, evidence_notes: null, observations: null })

let root: Root
let base: Record<string, string | null>
let writes: string[]
// Poignées du dernier rendu, pour piloter l'écran depuis les tests.
const ui: { select: (id: string) => void; setLevel: (level: string | null) => void; shown: string | null } =
  { select: () => {}, setLevel: () => {}, shown: null }

function Form({ assessment, onSave }: { assessment: Row; onSave: (id: string, d: ControlFormValues) => Promise<boolean> }) {
  const form = useControlForm(assessment, onSave, assessment.status !== 'draft')
  useEffect(() => { ui.setLevel = form.setConformityLevel; ui.shown = form.conformityLevel })
  return null
}

// Même montage que l'onglet Travaux : un formulaire par contrôle, liste mise à jour après sauvegarde.
function Tab({ initial }: { initial: Row[] }) {
  const [rows, setRows] = useState(initial)
  const [selected, setSelected] = useState(initial[0].id)
  useEffect(() => { ui.select = setSelected }, [])
  const onSave = useCallback(async (id: string, d: ControlFormValues): Promise<boolean> => {
    await new Promise((r) => setTimeout(r, 300))
    writes.push(`${id}<-${d.conformity_level}`)
    base[id] = d.conformity_level
    setRows((list) => list.map((r) => (r.id === id ? { ...r, conformity_level: d.conformity_level } : r)))
    return true
  }, [])
  const current = rows.find((r) => r.id === selected) ?? rows[0]
  return <Form key={current.id} assessment={current} onSave={onSave} />
}

// Par petits pas : React n'affiche qu'à la fin de chaque act().
async function wait(ms: number): Promise<void> {
  for (let t = 0; t < ms; t += 50) await act(async () => { await vi.advanceTimersByTimeAsync(50) })
}
async function open(rows: Row[]): Promise<void> {
  base = Object.fromEntries(rows.map((r) => [r.id, r.conformity_level]))
  writes = []
  root = createRoot(fakeContainer())
  await act(async () => { root.render(<Tab initial={rows} />) })
}

describe('useControlForm', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('window', globalThis)
    vi.stubGlobal('HTMLIFrameElement', class {})
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  })
  afterEach(async () => {
    await act(async () => { root.unmount() })
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('conserve le verdict quand on revient sur le contrôle', async () => {
    await open([row('A', null), row('B', 'c')])
    await act(async () => { ui.setLevel('nc') })
    await wait(2500)
    await act(async () => { ui.select('B') })
    await wait(3000)
    await act(async () => { ui.select('A') })
    await wait(3000)
    expect(ui.shown).toBe('nc')
    expect(base).toEqual({ A: 'nc', B: 'c' })
    expect(writes).toEqual(['A<-nc'])
  })

  it('n\'écrit jamais le verdict d\'un contrôle sur un autre', async () => {
    await open([row('X', null), row('A', 'c', 'submitted'), row('B', null)])
    await act(async () => { ui.select('A') })
    await wait(3000)
    await act(async () => { ui.select('B') })
    await wait(200)
    await act(async () => { ui.select('X') })
    await wait(3000)
    expect(writes).toEqual([])
    expect(base).toEqual({ X: null, A: 'c', B: null })
  })

  it('enregistre la saisie en attente quand on change vite de contrôle', async () => {
    await open([row('A', null), row('B', null)])
    await act(async () => { ui.setLevel('pc') })
    await wait(100)
    await act(async () => { ui.select('B') })
    await wait(3000)
    expect(base).toEqual({ A: 'pc', B: null })
  })

  it('ne remplace pas une nouvelle saisie quand une sauvegarde plus ancienne se termine', async () => {
    await open([row('A', null)])
    await act(async () => { ui.setLevel('nc') })
    await wait(1600)
    await act(async () => { ui.setLevel('c') })
    await wait(250)
    expect(ui.shown).toBe('c')
    await wait(3000)
    expect(base.A).toBe('c')
  })
})
