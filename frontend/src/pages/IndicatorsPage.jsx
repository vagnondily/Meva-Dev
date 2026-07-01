import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { indicatorsApi } from '../lib/api'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts'
import { Plus, X, TrendingUp } from 'lucide-react'

export default function IndicatorsPage() {
  const { id: projectId } = useParams()
  const [showModal, setShowModal] = useState(false)
  const queryClient = useQueryClient()

  const { data: indicators } = useQuery({
    queryKey: ['indicators', projectId],
    queryFn: () => indicatorsApi.list(projectId).then(r => r.data.indicators)
  })

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <header className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-display font-semibold text-meva-ink">Indicateurs</h1>
          <p className="text-meva-ink/50 mt-1">Suivi de performance dans le temps</p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="flex items-center gap-2 px-4 py-2.5 bg-meva-ocean text-white rounded-lg text-sm font-medium hover:bg-meva-deep transition-colors"
        >
          <Plus size={16} /> Nouvel indicateur
        </button>
      </header>

      <div className="space-y-4">
        {(indicators || []).map(ind => (
          <IndicatorCard key={ind.id} indicator={ind} projectId={projectId} />
        ))}

        {indicators?.length === 0 && (
          <p className="text-center py-12 text-meva-ink/40 text-sm">Aucun indicateur défini pour ce projet.</p>
        )}
      </div>

      {showModal && (
        <NewIndicatorModal
          projectId={projectId}
          onClose={() => setShowModal(false)}
          onCreated={() => {
            queryClient.invalidateQueries(['indicators', projectId])
            setShowModal(false)
          }}
        />
      )}
    </div>
  )
}

function IndicatorCard({ indicator, projectId }) {
  const [showAddValue, setShowAddValue] = useState(false)
  const queryClient = useQueryClient()
  const values = (indicator.values || []).map(v => ({
    period: v.period,
    value: parseFloat(v.value)
  }))

  const latest = values[values.length - 1]?.value
  const progress = indicator.target ? ((latest || 0) / parseFloat(indicator.target) * 100).toFixed(0) : null

  return (
    <div className="bg-white rounded-xl border border-meva-line p-5">
      <div className="flex items-start justify-between mb-3">
        <div>
          <h3 className="font-medium text-meva-ink">{indicator.name}</h3>
          {indicator.category && <span className="text-xs text-meva-ocean font-mono">{indicator.category}</span>}
        </div>
        <button
          onClick={() => setShowAddValue(true)}
          className="text-xs px-3 py-1.5 bg-meva-mist rounded-lg text-meva-ocean hover:bg-meva-ocean/10 transition-colors"
        >
          + Valeur
        </button>
      </div>

      <div className="flex items-center gap-6 mb-4">
        <div>
          <p className="text-2xl font-display font-semibold text-meva-ink">
            {latest !== undefined ? latest : '—'} <span className="text-sm font-normal text-meva-ink/40">{indicator.unit}</span>
          </p>
          <p className="text-xs text-meva-ink/40">Valeur actuelle</p>
        </div>
        {indicator.target && (
          <div>
            <p className="text-lg font-medium text-meva-ink/70">{indicator.target} {indicator.unit}</p>
            <p className="text-xs text-meva-ink/40">Cible {progress && `(${progress}%)`}</p>
          </div>
        )}
      </div>

      {values.length > 1 && (
        <ResponsiveContainer width="100%" height={140}>
          <LineChart data={values}>
            <CartesianGrid strokeDasharray="3 3" stroke="#D8D2C4" opacity={0.5} />
            <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#0E1F2B99' }} />
            <YAxis tick={{ fontSize: 11, fill: '#0E1F2B99' }} />
            <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #D8D2C4' }} />
            {indicator.target && <ReferenceLine y={indicator.target} stroke="#C8693C" strokeDasharray="4 4" />}
            <Line type="monotone" dataKey="value" stroke="#1C5C7A" strokeWidth={2} dot={{ r: 3 }} />
          </LineChart>
        </ResponsiveContainer>
      )}

      {showAddValue && (
        <AddValueModal
          indicatorId={indicator.id}
          onClose={() => setShowAddValue(false)}
          onAdded={() => {
            queryClient.invalidateQueries(['indicators', projectId])
            setShowAddValue(false)
          }}
        />
      )}
    </div>
  )
}

function NewIndicatorModal({ projectId, onClose, onCreated }) {
  const [form, setForm] = useState({ name: '', description: '', category: '', unit: '', baseline: '', target: '', alertThresholdLow: '', alertThresholdHigh: '' })
  const [loading, setLoading] = useState(false)
  const [showThresholds, setShowThresholds] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    try {
      await indicatorsApi.create({ ...form, projectId })
      onCreated()
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal title="Nouvel indicateur" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        <input required placeholder="Nom de l'indicateur" value={form.name}
          onChange={e => setForm({ ...form, name: e.target.value })} className="input" />
        <input placeholder="Catégorie (ex: Nutrition)" value={form.category}
          onChange={e => setForm({ ...form, category: e.target.value })} className="input" />
        <div className="grid grid-cols-3 gap-2">
          <input placeholder="Unité" value={form.unit}
            onChange={e => setForm({ ...form, unit: e.target.value })} className="input" />
          <input type="number" placeholder="Référence" value={form.baseline}
            onChange={e => setForm({ ...form, baseline: e.target.value })} className="input" />
          <input type="number" placeholder="Cible" value={form.target}
            onChange={e => setForm({ ...form, target: e.target.value })} className="input" />
        </div>

        <button
          type="button"
          onClick={() => setShowThresholds(!showThresholds)}
          className="text-xs text-meva-ocean hover:underline"
        >
          {showThresholds ? '− Masquer' : '+ Définir'} les seuils d'alerte (optionnel)
        </button>

        {showThresholds && (
          <div className="grid grid-cols-2 gap-2 p-3 bg-meva-mist rounded-lg">
            <div>
              <label className="text-xs text-meva-ink/50 block mb-1">Seuil bas (alerte si en dessous)</label>
              <input type="number" placeholder="Ex: 50" value={form.alertThresholdLow}
                onChange={e => setForm({ ...form, alertThresholdLow: e.target.value })} className="input" />
            </div>
            <div>
              <label className="text-xs text-meva-ink/50 block mb-1">Seuil haut (alerte si au dessus)</label>
              <input type="number" placeholder="Ex: 200" value={form.alertThresholdHigh}
                onChange={e => setForm({ ...form, alertThresholdHigh: e.target.value })} className="input" />
            </div>
          </div>
        )}

        <button type="submit" disabled={loading} className="w-full py-2.5 bg-meva-ocean text-white rounded-lg text-sm font-medium hover:bg-meva-deep disabled:opacity-60">
          {loading ? 'Création…' : 'Créer'}
        </button>
      </form>
      <style>{`.input { width: 100%; padding: 0.625rem 0.75rem; border: 1px solid #D8D2C4; border-radius: 0.5rem; font-size: 0.875rem; outline: none; }`}</style>
    </Modal>
  )
}

function AddValueModal({ indicatorId, onClose, onAdded }) {
  const [form, setForm] = useState({ value: '', period: '', notes: '' })
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    try {
      await indicatorsApi.addValue(indicatorId, form)
      onAdded()
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal title="Ajouter une valeur" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3">
        <input required type="number" step="any" placeholder="Valeur" value={form.value}
          onChange={e => setForm({ ...form, value: e.target.value })} className="input" />
        <input required placeholder="Période (ex: Mai 2026)" value={form.period}
          onChange={e => setForm({ ...form, period: e.target.value })} className="input" />
        <textarea placeholder="Notes (optionnel)" value={form.notes}
          onChange={e => setForm({ ...form, notes: e.target.value })} className="input" />
        <button type="submit" disabled={loading} className="w-full py-2.5 bg-meva-ocean text-white rounded-lg text-sm font-medium hover:bg-meva-deep disabled:opacity-60">
          {loading ? 'Ajout…' : 'Ajouter'}
        </button>
      </form>
      <style>{`.input { width: 100%; padding: 0.625rem 0.75rem; border: 1px solid #D8D2C4; border-radius: 0.5rem; font-size: 0.875rem; outline: none; }`}</style>
    </Modal>
  )
}

function Modal({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 bg-meva-ink/40 flex items-center justify-center z-50 px-4">
      <div className="bg-white rounded-xl p-6 w-full max-w-sm">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-display font-medium text-meva-ink">{title}</h2>
          <button onClick={onClose} className="text-meva-ink/40 hover:text-meva-ink"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}
