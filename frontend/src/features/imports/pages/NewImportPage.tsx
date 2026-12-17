import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { EmptyState } from '@/components/feedback/EmptyState'
import { BackLink } from '@/components/layout/BackLink'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { RECORD_PATHS, ROUTE_PATHS } from '@/config/routePaths'
import { ImportUploadForm, type ImportUploadPhase } from '../components/ImportUploadForm'
import { useCreateImportBatch, useValidateImportBatch } from '../hooks/useImportMutations'
import { useImportPermissions } from '../hooks/useImportPermissions'
import type { ImportCategory } from '../types/import.types'

/**
 * /imports/new: upload a workbook. The upload is stored as a batch and its
 * rows are checked straight away; the batch page then shows the results.
 */
export function NewImportPage() {
  const permissions = useImportPermissions()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const create = useCreateImportBatch()
  const validate = useValidateImportBatch()
  const [phase, setPhase] = useState<ImportUploadPhase>('idle')

  async function upload({ category, file }: { category: ImportCategory; file: File }) {
    setPhase('uploading')
    let batchId: string
    try {
      batchId = (await create.mutateAsync({ category, file })).id
    } catch (error) {
      setPhase('idle')
      throw error
    }
    setPhase('validating')
    try {
      await validate.mutateAsync(batchId)
    } catch {
      toast.warning('The workbook was uploaded, but its rows could not be checked. Check them from the batch page.')
    }
    void navigate(RECORD_PATHS.importBatch(batchId))
  }

  return (
    <PageContainer>
      <BackLink to={ROUTE_PATHS.imports} label="Imports" />
      <PageHeader
        title="New import"
        description="Upload an Excel workbook. Its rows are checked first; you review the results before anything is imported."
      />
      {permissions.execute ? (
        <Card>
          <CardContent className="pt-6">
            <ImportUploadForm
              initialCategory={searchParams.get('category') ?? ''}
              phase={phase}
              onSubmit={upload}
              onCancel={() => void navigate(ROUTE_PATHS.imports)}
            />
          </CardContent>
        </Card>
      ) : (
        <EmptyState
          title="You cannot upload imports"
          description="Uploading and importing workbooks requires the import permission. Contact an administrator if you need it."
        />
      )}
    </PageContainer>
  )
}
