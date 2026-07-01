import { useState, useRef } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Upload, Database, Trash2, CheckCircle2, Clock, XCircle, Loader2, FileSpreadsheet } from 'lucide-react'

const DATA_ENGINE = '/data'
const STATUS_CFG = {
  pending:    { label: 'En attente',  Icon: Clock,        color: 'text-meva-ink/40' },
  processing: { label: 'Traitement…', Icon: Loader2,      color: 'text-meva-sky',   spin: true },
  ready:      { label: 'Prêt',        Icon: CheckCircle2, color: 'text-green-600' },
  error:      { label: 'Erreur',      Icon: XCircle,      color: 'text-meva-terra' }
}

export default function DatasetsPage() {
  const { id: projectId } = useParams()
  const [uploading, setUploading] = useState(false)
  const [uploadResult, setUploadResult] = useState(null)
  const [error, setError] = useState('')
  const fileRef = useRef()
  const qc = useQueryClient()
  const token = localStorage.getItem('meva_token')

  const { data } = useQuery({
    queryKey: ['datasets', projectId],
    queryFn: () => fetch(`${DATA_ENGINE}/datasets/?project_id=${projectId}`, {
      headers: { Authorization: `Bearer ${token}` }
    }).then(r => r.json()).then(d => d.datasets || []),
    refetchInterval: 5000
  })
  const datasets = data || []

  const handleUpload = async (files) => {
    setUploading(true); setError(''); setUploadResult(null)
    try {
      for (const file of files) {
        const form = new FormData()
        form.append('file', file)
        form.append('project_id', projectId)
        const res = await fetch(`${DATA_ENGINE}/datasets/upload`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.detail || 'Erreur lors de l\'import')

        // Si c'est un ZIP, afficher le rapport
        if (data.datasets_imported) {
          setUploadResult(data)
        }
      }
      qc.invalidateQueries(['datasets', projectId])
    } catch (e) {
      setError(e.message)
    } finally {
      setUploading(false)
    }
  }

  const handleDelete = async (id) => {
    await fetch(`${DATA_ENGINE}/datasets/${id}`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${token}` }
    })
    qc.invalidateQueries(['datasets', projectId])
  }

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <header className="mb-6">
        <h1 className="text-2xl font-display font-semibold text-meva-ink">Données</h1>
        <p className="text-meva-ink/50 mt-1">
          Importez vos datasets — CSV, Excel, SPSS, Stata, Parquet, JSON, ZIP
        </p>
      </header>

      {/* Zone de drop */}
      <div
        onDragOver={e => e.preventDefault()}
        onDrop={e => { e.preventDefault(); handleUpload(Array.from(e.dataTransfer.files)) }}
        onClick={() => fileRef.current?.click()}
        className="border-2 border-dashed border-meva-line rounded-xl p-10 text-center cursor-pointer hover:border-meva-ocean/40 hover:bg-meva-ocean/5 transition-colors mb-5"
      >
        <Upload size={28} className="mx-auto text-meva-ocean/50 mb-3" />
        <p className="font-medium text-meva-ink/70">Glissez vos fichiers ou cliquez pour parcourir</p>
        <p className="text-xs text-meva-ink/40 mt-1">
          CSV · Excel · SPSS (.sav) · Stata (.dta) · Parquet · JSON · GeoJSON · ZIP (archivage multiple)
        </p>
        <input ref={fileRef} type="file" multiple className="hidden"
          accept=".csv,.tsv,.xlsx,.xls,.sav,.dta,.parquet,.feather,.json,.geojson,.zip"
          onChange={e => handleUpload(Array.from(e.target.files))} />
        {uploading && (
          <div className="mt-3 flex items-center justify-center gap-2 text-sm text-meva-ocean">
            <Loader2 size={16} className="animate-spin" /> Import en cours…
          </div>
        )}
      </div>

      {error && (
        <div className="mb-4 px-4 py-3 bg-meva-terra/10 text-meva-terra text-sm rounded-xl border border-meva-terra/20">
          {error}
        </div>
      )}

      {/* Rapport d'import ZIP */}
      {uploadResult && (
        <div className="mb-4 bg-white rounded-xl border border-meva-line p-4">
          <h3 className="font-medium text-meva-ink mb-3">Rapport d'import — {uploadResult.archive_name}</h3>
          <p className="text-sm text-green-700 mb-1">✓ {uploadResult.datasets_imported?.length} dataset(s) importé(s)</p>
          {uploadResult.documents_found?.length > 0 && (
            <p className="text-sm text-meva-ocean">📄 {uploadResult.documents_found.length} document(s) trouvé(s) → indexer via l'onglet Documents</p>
          )}
          {uploadResult.errors?.map((e, i) => (
            <p key={i} className="text-sm text-meva-terra">✗ {e.file} : {e.error}</p>
          ))}
        </div>
      )}

      {/* Liste datasets */}
      <div className="space-y-2">
        {datasets.map(ds => {
          const cfg = STATUS_CFG[ds.status] || STATUS_CFG.pending
          const Icon = cfg.Icon
          return (
            <div key={ds.id} className="flex items-center gap-3 bg-white rounded-xl border border-meva-line px-4 py-3">
              <FileSpreadsheet size={18} className="text-meva-ocean shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-meva-ink truncate">{ds.name}</p>
                <div className="flex gap-3 text-xs text-meva-ink/40 mt-0.5 font-mono">
                  <span>{ds.row_count?.toLocaleString()} lignes</span>
                  <span>{ds.column_count} colonnes</span>
                  <span className="uppercase">{ds.source_format}</span>
                </div>
              </div>
              <QualityScore score={ds.quality_score} />
              <span className={`flex items-center gap-1.5 text-xs shrink-0 ${cfg.color}`}>
                <Icon size={13} className={cfg.spin ? 'animate-spin' : ''} />
                {cfg.label}
              </span>
              <button onClick={() => handleDelete(ds.id)} className="text-meva-ink/30 hover:text-meva-terra">
                <Trash2 size={15} />
              </button>
            </div>
          )
        })}
        {datasets.length === 0 && !uploading && (
          <p className="text-center py-10 text-meva-ink/40 text-sm">
            Aucun dataset importé pour ce projet.
          </p>
        )}
      </div>
    </div>
  )
}

function QualityScore({ score }) {
  if (score == null) return null
  const color = score >= 80 ? 'text-green-600' : score >= 60 ? 'text-amber-600' : 'text-meva-terra'
  return <span className={`text-xs font-mono shrink-0 ${color}`}>{score}/100</span>
}
