#!/usr/bin/env bash
# Prépare les clés des tâches planifiées d'un environnement, sans jamais les afficher.
#   bash scripts/setup-scheduler-secrets.sh <ref-du-projet-supabase>
# - functions_base_url et edge_anon_key : posées ou mises à jour dans Vault.
# - *_cron_secret : générés s'ils manquent d'un côté (Vault ou Edge Functions), sinon laissés tels quels.
# Les valeurs ne passent que par des fichiers temporaires privés, effacés à la fin.
# Prérequis : CLI Supabase connectée (supabase login).
set -euo pipefail
REF="${1:-}"
[[ "$REF" =~ ^[a-z]{20}$ ]] || { echo "Usage : bash scripts/setup-scheduler-secrets.sh <ref-du-projet>"; exit 2; }

umask 077
TMP="$(mktemp -d "${TMPDIR:-/tmp}/gestu-secrets.XXXXXX")"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/supabase"; cd "$TMP"
supabase link --project-ref "$REF" --yes </dev/null >/dev/null 2>&1 || { echo "Liaison à $REF impossible (supabase login ?)."; exit 2; }
[ "$(cat supabase/.temp/project-ref)" = "$REF" ] || { echo "Mauvaise base liée."; exit 2; }

supabase projects api-keys --project-ref "$REF" -o json </dev/null 2>/dev/null >keys.json
supabase secrets list --project-ref "$REF" -o json </dev/null 2>/dev/null >edge.json
echo "select name from vault.secrets;" >vault.sql
supabase db query --linked --agent=no -o csv -f vault.sql </dev/null 2>/dev/null >vault.csv

python3 -I - "$REF" <<'PY'
import json, re, secrets, sys
ref = sys.argv[1]
keys = json.load(open('keys.json'))
anon = next((k['api_key'] for k in keys if k.get('name') == 'anon'), None)
if not anon or not re.fullmatch(r'[A-Za-z0-9._-]+', anon): sys.exit('Clé publique introuvable.')
edge = {s['name'] for s in json.load(open('edge.json'))}
vault = {line.strip() for line in open('vault.csv')}
values = {'functions_base_url': f'https://{ref}.supabase.co', 'edge_anon_key': anon}
env = {}
for prefix in ('probative', 'review', 'connector'):
    name, var = f'{prefix}_cron_secret', f'{prefix.upper()}_CRON_SECRET'
    if name in vault and var in edge: print(f'{name} : déjà en place'); continue
    values[name] = env[var] = secrets.token_hex(32)
    print(f'{name} : généré')
with open('set.sql', 'w') as f:
    f.write('do $do$\ndeclare v uuid;\nbegin\n')
    for name, value in values.items():
        f.write(f"  select id into v from vault.secrets where name = '{name}';\n"
                f"  if v is null then perform vault.create_secret('{value}', '{name}');\n"
                f"  else perform vault.update_secret(v, '{value}'); end if;\n")
    f.write('end $do$;\n')
with open('edge.env', 'w') as f:
    f.writelines(f'{k}={v}\n' for k, v in env.items())
PY

# Une erreur de la base pourrait citer la requête : ne rien afficher de sa sortie.
supabase db query --linked --agent=no -o csv -f set.sql </dev/null >/dev/null 2>&1 || { echo "Écriture dans Vault impossible."; exit 1; }
if [ -s edge.env ]; then
  supabase secrets set --project-ref "$REF" --env-file edge.env </dev/null >/dev/null 2>&1 || { echo "Écriture des secrets Edge impossible. Relance le script."; exit 1; }
fi
echo "Clés des tâches planifiées prêtes pour $REF."
