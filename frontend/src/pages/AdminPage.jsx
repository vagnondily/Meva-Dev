import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import api from '../lib/api'
import { Users, Settings, ClipboardList, Shield, Plus, X, Edit2, Lock, Unlock, Trash2 } from 'lucide-react'

const ROLES = [
  { value: 'admin', label: 'Super Admin' },
  { value: 'manager', label: 'M&E Manager' },
  { value: 'analyst', label: 'Data Analyst' },
  { value: 'statistician', label: 'Statisticien' },
  { value: 'gis_specialist', label: 'Spécialiste GIS' },
  { value: 'viewer', label: 'Observateur' },
  { value: 'consultant', label: 'Consultant' }
]

export default function AdminPage() {
  const [tab, setTab] = useState('users')
  const { user } = { user: JSON.parse(localStorage.getItem('meva_user') || '{}') }

  if (user.role !== 'admin') {
    return <div className="p-8 text-center text-meva-ink/40">Accès réservé aux administrateurs</div>
  }

  const tabs = [
    { id: 'users', label: 'Utilisateurs', icon: Users },
    { id: 'settings', label: 'Paramètres', icon: Settings },
    { id: 'audit', label: 'Audit Trail', icon: ClipboardList }
  ]

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <header className="mb-6 flex items-center gap-3">
        <Shield size={24} className="text-meva-ocean" />
        <div>
          <h1 className="text-3xl font-display font-semibold text-meva-ink">Console Super Admin</h1>
          <p className="text-meva-ink/50 mt-0.5">Gestion de la plateforme MEVA Intelligence</p>
        </div>
      </header>

      <div className="flex gap-1 border-b border-meva-line mb-6">
        {tabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm border-b-2 transition-colors ${tab === t.id ? 'border-meva-ocean text-meva-ocean font-medium' : 'border-transparent text-meva-ink/50 hover:text-meva-ink'}`}>
            <t.icon size={15} /> {t.label}
          </button>
        ))}
      </div>

      {tab === 'users' && <UsersTab />}
      {tab === 'settings' && <SettingsTab />}
      {tab === 'audit' && <AuditTab />}
    </div>
  )
}

// ─── Onglet Utilisateurs ────────────────────────────────────────
function UsersTab() {
  const [showModal, setShowModal] = useState(false)
  const [editUser, setEditUser] = useState(null)
  const qc = useQueryClient()

  const { data } = useQuery({ queryKey: ['admin-users'], queryFn: () => api.get('/api/admin/users').then(r => r.data.users) })
  const users = data || []

  const handleDeactivate = async (id, is_active) => {
    await api.put(`/api/admin/users/${id}`, { is_active: !is_active })
    qc.invalidateQueries(['admin-users'])
  }
  const handleUnlock = async (id) => {
    await api.post(`/api/admin/users/${id}/unlock`)
    qc.invalidateQueries(['admin-users'])
  }
  const handleDelete = async (id) => {
    if (!confirm('Supprimer cet utilisateur ? Cette action est irréversible.')) return
    await api.delete(`/api/admin/users/${id}`)
    qc.invalidateQueries(['admin-users'])
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <p className="text-sm text-meva-ink/50">{users.length} utilisateur(s)</p>
        <button onClick={() => setShowModal(true)} className="flex items-center gap-2 px-4 py-2 bg-meva-ocean text-white rounded-lg text-sm font-medium hover:bg-meva-deep">
          <Plus size={16} /> Nouvel utilisateur
        </button>
      </div>

      <div className="bg-white rounded-xl border border-meva-line overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-meva-mist">
            <tr>
              {['Nom', 'Email', 'Rôle', 'Statut', 'Dernière connexion', 'Actions'].map(h => (
                <th key={h} className="text-left px-4 py-3 text-xs font-medium text-meva-ink/60 uppercase tracking-wide">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-meva-line">
            {users.map(u => (
              <tr key={u.id} className={`hover:bg-meva-mist/50 ${!u.is_active ? 'opacity-50' : ''}`}>
                <td className="px-4 py-3 font-medium">{u.name}</td>
                <td className="px-4 py-3 text-meva-ink/70">{u.email}</td>
                <td className="px-4 py-3">
                  <RoleBadge role={u.role} />
                </td>
                <td className="px-4 py-3">
                  {u.locked_until ? (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-red-50 text-red-600">Verrouillé</span>
                  ) : u.is_active ? (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-green-50 text-green-700">Actif</span>
                  ) : (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-meva-line/50 text-meva-ink/50">Inactif</span>
                  )}
                </td>
                <td className="px-4 py-3 text-meva-ink/40 font-mono text-xs">
                  {u.last_login ? new Date(u.last_login).toLocaleDateString('fr-FR') : '—'}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <button onClick={() => setEditUser(u)} className="text-meva-ocean hover:text-meva-deep" title="Modifier">
                      <Edit2 size={14} />
                    </button>
                    {u.locked_until && (
                      <button onClick={() => handleUnlock(u.id)} className="text-amber-600 hover:text-amber-700" title="Déverrouiller">
                        <Unlock size={14} />
                      </button>
                    )}
                    <button onClick={() => handleDeactivate(u.id, u.is_active)} className="text-meva-ink/40 hover:text-meva-ink" title={u.is_active ? 'Désactiver' : 'Activer'}>
                      <Lock size={14} />
                    </button>
                    <button onClick={() => handleDelete(u.id)} className="text-meva-terra/60 hover:text-meva-terra" title="Supprimer">
                      <Trash2 size={14} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showModal && <UserModal onClose={() => setShowModal(false)} onDone={() => { qc.invalidateQueries(['admin-users']); setShowModal(false) }} />}
      {editUser && <UserModal user={editUser} onClose={() => setEditUser(null)} onDone={() => { qc.invalidateQueries(['admin-users']); setEditUser(null) }} />}
    </div>
  )
}

function RoleBadge({ role }) {
  const colors = { admin: 'bg-meva-terra/10 text-meva-terra', manager: 'bg-meva-ocean/10 text-meva-ocean', analyst: 'bg-blue-50 text-blue-700', viewer: 'bg-meva-line/50 text-meva-ink/60' }
  const label = ROLES.find(r => r.value === role)?.label || role
  return <span className={`text-xs px-2 py-0.5 rounded-full ${colors[role] || 'bg-meva-line/30 text-meva-ink/60'}`}>{label}</span>
}

function UserModal({ user, onClose, onDone }) {
  const [form, setForm] = useState({ email: user?.email || '', name: user?.name || '', role: user?.role || 'analyst', password: '', resetPw: false })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault(); setLoading(true); setError('')
    try {
      if (user) {
        await api.put(`/api/admin/users/${user.id}`, { name: form.name, role: form.role })
        if (form.resetPw && form.password) {
          await api.post(`/api/admin/users/${user.id}/reset-password`, { newPassword: form.password })
        }
      } else {
        await api.post('/api/admin/users', { email: form.email, name: form.name, role: form.role, password: form.password })
      }
      onDone()
    } catch (e) { setError(e.response?.data?.error || 'Erreur') }
    finally { setLoading(false) }
  }

  return (
    <div className="fixed inset-0 bg-meva-ink/40 flex items-center justify-center z-50 px-4">
      <div className="bg-white rounded-xl p-6 w-full max-w-md">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-display font-medium">{user ? 'Modifier' : 'Nouvel utilisateur'}</h2>
          <button onClick={onClose}><X size={18} /></button>
        </div>
        {error && <div className="mb-3 px-3 py-2 bg-meva-terra/10 text-meva-terra text-sm rounded-lg">{error}</div>}
        <form onSubmit={handleSubmit} className="space-y-3">
          <Field label="Nom complet"><input required className="input" value={form.name} onChange={e => setForm({...form, name: e.target.value})} /></Field>
          {!user && <Field label="Email"><input required type="email" className="input" value={form.email} onChange={e => setForm({...form, email: e.target.value})} /></Field>}
          <Field label="Rôle">
            <select className="input" value={form.role} onChange={e => setForm({...form, role: e.target.value})}>
              {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </Field>
          {!user && <Field label="Mot de passe"><input required type="password" className="input" value={form.password} onChange={e => setForm({...form, password: e.target.value})} placeholder="Min. 8 caractères" /></Field>}
          {user && (
            <div>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={form.resetPw} onChange={e => setForm({...form, resetPw: e.target.checked})} />
                Réinitialiser le mot de passe
              </label>
              {form.resetPw && <Field label="Nouveau mot de passe"><input type="password" className="input mt-1" value={form.password} onChange={e => setForm({...form, password: e.target.value})} /></Field>}
            </div>
          )}
          <button type="submit" disabled={loading} className="w-full py-2.5 bg-meva-ocean text-white rounded-lg text-sm font-medium disabled:opacity-60">
            {loading ? 'Sauvegarde...' : user ? 'Enregistrer' : 'Créer'}
          </button>
        </form>
        <style>{`.input{width:100%;padding:.625rem .75rem;border:1px solid #D8D2C4;border-radius:.5rem;font-size:.875rem;outline:none}.input:focus{border-color:#1C5C7A;}`}</style>
      </div>
    </div>
  )
}

function Field({ label, children }) {
  return <div><label className="block text-xs font-medium text-meva-ocean uppercase tracking-wide mb-1">{label}</label>{children}</div>
}

// ─── Onglet Paramètres ──────────────────────────────────────────
function SettingsTab() {
  const { data } = useQuery({ queryKey: ['admin-settings'], queryFn: () => api.get('/api/admin/settings').then(r => r.data.settings) })
  const [values, setValues] = useState({})
  const [saved, setSaved] = useState(false)
  const qc = useQueryClient()

  const settings = data || []
  const getValue = (key) => values[key] !== undefined ? values[key] : (settings.find(s => s.key === key)?.value ?? '')

  const handleSave = async () => {
    const toSave = Object.entries(values).map(([key, value]) => ({ key, value }))
    await api.put('/api/admin/settings', { settings: toSave })
    setSaved(true); setTimeout(() => setSaved(false), 2000)
    qc.invalidateQueries(['admin-settings'])
  }

  const groups = {
    'Application': settings.filter(s => s.key.startsWith('app.')),
    'Intelligence Artificielle': settings.filter(s => s.key.startsWith('ai.')),
    'Sécurité': settings.filter(s => s.key.startsWith('security.')),
    'Rapports': settings.filter(s => s.key.startsWith('reports.'))
  }

  return (
    <div className="space-y-6">
      {Object.entries(groups).map(([group, groupSettings]) => (
        groupSettings.length > 0 && (
          <div key={group} className="bg-white rounded-xl border border-meva-line p-5">
            <h3 className="font-medium text-meva-ink mb-4">{group}</h3>
            <div className="space-y-3">
              {groupSettings.map(s => (
                <div key={s.key} className="flex items-start gap-4">
                  <div className="flex-1">
                    <label className="text-sm font-medium text-meva-ink">{s.key.split('.')[1]}</label>
                    {s.description && <p className="text-xs text-meva-ink/40">{s.description}</p>}
                  </div>
                  <input
                    className="w-48 px-3 py-1.5 text-sm border border-meva-line rounded-lg focus:outline-none focus:border-meva-ocean"
                    value={String(getValue(s.key))}
                    onChange={e => setValues({...values, [s.key]: e.target.value})}
                  />
                </div>
              ))}
            </div>
          </div>
        )
      ))}
      <button onClick={handleSave} className={`px-6 py-2.5 rounded-lg text-sm font-medium text-white transition-colors ${saved ? 'bg-green-600' : 'bg-meva-ocean hover:bg-meva-deep'}`}>
        {saved ? '✓ Sauvegardé' : 'Sauvegarder les paramètres'}
      </button>
    </div>
  )
}

// ─── Onglet Audit ────────────────────────────────────────────────
function AuditTab() {
  const [page, setPage] = useState(1)
  const { data } = useQuery({
    queryKey: ['admin-audit', page],
    queryFn: () => api.get(`/api/admin/audit?page=${page}&limit=50`).then(r => r.data)
  })
  const logs = data?.logs || []

  return (
    <div>
      <div className="bg-white rounded-xl border border-meva-line overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-meva-mist">
            <tr>
              {['Date', 'Utilisateur', 'Action', 'Ressource', 'IP'].map(h => (
                <th key={h} className="text-left px-4 py-3 text-xs font-medium text-meva-ink/60 uppercase tracking-wide">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-meva-line">
            {logs.map(log => (
              <tr key={log.id} className="hover:bg-meva-mist/50">
                <td className="px-4 py-2.5 font-mono text-xs text-meva-ink/50">{new Date(log.created_at).toLocaleString('fr-FR')}</td>
                <td className="px-4 py-2.5">{log.user_name || log.user_email || '—'}</td>
                <td className="px-4 py-2.5"><span className="font-mono text-xs px-2 py-0.5 bg-meva-mist rounded">{log.action}</span></td>
                <td className="px-4 py-2.5 text-meva-ink/60">{log.resource || '—'}</td>
                <td className="px-4 py-2.5 font-mono text-xs text-meva-ink/40">{log.ip_address || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex justify-center gap-3 mt-4">
        <button onClick={() => setPage(p => Math.max(1, p-1))} disabled={page === 1} className="px-4 py-2 text-sm bg-white border border-meva-line rounded-lg disabled:opacity-40">← Précédent</button>
        <span className="px-4 py-2 text-sm text-meva-ink/60">Page {page}</span>
        <button onClick={() => setPage(p => p+1)} disabled={logs.length < 50} className="px-4 py-2 text-sm bg-white border border-meva-line rounded-lg disabled:opacity-40">Suivant →</button>
      </div>
    </div>
  )
}
