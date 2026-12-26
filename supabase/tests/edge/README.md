# Tests des droits des Edge Functions

```bash
bash scripts/test-edge-functions.sh
bash scripts/test-edge-functions.sh issue-measure,request-evidence
bash scripts/test-edge-functions.sh --selftest
```

Chaque fonction est lancée en local face à un faux serveur Supabase. Elle n'a accès à aucune adresse extérieure : ni base réelle, ni IA, ni e-mail.

- `rights.ts` : registre de qui peut appeler chaque fonction. **Une fonction absente du registre fait échouer le test.**
- `run.ts` : essais communs à toutes les fonctions (sans connexion, sans second facteur, compte désactivé, autre cabinet, collègue sans droit, contact client, personne habilitée).
- `scenarios.ts` : cas particuliers, par exemple une permission voisine ou la mission d'une autre entité.
- `selftest.ts` : retire des contrôles sur une copie et vérifie que les essais le voient. À relancer après toute modification de ce dossier.

Un refus n'est accepté que si la fonction n'a rien écrit. Une exception s'ajoute au registre avec sa raison, jamais pour faire passer le test.

## Non couvert

- Le comportement réel de Supabase : le faux serveur imite les réponses utiles aux contrôles, pas les règles de la base.
- Les fonctions qui traitent plusieurs actions : une seule est essayée, sauf cas ajouté dans `scenarios.ts`.
- La réussite complète d'une action permise : seul le passage des contrôles de droits est vérifié.
