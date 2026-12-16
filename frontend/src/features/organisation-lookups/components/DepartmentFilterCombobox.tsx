import { useDepartmentOption } from '../hooks/useDepartmentOption'
import { DepartmentCombobox } from './OrganisationLookupCombobox'

interface DepartmentFilterComboboxProps {
  /** The filtered department's id from the URL; '' for all departments. */
  value: string
  onChange: (departmentId: string) => void
  className?: string
}

/**
 * List filter by department. The department's name is loaded by id, so a
 * filter that arrives through a link (e.g. ?departmentId=…) is labelled too.
 */
export function DepartmentFilterCombobox({ value, onChange, className }: DepartmentFilterComboboxProps) {
  const selected = useDepartmentOption(value)
  return (
    <DepartmentCombobox
      value={value}
      onSelect={(option) => onChange(option?.value ?? '')}
      selectedOption={selected.data ?? null}
      placeholder="All departments"
      noneLabel="All departments"
      aria-label="Filter by department"
      className={className}
    />
  )
}
