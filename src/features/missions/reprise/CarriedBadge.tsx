import { History } from 'lucide-react'

/** Pastille d'une preuve reprise d'une mission précédente (L1, documents.carried_from_document_id). */
export function CarriedBadge({ carriedFrom }: { carriedFrom: string | null | undefined }): JSX.Element | null {
  if (!carriedFrom) return null
  return (
    <span title="Preuve reprise de la mission précédente : vérifiez qu'elle est toujours d'actualité"
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gold-50 px-2 py-0.5 text-[10px] font-semibold text-gold-600">
      <History size={11} aria-hidden="true" /> Reprise
    </span>
  )
}
