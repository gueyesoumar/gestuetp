-- 00373 (DOWN) - retire le referentiel Circulaire Cybersecurite UMOA (controles, domaines,
-- framework ; les control_mappings partent en cascade) et restaure l'entree catalogue
-- BCEAO-SSI dans son etat 00084.
delete from public.controls where domain_id in (
  select id from public.domains where framework_id = '00000000-0000-0000-00cb-000000000000'
);
delete from public.domains where framework_id = '00000000-0000-0000-00cb-000000000000';
delete from public.frameworks where id = '00000000-0000-0000-00cb-000000000000';

update public.regulatory_catalog set
  name = 'Circulaire BCEAO relative à la sécurité des systèmes d''information des banques',
  type = 'reglementaire',
  jurisdiction = 'UEMOA',
  applicable_sectors = '{"Banque / Finance"}',
  description = 'Circulaire définissant les exigences de sécurité des systèmes d''information applicables aux établissements bancaires de la zone UEMOA.',
  key_obligations = '[
    {"obligation": "Formaliser une politique de sécurité des systèmes d''information", "article": "Section 1"},
    {"obligation": "Nommer un Responsable de la Sécurité des SI (RSSI)", "article": "Section 2"},
    {"obligation": "Réaliser une cartographie des risques SI", "article": "Section 3"},
    {"obligation": "Mettre en place un plan de continuité d''activité IT", "article": "Section 5"},
    {"obligation": "Effectuer des tests d''intrusion périodiques", "article": "Section 4"},
    {"obligation": "Encadrer l''externalisation des services IT", "article": "Section 6"},
    {"obligation": "Notifier les incidents de sécurité majeurs à la BCEAO", "article": "Section 7"}
  ]'::jsonb,
  penalties = 'Injonctions de la Commission Bancaire, sanctions pouvant aller jusqu''au retrait d''agrément',
  authority = 'BCEAO / Commission Bancaire de l''UMOA',
  impact = 'fort'
where short_name = 'BCEAO-SSI';
