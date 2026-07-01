import { useQuery, useQueryClient } from '@tanstack/react-query'
import { alertsApi } from '../lib/api'
import { AlertTriangle, AlertCircle, Info, CheckCheck, Bell } from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import { fr } from 'date-fns/locale'

const SEVERITY_CONFIG = {
  critical: { icon: AlertCircle, color: 'text-meva-terra', bg: 'bg-meva-terra/10', label: 'Critique' },
  warning: { icon: AlertTriangle, color: 'text-amber-600', bg: 'bg-amber-50', label: 'Avertissement' },
  info: { icon: Info, color: 'text-meva-sky', bg: 'bg-meva-sky/10', label: 'Information' }
}

export default function AlertsPage() {
  const queryClient = useQueryClient()

  const { data: alerts, isLoading } = useQuery({
    queryKey: ['alerts'],
    queryFn: () => alertsApi.list().then(r => r.data.alerts),
    refetchInterval: 20000
  })

  const handleAcknowledge = async (id) => {
    await alertsApi.acknowledge(id)
    queryClient.invalidateQueries(['alerts'])
  }

  const handleAcknowledgeAll = async () => {
    await alertsApi.acknowledgeAll()
    queryClient.invalidateQueries(['alerts'])
  }

  const unacknowledged = (alerts || []).filter(a => !a.acknowledged)
  const acknowledged = (alerts || []).filter(a => a.acknowledged)

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <header className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-display font-semibold text-meva-ink">Alertes</h1>
          <p className="text-meva-ink/50 mt-1">Surveillance automatique des seuils d'indicateurs</p>
        </div>
        {unacknowledged.length > 0 && (
          <button
            onClick={handleAcknowledgeAll}
            className="flex items-center gap-2 px-4 py-2.5 bg-meva-mist border border-meva-line rounded-lg text-sm font-medium text-meva-ink/70 hover:bg-meva-line/30 transition-colors"
          >
            <CheckCheck size={16} /> Tout marquer comme lu
          </button>
        )}
      </header>

      {!isLoading && unacknowledged.length === 0 && acknowledged.length === 0 && (
        <div className="text-center py-20">
          <Bell size={32} className="mx-auto text-meva-ocean/30 mb-3" />
          <p className="text-meva-ink/40">Aucune alerte pour le moment.</p>
          <p className="text-xs text-meva-ink/30 mt-1">
            Les alertes apparaissent automatiquement lorsqu'un indicateur dépasse un seuil défini.
          </p>
        </div>
      )}

      {unacknowledged.length > 0 && (
        <div className="mb-8">
          <h2 className="text-sm font-medium text-meva-ink/50 uppercase tracking-wide mb-3">
            Non lues ({unacknowledged.length})
          </h2>
          <div className="space-y-2">
            {unacknowledged.map(alert => (
              <AlertCard key={alert.id} alert={alert} onAcknowledge={handleAcknowledge} />
            ))}
          </div>
        </div>
      )}

      {acknowledged.length > 0 && (
        <div>
          <h2 className="text-sm font-medium text-meva-ink/50 uppercase tracking-wide mb-3">
            Traitées
          </h2>
          <div className="space-y-2 opacity-60">
            {acknowledged.slice(0, 10).map(alert => (
              <AlertCard key={alert.id} alert={alert} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function AlertCard({ alert, onAcknowledge }) {
  const config = SEVERITY_CONFIG[alert.severity] || SEVERITY_CONFIG.info
  const Icon = config.icon

  return (
    <div className={`flex items-start gap-3 rounded-xl border border-meva-line p-4 ${config.bg}`}>
      <Icon size={18} className={`${config.color} mt-0.5 shrink-0`} />
      <div className="flex-1 min-w-0">
        <p className="text-sm text-meva-ink">{alert.message}</p>
        <p className="text-xs text-meva-ink/40 mt-1">
          {config.label} · {formatDistanceToNow(new Date(alert.created_at), { addSuffix: true, locale: fr })}
        </p>
      </div>
      {onAcknowledge && (
        <button
          onClick={() => onAcknowledge(alert.id)}
          className="text-xs px-3 py-1.5 bg-white rounded-lg text-meva-ocean border border-meva-line hover:bg-meva-ocean/5 transition-colors shrink-0"
        >
          Marquer comme lu
        </button>
      )}
    </div>
  )
}
