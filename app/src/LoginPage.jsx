import { useState } from 'react'

function LoginPage({ busy, message, onAuthenticate }) {
  const [createAccount, setCreateAccount] = useState(false)
  const [firstName, setFirstName] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')

  function submit(event) {
    event.preventDefault()
    onAuthenticate({ firstName, phone, password, createAccount })
  }

  return (
    <main className="login-page">
      <section className="card login-card">
        <p className="eyebrow login-eyebrow">Mahalliy hisob</p>
        <h1>Non xisoblagich</h1>
        <p className="muted">
          Ism, telefon raqami va parol bilan hisob yarating. Hisob va ma’lumotlar faqat shu qurilmada saqlanadi.
        </p>

        <form className="login-form" onSubmit={submit}>
          <div className="field">
            <label htmlFor="accountName">Ism</label>
            <input
              id="accountName"
              type="text"
              autoComplete="given-name"
              required
              value={firstName}
              onChange={(event) => setFirstName(event.target.value)}
              disabled={busy}
            />
          </div>
          <div className="field">
            <label htmlFor="accountPhone">Telefon raqami</label>
            <input
              id="accountPhone"
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              required
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              disabled={busy}
            />
          </div>
          <div className="field">
            <label htmlFor="accountPassword">Parol</label>
            <input
              id="accountPassword"
              type="password"
              autoComplete={createAccount ? 'new-password' : 'current-password'}
              minLength={createAccount ? 6 : 1}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={busy}
            />
          </div>

          <button className="primary-button login-submit" type="submit" disabled={busy}>
            {busy ? 'Iltimos, kuting...' : createAccount ? 'Hisob yaratish' : 'Kirish'}
          </button>
        </form>

        <button
          className="text-button"
          type="button"
          onClick={() => {
            setCreateAccount((current) => !current)
            setPassword('')
          }}
          disabled={busy}
        >
          {createAccount ? 'Hisobingiz bormi? Kirish' : 'Yangi hisob yaratish'}
        </button>

        {message && <p className="login-message" role="status">{message}</p>}
      </section>
    </main>
  )
}

export default LoginPage
