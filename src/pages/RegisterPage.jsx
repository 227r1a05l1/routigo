import { useState } from 'react'
import {
  ArrowRight,
  CarFront,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  LoaderCircle,
  UserRound,
  UsersRound,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout.jsx'
import { supabase } from '../lib/supabase.js'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const roleOptions = [
  {
    value: 'driver',
    label: 'Driver',
    description: 'I can offer rides.',
    icon: CarFront,
  },
  {
    value: 'passenger',
    label: 'Passenger',
    description: 'I’m looking to join a ride.',
    icon: UserRound,
  },
  {
    value: 'both',
    label: 'Both (Driver and Passenger)',
    description: 'I can offer or join rides.',
    icon: UsersRound,
  },
]

function RegisterPage() {
  const [fullName, setFullName] = useState('')
  const [selectedRole, setSelectedRole] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [formError, setFormError] = useState('')
  const [roleError, setRoleError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [accountReady, setAccountReady] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setFormError('')
    setRoleError('')
    setSuccessMessage('')

    if (!selectedRole) {
      setRoleError('Select a role before creating your account.')
      return
    }

    const normalizedName = fullName.trim()
    const normalizedEmail = email.trim()
    if (normalizedName.length < 2 || normalizedName.length > 100) {
      setFormError('Enter your full name (2 to 100 characters).')
      return
    }
    if (!emailPattern.test(normalizedEmail)) {
      setFormError('Enter a valid email address.')
      return
    }
    if (password.length < 8) {
      setFormError('Your password must be at least 8 characters long.')
      return
    }
    if (password !== confirmPassword) {
      setFormError('Your passwords do not match.')
      return
    }

    setSubmitting(true)
    try {
      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: {
            full_name: normalizedName,
            role: selectedRole,
          },
        },
      })
      if (error) throw error

      const emailAlreadyRegistered = data.user?.identities?.length === 0
      setAccountReady(Boolean(data.session))
      setSuccessMessage(
        data.session
          ? 'Your account is ready. Email verification is not required by the current project settings.'
          : emailAlreadyRegistered
            ? 'If this address can be registered, Supabase will send email verification instructions. Check your inbox shortly.'
            : 'Your account was created. Check your inbox for a verification link before logging in.',
      )
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : 'We could not create your account. Please try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      eyebrow="Start commuting smarter"
      heading="Create your Routigo account"
      subtitle="Join fellow commuters making their daily journey a little easier."
    >
      {successMessage ? (
        <div className="rounded-2xl border border-teal-200 bg-teal-50 p-5" role="status">
          <CheckCircle2 aria-hidden="true" className="mb-3 text-teal-700" size={26} />
          <p className="text-sm leading-6 text-teal-950">{successMessage}</p>
          <Link
            className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-teal-800"
            to={accountReady ? '/dashboard' : '/login'}
          >
            {accountReady ? 'Go to your dashboard' : 'Go to log in'}
            <ArrowRight aria-hidden="true" size={16} />
          </Link>
        </div>
      ) : (
        <form className="space-y-4" noValidate onSubmit={handleSubmit}>
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700" htmlFor="register-name">
              Full name
            </label>
            <input
              autoComplete="name"
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:opacity-60"
              disabled={submitting}
              id="register-name"
              maxLength={100}
              name="name"
              onChange={(event) => setFullName(event.target.value)}
              placeholder="Your full name"
              required
              value={fullName}
            />
          </div>
          <fieldset
            aria-describedby={roleError ? 'register-role-error' : undefined}
            aria-invalid={Boolean(roleError)}
            className="min-w-0 space-y-2 border-0 p-0"
            disabled={submitting}
          >
            <legend className="mb-2 text-sm font-semibold text-slate-700">
              User role <span aria-hidden="true" className="text-rose-600">*</span>
            </legend>
            <div className="space-y-2">
              {roleOptions.map(({ description, icon: Icon, label, value }) => {
                const isSelected = selectedRole === value
                return (
                  <label
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition focus-within:ring-2 focus-within:ring-teal-200 ${
                      isSelected
                        ? 'border-teal-600 bg-teal-50'
                        : 'border-slate-200 bg-white hover:border-teal-300 hover:bg-slate-50'
                    }`}
                    key={value}
                  >
                    <input
                      aria-describedby={roleError ? 'register-role-error' : undefined}
                      className="sr-only"
                      checked={isSelected}
                      name="role"
                      onChange={() => {
                        setSelectedRole(value)
                        setRoleError('')
                        setFormError('')
                      }}
                      required
                      type="radio"
                      value={value}
                    />
                    <span
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                        isSelected
                          ? 'bg-teal-700 text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <Icon aria-hidden="true" size={19} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-slate-800">
                        {label}
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500">
                        {description}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                        isSelected
                          ? 'border-teal-700 bg-teal-700 text-white'
                          : 'border-slate-300 bg-white text-transparent'
                      }`}
                    >
                      <Check size={12} strokeWidth={3} />
                    </span>
                  </label>
                )
              })}
            </div>
            {roleError && (
              <p className="pt-1 text-sm text-rose-800" id="register-role-error" role="alert">
                {roleError}
              </p>
            )}
          </fieldset>
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700" htmlFor="register-email">
              Email address
            </label>
            <input
              autoComplete="email"
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:opacity-60"
              disabled={submitting}
              id="register-email"
              name="email"
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@company.com"
              required
              type="email"
              value={email}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700" htmlFor="register-password">
              Password
            </label>
            <div className="relative">
              <input
                autoComplete="new-password"
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 pr-12 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:opacity-60"
                disabled={submitting}
                id="register-password"
                minLength={8}
                name="password"
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 8 characters"
                required
                type={passwordVisible ? 'text' : 'password'}
                value={password}
              />
              <button
                aria-label={passwordVisible ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 inline-flex items-center px-4 text-slate-500 hover:text-slate-800"
                onClick={() => setPasswordVisible((visible) => !visible)}
                type="button"
              >
                {passwordVisible ? <EyeOff aria-hidden="true" size={17} /> : <Eye aria-hidden="true" size={17} />}
              </button>
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700" htmlFor="register-confirm-password">
              Confirm password
            </label>
            <input
              autoComplete="new-password"
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-4 focus:ring-teal-100 disabled:opacity-60"
              disabled={submitting}
              id="register-confirm-password"
              name="confirmPassword"
              onChange={(event) => setConfirmPassword(event.target.value)}
              placeholder="Re-enter your password"
              required
              type={passwordVisible ? 'text' : 'password'}
              value={confirmPassword}
            />
          </div>

          {formError && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
              {formError}
            </p>
          )}

          <button
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-teal-800 focus:outline-none focus:ring-4 focus:ring-teal-200 disabled:cursor-not-allowed disabled:opacity-60"
            disabled={submitting}
            type="submit"
          >
            {submitting ? (
              <>
                <LoaderCircle aria-hidden="true" className="animate-spin" size={17} />
                Creating account…
              </>
            ) : (
              <>
                Create account <ArrowRight aria-hidden="true" size={17} />
              </>
            )}
          </button>
        </form>
      )}

      {!successMessage && (
        <p className="mt-6 text-center text-sm text-slate-600">
          Already have an account?{' '}
          <Link className="font-semibold text-teal-700 hover:text-teal-800" to="/login">
            Log in
          </Link>
        </p>
      )}
    </AuthLayout>
  )
}

export default RegisterPage
