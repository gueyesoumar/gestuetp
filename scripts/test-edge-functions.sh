#!/usr/bin/env bash
# Tests des droits des Edge Functions, en local face à un faux serveur.
# Aucun appel vers Supabase, l'IA ou la messagerie : rien à annuler, aucun secret demandé.
#   bash scripts/test-edge-functions.sh                  toutes les fonctions
#   bash scripts/test-edge-functions.sh issue-measure    une ou plusieurs, séparées par des virgules
#   bash scripts/test-edge-functions.sh --selftest       vérifie que des failles volontaires sont détectées
# Prérequis : Deno (https://deno.com).
set -euo pipefail
command -v deno >/dev/null || { echo "Deno est requis : https://deno.com"; exit 2; }

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SCRIPT=run.ts
if [ "${1:-}" = "--selftest" ]; then SCRIPT=selftest.ts; shift; fi
exec deno run --quiet --no-lock --node-modules-dir=none --allow-all "$ROOT/supabase/tests/edge/$SCRIPT" "$ROOT/supabase/functions" "$ROOT/supabase/config.toml" "$@"
