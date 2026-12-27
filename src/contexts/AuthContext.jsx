import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [recoveryMode, setRecoveryMode] = useState(false)
  const [profile, setProfile] = useState(null)

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }

    let mounted = true
    let authEventVersion = 0

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return
      authEventVersion += 1
      setSession(nextSession)
      if (!nextSession?.user) setProfile(null)
      if (event === 'PASSWORD_RECOVERY') setRecoveryMode(true)
      if (event === 'SIGNED_OUT') setRecoveryMode(false)
      setLoading(false)
    })

    const initialVersion = authEventVersion
    supabase.auth.getSession()
      .then(({ data, error }) => {
        if (!mounted) return
        if (error) console.error('Unable to restore session:', error.message)
        // A late initial lookup must not overwrite a newer auth event.
        if (authEventVersion === initialVersion) setSession(data?.session ?? null)
        setLoading(false)
      })
      .catch((error) => {
        if (!mounted) return
        console.error('Unable to restore session:', error?.message || error)
        setLoading(false)
      })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    let active = true
    async function loadProfile() {
      if (!session?.user || !supabase) { setProfile(null); return }
      const { data, error } = await supabase.from('profiles').select('id, username, display_name, avatar_url, role').eq('id', session.user.id).maybeSingle()
      if (!active) return
      if (error) { console.error('Unable to load account profile:', error.message); setProfile(null); return }
      setProfile(data ?? null)
    }
    loadProfile()
    return () => { active = false }
  }, [session?.user?.id])

  const value = useMemo(() => ({
    session,
    user: session?.user ?? null,
    profile,
    role: profile?.role ?? 'user',
    loading,
    recoveryMode,
    async signUp({ email, password, username, displayName }) {
      if (!supabase) throw new Error('Supabase is not configured. Check your .env file.')
      const { data: platformRows, error: platformError } = await supabase.rpc('get_veyra_public_platform_state')
      if (!platformError) {
        const registrationSetting = (platformRows || []).find(row => row.setting_key === 'registrations_enabled')
        if (registrationSetting && registrationSetting.setting_value === false) {
          throw new Error('New account registration is temporarily disabled by Veyra staff.')
        }
      }
      return supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: window.location.origin,
          data: { username: username.trim().toLowerCase(), display_name: displayName.trim() },
        },
      })
    },
    async signIn({ email, password }) {
      if (!supabase) throw new Error('Supabase is not configured. Check your .env file.')
      return supabase.auth.signInWithPassword({ email: email.trim(), password })
    },
    async signOut() {
      if (!supabase) return
      const { error } = await supabase.auth.signOut()
      if (error) throw error
    },
    async resetPassword(email) {
      if (!supabase) throw new Error('Supabase is not configured. Check your .env file.')
      return supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin })
    },
    async updatePassword(password) {
      if (!supabase) throw new Error('Supabase is not configured. Check your .env file.')
      const result = await supabase.auth.updateUser({ password })
      if (!result.error) setRecoveryMode(false)
      return result
    },
  }), [session, loading, recoveryMode, profile])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
