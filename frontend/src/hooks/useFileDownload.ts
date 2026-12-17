import { useMutation } from '@tanstack/react-query'
import type { DownloadedFile } from '@/lib/api/apiClient'
import { saveDownloadedFile } from '@/lib/files/saveDownloadedFile'

export interface FileDownloadRequest {
  fetchFile: () => Promise<DownloadedFile | null>
  /** Used only when the response names no file. */
  fallbackFilename: string
}

/**
 * Downloads a file from the API and hands it to the browser. Runs as a
 * mutation, so the session-expiry handling applies and a download is never
 * retried automatically. Resolves to the saved filename, or null when the
 * backend had nothing to send (204).
 */
export function useFileDownload() {
  return useMutation({
    mutationFn: async ({ fetchFile, fallbackFilename }: FileDownloadRequest): Promise<string | null> => {
      const file = await fetchFile()
      return file ? saveDownloadedFile(file, fallbackFilename) : null
    },
  })
}
