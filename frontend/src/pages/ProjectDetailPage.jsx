import { useParams, Link, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { projectsApi, exportApi } from '../lib/api'
import { MessageSquare, FileText, BarChart3, ArrowLeft, FileSpreadsheet, FileDown, Database, Brain, LayoutDashboard } from 'lucide-react'
import { useState } from 'react'

export default function ProjectDetailPage() {
  const { id } = useParams()
  const location = useLocation()
  const [exporting, setExporting] = useState(null)

  const { data: project } = useQuery({
    queryKey: ['project', id],
    queryFn: () => projectsApi.get(id).then(r => r.data.project)
  })

  const handleExport = async (format) => {
    setExporting(format)
    try { await exportApi.download(id, format) } finally { setExporting(null) }
  }

  if (!project) return <div className="p-8 text-meva-ink/40 animate-pulse">Chargement…</div>

  const tabs = [
    { to: `/projects/${id}`,            label: 'Aperçu',         icon: LayoutDashboard, exact: true },
    { to: `/projects/${id}/analytics`,  label: 'Analytics',      icon: BarChart3 },
    { to: `/projects/${id}/chat`,       label: 'Assistant IA',   icon: MessageSquare },
    { to: `/projects/${id}/documents`,  label: 'Documents',      icon: FileText },
    { to: `/projects/${id}/datasets`,   label: 'Données',        icon: Database },
    { to: `/projects/${id}/indicators`, label: 'Indicateurs',    icon: BarChart3 },
    { to: `/projects/${id}/training`,   label: 'Entraîner MEVA', icon: Brain },
  ]

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <Link to="/projects" className="flex items-center gap-1.5 text-sm text-meva-ink/50 hover:text-meva-ocean mb-4 w-fit">
        <ArrowLeft size={14} /> Retour aux projets
      </Link>

      <header className="flex items-start justify-between mb-5">
        <div>
          <h1 className="text-3xl font-display font-semibold text-meva-ink">{project.name}</h1>
          <p className="text-meva-ink/50 mt-1">{project.description}</p>
          <div className="flex gap-2 mt-2">
            {project.program && <span className="text-xs px-2.5 py-1 bg-meva-sand/40 rounded-full font-mono">{project.program}</span>}
            {project.region && <span className="text-xs px-2.5 py-1 bg-meva-line/30 rounded-full">{project.region}</span>}
          </div>
        </div>
        <div className="flex gap-2 shrink-0">
          <button onClick={() => handleExport('excel')} disabled={exporting === 'excel'}
            className="flex items-center gap-1.5 px-3 py-2 bg-white border border-meva-line rounded-lg text-xs text-meva-ink/70 hover:border-meva-ocean/40 transition-colors disabled:opacity-50">
            <FileSpreadsheet size={14} /> {exporting === 'excel' ? '…' : 'Excel'}
          </button>
          <button onClick={() => handleExport('pdf')} disabled={exporting === 'pdf'}
            className="flex items-center gap-1.5 px-3 py-2 bg-white border border-meva-line rounded-lg text-xs text-meva-ink/70 hover:border-meva-ocean/40 transition-colors disabled:opacity-50">
            <FileDown size={14} /> {exporting === 'pdf' ? '…' : 'PDF'}
          </button>
        </div>
      </header>

      <nav className="flex gap-0.5 border-b border-meva-line mb-6 overflow-x-auto">
        {tabs.map(tab => {
          const isActive = tab.exact ? location.pathname === tab.to : location.pathname.startsWith(tab.to)
          return (
            <Link key={tab.to} to={tab.to}
              className={`flex items-center gap-1.5 px-3 py-2.5 text-sm border-b-2 whitespace-nowrap transition-colors ${
                isActive ? 'border-meva-ocean text-meva-ocean font-medium' : 'border-transparent text-meva-ink/50 hover:text-meva-ink'
              }`}>
              <tab.icon size={14} /> {tab.label}
            </Link>
          )
        })}
      </nav>

      {/* Contenu de l'aperçu quand on est sur la route exacte */}
      {location.pathname === `/projects/${id}` && (
        <div className="grid grid-cols-3 gap-4">
          {tabs.slice(1).map(tab => (
            <Link key={tab.to} to={tab.to}
              className="bg-white rounded-xl border border-meva-line p-5 hover:border-meva-ocean/40 hover:shadow-sm transition-all">
              <tab.icon size={20} className="text-meva-ocean mb-3" strokeWidth={1.75} />
              <h3 className="font-medium text-meva-ink mb-1">{tab.label}</h3>
              <p className="text-xs text-meva-ink/50">
                {tab.label === 'Analytics' && 'Statistiques auto et infographies de vos données'}
                {tab.label === 'Assistant IA' && 'Posez des questions sur vos données et documents'}
                {tab.label === 'Documents' && 'Rapports, évaluations, fiches de collecte'}
                {tab.label === 'Données' && 'Import CSV, Excel, SPSS, Stata, Parquet, ZIP'}
                {tab.label === 'Indicateurs' && 'Suivi des KPIs et alertes automatiques'}
                {tab.label === 'Entraîner MEVA' && 'Personnalisez les réponses IA pour ce projet'}
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
