import type { LucideIcon } from 'lucide-react'
import { MoreHorizontal } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export type RowAction =
  | { id: string; label: string; icon: LucideIcon; to: string }
  | { id: string; label: string; icon: LucideIcon; onSelect: () => void; destructive?: boolean }

interface RowActionsMenuProps {
  /** Accessible name of the menu button, e.g. "Actions for Finance". */
  label: string
  /** Only the actions the user may perform; the caller filters by permission. */
  actions: readonly RowAction[]
}

/** The "⋯" menu at the end of a table row. */
export function RowActionsMenu({ label, actions }: RowActionsMenuProps) {
  if (actions.length === 0) return null
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={label} className="text-muted-foreground">
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        {actions.map((action) => {
          const Icon = action.icon
          return 'to' in action ? (
            <DropdownMenuItem key={action.id} asChild>
              <Link to={action.to}>
                <Icon aria-hidden />
                {action.label}
              </Link>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              key={action.id}
              onSelect={action.onSelect}
              variant={action.destructive ? 'destructive' : 'default'}
            >
              <Icon aria-hidden />
              {action.label}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
