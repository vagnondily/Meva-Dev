import { generateProjectExcel, generateProjectPDF } from '../services/export.js'

export async function exportRoutes(app) {
  const auth = { preHandler: [app.authenticate] }

  // GET /api/export/:projectId/excel
  app.get('/:projectId/excel', auth, async (request, reply) => {
    try {
      const buffer = await generateProjectExcel(request.params.projectId)
      reply
        .header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        .header('Content-Disposition', `attachment; filename="rapport-meva-${request.params.projectId}.xlsx"`)
        .send(buffer)
    } catch (err) {
      reply.status(500).send({ error: 'Erreur lors de la génération du fichier Excel', detail: err.message })
    }
  })

  // GET /api/export/:projectId/pdf
  app.get('/:projectId/pdf', auth, async (request, reply) => {
    try {
      const buffer = await generateProjectPDF(request.params.projectId)
      reply
        .header('Content-Type', 'application/pdf')
        .header('Content-Disposition', `attachment; filename="rapport-meva-${request.params.projectId}.pdf"`)
        .send(buffer)
    } catch (err) {
      reply.status(500).send({ error: 'Erreur lors de la génération du PDF', detail: err.message })
    }
  })
}
