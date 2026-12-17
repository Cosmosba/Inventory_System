import { useEffect, useRef, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { RefreshCw, TriangleAlert } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { Link } from 'react-router'
import { DetailList } from '@/components/data-display/DetailList'
import { FormControlField } from '@/components/forms/FormControlField'
import { FormErrorAlert } from '@/components/forms/FormErrorAlert'
import { FormSelectField } from '@/components/forms/FormSelectField'
import { FormTextField } from '@/components/forms/FormTextField'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { Spinner } from '@/components/ui/spinner'
import { RECORD_PATHS } from '@/config/routePaths'
import { EmployeeStatusBadge, getEmployeeStatusLabel, useEmployeeDetails, type EmployeeDetails } from '@/features/employees'
import { ActiveEmployeeCombobox } from '@/features/organisation-lookups'
import { getErrorMessage, isApiError } from '@/lib/api/apiError'
import { applyServerFieldErrors } from '@/lib/forms/applyServerFieldErrors'
import { formatPersonName, formatPersonNameLastFirst } from '@/lib/formatting/personNameFormatting'
import { ASSIGNABLE_ROLES, isUncertainWriteResult } from '../rules/userAccountRules'
import {
  CREATE_USER_ACCOUNT_FORM_FIELDS,
  createUserAccountSchema,
  getCreateUserAccountDefaults,
  toCreateUserAccountRequest,
  type CreateUserAccountFormValues,
} from '../schemas/createUserAccountSchema'
import type { CreateUserAccountRequest } from '../types/userAccount.types'

/**
 * 409 conflicts of POST /api/users carry no error code, only these messages
 * (server/src/controllers/userController.ts), so they are matched by text to
 * show them on the right field. Any other message is shown above the form.
 */
const CONFLICT_FIELDS: Record<string, keyof CreateUserAccountFormValues> = {
  'This employee already has a user account.': 'employeeId',
  'Username is already taken.': 'username',
  'An account with this email address already exists.': 'email',
}

/** After a create whose outcome is unknown: unchecked, or what the check of the employee's account found. */
type UncertainState =
  | { status: 'unchecked'; username: string }
  | { status: 'checking'; username: string }
  | { status: 'checkFailed'; username: string; message: string }
  | { status: 'created' | 'otherAccount'; username: string; accountId: string; accountUsername: string }

interface CreateUserAccountFormProps {
  /** Preselected employee, e.g. from the employee's page; '' for none. */
  initialEmployeeId: string
  isPending: boolean
  /** Sends the request; rejects with the API error when it fails. */
  onSubmit: (request: CreateUserAccountRequest) => Promise<void>
  onCancel: () => void
}

/** The eligibility of the chosen employee, from GET /api/employees/:id. */
function getEligibility(employee: EmployeeDetails | undefined): 'eligible' | 'inactive' | 'hasAccount' | 'unknown' {
  if (!employee) return 'unknown'
  if (employee.user) return 'hasAccount'
  if (employee.status !== 'ACTIVE') return 'inactive'
  return 'eligible'
}

/**
 * Creates an account for an existing, active employee. Employees are never
 * created here: the employee is chosen from the register, and its record is
 * loaded to check that it is active and has no account yet. The backend
 * checks both again when the account is created.
 */
export function CreateUserAccountForm({ initialEmployeeId, isPending, onSubmit, onCancel }: CreateUserAccountFormProps) {
  const [formError, setFormError] = useState<string | null>(null)
  const [uncertain, setUncertain] = useState<UncertainState | null>(null)
  const [notCreatedConfirmed, setNotCreatedConfirmed] = useState(false)
  const form = useForm<CreateUserAccountFormValues>({
    resolver: zodResolver(createUserAccountSchema),
    defaultValues: getCreateUserAccountDefaults(initialEmployeeId),
  })
  const employeeId = useWatch({ control: form.control, name: 'employeeId' })
  const employeeQuery = useEmployeeDetails(employeeId, { enabled: employeeId !== '' })
  const employee = employeeQuery.data?.id === employeeId ? employeeQuery.data : undefined
  const eligibility = getEligibility(employee)

  // Suggest the employee's email address unless the user has typed another one.
  const prefilledEmailRef = useRef('')
  useEffect(() => {
    if (!employee) return
    const current = form.getValues('email')
    if (current === '' || current === prefilledEmailRef.current) {
      form.setValue('email', employee.email, { shouldValidate: form.formState.isSubmitted })
      prefilledEmailRef.current = employee.email
    }
  }, [employee, form])

  // Set synchronously, so a second submit (Enter pressed twice, a double click) cannot start a second create.
  const inFlightRef = useRef(false)

  async function createAccount(values: CreateUserAccountFormValues) {
    if (inFlightRef.current || isPending || eligibility !== 'eligible' || uncertain !== null) return
    inFlightRef.current = true
    setFormError(null)
    setNotCreatedConfirmed(false)
    try {
      await onSubmit(toCreateUserAccountRequest(values))
    } catch (error) {
      if (isUncertainWriteResult(error)) {
        // The account may exist: never resend automatically; the user checks first.
        setUncertain({ status: 'unchecked', username: values.username })
        return
      }
      if (isApiError(error) && error.status === 409) {
        const field = CONFLICT_FIELDS[error.message]
        if (field) {
          form.setError(field, { type: 'server', message: error.message })
          if (field === 'employeeId') void employeeQuery.refetch()
          return
        }
      }
      if (isApiError(error) && error.status === 422) void employeeQuery.refetch()
      if (!applyServerFieldErrors(error, form.setError, CREATE_USER_ACCOUNT_FORM_FIELDS)) {
        setFormError(getErrorMessage(error))
      }
    } finally {
      inFlightRef.current = false
    }
  }

  async function checkWhetherCreated() {
    if (!uncertain) return
    const { username } = uncertain
    setUncertain({ status: 'checking', username })
    const result = await employeeQuery.refetch()
    if (result.isError || !result.data) {
      setUncertain({
        status: 'checkFailed',
        username,
        message: getErrorMessage(result.error, 'The employee could not be loaded. Try the check again.'),
      })
      return
    }
    const account = result.data.user
    if (account) {
      setUncertain({
        // Compared without letter case, in case the backend normalises it.
        status: account.username.toLowerCase() === username.toLowerCase() ? 'created' : 'otherAccount',
        username,
        accountId: account.id,
        accountUsername: account.username,
      })
      return
    }
    setUncertain(null)
    setNotCreatedConfirmed(true)
  }

  const fieldsDisabled = isPending || uncertain !== null

  return (
    <form onSubmit={(event) => void form.handleSubmit(createAccount)(event)} noValidate className="space-y-6">
      <FormErrorAlert message={formError} />
      {notCreatedConfirmed ? (
        <Alert role="status">
          <AlertTitle>No account was created</AlertTitle>
          <AlertDescription>The employee still has no account. Check the details and create it again.</AlertDescription>
        </Alert>
      ) : null}
      <FieldGroup>
        <FormControlField
          control={form.control}
          name="employeeId"
          label="Employee"
          description="Only active employees without an account can be chosen. Register new employees in Employees first."
          render={({ id, field, invalid, describedBy }) => (
            <ActiveEmployeeCombobox
              id={id}
              value={field.value}
              selectedOption={
                employee
                  ? { value: employee.id, label: formatPersonNameLastFirst(employee), description: employee.email }
                  : null
              }
              onSelect={(option) => {
                field.onChange(option?.value ?? '')
                setFormError(null)
              }}
              onBlur={field.onBlur}
              triggerRef={field.ref}
              disabled={fieldsDisabled}
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
            />
          )}
        />
        <EmployeeEligibility
          employeeId={employeeId}
          employee={employee}
          isLoading={employeeQuery.isFetching && !employee}
          error={employeeQuery.isError ? employeeQuery.error : null}
          eligibility={eligibility}
        />
        <div className="grid gap-6 sm:grid-cols-2">
          <FormTextField
            control={form.control}
            name="username"
            label="Username"
            description="Used to sign in. 3–100 letters, digits or _ . - (no spaces)."
            autoComplete="off"
            spellCheck={false}
            maxLength={100}
            disabled={fieldsDisabled}
          />
          <FormTextField
            control={form.control}
            name="email"
            label="Email address"
            description="Filled in from the employee record; change it if the account should use another address."
            type="email"
            autoComplete="off"
            maxLength={255}
            disabled={fieldsDisabled}
          />
        </div>
        <FormSelectField
          control={form.control}
          name="role"
          label="Role"
          options={ASSIGNABLE_ROLES.map((role) => ({ value: role.value, label: role.label }))}
          placeholder="Choose a role"
          disabled={fieldsDisabled}
          description="IT Staff is the only role that can be given to a new account. The role cannot be changed after the account is created."
        />
      </FieldGroup>

      {uncertain ? (
        <UncertainResult state={uncertain} onCheck={() => void checkWhetherCreated()} />
      ) : (
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onCancel} disabled={isPending}>
            Cancel
          </Button>
          <Button type="submit" disabled={isPending || eligibility !== 'eligible'}>
            {isPending ? <Spinner /> : null}
            Create account
          </Button>
        </div>
      )}
    </form>
  )
}

interface EmployeeEligibilityProps {
  employeeId: string
  employee: EmployeeDetails | undefined
  isLoading: boolean
  error: unknown
  eligibility: ReturnType<typeof getEligibility>
}

/** What is known about the chosen employee, and why an account cannot be created for it. */
function EmployeeEligibility({ employeeId, employee, isLoading, error, eligibility }: EmployeeEligibilityProps) {
  if (employeeId === '') return null
  if (isLoading) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner /> Checking the employee…
      </p>
    )
  }
  if (!employee) {
    return error ? (
      <FormErrorAlert
        message={
          isApiError(error) && (error.status === 404 || error.status === 400)
            ? 'This employee was not found. Choose another employee.'
            : getErrorMessage(error)
        }
      />
    ) : null
  }
  if (eligibility === 'hasAccount' && employee.user) {
    return (
      <Alert role="status">
        <AlertTitle>{formatPersonName(employee)} already has an account</AlertTitle>
        <AlertDescription>
          <span>
            An employee can have only one account. Their account is{' '}
            <Link to={RECORD_PATHS.userAccount(employee.user.id)} className="font-medium text-primary hover:underline">
              {employee.user.username}
            </Link>
            {employee.user.isActive ? '.' : ' (deactivated).'}
          </span>
        </AlertDescription>
      </Alert>
    )
  }
  if (eligibility === 'inactive') {
    return (
      <Alert role="status">
        <AlertTitle>{formatPersonName(employee)} is not active</AlertTitle>
        <AlertDescription>
          Only active employees can be given an account. This employee is{' '}
          {getEmployeeStatusLabel(employee.status).toLowerCase()}.
        </AlertDescription>
      </Alert>
    )
  }
  return (
    <div className="rounded-lg border bg-muted/30 p-4">
      <DetailList
        columns={3}
        items={[
          { label: 'Employee', value: formatPersonName(employee) },
          { label: 'Employee no.', value: employee.employeeNumber, emptyText: 'None' },
          { label: 'Status', value: <EmployeeStatusBadge status={employee.status} /> },
          { label: 'Email address', value: employee.email },
          { label: 'Job title', value: employee.jobTitle },
          { label: 'Department', value: employee.department?.name },
        ]}
      />
    </div>
  )
}

/** The create request got no definite answer: the account may or may not exist, and is checked before anything else. */
function UncertainResult({ state, onCheck }: { state: UncertainState; onCheck: () => void }) {
  if (state.status === 'otherAccount') {
    return (
      <Alert role="status">
        <AlertTitle>The employee already has another account</AlertTitle>
        <AlertDescription>
          <span>
            The account {state.username} was not created: the employee now has the account {state.accountUsername}, and
            an employee can have only one.
          </span>
          <Button asChild variant="outline" className="mt-3">
            <Link to={RECORD_PATHS.userAccount(state.accountId)}>Open the account</Link>
          </Button>
        </AlertDescription>
      </Alert>
    )
  }
  if (state.status === 'created') {
    return (
      <Alert className="border-amber-200 bg-amber-50 text-amber-950">
        <TriangleAlert aria-hidden />
        <AlertTitle>The account was created</AlertTitle>
        <AlertDescription className="text-amber-950">
          <span>
            The employee now has the account {state.accountUsername}, but its temporary password never reached this
            screen and cannot be shown. Open the account and reset its password to issue a new temporary password.
          </span>
          <Button asChild className="mt-3">
            <Link to={RECORD_PATHS.userAccount(state.accountId)}>Open the account</Link>
          </Button>
        </AlertDescription>
      </Alert>
    )
  }
  return (
    <Alert className="border-amber-200 bg-amber-50 text-amber-950">
      <TriangleAlert aria-hidden />
      <AlertTitle>The result is unknown</AlertTitle>
      <AlertDescription className="text-amber-950">
        <span>
          The server did not confirm whether the account for {state.username} was created. It has not been sent again.
          Check the employee&apos;s record before trying again, so that no second request is made for an account that
          already exists.
        </span>
        {state.status === 'checkFailed' ? <span className="mt-1 block font-medium">{state.message}</span> : null}
        <Button type="button" variant="outline" className="mt-3" onClick={onCheck} disabled={state.status === 'checking'}>
          {state.status === 'checking' ? <Spinner /> : <RefreshCw aria-hidden />}
          Check whether the account was created
        </Button>
      </AlertDescription>
    </Alert>
  )
}
