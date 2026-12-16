import { useId, type ReactNode } from 'react'
import {
  Controller,
  type Control,
  type ControllerRenderProps,
  type FieldValues,
  type Path,
} from 'react-hook-form'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { FormFieldLabelText } from './FormFieldLabelText'

export interface FormControlRenderProps<TFieldValues extends FieldValues> {
  id: string
  field: ControllerRenderProps<TFieldValues, Path<TFieldValues>>
  invalid: boolean
  describedBy: string | undefined
}

interface FormControlFieldProps<TFieldValues extends FieldValues> {
  control: Control<TFieldValues>
  name: Path<TFieldValues>
  label: string
  description?: ReactNode
  /** Marks the field as optional in its label. */
  optional?: boolean
  /** Renders the input itself; receives the id, field binding and ARIA wiring to apply. */
  render: (props: FormControlRenderProps<TFieldValues>) => ReactNode
}

/**
 * A labelled form field bound to React Hook Form whose control is supplied by
 * the caller (a lookup combobox, a textarea, …). It provides the same label,
 * description and error layout as FormTextField.
 */
export function FormControlField<TFieldValues extends FieldValues>({
  control,
  name,
  label,
  description,
  optional = false,
  render,
}: FormControlFieldProps<TFieldValues>) {
  const controlId = useId()
  const descriptionId = `${controlId}-description`
  const errorId = `${controlId}-error`

  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const describedBy =
          [description ? descriptionId : null, fieldState.error ? errorId : null].filter(Boolean).join(' ') || undefined
        return (
          <Field data-invalid={fieldState.invalid || undefined}>
            <FieldLabel htmlFor={controlId}>
              <FormFieldLabelText label={label} optional={optional} />
            </FieldLabel>
            {render({ id: controlId, field, invalid: fieldState.invalid, describedBy })}
            {description ? <FieldDescription id={descriptionId}>{description}</FieldDescription> : null}
            <FieldError id={errorId} errors={[fieldState.error]} />
          </Field>
        )
      }}
    />
  )
}
