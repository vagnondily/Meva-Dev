import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Brain, Plus, Trash2, X, BookOpen, FileType, Palette } from 'lucide-react'
import api from '../lib/api'

export default function TrainingPage() {
  const { id: projectId } = useParams()
  const [tab, setTab] = useState('examples')

  const tabs = [
    { id: 'examples', label: 'Corrections IA', icon: Brain },
    { id: 'knowledge', label: 'Base de connaissances', icon: BookOpen },
    { id: 'style', label: 'Style de rapport', icon: Palette }
  ]

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <header className="mb-6">
        <h1 className="text-2xl font-display font-semibold text-meva-ink">Entraînement MEVA</h1>
        <p className="text-meva-ink/50 mt-1">
          Personnalisez les réponses IA et le style des rapports pour ce projet
        </p>
      </header>

      <div className="flex gap-1 border-b border-meva-line mb-6">
        {tabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm border-b-2 transition-colors ${
              tab === t.id ? 'border-meva-ocean text-meva-ocean font-medium' : 'border-transparent text-meva-ink/50 hover:text-meva-ink'
            }`}>
            <t.icon size={15} /> {t.label}
          </button>
        ))}
      </div>

      {tab === 'examples'  && <ExamplesTab projectId={projectId} />}
      {tab === 'knowledge' && <KnowledgeTab projectId={projectId} />}
      {tab === 'style'     && <StyleTab projectId={projectId} />}
    </div>
  )
}

/* ─── Onglet Corrections IA ──────────────────────────────────── */
function ExamplesTab({ projectId }) {
  const qc = useQueryClient()
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ user_input: '', bad_response: '', good_response: '', context_type: 'chat' })
  const [saving, setSaving] = useState(false)

  const { data } = useQuery({
    queryKey: ['training-examples', projectId],
    queryFn: () => api.get(`/api/training/examples?project_id=${projectId}`).then(r => r.data.examples)
  })
  const examples = data || []

  const handleSave = async (e) => {
    e.preventDefault(); setSaving(true)
    await api.post('/api/training/examples', { ...form, project_id: projectId })
    qc.invalidateQueries(['training-examples', projectId])
    setForm({ user_input: '', bad_response: '', good_response: '', context_type: 'chat' })
    setShowForm(false); setSaving(false)
  }

  const handleDelete = async (id) => {
    await api.delete(`/api/training/examples/${id}`)
    qc.invalidateQueries(['training-examples', projectId])
  }

  return (
    <div className="space-y-4">
      <div className="bg-meva-sand/20 rounded-xl p-4 text-sm text-meva-ink/70 border border-meva-sand">
        <strong>Comment ça fonctionne :</strong> Quand MEVA génère une réponse incorrecte ou mal formulée,
        corrigez-la ici. Ces corrections sont injectées comme exemples dans les prochains prompts
        (few-shot learning) pour que MEVA apprenne votre style et vos attentes.
      </div>

      <div className="flex justify-end">
        <button onClick={() => setShowForm(!showForm)}
          className="flex items-center gap-2 px-4 py-2 bg-meva-ocean text-white rounded-lg text-sm font-medium hover:bg-meva-deep">
          <Plus size={16} /> Ajouter une correction
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="bg-white rounded-xl border border-meva-ocean/30 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-medium text-meva-ink">Nouvelle correction</h3>
            <button type="button" onClick={() => setShowForm(false)} className="text-meva-ink/40 hover:text-meva-ink"><X size={16} /></button>
          </div>

          <div>
            <label className="block text-xs font-medium text-meva-ocean uppercase tracking-wide mb-1">Contexte</label>
            <select className="input" value={form.context_type} onChange={e => setForm({...form, context_type: e.target.value})}>
              <option value="chat">Chat / Questions</option>
              <option value="analysis">Analyse de données</option>
              <option value="report">Rapport</option>
              <option value="infographic">Infographie</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-meva-ocean uppercase tracking-wide mb-1">Question / Demande originale *</label>
            <textarea required className="input min-h-[60px]" value={form.user_input}
              onChange={e => setForm({...form, user_input: e.target.value})}
              placeholder="Ex: Génère un résumé exécutif du dataset..." />
          </div>

          <div>
            <label className="block text-xs font-medium text-amber-600 uppercase tracking-wide mb-1">Réponse incorrecte (optionnel)</label>
            <textarea className="input min-h-[80px] border-amber-200 bg-amber-50/30" value={form.bad_response}
              onChange={e => setForm({...form, bad_response: e.target.value})}
              placeholder="Ce que MEVA a généré et qui n'est pas adapté..." />
          </div>

          <div>
            <label className="block text-xs font-medium text-green-600 uppercase tracking-wide mb-1">Réponse correcte *</label>
            <textarea required className="input min-h-[100px] border-green-200 bg-green-50/30" value={form.good_response}
              onChange={e => setForm({...form, good_response: e.target.value})}
              placeholder="La réponse idéale que MEVA devrait générer..." />
          </div>

          <button type="submit" disabled={saving}
            className="w-full py-2.5 bg-meva-ocean text-white rounded-lg text-sm font-medium hover:bg-meva-deep disabled:opacity-60">
            {saving ? 'Sauvegarde...' : 'Sauvegarder la correction'}
          </button>
        </form>
      )}

      <div className="space-y-3">
        {examples.map(ex => (
          <div key={ex.id} className="bg-white rounded-xl border border-meva-line p-4">
            <div className="flex items-start justify-between gap-3 mb-2">
              <div className="flex-1">
                <span className="text-xs px-2 py-0.5 rounded-full bg-meva-mist text-meva-ink/60 font-mono">{ex.context_type}</span>
                <p className="text-sm font-medium text-meva-ink mt-1">{ex.user_input}</p>
              </div>
              <button onClick={() => handleDelete(ex.id)} className="text-meva-ink/30 hover:text-meva-terra shrink-0">
                <Trash2 size={14} />
              </button>
            </div>
            {ex.bad_response && (
              <div className="mt-2 px-3 py-2 bg-amber-50 border border-amber-100 rounded-lg text-xs text-amber-800 line-clamp-2">
                ✗ {ex.bad_response}
              </div>
            )}
            <div className="mt-2 px-3 py-2 bg-green-50 border border-green-100 rounded-lg text-xs text-green-800 line-clamp-3">
              ✓ {ex.good_response}
            </div>
            <p className="text-xs text-meva-ink/30 mt-2">Validé par {ex.validated_by_name} · {new Date(ex.created_at).toLocaleDateString('fr-FR')}</p>
          </div>
        ))}
        {examples.length === 0 && !showForm && (
          <p className="text-center py-10 text-meva-ink/40 text-sm">Aucune correction enregistrée pour ce projet.</p>
        )}
      </div>
      <style>{`.input{width:100%;padding:.625rem .75rem;border:1px solid #D8D2C4;border-radius:.5rem;font-size:.875rem;outline:none}.input:focus{border-color:#1C5C7A;}`}</style>
    </div>
  )
}

/* ─── Onglet Base de connaissances ───────────────────────────── */
function KnowledgeTab({ projectId }) {
  const qc = useQueryClient()
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ title: '', content: '', knowledge_type: 'methodology' })
  const [saving, setSaving] = useState(false)

  const { data } = useQuery({
    queryKey: ['project-knowledge', projectId],
    queryFn: () => api.get(`/api/training/knowledge?project_id=${projectId}`).then(r => r.data.knowledge)
  })
  const knowledge = data || []

  const TYPES = [
    { value: 'indicator_definition', label: 'Définition d\'indicateur' },
    { value: 'methodology', label: 'Méthodologie' },
    { value: 'theory_of_change', label: 'Théorie du changement' },
    { value: 'business_rule', label: 'Règle métier' },
    { value: 'correction', label: 'Correction validée' }
  ]

  const handleSave = async (e) => {
    e.preventDefault(); setSaving(true)
    await api.post('/api/training/knowledge', { ...form, project_id: projectId })
    qc.invalidateQueries(['project-knowledge', projectId])
    setForm({ title: '', content: '', knowledge_type: 'methodology' })
    setShowForm(false); setSaving(false)
  }

  const handleDelete = async (id) => {
    await api.delete(`/api/training/knowledge/${id}`)
    qc.invalidateQueries(['project-knowledge', projectId])
  }

  const grouped = TYPES.reduce((acc, t) => {
    acc[t.value] = knowledge.filter(k => k.knowledge_type === t.value)
    return acc
  }, {})

  return (
    <div className="space-y-4">
      <div className="bg-meva-sand/20 rounded-xl p-4 text-sm text-meva-ink/70 border border-meva-sand">
        <strong>Base de connaissances projet :</strong> Ces informations sont injectées automatiquement
        dans le contexte de l'IA pour chaque conversation liée à ce projet — définitions d'indicateurs,
        méthodologies approuvées, règles métier spécifiques.
      </div>

      <div className="flex justify-end">
        <button onClick={() => setShowForm(!showForm)}
          className="flex items-center gap-2 px-4 py-2 bg-meva-ocean text-white rounded-lg text-sm font-medium hover:bg-meva-deep">
          <Plus size={16} /> Ajouter une connaissance
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="bg-white rounded-xl border border-meva-ocean/30 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-medium">Nouvelle entrée</h3>
            <button type="button" onClick={() => setShowForm(false)}><X size={16} /></button>
          </div>
          <div>
            <label className="block text-xs font-medium text-meva-ocean uppercase tracking-wide mb-1">Type</label>
            <select className="input" value={form.knowledge_type} onChange={e => setForm({...form, knowledge_type: e.target.value})}>
              {TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-meva-ocean uppercase tracking-wide mb-1">Titre *</label>
            <input required className="input" value={form.title} onChange={e => setForm({...form, title: e.target.value})} />
          </div>
          <div>
            <label className="block text-xs font-medium text-meva-ocean uppercase tracking-wide mb-1">Contenu *</label>
            <textarea required className="input min-h-[100px]" value={form.content}
              onChange={e => setForm({...form, content: e.target.value})}
              placeholder="Définition, description ou règle à retenir..." />
          </div>
          <button type="submit" disabled={saving}
            className="w-full py-2.5 bg-meva-ocean text-white rounded-lg text-sm font-medium disabled:opacity-60">
            {saving ? 'Sauvegarde...' : 'Ajouter à la base'}
          </button>
        </form>
      )}

      {TYPES.map(type => {
        const items = grouped[type.value] || []
        if (items.length === 0) return null
        return (
          <div key={type.value}>
            <h3 className="text-xs font-medium text-meva-ink/50 uppercase tracking-wide mb-2">{type.label} ({items.length})</h3>
            <div className="space-y-2">
              {items.map(k => (
                <div key={k.id} className="bg-white rounded-xl border border-meva-line p-4 flex gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-meva-ink">{k.title}</p>
                    <p className="text-sm text-meva-ink/60 mt-1 line-clamp-3">{k.content}</p>
                  </div>
                  <button onClick={() => handleDelete(k.id)} className="text-meva-ink/30 hover:text-meva-terra shrink-0">
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )
      })}
      <style>{`.input{width:100%;padding:.625rem .75rem;border:1px solid #D8D2C4;border-radius:.5rem;font-size:.875rem;outline:none}.input:focus{border-color:#1C5C7A;}`}</style>
    </div>
  )
}

/* ─── Onglet Style de rapport ────────────────────────────────── */
function StyleTab({ projectId }) {
  const qc = useQueryClient()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const { data } = useQuery({
    queryKey: ['report-style', projectId],
    queryFn: () => api.get(`/api/training/report-style/${projectId}`).then(r => r.data.style)
  })

  const [form, setForm] = useState({
    report_type: data?.report_type || 'donor_report',
    language: data?.language || 'fr',
    tone: data?.tone || 'professional',
    instructions: data?.instructions || '',
    primary_color: data?.color_palette?.primary || '#1C5C7A'
  })

  const handleSave = async () => {
    setSaving(true)
    await api.put(`/api/training/report-style/${projectId}`, {
      ...form,
      color_palette: { primary: form.primary_color }
    })
    qc.invalidateQueries(['report-style', projectId])
    setSaved(true); setTimeout(() => setSaved(false), 2000)
    setSaving(false)
  }

  const REPORT_TYPES = [
    { value: 'donor_report', label: 'Rapport bailleur' },
    { value: 'situation_report', label: 'Rapport de situation' },
    { value: 'evaluation', label: 'Rapport d\'évaluation' },
    { value: 'monthly_report', label: 'Rapport mensuel' },
    { value: 'infographic', label: 'Infographie' }
  ]

  return (
    <div className="space-y-5">
      <div className="bg-meva-sand/20 rounded-xl p-4 text-sm text-meva-ink/70 border border-meva-sand">
        <strong>Style de rapport :</strong> Ces paramètres guident MEVA lors de la génération de rapports
        et d'infographies pour ce projet. Plus vos instructions sont précises, plus les résultats seront adaptés.
      </div>

      <div className="bg-white rounded-xl border border-meva-line p-5 space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-meva-ocean uppercase tracking-wide mb-1">Type de rapport principal</label>
            <select className="input" value={form.report_type} onChange={e => setForm({...form, report_type: e.target.value})}>
              {REPORT_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-meva-ocean uppercase tracking-wide mb-1">Langue</label>
            <select className="input" value={form.language} onChange={e => setForm({...form, language: e.target.value})}>
              <option value="fr">Français</option>
              <option value="en">Anglais</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-meva-ocean uppercase tracking-wide mb-1">Ton</label>
            <select className="input" value={form.tone} onChange={e => setForm({...form, tone: e.target.value})}>
              <option value="professional">Professionnel</option>
              <option value="technical">Technique</option>
              <option value="accessible">Accessible (grand public)</option>
              <option value="concise">Concis (décideurs)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-meva-ocean uppercase tracking-wide mb-1">Couleur principale</label>
            <div className="flex gap-2 items-center">
              <input type="color" value={form.primary_color} onChange={e => setForm({...form, primary_color: e.target.value})}
                className="h-10 w-14 rounded border border-meva-line cursor-pointer" />
              <span className="text-sm font-mono text-meva-ink/60">{form.primary_color}</span>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-meva-ocean uppercase tracking-wide mb-1">
            Instructions personnalisées pour MEVA
          </label>
          <textarea
            className="input min-h-[120px]"
            value={form.instructions}
            onChange={e => setForm({...form, instructions: e.target.value})}
            placeholder={`Ex: "Les rapports pour ce projet doivent toujours inclure :
- Un résumé exécutif en 3 points
- Les données ventilées par genre
- Une section 'Leçons apprises'
- Les recommandations doivent être numérotées et assignées à un responsable"`}
          />
        </div>

        <button onClick={handleSave} disabled={saving}
          className={`w-full py-2.5 rounded-lg text-sm font-medium text-white transition-colors ${saved ? 'bg-green-600' : 'bg-meva-ocean hover:bg-meva-deep'} disabled:opacity-60`}>
          {saved ? '✓ Style sauvegardé' : saving ? 'Sauvegarde...' : 'Sauvegarder le style'}
        </button>
      </div>
      <style>{`.input{width:100%;padding:.625rem .75rem;border:1px solid #D8D2C4;border-radius:.5rem;font-size:.875rem;outline:none}.input:focus{border-color:#1C5C7A;}`}</style>
    </div>
  )
}
