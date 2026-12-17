import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utilities/classNames'
import type { UserAccountStatusFilterValue } from '../types/userAccount.types'

const ALL_STATUSES = 'all'

interface UserAccountStatusFilterProps {
  value: UserAccountStatusFilterValue
  onChange: (status: UserAccountStatusFilterValue) => void
  className?: string
}

/** List filter by whether the account can sign in (the backend's `isActive` query parameter). */
export function UserAccountStatusFilter({ value, onChange, className }: UserAccountStatusFilterProps) {
  return (
    <Select
      value={value || ALL_STATUSES}
      onValueChange={(next) => onChange(next === ALL_STATUSES ? '' : (next as UserAccountStatusFilterValue))}
    >
      <SelectTrigger aria-label="Filter by status" className={cn('w-full bg-background', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL_STATUSES}>All statuses</SelectItem>
        <SelectItem value="active">Active</SelectItem>
        <SelectItem value="inactive">Deactivated</SelectItem>
      </SelectContent>
    </Select>
  )
}
