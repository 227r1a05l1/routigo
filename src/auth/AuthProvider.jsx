import { useCallback, useEffect, useMemo, useState } from 'react'
import { AuthContext } from './AuthContext.js'

function getErrorMessage(error) {
  return error instanceof Error ? error.message : 'Unable to load your account session.'
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [sessionError, setSessionError] = useState('')

  useEffect(() => {
    let active = true
    let subscription

    async function loadSession() {
      try {
        const { supabase } = await import('../lib/supabase.js')
        if (!active) return
        const {
          data: { subscription: authSubscription },
        } = supabase.auth.onAuthStateChange((_event, nextSession) => {
          if (!active) return
          setSession(nextSession)
          setSessionError('')
          setLoading(false)
        })
        subscription = authSubscription

        const { data, error } = await supabase.auth.getSession()
        if (error) throw error
        if (active) {
          setSession(data.session)
          setSessionError('')
        }
      } catch (error) {
        if (active) {
          setSession(null)
          setSessionError(getErrorMessage(error))
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadSession()

    return () => {
      active = false
      subscription?.unsubscribe()
    }
  }, [])

  const signOut = useCallback(async () => {
    const { supabase } = await import('../lib/supabase.js')
    const { error } = await supabase.auth.signOut()
    if (error) throw error
  }, [])

  const value = useMemo(
    () => ({
      loading,
      session,
      sessionError,
      signOut,
      user: session?.user ?? null,
    }),
    [loading, session, sessionError, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
