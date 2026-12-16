import { useId } from 'react'
import { Controller, type Control, type FieldValues, type Path } from 'react-hook-form'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { FormFieldLabelText } from './FormFieldLabelText'

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

export interface FormSelectFieldProps<TFieldValues extends FieldValues> {
  control: Control<TFieldValues>
  name: Path<TFieldValues>
  label: string
  options: readonly SelectOption[]
  placeholder?: string
  description?: string
  disabled?: boolean
  /** Marks the field as optional in its label. */
  optional?: boolean
}

/**
 * A labelled single-choice select bound to React Hook Form. Options come from
 * the caller (for example an enum or a lookup list loaded from the API).
 */
export function FormSelectField<TFieldValues extends FieldValues>({
  control,
  name,
  label,
  options,
  placeholder = 'Select…',
  description,
  disabled,
  optional = false,
}: FormSelectFieldProps<TFieldValues>) {
  const triggerId = useId()
  const descriptionId = `${triggerId}-description`
  const errorId = `${triggerId}-error`

  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid || undefined}>
          <FieldLabel htmlFor={triggerId}>
            <FormFieldLabelText label={label} optional={optional} />
          </FieldLabel>
          <Select
            name={field.name}
            value={(field.value as string | undefined) ?? ''}
            onValueChange={field.onChange}
            disabled={disabled}
          >
            <SelectTrigger
              id={triggerId}
              ref={field.ref}
              onBlur={field.onBlur}
              aria-invalid={fieldState.invalid || undefined}
              aria-describedby={
                [description ? descriptionId : null, fieldState.error ? errorId : null].filter(Boolean).join(' ') ||
                undefined
              }
              className="w-full"
            >
              <SelectValue placeholder={placeholder} />
            </SelectTrigger>
            <SelectContent>
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value} disabled={option.disabled}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {description ? <FieldDescription id={descriptionId}>{description}</FieldDescription> : null}
          <FieldError id={errorId} errors={[fieldState.error]} />
        </Field>
      )}
    />
  )
}
