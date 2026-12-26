export type ValidityInput = { kind: 'save'; value: string } | { kind: 'invalid' } | { kind: 'unchanged' }

/**
 * Interprète la saisie d'une date de validité. Un champ date incomplet renvoie une valeur
 * vide : il ne doit jamais effacer la date enregistrée (le retrait est une action à part).
 */
export function readValidityInput(value: string, valid: boolean, current: string): ValidityInput {
  if (!valid) return { kind: 'invalid' }
  if (value === '' || value === current) return { kind: 'unchanged' }
  return { kind: 'save', value }
}
