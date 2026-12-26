import type { ReactNode } from 'react'
import { Lock } from 'lucide-react'

/** Désactive tous les champs et boutons enfants quand l'utilisateur n'a pas la permission d'écrire.
 *  Confort d'affichage seulement : la base refuse l'écriture de toute façon. */
export function ReadOnlyFieldset({ readOnly, children }: { readOnly: boolean; children: ReactNode }): JSX.Element {
  return (
    <fieldset disabled={readOnly} className="min-w-0 [&_button:disabled]:cursor-not-allowed [&_button:disabled]:opacity-50">
      {readOnly && (
        <p className="mx-5 mt-3 flex items-center gap-2 text-[12px] text-gray-500">
          <Lock size={13} className="shrink-0" /> Lecture seule : votre rôle ne permet pas de modifier.
        </p>
      )}
      {children}
    </fieldset>
  )
}
