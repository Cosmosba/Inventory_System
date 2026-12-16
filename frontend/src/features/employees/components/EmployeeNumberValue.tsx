/**
 * The official employee number, or "Not assigned" when the person has none
 * (it is optional). Nothing is substituted for a missing number.
 */
export function EmployeeNumberValue({ employeeNumber }: { employeeNumber: string | null }) {
  if (!employeeNumber) return <span className="text-muted-foreground">Not assigned</span>
  return <span className="font-mono text-[0.8125rem]">{employeeNumber}</span>
}
