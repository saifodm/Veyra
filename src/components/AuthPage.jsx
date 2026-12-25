import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, Feather, LockKeyhole, Mail, ShieldCheck, Sparkles, UserRound } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'

function BrandMark() {
  return <div className="auth-brand"><span className="brand-mark"><Feather size={20}/></span><span>veyra</span></div>
}

export default function AuthPage() {
  const { signIn, signUp, resetPassword, updatePassword, recoveryMode } = useAuth()
  const [mode, setMode] = useState(recoveryMode ? 'update' : 'login')
  const [form, setForm] = useState({ displayName: '', username: '', email: '', password: '', confirmPassword: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const change = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }))
  const switchMode = (next) => {
    setMode(next)
    setError('')
    setNotice('')
  }

  useEffect(() => {
    if (recoveryMode) switchMode('update')
  }, [recoveryMode])

  async function submit(event) {
    event.preventDefault()
    setError('')
    setNotice('')

    if (mode === 'signup') {
      const username = form.username.trim().toLowerCase()
      if (!/^[a-z0-9_]{3,30}$/.test(username)) {
        setError('Choose a username with 3–30 letters, numbers, or underscores.')
        return
      }
      if (form.password.length < 8) {
        setError('Your password must be at least 8 characters.')
        return
      }
      if (form.password !== form.confirmPassword) {
        setError('Your passwords do not match.')
        return
      }
    }
    if (mode === 'update' && form.password.length < 8) {
      setError('Your new password must be at least 8 characters.')
      return
    }

    setBusy(true)
    try {
      if (mode === 'login') {
        const { error: authError } = await signIn({ email: form.email.trim(), password: form.password })
        if (authError) throw authError
      } else if (mode === 'signup') {
        const { data, error: authError } = await signUp({
          email: form.email.trim(),
          password: form.password,
          username: form.username.trim().toLowerCase(),
          displayName: form.displayName.trim() || form.username.trim(),
        })
        if (authError) throw authError
        if (data?.session) setNotice('Your account is ready. Welcome to Veyra!')
        else setNotice('Check your inbox to verify your email address. Then come back here to log in.')
      } else if (mode === 'forgot') {
        const { error: authError } = await resetPassword(form.email.trim())
        if (authError) throw authError
        setNotice('If an account exists for that email, a password reset link is on its way.')
      } else {
        const { error: authError } = await updatePassword(form.password)
        if (authError) throw authError
        setNotice('Password updated. You can now continue using Veyra.')
        setMode('login')
        setForm((current) => ({ ...current, password: '', confirmPassword: '' }))
      }
    } catch (authError) {
      setError(authError?.message || 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const isSignup = mode === 'signup'
  const isForgot = mode === 'forgot'
  const isUpdate = mode === 'update' || recoveryMode
  const title = isSignup ? 'Create your account' : isForgot ? 'Reset your password' : isUpdate ? 'Choose a new password' : 'Welcome back'
  const subtitle = isSignup ? 'A little space for everything you want to share.' : isForgot ? 'We’ll send you a link to get back into your account.' : isUpdate ? 'Make it a strong one that you haven’t used before.' : 'Your people, your moments, your Veyra.'

  return <main className="auth-page">
    <section className="auth-story">
      <div className="auth-story-inner">
        <BrandMark/>
        <div className="auth-message">
          <span className="auth-kicker"><Sparkles size={14}/> A FRESH SPACE TO CONNECT</span>
          <h1>Life looks better<br/><em>when it’s shared.</em></h1>
          <p>Find your people. Keep the little moments. Share what matters to you.</p>
          <div className="auth-feature-list">
            <div><span><UserRound size={17}/></span><div><strong>Your own corner</strong><small>A profile that feels like you.</small></div></div>
            <div><span><ShieldCheck size={17}/></span><div><strong>Privacy comes first</strong><small>You choose what you share.</small></div></div>
            <div><span><LockKeyhole size={17}/></span><div><strong>Made for real connections</strong><small>Stay close to the people you care about.</small></div></div>
          </div>
        </div>
        <div className="auth-story-foot"><span>VEYRA SOCIAL</span><span>YOUR WORLD, IN YOUR WAY.</span></div>
      </div>
      <div className="auth-orbit auth-orbit-one"/><div className="auth-orbit auth-orbit-two"/>
    </section>

    <section className="auth-form-side">
      <div className="auth-mobile-brand"><BrandMark/></div>
      <div className="auth-form-wrap">
        <div className="auth-form-heading">
          <span className="auth-eyebrow">{isSignup ? 'JOIN THE COMMUNITY' : isForgot || isUpdate ? 'ACCOUNT RECOVERY' : 'YOUR SPACE IS WAITING'}</span>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>

        <form className="auth-form" onSubmit={submit}>
          {isSignup && <>
            <label className="auth-label">Your name
              <span className="auth-input-wrap"><UserRound size={17}/><input autoComplete="name" value={form.displayName} onChange={change('displayName')} placeholder="How should we call you?"/></span>
            </label>
            <label className="auth-label">Username
              <span className="auth-input-wrap"><span className="input-at">@</span><input autoComplete="username" value={form.username} onChange={change('username')} placeholder="yourusername" required minLength={3} maxLength={30}/></span>
            </label>
          </>}
          {!isUpdate && <>
            <label className="auth-label">Email address
              <span className="auth-input-wrap"><Mail size={17}/><input type="email" autoComplete="email" value={form.email} onChange={change('email')} placeholder="you@example.com" required/></span>
            </label>
          </>}
          {!isForgot && <>
            <label className="auth-label">{isUpdate ? 'New password' : 'Password'}
              <span className="auth-input-wrap"><LockKeyhole size={17}/><input type={showPassword ? 'text' : 'password'} autoComplete={isSignup ? 'new-password' : isUpdate ? 'new-password' : 'current-password'} value={form.password} onChange={change('password')} placeholder={isUpdate ? 'At least 8 characters' : 'Enter your password'} required minLength={8}/><button type="button" className="password-toggle" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button></span>
            </label>
          </>}
          {isSignup && <label className="auth-label">Confirm password
            <span className="auth-input-wrap"><LockKeyhole size={17}/><input type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={form.confirmPassword} onChange={change('confirmPassword')} placeholder="Enter your password again" required minLength={8}/></span>
          </label>}

          {mode === 'login' && <button type="button" className="auth-forgot" onClick={() => switchMode('forgot')}>Forgot password?</button>}
          {error && <div className="auth-alert auth-error" role="alert">{error}</div>}
          {notice && <div className="auth-alert auth-success" role="status"><Check size={17}/><span>{notice}</span></div>}
          <button className="auth-submit" type="submit" disabled={busy}>{busy ? 'Please wait…' : isSignup ? 'Create account' : isForgot ? 'Send reset link' : isUpdate ? 'Update password' : 'Log in'} <ArrowRight size={17}/></button>
        </form>

        <div className="auth-switch">
          {isSignup ? <>Already have an account? <button onClick={() => switchMode('login')}>Log in</button></> : isForgot || isUpdate ? <button className="auth-back" onClick={() => switchMode('login')}><ArrowLeft size={15}/> Back to log in</button> : <>New to Veyra? <button onClick={() => switchMode('signup')}>Create an account</button></>}
        </div>
        <div className="auth-legal">By continuing, you agree to use Veyra respectfully and keep your account secure.</div>
      </div>
      <div className="auth-bottom-note"><span>© 2026 VEYRA</span><span>BUILT FOR THE MOMENTS THAT MATTER</span></div>
    </section>
  </main>
}
