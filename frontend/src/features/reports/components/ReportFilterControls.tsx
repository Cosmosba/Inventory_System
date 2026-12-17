import { TableSearchInput } from '@/components/data-table/TableSearchInput'
import { DateRangeFilter } from '@/components/forms/DateRangeFilter'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ASSET_CONDITION_PRESENTATION, ASSET_CONDITIONS, ASSET_STATUS_PRESENTATION, ASSET_STATUSES, AssetCategoryFilterCombobox } from '@/features/assets'
import { MAINTENANCE_STATUS_PRESENTATION, MAINTENANCE_STATUSES } from '@/features/maintenance'
import { DepartmentFilterCombobox, EmployeeFilterCombobox, LocationFilterCombobox } from '@/features/organisation-lookups'
import { PURCHASE_STATUS_PRESENTATION, PURCHASE_STATUSES, VendorFilterCombobox } from '@/features/purchasing'
import { StockItemFilterCombobox } from '@/features/stock'
import { DEFAULT_WARRANTY_DAYS, WARRANTY_DAY_OPTIONS, type ReportFilterKind } from '../catalogue/reportFilters'
import { ASSIGNMENT_STATE_LABELS } from '../formatting/reportPresentation'
import type { ReportFilterState } from '../hooks/useReportFilters'

const ALL = 'all'
const FIELD_CLASS = 'sm:w-52'

function EnumSelect({
  value,
  options,
  allLabel,
  ariaLabel,
  onChange,
}: {
  value: string
  options: readonly { value: string; label: string }[]
  allLabel: string
  ariaLabel: string
  onChange: (value: string) => void
}) {
  return (
    <Select value={value || ALL} onValueChange={(next) => onChange(next === ALL ? '' : next)}>
      <SelectTrigger aria-label={ariaLabel} className={`w-full bg-background ${FIELD_CLASS}`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{allLabel}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function WarrantyDaysSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const current = value || String(DEFAULT_WARRANTY_DAYS)
  const options = WARRANTY_DAY_OPTIONS.map(String)
  if (!options.includes(current)) options.push(current)
  return (
    <Select value={current} onValueChange={(next) => onChange(next === String(DEFAULT_WARRANTY_DAYS) ? '' : next)}>
      <SelectTrigger aria-label="Warranty ends within" className={`w-full bg-background ${FIELD_CLASS}`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options
          .map(Number)
          .sort((a, b) => a - b)
          .map((days) => (
            <SelectItem key={days} value={String(days)}>
              Ending within {days} days
            </SelectItem>
          ))}
      </SelectContent>
    </Select>
  )
}

const optionsOf = <T extends string>(values: readonly T[], labels: Record<T, { label: string }>) =>
  values.map((value) => ({ value, label: labels[value].label }))

/** The controls of the given report filters that the user may use, bound to the URL state. */
export function ReportFilterControls({ kinds, filters }: { kinds: readonly ReportFilterKind[]; filters: ReportFilterState }) {
  return (
    <>
      {kinds.filter(filters.isAvailable).map((kind) => {
        switch (kind) {
          case 'dateRange':
            return (
              <DateRangeFilter
                key={kind}
                from={filters.value('dateFrom')}
                to={filters.value('dateTo')}
                fromLabel="From date"
                toLabel="To date"
                onChange={(bound, value) => filters.setValue(bound === 'from' ? 'dateFrom' : 'dateTo', value)}
              />
            )
          case 'warrantyDays':
            return <WarrantyDaysSelect key={kind} value={filters.value('days')} onChange={(value) => filters.setValue('days', value)} />
          case 'assetCategory':
            return (
              <AssetCategoryFilterCombobox
                key={kind}
                value={filters.value('categoryId')}
                onChange={(value) => filters.setValue('categoryId', value)}
                className={FIELD_CLASS}
              />
            )
          case 'department':
            return (
              <DepartmentFilterCombobox
                key={kind}
                value={filters.value('departmentId')}
                onChange={(value) => filters.setValue('departmentId', value)}
                className={FIELD_CLASS}
              />
            )
          case 'location':
            return (
              <LocationFilterCombobox
                key={kind}
                value={filters.value('locationId')}
                onChange={(value) => filters.setValue('locationId', value)}
                className={FIELD_CLASS}
              />
            )
          case 'employee':
            return (
              <EmployeeFilterCombobox
                key={kind}
                value={filters.value('employeeId')}
                onChange={(value) => filters.setValue('employeeId', value)}
                className={FIELD_CLASS}
              />
            )
          case 'vendor':
            return (
              <VendorFilterCombobox
                key={kind}
                value={filters.value('vendorId')}
                onChange={(value) => filters.setValue('vendorId', value)}
                className={FIELD_CLASS}
              />
            )
          case 'stockItem':
            return (
              <StockItemFilterCombobox
                key={kind}
                value={filters.value('stockItemId')}
                onChange={(value) => filters.setValue('stockItemId', value)}
                className={FIELD_CLASS}
              />
            )
          case 'assetStatus':
            return (
              <EnumSelect
                key={kind}
                value={filters.value('status')}
                options={optionsOf(ASSET_STATUSES, ASSET_STATUS_PRESENTATION)}
                allLabel="All statuses"
                ariaLabel="Filter by asset status"
                onChange={(value) => filters.setValue('status', value)}
              />
            )
          case 'assetCondition':
            return (
              <EnumSelect
                key={kind}
                value={filters.value('condition')}
                options={optionsOf(ASSET_CONDITIONS, ASSET_CONDITION_PRESENTATION)}
                allLabel="All conditions"
                ariaLabel="Filter by condition"
                onChange={(value) => filters.setValue('condition', value)}
              />
            )
          case 'purchaseStatus':
            return (
              <EnumSelect
                key={kind}
                value={filters.value('status')}
                options={optionsOf(PURCHASE_STATUSES, PURCHASE_STATUS_PRESENTATION)}
                allLabel="All statuses"
                ariaLabel="Filter by purchase status"
                onChange={(value) => filters.setValue('status', value)}
              />
            )
          case 'maintenanceStatus':
            return (
              <EnumSelect
                key={kind}
                value={filters.value('status')}
                options={optionsOf(MAINTENANCE_STATUSES, MAINTENANCE_STATUS_PRESENTATION)}
                allLabel="All statuses"
                ariaLabel="Filter by maintenance status"
                onChange={(value) => filters.setValue('status', value)}
              />
            )
          case 'assignmentState':
            return (
              <EnumSelect
                key={kind}
                value={filters.value('state') === 'all' ? '' : filters.value('state')}
                options={[
                  { value: 'open', label: ASSIGNMENT_STATE_LABELS.open },
                  { value: 'closed', label: ASSIGNMENT_STATE_LABELS.closed },
                ]}
                allLabel={ASSIGNMENT_STATE_LABELS.all}
                ariaLabel="Filter by assignment state"
                onChange={(value) => filters.setValue('state', value)}
              />
            )
          case 'technician':
            return (
              <TableSearchInput
                key={kind}
                value={filters.value('technician')}
                onSearchChange={(value) => filters.setValue('technician', value)}
                label="Technician (exact name)"
                maxLength={150}
                className="sm:w-64"
              />
            )
          default:
            return null
        }
      })}
    </>
  )
}
