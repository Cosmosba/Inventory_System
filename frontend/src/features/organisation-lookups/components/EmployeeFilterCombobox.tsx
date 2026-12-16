import { useEmployeeOption } from '../hooks/useEmployeeOption'
import { EmployeeCombobox } from './OrganisationLookupCombobox'

interface EmployeeFilterComboboxProps {
  /** The filtered employee's id from the URL; '' for all employees. */
  value: string
  onChange: (employeeId: string) => void
  className?: string
}

/**
 * List filter by employee (any status, so past recipients can be found).
 * The name is loaded by id, so a filter that arrives through a link is
 * labelled too.
 */
export function EmployeeFilterCombobox({ value, onChange, className }: EmployeeFilterComboboxProps) {
  const selected = useEmployeeOption(value)
  return (
    <EmployeeCombobox
      value={value}
      onSelect={(option) => onChange(option?.value ?? '')}
      selectedOption={selected.data ?? null}
      placeholder="All employees"
      noneLabel="All employees"
      aria-label="Filter by employee"
      className={className}
    />
  )
}
