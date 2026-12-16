import type { ComponentProps } from 'react'
import type { Control, FieldValues, Path } from 'react-hook-form'
import { Textarea } from '@/components/ui/textarea'
import { FormControlField } from './FormControlField'

type NativeTextareaProps = Omit<
  ComponentProps<typeof Textarea>,
  'name' | 'defaultValue' | 'value' | 'onChange' | 'onBlur' | 'id'
>

interface FormTextareaFieldProps<TFieldValues extends FieldValues> extends NativeTextareaProps {
  control: Control<TFieldValues>
  name: Path<TFieldValues>
  label: string
  description?: string
  optional?: boolean
}

/** A labelled multi-line text input bound to React Hook Form (notes, reasons). */
export function FormTextareaField<TFieldValues extends FieldValues>({
  control,
  name,
  label,
  description,
  optional,
  ...textareaProps
}: FormTextareaFieldProps<TFieldValues>) {
  return (
    <FormControlField
      control={control}
      name={name}
      label={label}
      description={description}
      optional={optional}
      render={({ id, field, invalid, describedBy }) => (
        <Textarea
          {...textareaProps}
          {...field}
          value={(field.value as string | undefined) ?? ''}
          id={id}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
        />
      )}
    />
  )
}
