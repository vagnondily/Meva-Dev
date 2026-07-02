// server/routes/datasets.js
//
// Reçoit l'upload (zip / sav / dta / xlsx / csv / json) depuis le
// frontend, le relaie au microservice Python (data_ingest_service.py),
// puis persiste le profil retourné dans dataset_tables / dataset_variables.

const { requireMinRole, requireProjectAccess } = require("../middleware/auth");

const INGEST_SERVICE_URL = process.env.DATA_INGEST_URL || "http://data-ingest:8000";

module.exports = async function datasetRoutes(fastify) {
  const pool = fastify.pg;

  fastify.post(
    "/api/projects/:projectId/datasets",
    { preHandler: [requireMinRole("analyst"), requireProjectAccess(pool)] },
    async (req, reply) => {
      const { projectId } = req.params;
      const data = await req.file(); // @fastify/multipart

      if (!data) return reply.code(400).send({ error: "Aucun fichier reçu" });

      const { rows: dsRows } = await pool.query(
        `INSERT INTO datasets (project_id, name, original_filename, original_file_type, storage_path, status, uploaded_by)
         VALUES ($1, $2, $3, $4, $5, 'extracting', $6)
         RETURNING id`,
        [
          projectId,
          data.filename.replace(/\.[^.]+$/, ""),
          data.filename,
          data.filename.split(".").pop().toLowerCase(),
          `/data/meva/datasets/pending`, // mis à jour après réponse du microservice
          req.user.id,
        ]
      );
      const datasetId = dsRows[0].id;

      try {
        // Relais multipart vers le microservice Python
        const form = new FormData();
        form.append("file", await data.toBuffer(), data.filename);

        const ingestRes = await fetch(`${INGEST_SERVICE_URL}/ingest/${datasetId}`, {
          method: "POST",
          body: form,
        });

        if (!ingestRes.ok) {
          const errText = await ingestRes.text();
          throw new Error(`Ingestion échouée: ${errText}`);
        }

        const profile = await ingestRes.json();

        // Persistance des tables + variables extraites
        for (const table of profile.tables) {
          const { rows: tRows } = await pool.query(
            `INSERT INTO dataset_tables (dataset_id, table_name, source_format, row_count, column_count, storage_path_parquet)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING id`,
            [datasetId, table.table_name, table.source_format, table.row_count, table.column_count, table.storage_path_parquet]
          );
          const tableId = tRows[0].id;

          for (const v of table.variables) {
            await pool.query(
              `INSERT INTO dataset_variables
                 (dataset_table_id, variable_name, variable_label, data_type, value_labels, missing_count, missing_pct, summary_stats)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
              [
                tableId,
                v.variable_name,
                v.variable_label,
                v.data_type,
                v.value_labels ? JSON.stringify(v.value_labels) : null,
                v.missing_count,
                v.missing_pct,
                JSON.stringify(v.summary_stats),
              ]
            );
          }
        }

        await pool.query(
          `UPDATE datasets SET status = 'ready' WHERE id = $1`,
          [datasetId]
        );

        await fastify.redis.del(`datasets-list:${projectId}`);

        return { datasetId, tables: profile.tables, warnings: profile.warnings };
      } catch (err) {
        await pool.query(
          `UPDATE datasets SET status = 'error', error_message = $2 WHERE id = $1`,
          [datasetId, err.message]
        );
        return reply.code(502).send({ error: "Échec de l'ingestion du dataset", detail: err.message });
      }
    }
  );

  fastify.get(
    "/api/projects/:projectId/datasets",
    { preHandler: [requireProjectAccess(pool)] },
    async (req) => {
      const redis = fastify.redis;
      const cacheKey = `datasets-list:${req.params.projectId}`;
      const cached = await redis.get(cacheKey);
      if (cached) return JSON.parse(cached);

      const { rows } = await pool.query(
        `SELECT d.*, 
                (SELECT json_agg(t.*) FROM dataset_tables t WHERE t.dataset_id = d.id) AS tables
         FROM datasets d WHERE d.project_id = $1 ORDER BY d.created_at DESC`,
        [req.params.projectId]
      );
      await redis.set(cacheKey, JSON.stringify(rows), "EX", 120);
      return rows;
    }
  );

  // Lance une analyse (descriptive, tableau croisé, test...) sur une table.
  // Le calcul réel peut être fait ici via SQL sur le Parquet (DuckDB) ou
  // relayé au microservice Python selon la complexité — squelette ci-dessous.
  fastify.post(
    "/api/dataset-tables/:tableId/analyze",
    { preHandler: [requireMinRole("analyst")] },
    async (req, reply) => {
      const { tableId } = req.params;
      const { analysisType, parameters, conversationId } = req.body;

      // TODO: exécuter le calcul réel (ex: requête DuckDB sur le Parquet,
      // ou appel à un endpoint /analyze du microservice Python)
      const result = { placeholder: true };

      const narrativePrompt = `Interprète ce résultat d'analyse (${analysisType}) en langage clair pour un rapport M&E WFP : ${JSON.stringify(result)}`;
      // narrative générée via le même chemin que chat.route.js (meva-qwen)
      const narrative = "Interprétation générée par MEVA à partir du résultat ci-dessus.";

      const { rows } = await pool.query(
        `INSERT INTO dataset_analyses (dataset_table_id, conversation_id, analysis_type, parameters, result, narrative)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [tableId, conversationId || null, analysisType, JSON.stringify(parameters), JSON.stringify(result), narrative]
      );

      return rows[0];
    }
  );
};
