import { Navigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.js'

function ProtectedRoute({ children }) {
  const { loading, session } = useAuth()

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
        <p aria-live="polite" className="text-sm font-medium text-slate-600">
          Checking your session…
        </p>
      </main>
    )
  }

  if (!session) return <Navigate replace to="/login" />
  return children
}

export default ProtectedRoute
