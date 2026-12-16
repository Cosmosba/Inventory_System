import { useEffect } from 'react'
import { formatDocumentTitle } from '@/config/appConfig'

/** Sets the browser tab title, e.g. "Dashboard · Green Inventory". */
export function useDocumentTitle(pageTitle: string | undefined): void {
  useEffect(() => {
    document.title = formatDocumentTitle(pageTitle)
  }, [pageTitle])
}
