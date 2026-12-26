-- Migration 00392 : chaque base appelle ses propres fonctions.
--   1. Le scellement quotidien du journal probant (00154) contenait l'adresse de la base de test : la
--      production n'a jamais posé de sceau. L'adresse et la clé viennent maintenant de Vault, comme
--      pour les autres tâches (00302, 00363).
--   2. Les relances de preuves (evidence-reminders-daily) sont retirées. Créées à la main d'après la
--      documentation, sans remplacer ses valeurs d'exemple, elles échouaient chaque jour. À
--      replanifier par une migration, une fois leur contenu corrigé.
--
-- PRÉREQUIS, dans cet ordre : bash scripts/setup-scheduler-secrets.sh <ref>, puis cette migration.
-- Aucun secret dans ce fichier. Un secret absent fait échouer la tâche : voir cron.job_run_details.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'probative-seal-daily',
  '0 2 * * *',
  $CRON$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'functions_base_url') || '/functions/v1/probative-seal',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'edge_anon_key'),
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'probative_cron_secret')
    ),
    body := jsonb_build_object('action', 'seal'),
    -- L'horodatage externe peut prendre plusieurs secondes.
    timeout_milliseconds := 30000
  );
  $CRON$
);

select cron.unschedule(jobname) from cron.job where jobname = 'evidence-reminders-daily';
