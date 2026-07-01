import { query } from '../db/client.js'

// ─── Vérifie un indicateur après ajout d'une nouvelle valeur ──────
// Crée une alerte si la valeur dépasse les seuils définis,
// ou si l'indicateur stagne (3 dernières valeurs identiques) ou régresse fortement.
export async function checkIndicatorThresholds(indicatorId, newValue) {
  const indRes = await query('SELECT * FROM indicators WHERE id = $1', [indicatorId])
  const indicator = indRes.rows[0]
  if (!indicator) return null

  const alerts = []
  const value = parseFloat(newValue)

  if (indicator.alert_threshold_low !== null && value < parseFloat(indicator.alert_threshold_low)) {
    alerts.push({
      severity: 'critical',
      message: `${indicator.name} est passé sous le seuil critique bas (${indicator.alert_threshold_low})`,
      threshold: indicator.alert_threshold_low
    })
  }

  if (indicator.alert_threshold_high !== null && value > parseFloat(indicator.alert_threshold_high)) {
    alerts.push({
      severity: 'critical',
      message: `${indicator.name} a dépassé le seuil critique haut (${indicator.alert_threshold_high})`,
      threshold: indicator.alert_threshold_high
    })
  }

  // Détection de stagnation : 3 dernières valeurs identiques
  const recentValues = await query(
    'SELECT value FROM indicator_values WHERE indicator_id = $1 ORDER BY collected_at DESC LIMIT 3',
    [indicatorId]
  )
  if (recentValues.rows.length === 3) {
    const vals = recentValues.rows.map(r => parseFloat(r.value))
    if (vals.every(v => v === vals[0])) {
      alerts.push({
        severity: 'warning',
        message: `${indicator.name} stagne depuis 3 périodes consécutives (${vals[0]})`,
        threshold: null
      })
    }
  }

  // Écart important par rapport à la cible (>40% en dessous à mi-parcours)
  if (indicator.target && value < parseFloat(indicator.target) * 0.4) {
    alerts.push({
      severity: 'warning',
      message: `${indicator.name} est significativement en retard par rapport à sa cible (${value} / ${indicator.target})`,
      threshold: indicator.target
    })
  }

  for (const alert of alerts) {
    await query(
      `INSERT INTO alerts (indicator_id, project_id, severity, message, value, threshold)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [indicatorId, indicator.project_id, alert.severity, alert.message, value, alert.threshold]
    )
  }

  return alerts
}
