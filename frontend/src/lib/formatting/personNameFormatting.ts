/** A person record as the API returns it in lists and relations. */
export interface PersonName {
  firstName: string
  lastName: string
}

/** "First Last", for headings and running text. */
export function formatPersonName(person: PersonName): string {
  return `${person.firstName} ${person.lastName}`.trim()
}

/** "Last, First", for sorted lists and selectors (the backend orders employees by last name). */
export function formatPersonNameLastFirst(person: PersonName): string {
  return `${person.lastName}, ${person.firstName}`
}
