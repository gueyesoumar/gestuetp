# Tests des droits d'accès

```bash
bash scripts/test-access.sh
bash scripts/test-access.sh --selftest
```

- `inventory.sql` : RLS, règles d'écriture trop larges, fonctions ouvertes sans contrôle, vues et espaces de fichiers publics. Lecture seule.
- `isolation.sql` : trois intrus (membre d'un autre cabinet, client d'une autre organisation, visiteur) tentent de lire, insérer, modifier et supprimer les lignes d'autrui sur chaque table. Tout est annulé.
- `colleagues.sql` : comptes d'un même cabinet (auditeur, chef de mission, membre habilité, gestionnaire de risques, rédacteur et approbateur de politiques, client approbateur) et serveur ; chaque essai dit s'il doit être refusé ou permis. À compléter à chaque nouvelle règle.
- `selftest.sql` : failles volontaires qui doivent être détectées. À relancer après toute modification de `isolation.sql`.

À lancer après chaque migration sur l'environnement de test. Une exception s'ajoute à la liste du fichier avec sa raison, jamais pour faire passer le test.

## Non couvert

- Droits entre collègues sur les campagnes et la configuration du cabinet.
- Fonctions qui contrôlent l'identité mais pas l'organisation passée en paramètre : l'inventaire repère seulement l'absence totale de contrôle.
- Edge Functions.
