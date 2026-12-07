import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import ProtectedRoute from './components/ProtectedRoute.jsx'

const DashboardPage = lazy(() => import('./pages/DashboardPage.jsx'))
const LandingPage = lazy(() => import('./pages/LandingPage.jsx'))
const LoginPage = lazy(() => import('./pages/LoginPage.jsx'))
const MapTestPage = lazy(() => import('./pages/MapTestPage.jsx'))
const RegisterPage = lazy(() => import('./pages/RegisterPage.jsx'))

function App() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
          <p aria-live="polite" className="text-sm font-medium text-slate-600">
            Loading CommuteMate…
          </p>
        </main>
      }
    >
      <Routes>
        <Route element={<LandingPage />} path="/" />
        <Route element={<LoginPage />} path="/login" />
        <Route element={<MapTestPage />} path="/map-test" />
        <Route element={<RegisterPage />} path="/register" />
        <Route
          element={
            <ProtectedRoute>
              <DashboardPage />
            </ProtectedRoute>
          }
          path="/dashboard"
        />
        <Route element={<Navigate replace to="/" />} path="*" />
      </Routes>
    </Suspense>
  )
}

export default App
