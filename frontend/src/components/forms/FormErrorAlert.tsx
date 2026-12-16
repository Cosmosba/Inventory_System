import { CircleAlert } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'

interface FormErrorAlertProps {
  /** The message to show; nothing is rendered when empty. */
  message: string | null | undefined
  title?: string
}

/**
 * Form-level error (as opposed to a field error): wrong credentials, a
 * business-rule rejection, an unreachable server. Announced to screen readers.
 */
export function FormErrorAlert({ message, title }: FormErrorAlertProps) {
  if (!message) return null
  return (
    <Alert variant="destructive" role="alert" className="border-destructive/30 bg-destructive/5">
      <CircleAlert aria-hidden />
      {title ? <AlertTitle>{title}</AlertTitle> : null}
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  )
}
