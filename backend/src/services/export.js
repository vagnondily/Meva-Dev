import ExcelJS from 'exceljs'
import PDFDocument from 'pdfkit'
import { query } from '../db/client.js'

// ─── Export Excel d'un projet (indicateurs + valeurs) ──────
export async function generateProjectExcel(projectId) {
  const projectRes = await query('SELECT * FROM projects WHERE id = $1', [projectId])
  const project = projectRes.rows[0]
  if (!project) throw new Error('Projet introuvable')

  const indicatorsRes = await query(
    `SELECT i.*,
            (SELECT json_agg(v ORDER BY v.collected_at)
             FROM (SELECT value, period, collected_at, notes
                   FROM indicator_values WHERE indicator_id = i.id) v) as values
     FROM indicators i WHERE i.project_id = $1 ORDER BY i.created_at`,
    [projectId]
  )

  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'MEVA IA'
  workbook.created = new Date()

  // ─── Feuille Résumé ───
  const summary = workbook.addWorksheet('Résumé')
  summary.columns = [
    { header: 'Champ', key: 'field', width: 25 },
    { header: 'Valeur', key: 'value', width: 50 }
  ]
  summary.addRows([
    { field: 'Nom du projet', value: project.name },
    { field: 'Description', value: project.description || '—' },
    { field: 'Programme', value: project.program || '—' },
    { field: 'Région', value: project.region || '—' },
    { field: 'Statut', value: project.status },
    { field: 'Date export', value: new Date().toLocaleDateString('fr-FR') }
  ])
  summary.getRow(1).font = { bold: true }
  summary.getColumn('field').font = { bold: true }

  // ─── Feuille Indicateurs ───
  const sheet = workbook.addWorksheet('Indicateurs')
  sheet.columns = [
    { header: 'Indicateur', key: 'name', width: 35 },
    { header: 'Catégorie', key: 'category', width: 18 },
    { header: 'Unité', key: 'unit', width: 12 },
    { header: 'Référence', key: 'baseline', width: 12 },
    { header: 'Cible', key: 'target', width: 12 },
    { header: 'Dernière valeur', key: 'latest', width: 16 },
    { header: 'Progression', key: 'progress', width: 14 }
  ]
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1C5C7A' } }

  for (const ind of indicatorsRes.rows) {
    const values = ind.values || []
    const latest = values[values.length - 1]?.value
    const progress = ind.target && latest ? `${((latest / ind.target) * 100).toFixed(0)}%` : '—'
    sheet.addRow({
      name: ind.name,
      category: ind.category || '—',
      unit: ind.unit || '—',
      baseline: ind.baseline ?? '—',
      target: ind.target ?? '—',
      latest: latest ?? '—',
      progress
    })
  }

  // ─── Feuille Historique des valeurs ───
  const historySheet = workbook.addWorksheet('Historique des valeurs')
  historySheet.columns = [
    { header: 'Indicateur', key: 'indicator', width: 35 },
    { header: 'Période', key: 'period', width: 20 },
    { header: 'Valeur', key: 'value', width: 12 },
    { header: 'Notes', key: 'notes', width: 40 }
  ]
  historySheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
  historySheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1C5C7A' } }

  for (const ind of indicatorsRes.rows) {
    for (const v of (ind.values || [])) {
      historySheet.addRow({ indicator: ind.name, period: v.period, value: v.value, notes: v.notes || '' })
    }
  }

  return workbook.xlsx.writeBuffer()
}

// ─── Export PDF d'un projet (rapport synthétique) ──────
export async function generateProjectPDF(projectId) {
  const projectRes = await query('SELECT * FROM projects WHERE id = $1', [projectId])
  const project = projectRes.rows[0]
  if (!project) throw new Error('Projet introuvable')

  const indicatorsRes = await query(
    `SELECT i.*,
            (SELECT json_agg(v ORDER BY v.collected_at)
             FROM (SELECT value, period, collected_at FROM indicator_values WHERE indicator_id = i.id) v) as values
     FROM indicators i WHERE i.project_id = $1 ORDER BY i.created_at`,
    [projectId]
  )

  const docsRes = await query(
    'SELECT name, status, created_at FROM documents WHERE project_id = $1 ORDER BY created_at DESC',
    [projectId]
  )

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: 'A4' })
    const chunks = []
    doc.on('data', (c) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)

    // En-tête
    doc.fontSize(22).fillColor('#13344A').text('Rapport de Suivi & Évaluation', { align: 'left' })
    doc.fontSize(10).fillColor('#888888').text(`Généré le ${new Date().toLocaleDateString('fr-FR')} par MEVA IA`)
    doc.moveDown(1.5)

    // Infos projet
    doc.fontSize(16).fillColor('#1C5C7A').text(project.name)
    doc.fontSize(10).fillColor('#333333').text(project.description || 'Aucune description')
    doc.moveDown(0.5)
    doc.fontSize(9).fillColor('#666666').text(
      `Programme : ${project.program || '—'}   |   Région : ${project.region || '—'}   |   Statut : ${project.status}`
    )
    doc.moveDown(1.5)

    // Indicateurs
    doc.fontSize(14).fillColor('#13344A').text('Indicateurs de performance')
    doc.moveDown(0.5)

    if (indicatorsRes.rows.length === 0) {
      doc.fontSize(10).fillColor('#999999').text('Aucun indicateur défini pour ce projet.')
    }

    for (const ind of indicatorsRes.rows) {
      const values = ind.values || []
      const latest = values[values.length - 1]?.value
      const progress = ind.target && latest ? ((latest / ind.target) * 100).toFixed(0) : null

      doc.fontSize(11).fillColor('#0E1F2B').text(ind.name, { continued: false })
      doc.fontSize(9).fillColor('#666666').text(
        `Valeur actuelle : ${latest ?? '—'} ${ind.unit || ''}   |   Cible : ${ind.target ?? '—'} ${ind.unit || ''}${progress ? `   |   Progression : ${progress}%` : ''}`
      )
      doc.moveDown(0.7)
    }

    doc.moveDown(1)

    // Documents
    doc.fontSize(14).fillColor('#13344A').text('Documents associés')
    doc.moveDown(0.5)

    if (docsRes.rows.length === 0) {
      doc.fontSize(10).fillColor('#999999').text('Aucun document importé.')
    }

    for (const d of docsRes.rows) {
      doc.fontSize(9).fillColor('#333333').text(`• ${d.name} — ${d.status} (${new Date(d.created_at).toLocaleDateString('fr-FR')})`)
    }

    doc.moveDown(2)
    doc.fontSize(8).fillColor('#AAAAAA').text(
      'Document généré automatiquement par MEVA IA — Plateforme de Suivi & Évaluation. Usage interne uniquement.',
      { align: 'center' }
    )

    doc.end()
  })
}
