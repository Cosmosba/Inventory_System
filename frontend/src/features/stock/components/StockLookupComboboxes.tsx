import { useState } from 'react'
import { LookupCombobox } from '@/components/forms/LookupCombobox'
import type { OrganisationLookupComboboxProps } from '@/features/organisation-lookups'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import {
  useStockCategoryLookup,
  useStockCategoryOption,
  useStockItemLookup,
  useStockItemOption,
} from '../hooks/useStockLookups'

export type StockLookupComboboxProps = OrganisationLookupComboboxProps

/** Picks a stock item by internal id; searches the backend (name or SKU) while open. */
export function StockItemCombobox({ placeholder, ...props }: StockLookupComboboxProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search)
  const lookup = useStockItemLookup(debouncedSearch, isOpen)
  return (
    <LookupCombobox
      {...props}
      placeholder={placeholder ?? 'Select a stock item'}
      searchPlaceholder="Search by name or SKU"
      emptyMessage="No stock items match."
      options={lookup.data?.options ?? []}
      totalCount={lookup.data?.total}
      searchValue={search}
      onSearchChange={setSearch}
      isLoading={isOpen && (lookup.isFetching || search.trim() !== debouncedSearch.trim())}
      isError={lookup.isError}
      onOpenChange={setIsOpen}
    />
  )
}

/** Picks a category for stock: only non-serialized categories, which the backend accepts for stock items. */
export function StockCategoryCombobox({ placeholder, ...props }: StockLookupComboboxProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search)
  const lookup = useStockCategoryLookup(debouncedSearch, isOpen)
  return (
    <LookupCombobox
      {...props}
      placeholder={placeholder ?? 'Select a category'}
      searchPlaceholder="Search categories"
      emptyMessage="No stock categories match."
      options={lookup.data?.options ?? []}
      totalCount={lookup.data?.total}
      searchValue={search}
      onSearchChange={setSearch}
      isLoading={isOpen && (lookup.isFetching || search.trim() !== debouncedSearch.trim())}
      isError={lookup.isError}
      onOpenChange={setIsOpen}
    />
  )
}

interface FilterComboboxProps {
  /** The filtered record's id from the URL; '' for all. */
  value: string
  onChange: (id: string) => void
  className?: string
}

/** Register filter by category; the name is loaded by id so a filter from a link is labelled too. */
export function StockCategoryFilterCombobox({ value, onChange, className }: FilterComboboxProps) {
  const selected = useStockCategoryOption(value)
  return (
    <StockCategoryCombobox
      value={value}
      onSelect={(option) => onChange(option?.value ?? '')}
      selectedOption={selected.data ?? null}
      placeholder="All categories"
      noneLabel="All categories"
      aria-label="Filter by category"
      className={className}
    />
  )
}

/** Ledger filter by stock item. */
export function StockItemFilterCombobox({ value, onChange, className }: FilterComboboxProps) {
  const selected = useStockItemOption(value)
  return (
    <StockItemCombobox
      value={value}
      onSelect={(option) => onChange(option?.value ?? '')}
      selectedOption={selected.data ?? null}
      placeholder="All stock items"
      noneLabel="All stock items"
      aria-label="Filter by stock item"
      className={className}
    />
  )
}
