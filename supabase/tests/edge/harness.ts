/**
 * Lance une Edge Function en local face à un faux serveur Supabase.
 * Aucun appel ne sort de la machine : la fonction n'a accès qu'à 127.0.0.1.
 */
export interface Persona {
  role: 'auditor' | 'client'
  active: boolean
  owner: boolean
  /** Permissions de cabinet accordées ; « * » les donne toutes. */
  perms: string[]
  /** Rattaché à la mission : équipe du cabinet, ou contact habilité pour un client. */
  team: boolean
  /** Organisation propriétaire des lignes lues ; celle de l'appelant est toujours « org ». */
  rowsOrg: string
  /** Entité à laquelle la mission appartient ; « ent » est celle visée par les appels. */
  missionEntity: string
  aal: 'aal1' | 'aal2'
  /** Réponse du contrôle de budget d'IA ; « ok » par défaut. */
  aiGate?: string
  /** Colonnes à forcer sur les lignes lues, par exemple le statut de la mission. */
  row?: Record<string, unknown>
}

export interface Call {
  body?: Record<string, unknown>
  form?: FormData
  headers?: Record<string, string>
  anonymous?: boolean
}

export interface Outcome {
  status: number
  text: string
  /** Écritures reçues par le faux serveur : « POST missions ». */
  writes: string[]
}

export const INSIDER: Persona = {
  role: 'auditor', active: true, owner: false, perms: [], team: false, rowsOrg: 'org', missionEntity: 'ent', aal: 'aal2',
}

export const CRON_SECRET = 'secret-de-test'
/** Tables vides pour une personne qui n'est pas rattachée à la mission. */
const LINK_TABLES = ['mission_members', 'client_portal_contacts', 'client_mission_access']
const EMPTY_TABLES = ['questionnaire_instances']

const b64 = (v: unknown): string => btoa(JSON.stringify(v)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const token = (p: Persona): string => `${b64({ alg: 'none' })}.${b64({ sub: 'auth-u', aal: p.aal, amr: [{ method: 'password' }] })}.sig`

/** Ligne unique servie pour toutes les tables : elle porte toutes les colonnes de rattachement. */
function row(p: Persona, table: string, isCaller: boolean): Record<string, unknown> {
  const mine = p.team ? 'u' : 'autre'
  const mission = { id: 'm', cabinet_id: p.rowsOrg, client_id: p.missionEntity, lead_auditor_id: mine, associate_id: 'autre', status: 'fieldwork', kind: 'continuous_supervision', ...p.row }
  return {
    ...mission,
    id: isCaller ? 'u' : table === 'organizations' ? 'ent' : 'x', auth_id: 'auth-u', email: 'test@example.test',
    organization_id: isCaller ? 'org' : p.rowsOrg,
    role: p.role, is_active: p.active, is_platform_owner: p.owner, is_globally_enabled: true,
    types: ['group'], mission_id: 'm', entity_id: p.missionEntity, client_org_id: 'ent', framework_id: 'f',
    source: 'manual', actor_org_id: p.rowsOrg, target_org_id: 'ent', nature: 'supplier', auditor_id: mine, user_id: mine, seq: 1, hash: 'h',
    mission, missions: mission, permissions: { can_manage_subsidiaries: false }, platform_roles: { permissions: { can_manage_subsidiaries: false } }, evidence_catalog: { id: 'c', name: 'n', control_id: 'k' },
    ...(table === 'incidents' ? { status: 'declared' } : {}),
    ...p.row,
  }
}

function answer(p: Persona, url: URL, body: string): unknown[] | Record<string, unknown> | boolean | null {
  const path = url.pathname
  if (path.includes('/auth/v1/user')) return { id: 'auth-u', email: 'test@example.test', factors: [{ id: 'f', status: 'verified', factor_type: 'totp' }] }
  if (path.includes('/rpc/user_has_cabinet_permission')) {
    const { p_perm } = JSON.parse(body) as { p_perm: string }
    return p.active && (p.perms.includes('*') || p.perms.includes(p_perm))
  }
  if (path.includes('/rpc/get_subsidiary_ids') || path.includes('/rpc/get_entity_descendants')) return p.rowsOrg === 'org' ? ['ent'] : []
  if (path.includes('/rpc/verify_probative_chain')) return [{ ok: true, checked: 1, broken_seq: null }]
  if (path.includes('/rpc/entitlement_allows')) return true
  if (path.includes('/rpc/ai_usage_gate')) return p.aiGate ?? 'ok'
  if (path.includes('/rpc/')) return null
  const table = path.split('/').pop() ?? ''
  const r = row(p, table, table === 'users' && url.searchParams.has('auth_id'))
  if (isHidden(p, table, r, url.searchParams)) return []
  // « id=in.(a,b) » : une ligne par identifiant demandé.
  const ids = url.searchParams.get('id')?.match(/^in\.\((.*)\)$/)?.[1].split(',')
  return ids ? ids.map((id) => ({ ...r, id })) : [r]
}

/** La ligne n'est pas servie si la personne n'est pas rattachée, ou si un filtre d'organisation l'exclut. */
function isHidden(p: Persona, table: string, r: Record<string, unknown>, filters: URLSearchParams): boolean {
  if (EMPTY_TABLES.includes(table) || (LINK_TABLES.includes(table) && !p.team)) return true
  return ['organization_id', 'cabinet_id'].some((c) => {
    const f = filters.get(c)
    return f !== null && f.startsWith('eq.') && f.slice(3) !== r[c]
  })
}

function fakeSupabase(p: Persona, writes: string[]): Deno.HttpServer<Deno.NetAddr> {
  return Deno.serve({ hostname: '127.0.0.1', port: 0, onListen: () => {} }, async (req) => {
    const url = new URL(req.url)
    const path = url.pathname
    const body = await req.text()
    const isWrite = !['GET', 'HEAD'].includes(req.method)
    if (isWrite && !path.includes('/rpc/') && !path.includes('/auth/v1/user')) writes.push(`${req.method} ${path.split('/').pop()}`)
    if (path.startsWith('/auth/v1/admin/')) writes.push(`${req.method} ${path}`)
    const single = (req.headers.get('accept') ?? '').includes('pgrst.object')
    const data = answer(p, url, body)
    const wantsRow = single && path.startsWith('/rest/') && !path.includes('/rpc/') && Array.isArray(data)
    if (wantsRow && data.length === 0) return Response.json({ code: 'PGRST116', message: 'aucune ligne', details: 'The result contains 0 rows' }, { status: 406 })
    return Response.json(wantsRow ? data[0] : data)
  })
}

function freePort(): number {
  const l = Deno.listen({ hostname: '127.0.0.1', port: 0 })
  const { port } = l.addr
  l.close()
  return port
}

/** Démarre la fonction une seule fois pour ce profil et joue les appels dans l'ordre. */
export async function run(root: string, fn: string, persona: Persona, calls: Call[]): Promise<Outcome[]> {
  const writes: string[] = []
  const server = fakeSupabase(persona, writes)
  const port = freePort()
  const child = new Deno.Command('deno', {
    args: ['run', '--no-check', '--no-lock', '--allow-env', '--allow-read', '--allow-sys', '--allow-net=127.0.0.1', '--node-modules-dir=none', `${root}/${fn}/index.ts`],
    clearEnv: true, stdout: 'null', stderr: 'null', cwd: Deno.env.get('TMPDIR') ?? '/tmp',
    env: {
      PATH: Deno.env.get('PATH') ?? '', HOME: Deno.env.get('HOME') ?? '',
      DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${port}`, SUPABASE_URL: `http://127.0.0.1:${server.addr.port}`,
      SUPABASE_SERVICE_ROLE_KEY: 'k', SUPABASE_ANON_KEY: 'k', ANTHROPIC_API_KEY: 'k', MFA_ENFORCE: 'on',
      PROBATIVE_CRON_SECRET: CRON_SECRET, PROBATIVE_TSA_URL: 'off', CONNECTOR_CRON_SECRET: CRON_SECRET, REVIEW_CRON_SECRET: CRON_SECRET,
      FEASIBILITY_CALLBACK_SECRET: CRON_SECRET,
    },
  }).spawn()
  try {
    const out: Outcome[] = []
    for (const c of calls) {
      writes.length = 0
      const { status, text } = await send(port, persona, c)
      out.push({ status, text, writes: [...writes] })
    }
    return out
  } finally {
    child.kill()
    await child.status
    await server.shutdown()
  }
}

async function send(port: number, p: Persona, c: Call): Promise<{ status: number; text: string }> {
  const headers: Record<string, string> = { ...(c.form ? {} : { 'content-type': 'application/json' }), ...c.headers }
  if (!c.anonymous) headers.authorization = `Bearer ${token(p)}`
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/`, { method: 'POST', headers, body: c.form ?? JSON.stringify(c.body ?? {}), signal: AbortSignal.timeout(15_000) })
      return { status: r.status, text: (await r.text()).slice(0, 400) }
    } catch (e) {
      if (e instanceof DOMException) return { status: 0, text: 'sans réponse' }
      await new Promise((ok) => setTimeout(ok, 150))
    }
  }
  return { status: 0, text: 'non démarrée' }
}

/** Exécute les tâches par lots de `size` en parallèle, en gardant l'ordre des résultats. */
export async function pool<T, R>(items: T[], size: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < items.length) { const i = next++; out[i] = await work(items[i]) }
  }))
  return out
}
