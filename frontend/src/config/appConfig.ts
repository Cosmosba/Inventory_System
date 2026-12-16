/** Application identity shown in the browser tab, sidebar and login page. */
export const APP_NAME = 'Green Inventory'
export const APP_FULL_NAME = 'Green Inventory Management System'
export const APP_TAGLINE = 'IT asset, stock and procurement records for internal teams.'

/** Builds the browser tab title for a page, e.g. "Dashboard · Green Inventory". */
export function formatDocumentTitle(pageTitle?: string): string {
  return pageTitle ? `${pageTitle} · ${APP_NAME}` : APP_NAME
}
