#!/usr/bin/env bash
# Tests des droits d'accès, sur l'environnement de TEST uniquement (transactions annulées).
#   bash scripts/test-access.sh             inventaire + cloisonnement + droits entre collègues
#   bash scripts/test-access.sh --selftest  vérifie que le test détecte des failles volontaires
# Prérequis : CLI Supabase connectée (supabase login). Aucun mot de passe de base demandé.
set -euo pipefail
export LC_ALL=en_US.UTF-8

REF="${ACCESS_TEST_REF:-snayznxraupndrdmhbak}"
PROD_REF="jibblzpownddlodzmewj"
[ "$REF" != "$PROD_REF" ] || { echo "Refusé : ces tests ne se lancent pas en production."; exit 2; }

DIR="$(cd "$(dirname "$0")/.." && pwd)/supabase/tests/access"
# Dossier de liaison à part : ne modifie pas la liaison Supabase du dépôt.
TMP="$(mktemp -d "${TMPDIR:-/tmp}/gestu-access.XXXXXX")"
mkdir -p "$TMP/supabase"
cd "$TMP"
supabase link --project-ref "$REF" --yes </dev/null >/dev/null 2>&1 || { echo "Liaison à $REF impossible (supabase login ?)."; exit 2; }
[ "$(cat supabase/.temp/project-ref)" = "$REF" ] || { echo "Mauvaise base liée."; exit 2; }

run() { supabase db query --linked --agent=no -o csv -f "$1" </dev/null >"$2" 2>"$2.err" || { cat "$2.err"; echo "Exécution impossible : $1"; exit 2; }; }

if [ "${1:-}" = "--selftest" ]; then
  awk -v m="$DIR/selftest.sql" '{print} !d && /^begin;$/ {d=1; while ((getline l < m) > 0) print l}' "$DIR/isolation.sql" > selftest.sql
  run selftest.sql out.csv
  missing=0
  while IFS= read -r want; do
    grep -qF "$want" out.csv || { echo "NON DÉTECTÉE : $want"; missing=1; }
  done < <(sed -n 's/^-- attendu: //p' "$DIR/selftest.sql")
  [ "$missing" = 0 ] && echo "Autotest OK : toutes les failles volontaires sont détectées."
  exit "$missing"
fi

run "$DIR/inventory.sql" inventory.csv & p1=$!
run "$DIR/isolation.sql" isolation.csv & p2=$!
run "$DIR/colleagues.sql" colleagues.csv & p3=$!
status=0
wait "$p1" || status=2
wait "$p2" || status=2
wait "$p3" || status=2
[ "$status" = 0 ] || exit "$status"
cat inventory.csv isolation.csv colleagues.csv
# Un résultat sans ligne « testée » signifie que le test n'a pas tourné : ce n'est pas un succès.
grep -q '^testée,' isolation.csv && grep -q '^INFO,' inventory.csv && grep -q '^testé,' colleagues.csv || { echo "Résultat incomplet."; exit 2; }
if grep -qE '^(ÉCHEC|NON TESTÉE)' inventory.csv isolation.csv colleagues.csv; then echo "Des écarts sont à traiter."; exit 1; fi
echo "Droits d'accès : OK."
