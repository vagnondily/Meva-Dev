import { useState, useRef } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { documentsApi } from '../lib/api'
import { Upload, FileText, Trash2, CheckCircle2, Clock, XCircle, Loader2 } from 'lucide-react'

const STATUS_CONFIG = {
  pending: { label: 'En attente', icon: Clock, color: 'text-meva-ink/40' },
  processing: { label: 'Indexation…', icon: Loader2, color: 'text-meva-sky', spin: true },
  indexed: { label: 'Indexé', icon: CheckCircle2, color: 'text-green-600' },
  error: { label: 'Erreur', icon: XCircle, color: 'text-meva-terra' }
}

export default function DocumentsPage() {
  const { id: projectId } = useParams()
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef(null)
  const queryClient = useQueryClient()

  const { data: documents } = useQuery({
    queryKey: ['documents', projectId],
    queryFn: () => documentsApi.list(projectId).then(r => r.data.documents),
    refetchInterval: 4000
  })

  const handleUpload = async (files) => {
    setUploading(true)
    try {
      for (const file of files) {
        await documentsApi.upload(file, projectId)
      }
      queryClient.invalidateQueries(['documents', projectId])
    } finally {
      setUploading(false)
    }
  }

  const handleDelete = async (docId) => {
    await documentsApi.remove(docId)
    queryClient.invalidateQueries(['documents', projectId])
  }

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <header className="mb-6">
        <h1 className="text-2xl font-display font-semibold text-meva-ink">Documents</h1>
        <p className="text-meva-ink/50 mt-1">Importez vos rapports pour les rendre interrogeables par l'IA</p>
      </header>

      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); handleUpload(Array.from(e.dataTransfer.files)) }}
        onClick={() => fileInputRef.current?.click()}
        className="border-2 border-dashed border-meva-line rounded-xl p-10 text-center cursor-pointer hover:border-meva-ocean/40 hover:bg-meva-ocean/5 transition-colors mb-6"
      >
        <Upload size={28} className="mx-auto text-meva-ocean/50 mb-3" />
        <p className="text-meva-ink/70 font-medium">Glissez vos fichiers ici ou cliquez pour parcourir</p>
        <p className="text-xs text-meva-ink/40 mt-1">PDF, Word, Excel, CSV, TXT — 50 MB max</p>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          accept=".pdf,.docx,.doc,.xlsx,.xls,.csv,.txt"
          onChange={(e) => handleUpload(Array.from(e.target.files))}
        />
        {uploading && <p className="text-sm text-meva-ocean mt-3">Envoi en cours…</p>}
      </div>

      <div className="space-y-2">
        {(documents || []).map(doc => {
          const config = STATUS_CONFIG[doc.status] || STATUS_CONFIG.pending
          const StatusIcon = config.icon
          return (
            <div key={doc.id} className="flex items-center justify-between bg-white rounded-lg border border-meva-line px-4 py-3">
              <div className="flex items-center gap-3 min-w-0">
                <FileText size={18} className="text-meva-ocean shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-meva-ink truncate">{doc.name}</p>
                  <p className="text-xs text-meva-ink/40">
                    {doc.uploader} · {doc.chunk_count} segments indexés
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className={`flex items-center gap-1.5 text-xs ${config.color}`}>
                  <StatusIcon size={13} className={config.spin ? 'animate-spin' : ''} />
                  {config.label}
                </span>
                <button onClick={() => handleDelete(doc.id)} className="text-meva-ink/30 hover:text-meva-terra transition-colors">
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          )
        })}

        {documents?.length === 0 && (
          <p className="text-center py-8 text-meva-ink/40 text-sm">Aucun document importé pour ce projet.</p>
        )}
      </div>
    </div>
  )
}
