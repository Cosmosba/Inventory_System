/**
 * Human-readable employee label: "First Last (EMP-001)", or "First Last" when
 * the employee has no employee number (it is optional). Never renders "(null)".
 */
export function formatEmployeeLabel(
  firstName: string,
  lastName: string,
  employeeNumber: string | null | undefined
): string {
  const name = `${firstName} ${lastName}`;
  return employeeNumber ? `${name} (${employeeNumber})` : name;
}
