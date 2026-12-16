import { Fragment } from 'react'
import { Link } from 'react-router'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import type { BreadcrumbEntry } from './layout.types'

interface PageBreadcrumbsProps {
  entries: readonly BreadcrumbEntry[]
}

/** Where the user is: e.g. Inventory › Assets. The last entry is the current page. */
export function PageBreadcrumbs({ entries }: PageBreadcrumbsProps) {
  if (entries.length === 0) return null
  return (
    <Breadcrumb>
      <BreadcrumbList className="flex-nowrap">
        {entries.map((entry, index) => {
          const isCurrent = index === entries.length - 1
          return (
            <Fragment key={`${entry.label}-${index}`}>
              {/* Small screens show only the current page, so separators are hidden there too. */}
              {index > 0 ? <BreadcrumbSeparator className="hidden sm:inline-flex" /> : null}
              <BreadcrumbItem className={isCurrent ? 'min-w-0' : 'hidden sm:inline-flex'}>
                {isCurrent ? (
                  <BreadcrumbPage className="truncate font-medium">{entry.label}</BreadcrumbPage>
                ) : entry.path ? (
                  <BreadcrumbLink asChild>
                    <Link to={entry.path}>{entry.label}</Link>
                  </BreadcrumbLink>
                ) : (
                  <span>{entry.label}</span>
                )}
              </BreadcrumbItem>
            </Fragment>
          )
        })}
      </BreadcrumbList>
    </Breadcrumb>
  )
}
