import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [recoveryMode, setRecoveryMode] = useState(false)

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }

    let mounted = true
    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return
      if (error) console.error('Unable to restore session:', error.message)
      setSession(data?.session ?? null)
      setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return
      setSession(nextSession)
      if (event === 'PASSWORD_RECOVERY') setRecoveryMode(true)
      if (event === 'SIGNED_OUT') setRecoveryMode(false)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  const value = useMemo(() => ({
    session,
    user: session?.user ?? null,
    loading,
    recoveryMode,
    async signUp({ email, password, username, displayName }) {
      if (!supabase) throw new Error('Supabase is not configured. Check your .env file.')
      return supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: window.location.origin,
          data: { username, display_name: displayName },
        },
      })
    },
    async signIn({ email, password }) {
      if (!supabase) throw new Error('Supabase is not configured. Check your .env file.')
      return supabase.auth.signInWithPassword({ email, password })
    },
    async signOut() {
      if (!supabase) return
      const { error } = await supabase.auth.signOut()
      if (error) throw error
    },
    async resetPassword(email) {
      if (!supabase) throw new Error('Supabase is not configured. Check your .env file.')
      return supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })
    },
    async updatePassword(password) {
      if (!supabase) throw new Error('Supabase is not configured. Check your .env file.')
      const result = await supabase.auth.updateUser({ password })
      if (!result.error) setRecoveryMode(false)
      return result
    },
  }), [session, loading, recoveryMode])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
