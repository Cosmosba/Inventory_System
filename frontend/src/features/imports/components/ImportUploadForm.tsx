import { useRef, useState, type FormEvent } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { FileSpreadsheet, Upload } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { FormControlField } from '@/components/forms/FormControlField'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import { FormSelectField } from '@/components/forms/FormSelectField'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { getErrorMessage, isApiError } from '@/lib/api/apiError'
import { IMPORT_CATEGORY_PRESENTATION, formatFileSize, isImportCategory } from '../formatting/importPresentation'
import { IMPORT_ACCEPT_ATTRIBUTE } from '../rules/importLimits'
import {
  getImportUploadFormDefaults,
  importUploadFormSchema,
  isUploadCategoryError,
  type ImportUploadFormValues,
} from '../schemas/importUploadFormSchema'
import { IMPORT_CATEGORIES, type ImportCategory } from '../types/import.types'
import { ImportColumnGuide } from './ImportColumnGuide'

export type ImportUploadPhase = 'idle' | 'uploading' | 'validating'

interface ImportUploadFormProps {
  initialCategory: string
  phase: ImportUploadPhase
  onSubmit: (values: { category: ImportCategory; file: File }) => Promise<void>
  onCancel: () => void
}

const CATEGORY_OPTIONS = IMPORT_CATEGORIES.map((category) => ({
  value: category,
  label: IMPORT_CATEGORY_PRESENTATION[category].label,
}))

/** The message for an upload the backend refused because of the file (size, type, content, row count). */
function getFileRejection(error: unknown): string | null {
  if (!isApiError(error)) return null
  if (error.status === 413) {
    return error.code === 'FILE_TOO_LARGE' ? error.message : 'The file is larger than the server accepts (10 MB).'
  }
  if (error.status === 415 || error.status === 422) return error.message
  if (error.status === 400 && (error.code === 'NO_FILE' || error.code === 'UNEXPECTED_FIELD')) return error.message
  return null
}

/**
 * Step 1 of an import: choose the import type and the workbook. Submitting
 * uploads it (stored as a batch; nothing is imported) and checks its rows.
 */
export function ImportUploadForm({ initialCategory, phase, onSubmit, onCancel }: ImportUploadFormProps) {
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<ImportUploadFormValues>({
    resolver: zodResolver(importUploadFormSchema),
    defaultValues: getImportUploadFormDefaults(initialCategory),
  })
  const category = useWatch({ control: form.control, name: 'category' })
  const file = useWatch({ control: form.control, name: 'file' })
  const fileInput = useRef<HTMLInputElement | null>(null)
  const isPending = phase !== 'idle'

  // Guards against a second upload before the pending state reaches the button.
  const submitting = useRef(false)

  async function save(values: ImportUploadFormValues) {
    if (submitting.current || !values.file || !isImportCategory(values.category)) return
    submitting.current = true
    setFormError(null)
    try {
      await onSubmit({ category: values.category, file: values.file })
    } catch (error) {
      const fileRejection = getFileRejection(error)
      if (fileRejection) {
        form.setError('file', { type: 'server', message: fileRejection })
      } else if (isApiError(error) && isUploadCategoryError(error.code)) {
        form.setError('category', { type: 'server', message: error.message })
      } else {
        setFormError(getErrorMessage(error))
      }
    } finally {
      submitting.current = false
    }
  }

  const submit = (event: FormEvent<HTMLFormElement>) => void form.handleSubmit(save)(event)

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <FormErrorAlert message={formError} title="The workbook could not be uploaded" />
      <FieldGroup>
        <FormSelectField
          control={form.control}
          name="category"
          label="What does the workbook contain?"
          options={CATEGORY_OPTIONS}
          placeholder="Choose an import type"
          description={isImportCategory(category) ? IMPORT_CATEGORY_PRESENTATION[category].description : undefined}
          disabled={isPending}
        />
        <FormControlField
          control={form.control}
          name="file"
          label="Workbook"
          description="An Excel workbook (.xlsx) of at most 10 MB and 1,000 rows."
          render={({ id, field, invalid, describedBy }) => (
            <div className="space-y-2">
              <Input
                id={id}
                ref={(element) => {
                  fileInput.current = element
                  field.ref(element)
                }}
                name={field.name}
                type="file"
                accept={IMPORT_ACCEPT_ATTRIBUTE}
                disabled={isPending}
                onBlur={field.onBlur}
                onChange={(event) => {
                  field.onChange(event.target.files?.[0] ?? null)
                  if (event.target.files?.[0]) void form.trigger('file')
                }}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
                className="cursor-pointer file:mr-3 file:cursor-pointer"
              />
              {file ? (
                <p className="flex min-w-0 items-center gap-2 text-sm" aria-live="polite">
                  <FileSpreadsheet className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="truncate font-medium" title={file.name}>
                    {file.name}
                  </span>
                  <span className="shrink-0 text-muted-foreground">{formatFileSize(file.size)}</span>
                </p>
              ) : null}
            </div>
          )}
        />
      </FieldGroup>

      {isImportCategory(category) ? (
        <div className="rounded-lg border bg-muted/20 p-4">
          <ImportColumnGuide category={category} />
        </div>
      ) : null}

      <p className="rounded-md border bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
        Uploading stores the workbook as an import batch and checks every row. Nothing is imported until you
        review the results and confirm the import. Uploaded batches stay in the import history.
      </p>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? <Spinner /> : <Upload aria-hidden />}
          {phase === 'uploading' ? 'Uploading…' : phase === 'validating' ? 'Checking rows…' : 'Upload and check'}
        </Button>
      </div>
    </form>
  )
}
