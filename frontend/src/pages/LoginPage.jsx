import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth.jsx'
import { Lock, Mail, AlertCircle } from 'lucide-react'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const { login } = useAuth()
  const navigate = useNavigate()

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await login(email, password)
      navigate('/')
    } catch (err) {
      setError(err.response?.data?.error || 'Erreur de connexion. Vérifiez vos identifiants.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-meva-ink relative overflow-hidden">
      {/* Texture de fond */}
      <div className="absolute inset-0 opacity-[0.07]" style={{
        backgroundImage: 'radial-gradient(circle at 1px 1px, white 1px, transparent 0)',
        backgroundSize: '32px 32px'
      }} />

      <div className="relative w-full max-w-md mx-4">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-display font-semibold text-white tracking-tight">MEVA</h1>
          <p className="text-meva-sky/80 text-sm mt-2 font-mono uppercase tracking-widest">
            Suivi · Évaluation · Intelligence Artificielle
          </p>
        </div>

        <form onSubmit={handleSubmit} className="bg-meva-mist rounded-2xl p-8 shadow-2xl">
          <h2 className="text-xl font-display font-medium text-meva-ink mb-6">Connexion</h2>

          {error && (
            <div className="mb-5 flex items-start gap-2 px-3 py-2.5 rounded-lg bg-meva-terra/10 text-meva-terra text-sm">
              <AlertCircle size={16} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-meva-ocean uppercase tracking-wide mb-1.5">
                Adresse e-mail
              </label>
              <div className="relative">
                <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-meva-line" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@meva.local"
                  className="w-full pl-10 pr-3 py-2.5 rounded-lg border border-meva-line bg-white text-sm focus:outline-none focus:ring-2 focus:ring-meva-ocean/30 focus:border-meva-ocean"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-meva-ocean uppercase tracking-wide mb-1.5">
                Mot de passe
              </label>
              <div className="relative">
                <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-meva-line" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-3 py-2.5 rounded-lg border border-meva-line bg-white text-sm focus:outline-none focus:ring-2 focus:ring-meva-ocean/30 focus:border-meva-ocean"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full mt-6 py-2.5 rounded-lg bg-meva-ocean text-white text-sm font-medium hover:bg-meva-deep transition-colors disabled:opacity-60"
          >
            {loading ? 'Connexion…' : 'Se connecter'}
          </button>

          <p className="mt-5 text-xs text-meva-ink/40 text-center">
            Application hébergée localement — aucune donnée transmise à l'extérieur.
          </p>
        </form>
      </div>
    </div>
  )
}
