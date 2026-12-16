import { Building2, MapPin, UserRound, type LucideIcon } from 'lucide-react'
import { formatPersonName } from '@/lib/formatting/personNameFormatting'
import type { Asset } from '../types/asset.types'

function HolderLine({ icon: Icon, kind, name, muted = false }: { icon: LucideIcon; kind: string; name: string; muted?: boolean }) {
  return (
    <p className={muted ? 'flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground' : 'flex min-w-0 items-center gap-1.5'}>
      <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      <span className="sr-only">{kind}: </span>
      <span className="truncate" title={`${kind}: ${name}`}>
        {name}
      </span>
    </p>
  )
}

/**
 * Who holds the asset, for the register: the employee of an open
 * assignment, otherwise the responsible department; then the location.
 * The kind of holder is always conveyed (icon, tooltip and screen-reader
 * text), so an employee is never mistaken for a department.
 */
export function AssetHolderSummary({ asset }: { asset: Asset }) {
  if (!asset.currentAssignee && !asset.currentDepartment && !asset.currentLocation) {
    return <span className="text-muted-foreground">—</span>
  }
  return (
    <div className="min-w-0 max-w-60">
      {asset.currentAssignee ? (
        <HolderLine icon={UserRound} kind="Employee" name={formatPersonName(asset.currentAssignee)} />
      ) : asset.currentDepartment ? (
        <HolderLine icon={Building2} kind="Department" name={asset.currentDepartment.name} />
      ) : null}
      {asset.currentLocation ? (
        <HolderLine icon={MapPin} kind="Location" name={asset.currentLocation.name} muted />
      ) : null}
    </div>
  )
}
