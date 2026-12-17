import type { DownloadedFile } from '@/lib/api/apiClient'

/**
 * Hands a downloaded file to the browser as a download. The backend's own
 * filename is used; `fallbackFilename` only when the response named none.
 * The temporary object URL is released once the browser has taken the file.
 */
export function saveDownloadedFile(file: DownloadedFile, fallbackFilename: string): string {
  const filename = file.filename ?? fallbackFilename
  const url = URL.createObjectURL(file.blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    // Revoked on the next task: revoking synchronously can cancel the download in some browsers.
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }
  return filename
}
