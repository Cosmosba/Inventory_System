import { useId, type ComponentProps } from 'react'
import { Controller, type Control, type FieldValues, type Path } from 'react-hook-form'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { FormFieldLabelText } from './FormFieldLabelText'
import { PasswordInput } from './PasswordInput'

type NativeInputProps = Omit<
  ComponentProps<typeof Input>,
  'name' | 'defaultValue' | 'value' | 'onChange' | 'onBlur' | 'id'
>

export interface FormTextFieldProps<TFieldValues extends FieldValues> extends NativeInputProps {
  control: Control<TFieldValues>
  name: Path<TFieldValues>
  label: string
  description?: string
  /** Marks the field as optional in its label. */
  optional?: boolean
}

/**
 * A labelled text input bound to React Hook Form, with its description and
 * validation message linked for screen readers. `type="password"` renders the
 * masked PasswordInput with a show/hide toggle.
 */
export function FormTextField<TFieldValues extends FieldValues>({
  control,
  name,
  label,
  description,
  optional = false,
  type = 'text',
  ...inputProps
}: FormTextFieldProps<TFieldValues>) {
  const inputId = useId()
  const descriptionId = `${inputId}-description`
  const errorId = `${inputId}-error`

  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const describedBy = [description ? descriptionId : null, fieldState.error ? errorId : null]
          .filter(Boolean)
          .join(' ')
        const boundProps = {
          ...inputProps,
          ...field,
          value: (field.value as string | undefined) ?? '',
          id: inputId,
          'aria-invalid': fieldState.invalid || undefined,
          'aria-describedby': describedBy || undefined,
        }
        return (
          <Field data-invalid={fieldState.invalid || undefined}>
            <FieldLabel htmlFor={inputId}>
              <FormFieldLabelText label={label} optional={optional} />
            </FieldLabel>
            {type === 'password' ? <PasswordInput {...boundProps} /> : <Input {...boundProps} type={type} />}
            {description ? <FieldDescription id={descriptionId}>{description}</FieldDescription> : null}
            <FieldError id={errorId} errors={[fieldState.error]} />
          </Field>
        )
      }}
    />
  )
}
