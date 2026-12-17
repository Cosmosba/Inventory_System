import { useId, useState } from 'react'
import { Check, Copy, KeyRound, TriangleAlert } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

interface TemporaryPasswordPanelProps {
  /** The password from the backend's successful response. Only rendered; never stored or logged. */
  password: string
  /** The account the password belongs to, e.g. its username. */
  accountLabel: string
}

type CopyState = 'idle' | 'copied' | 'failed'

/**
 * Shows a temporary password once, with a copy button and guidance on
 * sharing it. The component keeps no copy of the password: it renders the
 * prop, and the caller discards the response when the panel is dismissed.
 */
export function TemporaryPasswordPanel({ password, accountLabel }: TemporaryPasswordPanelProps) {
  const [copyState, setCopyState] = useState<CopyState>('idle')
  const passwordId = useId()

  async function copy() {
    try {
      // The Clipboard API exists only in secure contexts (HTTPS or localhost).
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(password)
      setCopyState('copied')
    } catch {
      setCopyState('failed')
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Alert className="border-amber-200 bg-amber-50 text-amber-950">
        <TriangleAlert aria-hidden />
        <AlertTitle>This password is shown only once</AlertTitle>
        <AlertDescription className="text-amber-950">
          It is not stored anywhere and cannot be shown again. Copy it or note it down before you leave or close this
          screen. If it is lost, reset the password to issue a new one.
        </AlertDescription>
      </Alert>

      <div className="flex flex-col gap-2">
        <p id={passwordId} className="text-sm font-medium">
          Temporary password for {accountLabel}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <output
            aria-labelledby={passwordId}
            data-testid="temporary-password"
            className="min-w-0 flex-1 select-all break-all rounded-md border bg-muted px-3 py-2 font-mono text-base tracking-wide"
          >
            {password}
          </output>
          <Button type="button" variant="outline" onClick={() => void copy()}>
            {copyState === 'copied' ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copyState === 'copied' ? 'Copied' : 'Copy password'}
          </Button>
        </div>
        <p role="status" className="min-h-5 text-sm text-muted-foreground">
          {copyState === 'copied'
            ? 'Password copied to the clipboard. Clear the clipboard once you have shared it.'
            : copyState === 'failed'
              ? 'The password could not be copied automatically. Select it and copy it manually.'
              : ''}
        </p>
      </div>

      <div className="rounded-lg border p-4 text-sm">
        <p className="flex items-center gap-2 font-medium">
          <KeyRound aria-hidden className="size-4" />
          Share it securely
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
          <li>Give it to the employee in person or through a channel only they can read.</li>
          <li>Do not send it in the same message as the username, and do not leave it written where others can see it.</li>
          <li>The employee must choose a new password the first time they sign in with it.</li>
        </ul>
      </div>
    </div>
  )
}
