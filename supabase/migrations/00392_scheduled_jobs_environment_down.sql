-- Retour arrière de 00392. L'ancienne commande visait la base de test depuis toutes les bases : la
-- tâche est donc retirée plutôt que rétablie. Rejouer 00154 sur la base de test au besoin.
-- Les relances de preuves, qui n'ont jamais fonctionné, ne sont pas rétablies.
select cron.unschedule(jobname) from cron.job where jobname = 'probative-seal-daily';
