import { Download } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useFileDownload } from '@/hooks/useFileDownload'
import { getErrorMessage } from '@/lib/api/apiError'
import { downloadImportTemplate } from '../api/importApi'
import { IMPORT_CATEGORY_PRESENTATION } from '../formatting/importPresentation'
import { IMPORT_MAX_ROWS } from '../rules/importLimits'
import type { ImportCategory } from '../types/import.types'

/** Downloads the backend's own template workbook for the import type. */
export function ImportTemplateDownloadButton({ category }: { category: ImportCategory }) {
  const download = useFileDownload()
  const label = IMPORT_CATEGORY_PRESENTATION[category].label
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={download.isPending}
      onClick={() =>
        download.mutate(
          { fetchFile: () => downloadImportTemplate(category), fallbackFilename: `import_template_${category}.xlsx` },
          {
            onSuccess: (filename) => {
              if (filename) toast.success(`Downloaded ${filename}.`)
            },
            onError: (error) => toast.error(`The template could not be downloaded. ${getErrorMessage(error)}`),
          },
        )
      }
    >
      {download.isPending ? <Spinner /> : <Download aria-hidden />}
      {download.isPending ? 'Downloading…' : `Download the ${label.toLowerCase()} template`}
    </Button>
  )
}

/**
 * The columns the backend reads for an import type, which are required, and
 * the rules worth knowing before uploading. Headers are matched ignoring case
 * and a trailing "*"; other columns are ignored with a warning.
 */
export function ImportColumnGuide({ category }: { category: ImportCategory }) {
  const presentation = IMPORT_CATEGORY_PRESENTATION[category]
  return (
    <section aria-labelledby="import-columns-heading" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 id="import-columns-heading" className="text-base font-semibold">
            {presentation.label}: expected columns
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            The first worksheet is read. Row 1 holds the column headers; each later row is one record (at most{' '}
            {IMPORT_MAX_ROWS.toLocaleString()} rows).
          </p>
        </div>
        <ImportTemplateDownloadButton category={category} />
      </div>
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm">
          <caption className="sr-only">Columns of the {presentation.label.toLowerCase()} import</caption>
          <thead className="bg-muted/60 text-left text-xs font-medium tracking-wide text-muted-foreground uppercase">
            <tr>
              <th scope="col" className="px-3 py-2">Column</th>
              <th scope="col" className="px-3 py-2">Required</th>
              <th scope="col" className="hidden px-3 py-2 sm:table-cell">Notes</th>
            </tr>
          </thead>
          <tbody>
            {presentation.columns.map((column) => (
              <tr key={column.header} className="border-t align-top">
                <th scope="row" className="px-3 py-2 text-left font-medium whitespace-nowrap">
                  {column.header}
                  {column.note ? <p className="mt-0.5 text-xs font-normal text-muted-foreground sm:hidden">{column.note}</p> : null}
                </th>
                <td className="px-3 py-2">{column.required ? 'Required' : <span className="text-muted-foreground">Optional</span>}</td>
                <td className="hidden px-3 py-2 text-muted-foreground sm:table-cell">{column.note ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        {presentation.notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
    </section>
  )
}
