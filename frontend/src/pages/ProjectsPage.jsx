import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { projectsApi } from '../lib/api'
import { Plus, X, MapPin } from 'lucide-react'

export default function ProjectsPage() {
  const [showModal, setShowModal] = useState(false)
  const queryClient = useQueryClient()

  const { data: projects } = useQuery({
    queryKey: ['projects'],
    queryFn: () => projectsApi.list().then(r => r.data.projects)
  })

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <header className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-display font-semibold text-meva-ink">Projets</h1>
          <p className="text-meva-ink/50 mt-1">Gérez vos programmes de suivi & évaluation</p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="flex items-center gap-2 px-4 py-2.5 bg-meva-ocean text-white rounded-lg text-sm font-medium hover:bg-meva-deep transition-colors"
        >
          <Plus size={16} /> Nouveau projet
        </button>
      </header>

      <div className="grid grid-cols-2 gap-4">
        {(projects || []).map(project => (
          <Link
            key={project.id}
            to={`/projects/${project.id}`}
            className="bg-white rounded-xl border border-meva-line p-5 hover:border-meva-ocean/40 hover:shadow-sm transition-all"
          >
            <div className="flex items-start justify-between mb-2">
              <h3 className="font-medium text-meva-ink">{project.name}</h3>
              <span className={`text-xs px-2 py-0.5 rounded-full shrink-0 ml-2 ${
                project.status === 'active' ? 'bg-meva-ocean/10 text-meva-ocean' : 'bg-meva-line/50 text-meva-ink/50'
              }`}>
                {project.status === 'active' ? 'Actif' : project.status}
              </span>
            </div>
            <p className="text-sm text-meva-ink/50 mb-3 line-clamp-2">{project.description || 'Aucune description'}</p>
            <div className="flex items-center gap-4 text-xs text-meva-ink/40">
              {project.program && <span className="font-mono px-2 py-0.5 bg-meva-sand/40 rounded">{project.program}</span>}
              {project.region && (
                <span className="flex items-center gap-1"><MapPin size={11} /> {project.region}</span>
              )}
            </div>
          </Link>
        ))}
      </div>

      {projects?.length === 0 && (
        <div className="text-center py-16 text-meva-ink/40">
          Aucun projet. Créez-en un pour commencer.
        </div>
      )}

      {showModal && (
        <NewProjectModal
          onClose={() => setShowModal(false)}
          onCreated={() => {
            queryClient.invalidateQueries(['projects'])
            setShowModal(false)
          }}
        />
      )}
    </div>
  )
}

function NewProjectModal({ onClose, onCreated }) {
  const [form, setForm] = useState({ name: '', description: '', program: '', region: '' })
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    try {
      await projectsApi.create(form)
      onCreated()
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-meva-ink/40 flex items-center justify-center z-50 px-4">
      <div className="bg-white rounded-xl p-6 w-full max-w-md">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-display font-medium text-meva-ink">Nouveau projet</h2>
          <button onClick={onClose} className="text-meva-ink/40 hover:text-meva-ink">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <Field label="Nom du projet" required>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="input"
              placeholder="Ex: Suivi GD/PREVMA 2026"
            />
          </Field>
          <Field label="Description">
            <textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="input min-h-[80px]"
              placeholder="Brève description du projet"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Programme">
              <input
                value={form.program}
                onChange={(e) => setForm({ ...form, program: e.target.value })}
                className="input"
                placeholder="GD/PREVMA"
              />
            </Field>
            <Field label="Région">
              <input
                value={form.region}
                onChange={(e) => setForm({ ...form, region: e.target.value })}
                className="input"
                placeholder="Androy"
              />
            </Field>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-meva-ocean text-white rounded-lg text-sm font-medium hover:bg-meva-deep transition-colors disabled:opacity-60"
          >
            {loading ? 'Création…' : 'Créer le projet'}
          </button>
        </form>
      </div>

      <style>{`.input { width: 100%; padding: 0.625rem 0.75rem; border: 1px solid #D8D2C4; border-radius: 0.5rem; font-size: 0.875rem; outline: none; } .input:focus { border-color: #1C5C7A; box-shadow: 0 0 0 3px rgba(28,92,122,0.1); }`}</style>
    </div>
  )
}

function Field({ label, required, children }) {
  return (
    <div>
      <label className="block text-xs font-medium text-meva-ocean uppercase tracking-wide mb-1.5">
        {label} {required && <span className="text-meva-terra">*</span>}
      </label>
      {children}
    </div>
  )
}
