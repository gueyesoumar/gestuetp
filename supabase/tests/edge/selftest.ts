/**
 * Autotest : retire volontairement des contrôles sur une copie, et vérifie que les essais le voient.
 * Usage : selftest.ts <dossier des fonctions> <config.toml>
 */
import { pool } from './harness.ts'

interface Mutation { label: string; file: string; from: string; to: string; fns: string; expect: string }

const MUTATIONS: Mutation[] = [
  { label: 'second facteur ignoré', file: '_shared/mfa.ts', from: "readClaims(token)?.aal !== 'aal2'", to: 'false', fns: 'issue-measure,admin-user,assign-role', expect: 'sans second facteur' },
  { label: 'compte désactivé accepté', file: '_shared/auth.ts', from: 'if (!p.is_active)', to: 'if (false)', fns: 'smart-risks', expect: 'compte désactivé' },
  { label: 'super-administration ouverte', file: '_shared/auth-platform-owner.ts', from: '|| !row.is_platform_owner', to: '', fns: 'admin-user', expect: 'non super-administrateur' },
  { label: 'permission non vérifiée', file: '_shared/cabinet-permissions.ts', from: 'return data === true', to: 'return true', fns: 'issue-measure', expect: 'collègue sans droit' },
  { label: 'mauvaise permission exigée', file: 'issue-measure/index.ts', from: "'can_issue_measures'", to: "'can_handle_incidents'", fns: 'issue-measure', expect: 'avec can_handle_incidents seulement' },
  { label: 'équipe de mission non vérifiée', file: '_shared/mission-team.ts', from: 'if (!(await isInMissionTeam(admin, caller.id, mission)))', to: 'if (false)', fns: 'smart-risks', expect: 'collègue sans droit' },
  { label: "budget d'IA ignoré", file: '_shared/ai-budget.ts', from: "if (usage === 'none') return null", to: 'if (usage) return null', fns: 'smart-risks', expect: 'budget atteint' },
  { label: 'cloisonnement retiré', file: '_shared/auth.ts', from: 'return !!cabinetId && profile.organization_id === cabinetId', to: 'return true', fns: 'assign-controls', expect: 'autre cabinet' },
  { label: 'équipe non vérifiée', file: '_shared/mission-team.ts', from: 'return (data ?? []).length > 0', to: 'return true', fns: 'request-evidence', expect: 'hors équipe' },
  { label: 'secret de tâche ignoré', file: 'review-reminders/index.ts', from: '!timingSafeEqual(cronSecret, expected)', to: 'false', fns: 'review-reminders', expect: 'mauvais secret' },
  { label: 'fonction non déclarée', file: 'nouvelle-fonction/index.ts', from: '', to: '', fns: 'fx-rate,issue-measure', expect: 'absente du registre' },
]

const [root, config] = Deno.args
const here = new URL('.', import.meta.url).pathname

async function copy(from: string, to: string): Promise<void> {
  await Deno.mkdir(to, { recursive: true })
  for await (const e of Deno.readDir(from)) {
    if (e.isDirectory) await copy(`${from}/${e.name}`, `${to}/${e.name}`)
    else await Deno.copyFile(`${from}/${e.name}`, `${to}/${e.name}`)
  }
}

async function detected(m: Mutation): Promise<boolean> {
  const dir = await Deno.makeTempDir({ prefix: 'gestu-edge-' })
  try {
    await copy(root, dir)
    if (m.from) {
      const source = await Deno.readTextFile(`${dir}/${m.file}`)
      if (!source.includes(m.from)) { console.log(`Code introuvable pour « ${m.label} » : mettre à jour selftest.ts`); return false }
      await Deno.writeTextFile(`${dir}/${m.file}`, source.replace(m.from, m.to))
    } else await Deno.mkdir(`${dir}/${m.file.split('/')[0]}`)
    const { stdout } = await new Deno.Command('deno', {
      args: ['run', '--no-lock', '--node-modules-dir=none', '--allow-all', `${here}run.ts`, dir, config, m.fns],
      stderr: 'null',
    }).output()
    return new TextDecoder().decode(stdout).split('\n').some((l) => l.startsWith('ÉCART') && l.includes(m.expect))
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

const seen = await pool(MUTATIONS, 2, detected)
MUTATIONS.forEach((m, i) => console.log(`${seen[i] ? 'détectée    ' : 'NON DÉTECTÉE'} ${m.label}`))
if (seen.some((s) => !s)) Deno.exit(1)
console.log('Autotest OK : toutes les failles volontaires sont détectées.')
