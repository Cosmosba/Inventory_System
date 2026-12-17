import { StatusBadge } from '@/components/data-display/StatusBadge'
import { IMPORT_BATCH_STATUS_PRESENTATION, IMPORT_ROW_STATUS_PRESENTATION } from '../formatting/importPresentation'
import type { ImportBatchStatus, ImportRowStatus } from '../types/import.types'

export function ImportBatchStatusBadge({ status, className }: { status: ImportBatchStatus; className?: string }) {
  const presentation = IMPORT_BATCH_STATUS_PRESENTATION[status]
  return <StatusBadge label={presentation.label} tone={presentation} className={className} />
}

export function ImportRowStatusBadge({ status, className }: { status: ImportRowStatus; className?: string }) {
  const presentation = IMPORT_ROW_STATUS_PRESENTATION[status]
  return <StatusBadge label={presentation.label} tone={presentation} className={className} />
}

const VALIDATION_TONES = {
  VALID: { label: 'Valid', badgeClassName: 'border-emerald-200 bg-emerald-50 text-emerald-800', dotClassName: 'bg-emerald-500' },
  WARNING: { label: 'Valid, with warnings', badgeClassName: 'border-amber-200 bg-amber-50 text-amber-800', dotClassName: 'bg-amber-500' },
  INVALID: { label: 'Has errors', badgeClassName: 'border-red-200 bg-red-50 text-red-800', dotClassName: 'bg-red-500' },
} as const

/** A row's validation result: valid, valid with warnings, or with errors (which block the import). */
export function ImportValidationBadge({ status, hasWarnings }: { status: 'VALID' | 'INVALID'; hasWarnings: boolean }) {
  const tone = status === 'INVALID' ? VALIDATION_TONES.INVALID : hasWarnings ? VALIDATION_TONES.WARNING : VALIDATION_TONES.VALID
  return <StatusBadge label={tone.label} tone={tone} />
}
