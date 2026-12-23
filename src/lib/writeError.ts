/** Message d'un refus d'écriture : les règles métier de la base (P0001) sont rédigées pour l'utilisateur,
 *  le reste est technique et reste générique. */
export function writeErrorMessage(error: { code?: string; message: string } | null): string {
  if (error?.code === 'P0001') return error.message
  if (!error || error.code === '42501') return 'Votre rôle ne permet pas cette action.'
  return "L'enregistrement a échoué. Réessayez."
}
