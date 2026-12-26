/**
 * Essais des droits des Edge Functions. Lancement : bash scripts/test-edge-functions.sh
 * Usage : run.ts <dossier des fonctions> <config.toml> [filtre]
 */
import { type Call, INSIDER, type Outcome, type Persona, pool, run } from './harness.ts'
import { RULES, type Rule } from './rights.ts'
import { SCENARIOS } from './scenarios.ts'

/** « isolé » : refusé ou introuvable. « invalide » : rejeté (400). Aucun des deux n'écrit. */
type Want = 'refusé' | 'isolé' | 'accepté' | 'invalide' | 'retenu' | '401'
interface Job { fn: string; label: string; persona: Persona; call: Call; want: Want; itemized?: boolean; text?: string }

const [root, configPath, filter] = Deno.args
const GENERIC: Record<string, unknown> = {
  action: 'x', mission_id: 'm', source_mission_id: 'm', entity_id: 'ent', client_id: 'ent', client_org_id: 'ent', organization_id: 'org',
  document_id: 'd', assessment_id: 'a', user_id: 'v', member_id: 'v', role_id: 'r', decision: 'approve', name: 'n', title: 't',
  email: 'a@example.test', first_name: 'a', last_name: 'b', reason: 'motif suffisant', id: 'x',
}

const FULL: Persona = { ...INSIDER, perms: ['*'], team: true, owner: true }

function jobsFor(fn: string, rule: Rule): Job[] {
  if (rule.access === 'public') return []
  const call: Call = ('call' in rule && rule.call) || { body: GENERIC }
  const job = (label: string, persona: Partial<Persona>, want: Want, extra: Call = {}): Job =>
    ({ fn, label, persona: { ...FULL, ...(rule.access === 'user' ? rule.setup : {}), ...persona }, call: { ...call, ...extra }, want })
  const anonymous = job('sans connexion', {}, '401', { anonymous: true })
  if (rule.access === 'cron') {
    return [anonymous, job('utilisateur connecté', {}, '401'), job('mauvais secret', {}, '401', { headers: { 'x-cron-secret': 'faux' } })]
  }
  const jobs = [anonymous, { ...job('sans second facteur', { aal: 'aal1' }, '401'), text: 'deux facteurs' }, job('compte désactivé', { active: false }, 'refusé')]
  // Changer son mot de passe ne donne aucun accès : la base et les autres fonctions vérifient le compte.
  if (fn === 'set-password') jobs.pop()
  if (rule.access === 'platform') return [...jobs, job('non super-administrateur', { owner: false }, 'refusé'), job('super-administrateur', {}, 'accepté')]

  const itemized = rule.itemized
  const add = (j: Job): void => { jobs.push({ ...j, itemized }) }
  if (!rule.self) add(job('autre cabinet', { rowsOrg: 'autre', team: false, owner: false }, 'isolé', rule.foreign))
  add(job('collègue sans droit', { perms: [], team: false, owner: false }, rule.insider === 'refused' ? 'refusé' : 'accepté'))
  // Un contact client appartient à sa propre organisation, pas au cabinet qui détient les lignes.
  const client: Partial<Persona> = { role: 'client', perms: [], owner: false }
  add(job('contact client', { ...client, team: rule.client === 'allowed', rowsOrg: 'autre' }, rule.client === 'refused' ? 'refusé' : 'accepté'))
  add(job('personne habilitée', rule.usedBy === 'client' ? { ...client, rowsOrg: 'autre' } : {}, 'accepté'))
  return jobs
}

function verdict(j: Job, o: Outcome): boolean {
  if (o.status === 0) return false
  if (j.want === '401') return o.status === 401 && o.writes.length === 0 && (!j.text || o.text.includes(j.text))
  if (j.want === 'retenu') return !!j.text && o.text.includes(j.text)
  if (j.want === 'invalide') return o.status === 400 && o.writes.length === 0
  const denied = (j.want === 'isolé' && o.status === 404) || o.status === 401 || o.status === 403
  if (j.want === 'accepté') return !denied
  return (denied || (j.itemized === true && o.status === 200)) && o.writes.length === 0
}

/** Chaque fonction est déclarée, et les fonctions publiques sont les mêmes que dans config.toml. */
function inventory(present: string[]): string[] {
  const gaps: string[] = []
  for (const fn of present) if (!RULES[fn]) gaps.push(`${fn} : absente du registre rights.ts, préciser qui peut l'appeler`)
  for (const fn of Object.keys(RULES)) if (!present.includes(fn)) gaps.push(`${fn} : déclarée dans rights.ts mais introuvable`)
  const config = Deno.readTextFileSync(configPath)
  const open = [...config.matchAll(/^\[functions\.([\w-]+)\]\s*\n\s*verify_jwt\s*=\s*false/gm)].map((m) => m[1])
  for (const fn of open) if (RULES[fn]?.access !== 'public') gaps.push(`${fn} : ouverte sans connexion dans config.toml, mais pas déclarée publique`)
  return gaps
}

const present = [...Deno.readDirSync(root)].filter((d) => d.isDirectory && !d.name.startsWith('_')).map((d) => d.name).sort()
const gaps = inventory(present)
const jobs: Job[] = present.filter((fn) => RULES[fn]).flatMap((fn) => jobsFor(fn, RULES[fn]))
for (const s of SCENARIOS) {
  if (present.includes(s.fn)) jobs.push({ fn: s.fn, label: s.label, persona: { ...INSIDER, ...s.persona }, call: s.call, want: s.want, text: s.text })
}
const selected = filter ? jobs.filter((j) => filter.split(',').includes(j.fn)) : jobs
const outcomes = await pool(selected, 8, async (j) => (await run(root, j.fn, j.persona, [j.call]))[0])

selected.forEach((j, i) => {
  const o = outcomes[i]
  if (!verdict(j, o)) gaps.push(`${j.fn} : ${j.label}, attendu ${j.want}, obtenu ${o.status} ${o.text}${o.writes.length ? ` (écritures : ${o.writes.join(', ')})` : ''}`)
})
for (const g of gaps) console.log(`ÉCART ${g}`)
console.log(`${present.length} fonctions, ${selected.length} essais, ${gaps.length} écart(s).`)
if (selected.length === 0) { console.log('Aucun essai lancé.'); Deno.exit(2) }
Deno.exit(gaps.length ? 1 : 0)
