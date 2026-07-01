import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { BarChart2, FileText, AlertTriangle, Database, ExternalLink, RefreshCw } from 'lucide-react'
import api from '../lib/api'

const DATA_ENGINE_BASE = '/data'

export default function ProjectDashboardPage() {
  const { id: projectId } = useParams()
  const [selectedDataset, setSelectedDataset] = useState(null)
  const [infographicHtml, setInfographicHtml] = useState(null)
  const [loadingInfographic, setLoadingInfographic] = useState(false)

  const { data: summary, isLoading } = useQuery({
    queryKey: ['project-dashboard', projectId],
    queryFn: () => fetch(`${DATA_ENGINE_BASE}/project-dashboard/${projectId}/summary`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('meva_token')}` }
    }).then(r => r.json())
  })

  const { data: autoStats, isLoading: loadingStats } = useQuery({
    queryKey: ['dataset-auto-stats', selectedDataset],
    queryFn: () => fetch(`${DATA_ENGINE_BASE}/project-dashboard/${projectId}/dataset/${selectedDataset}/auto-stats`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('meva_token')}` }
    }).then(r => r.json()),
    enabled: !!selectedDataset
  })

  const loadInfographic = async (datasetId) => {
    setLoadingInfographic(true)
    try {
      const res = await fetch(`${DATA_ENGINE_BASE}/project-dashboard/${projectId}/dataset/${datasetId}/infographic`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('meva_token')}` }
      })
      const data = await res.json()
      setInfographicHtml(data.html)
    } finally {
      setLoadingInfographic(false)
    }
  }

  if (isLoading) return <div className="p-8 text-meva-ink/40">Chargement du dashboard...</div>

  const datasets = summary?.datasets || []
  const alerts = summary?.alerts || []
  const criticalAlerts = alerts.find(a => a.severity === 'critical')?.count || 0

  return (
    <div className="p-8 max-w-7xl mx-auto">
      <header className="mb-6">
        <h1 className="text-2xl font-display font-semibold text-meva-ink">Dashboard analytique</h1>
        <p className="text-meva-ink/50 mt-1">Analyse automatique des datasets — commentaires IA et infographies</p>
      </header>

      {/* KPI globaux */}
      <div className="grid grid-cols-4 gap-3 mb-6">
        <KPICard icon={Database} label="Datasets" value={summary?.datasets_count || 0} color="ocean" />
        <KPICard icon={BarChart2} label="Analyses" value={summary?.analyses_summary?.reduce((s, a) => s + parseInt(a.count), 0) || 0} color="sky" />
        <KPICard icon={FileText} label="Indicateurs" value={summary?.indicators?.length || 0} color="ocean" />
        <KPICard icon={AlertTriangle} label="Alertes" value={criticalAlerts} color={criticalAlerts > 0 ? 'terra' : 'ocean'} />
      </div>

      <div className="grid grid-cols-3 gap-5">
        {/* Liste des datasets */}
        <div className="col-span-1">
          <h2 className="text-sm font-medium text-meva-ink/60 uppercase tracking-wide mb-3">Datasets ({datasets.length})</h2>
          <div className="space-y-2">
            {datasets.map(ds => (
              <button
                key={ds.id}
                onClick={() => { setSelectedDataset(ds.id); setInfographicHtml(null) }}
                className={`w-full text-left p-3 rounded-xl border transition-all ${selectedDataset === ds.id ? 'border-meva-ocean bg-meva-ocean/5' : 'border-meva-line bg-white hover:border-meva-ocean/40'}`}
              >
                <div className="flex items-start justify-between">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-meva-ink truncate">{ds.name}</p>
                    <p className="text-xs text-meva-ink/40 font-mono mt-0.5">{ds.row_count?.toLocaleString()} lignes · {ds.column_count} col.</p>
                  </div>
                  <QualityBadge score={ds.quality_score} />
                </div>
              </button>
            ))}
            {datasets.length === 0 && (
              <div className="text-center py-8 text-meva-ink/40 text-sm">
                Aucun dataset importé.<br />
                <span className="text-xs">Importez des données via l'onglet Données.</span>
              </div>
            )}
          </div>
        </div>

        {/* Détail du dataset sélectionné */}
        <div className="col-span-2">
          {!selectedDataset && (
            <div className="flex items-center justify-center h-64 bg-white rounded-xl border border-meva-line text-meva-ink/30">
              Sélectionnez un dataset pour voir son analyse
            </div>
          )}

          {selectedDataset && loadingStats && (
            <div className="flex items-center justify-center h-64 bg-white rounded-xl border border-meva-line text-meva-ink/40">
              <RefreshCw size={20} className="animate-spin mr-2" /> Analyse en cours...
            </div>
          )}

          {selectedDataset && autoStats && !loadingStats && (
            <div className="space-y-4">
              {/* Commentaire IA */}
              {autoStats.ai_comment && (
                <div className="bg-gradient-to-br from-meva-ink to-meva-deep text-white rounded-xl p-5">
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-6 h-6 rounded-full bg-meva-sky/30 flex items-center justify-center">
                      <span className="text-xs">IA</span>
                    </div>
                    <span className="text-sm font-medium opacity-80">Analyse MEVA</span>
                  </div>
                  <div className="text-sm leading-relaxed opacity-90 whitespace-pre-line">{autoStats.ai_comment}</div>
                </div>
              )}

              {/* Stats rapides par colonne */}
              <div className="bg-white rounded-xl border border-meva-line p-5">
                <h3 className="font-medium text-meva-ink mb-3">Profil des variables</h3>
                <div className="space-y-2">
                  {autoStats.profiles?.slice(0, 10).map(p => (
                    <div key={p.name} className="flex items-center gap-3 text-sm">
                      <span className={`shrink-0 text-xs px-2 py-0.5 rounded font-mono ${
                        p.dtype === 'numeric' ? 'bg-blue-50 text-blue-700' :
                        p.dtype === 'categorical' ? 'bg-amber-50 text-amber-700' :
                        p.dtype === 'datetime' ? 'bg-green-50 text-green-700' :
                        'bg-meva-line/30 text-meva-ink/60'
                      }`}>{p.dtype}</span>
                      <span className="flex-1 truncate text-meva-ink">{p.name}</span>
                      <span className="text-meva-ink/40 shrink-0">
                        {p.missing_pct > 0 ? (
                          <span className={p.missing_pct > 30 ? 'text-meva-terra' : 'text-amber-600'}>{p.missing_pct}% manq.</span>
                        ) : '✓'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Bouton infographie */}
              <button
                onClick={() => loadInfographic(selectedDataset)}
                disabled={loadingInfographic}
                className="w-full py-3 bg-meva-ocean text-white rounded-xl font-medium text-sm hover:bg-meva-deep transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
              >
                <BarChart2 size={16} />
                {loadingInfographic ? 'Génération de l\'infographie...' : 'Générer l\'infographie HTML'}
              </button>

              {/* Affichage de l'infographie */}
              {infographicHtml && (
                <div className="bg-white rounded-xl border border-meva-line overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-meva-line">
                    <span className="text-sm font-medium text-meva-ink">Infographie interactive</span>
                    <button
                      onClick={() => {
                        const w = window.open()
                        w.document.write(infographicHtml)
                        w.document.close()
                      }}
                      className="flex items-center gap-1 text-xs text-meva-ocean hover:underline"
                    >
                      <ExternalLink size={12} /> Ouvrir en plein écran
                    </button>
                  </div>
                  <iframe
                    srcDoc={infographicHtml}
                    className="w-full"
                    style={{ height: '600px', border: 'none' }}
                    title="Infographie dataset"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function KPICard({ icon: Icon, label, value, color }) {
  const colors = { ocean: 'text-meva-ocean', sky: 'text-meva-sky', terra: 'text-meva-terra' }
  return (
    <div className="bg-white rounded-xl border border-meva-line p-4">
      <Icon size={16} className={`${colors[color]} mb-2`} />
      <p className={`text-2xl font-display font-semibold ${colors[color]}`}>{value}</p>
      <p className="text-xs text-meva-ink/50 mt-0.5">{label}</p>
    </div>
  )
}

function QualityBadge({ score }) {
  const color = score >= 80 ? 'bg-green-50 text-green-700' : score >= 60 ? 'bg-amber-50 text-amber-700' : 'bg-meva-terra/10 text-meva-terra'
  return <span className={`text-xs px-2 py-0.5 rounded-full shrink-0 ${color}`}>{score}/100</span>
}
