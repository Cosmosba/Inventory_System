interface FormFieldLabelTextProps {
  label: string
  optional?: boolean
}

/** A field label, with "(optional)" appended for fields that may be left empty. */
export function FormFieldLabelText({ label, optional = false }: FormFieldLabelTextProps) {
  return (
    <>
      {label}
      {optional ? <span className="font-normal text-muted-foreground">(optional)</span> : null}
    </>
  )
}
