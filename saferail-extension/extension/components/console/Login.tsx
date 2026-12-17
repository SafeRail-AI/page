import { useState } from "react"

import { Mark } from "../icons"
import { api, type ApiError } from "./data"

const friendly = (msg: string) => {
  if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND/i.test(msg))
    return "That email and password don't match an account."
  if (/TOO_MANY_ATTEMPTS/i.test(msg)) return "Too many attempts. Wait a minute and try again."
  if (/USER_DISABLED/i.test(msg)) return "This account has been disabled. Contact your administrator."
  if (/Failed to fetch|NetworkError/i.test(msg))
    return "Can't reach the SafeRail server. Check the backend address in the extension popup."
  return msg
}

export function Login({
  host,
  onSignedIn
}: {
  host: string
  onSignedIn: (user: any) => void
}) {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !password) {
      setError("Enter your email and password.")
      return
    }
    setBusy(true)
    setError("")
    try {
      const data = await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), password })
      })
      if (!data?.idToken) throw new Error("The server did not return a session token.")
      onSignedIn({ email: data.email, token: data.idToken, ...data.user })
    } catch (err) {
      setError(friendly((err as ApiError).message || String(err)))
      setBusy(false)
    }
  }

  let hostLabel = host
  try {
    hostLabel = new URL(host).host
  } catch {
    /* keep raw */
  }

  return (
    <div className="login">
      <div className="login-card panel">
        <div className="login-brand">
          <span className="login-mark">
            <Mark size={28} />
          </span>
          <span className="login-name">SafeRail</span>
        </div>
        <h1 className="login-title">Sign in to your workspace</h1>
        <p className="login-sub">Use the account your administrator created for you.</p>

        <form className="form" onSubmit={submit} noValidate>
          <div className="field">
            <label className="label" htmlFor="email">
              Work email
            </label>
            <input
              id="email"
              className="input input-lg"
              type="email"
              autoComplete="username"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
            />
          </div>
          <div className="field">
            <label className="label" htmlFor="password">
              Password
            </label>
            <input
              id="password"
              className="input input-lg"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <div className="collapse" data-open={!!error}>
            <div className="collapse-inner">
              <div className="form-error" role="alert">
                {error}
              </div>
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
            {busy ? (
              <>
                <span className="btn-spinner" aria-hidden="true" />
                Signing in
              </>
            ) : (
              "Sign in"
            )}
          </button>
        </form>
      </div>
      <p className="login-foot">
        Connected to <span className="mono">{hostLabel}</span>
      </p>
    </div>
  )
}
