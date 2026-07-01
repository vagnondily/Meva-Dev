import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { projectsApi, statusApi, dashboardApi } from '../lib/api'
import { FolderKanban, FileText, BarChart3, ArrowUpRight, Server, AlertTriangle } from 'lucide-react'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { format } from 'date-fns'
import { fr } from 'date-fns/locale'

export default function DashboardPage() {
  const { data: projectsData } = useQuery({
    queryKey: ['projects'],
    queryFn: () => projectsApi.list().then(r => r.data.projects)
  })

  const { data: status } = useQuery({
    queryKey: ['status'],
    queryFn: () => statusApi.check().then(r => r.data),
    refetchInterval: 20000
  })

  const { data: overview } = useQuery({
    queryKey: ['dashboard-overview'],
    queryFn: () => dashboardApi.overview().then(r => r.data)
  })

  const { data: activity } = useQuery({
    queryKey: ['dashboard-activity'],
    queryFn: () => dashboardApi.activity().then(r => r.data)
  })

  const projects = projectsData || []
  const totalDocs = projects.reduce((sum, p) => sum + parseInt(p.doc_count || 0), 0)
  const totalIndicators = projects.reduce((sum, p) => sum + parseInt(p.indicator_count || 0), 0)
  const criticalAlerts = overview?.alerts?.find(a => a.severity === 'critical')?.count || 0

  // Fusion des activités pour le graphique
  const activityChartData = (() => {
    const map = {}
    ;(activity?.documents || []).forEach(d => {
      map[d.date] = { ...map[d.date], date: d.date, documents: parseInt(d.count) }
    })
    ;(activity?.messages || []).forEach(m => {
      map[m.date] = { ...map[m.date], date: m.date, messages: parseInt(m.count) }
    })
    return Object.values(map).sort((a, b) => new Date(a.date) - new Date(b.date))
  })()

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <header className="mb-8">
        <h1 className="text-3xl font-display font-semibold text-meva-ink">Tableau de bord</h1>
        <p className="text-meva-ink/50 mt-1">Vue d'ensemble du suivi & évaluation</p>
      </header>

      {/* Stats */}
      <div className="grid grid-cols-4 gap-4 mb-8">
        <StatCard icon={FolderKanban} label="Projets actifs" value={projects.filter(p => p.status === 'active').length} />
        <StatCard icon={FileText} label="Documents indexés" value={totalDocs} />
        <StatCard icon={BarChart3} label="Indicateurs suivis" value={totalIndicators} />
        <StatCard
          icon={AlertTriangle}
          label="Alertes critiques"
          value={criticalAlerts}
          accent={criticalAlerts > 0}
        />
      </div>

      {/* Graphique d'activité */}
      {activityChartData.length > 0 && (
        <div className="bg-white rounded-xl border border-meva-line p-5 mb-8">
          <h3 className="font-medium text-meva-ink text-sm mb-4">Activité des 30 derniers jours</h3>
          <ResponsiveContainer width="100%" height={180}>
            <AreaChart data={activityChartData}>
              <defs>
                <linearGradient id="colorDocs" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#1C5C7A" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#1C5C7A" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="colorMsg" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#C8693C" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#C8693C" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#D8D2C4" opacity={0.4} />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11, fill: '#0E1F2B99' }}
                tickFormatter={(d) => format(new Date(d), 'd MMM', { locale: fr })}
              />
              <YAxis tick={{ fontSize: 11, fill: '#0E1F2B99' }} allowDecimals={false} />
              <Tooltip
                contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #D8D2C4' }}
                labelFormatter={(d) => format(new Date(d), 'd MMMM yyyy', { locale: fr })}
              />
              <Area type="monotone" dataKey="documents" name="Documents" stroke="#1C5C7A" fill="url(#colorDocs)" strokeWidth={2} />
              <Area type="monotone" dataKey="messages" name="Messages IA" stroke="#C8693C" fill="url(#colorMsg)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Statut serveur */}
      <div className="bg-white rounded-xl border border-meva-line p-5 mb-8">
        <div className="flex items-center gap-2 mb-3">
          <Server size={16} className="text-meva-ocean" />
          <h3 className="font-medium text-meva-ink text-sm">État du serveur local</h3>
        </div>
        <div className="grid grid-cols-3 gap-3 text-sm">
          <ServiceStatus label="Base de données" ok={status?.postgres} />
          <ServiceStatus label="File de tâches" ok={status?.redis} />
          <ServiceStatus label="Moteur IA" ok={status?.ollama} detail={status?.models?.[0]} />
        </div>
      </div>

      {/* Projets récents */}
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-display font-medium text-meva-ink">Projets récents</h2>
        <Link to="/projects" className="text-sm text-meva-ocean hover:underline flex items-center gap-1">
          Voir tout <ArrowUpRight size={14} />
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-4">
        {projects.slice(0, 4).map(project => (
          <Link
            key={project.id}
            to={`/projects/${project.id}`}
            className="bg-white rounded-xl border border-meva-line p-5 hover:border-meva-ocean/40 hover:shadow-sm transition-all"
          >
            <div className="flex items-start justify-between mb-2">
              <h3 className="font-medium text-meva-ink">{project.name}</h3>
              <span className={`text-xs px-2 py-0.5 rounded-full ${
                project.status === 'active' ? 'bg-meva-ocean/10 text-meva-ocean' : 'bg-meva-line/50 text-meva-ink/50'
              }`}>
                {project.status === 'active' ? 'Actif' : project.status}
              </span>
            </div>
            <p className="text-sm text-meva-ink/50 mb-3 line-clamp-2">{project.description}</p>
            <div className="flex gap-4 text-xs text-meva-ink/40 font-mono">
              <span>{project.doc_count} docs</span>
              <span>{project.indicator_count} indicateurs</span>
              {project.region && <span>{project.region}</span>}
            </div>
          </Link>
        ))}

        {projects.length === 0 && (
          <div className="col-span-2 text-center py-12 text-meva-ink/40">
            Aucun projet pour le moment.{' '}
            <Link to="/projects" className="text-meva-ocean hover:underline">Créer le premier</Link>
          </div>
        )}
      </div>
    </div>
  )
}

function StatCard({ icon: Icon, label, value, accent }) {
  return (
    <div className={`bg-white rounded-xl border p-5 ${accent ? 'border-meva-terra/40' : 'border-meva-line'}`}>
      <Icon size={18} className={accent ? 'text-meva-terra mb-3' : 'text-meva-ocean mb-3'} strokeWidth={1.75} />
      <p className={`text-2xl font-display font-semibold ${accent ? 'text-meva-terra' : 'text-meva-ink'}`}>{value}</p>
      <p className="text-xs text-meva-ink/50 mt-0.5">{label}</p>
    </div>
  )
}

function ServiceStatus({ label, ok, detail }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`w-2 h-2 rounded-full ${ok ? 'bg-green-500' : 'bg-meva-terra'}`} />
      <div>
        <p className="text-meva-ink/80">{label}</p>
        {detail && <p className="text-xs text-meva-ink/40 font-mono">{detail}</p>}
      </div>
    </div>
  )
}
