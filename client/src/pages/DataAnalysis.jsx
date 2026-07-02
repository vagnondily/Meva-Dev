import React, { useState, useRef, useCallback, useEffect } from "react";
import {
  UploadCloud, Database, FileArchive, FileSpreadsheet, FileJson,
  Loader2, CheckCircle2, AlertTriangle, ChevronRight, ChevronDown,
  BarChart3, Sigma, Table2, Sparkles, X, Play
} from "lucide-react";
import { api } from "../lib/api";

const TEAL = "#14B8A6";

const FORMAT_ICON = { zip: FileArchive, sav: Database, dta: Database, xlsx: FileSpreadsheet, csv: FileSpreadsheet, json: FileJson };

export default function DataAnalysis({ projectId }) {
  const [datasets, setDatasets] = useState([]);
  const [expandedId, setExpandedId] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [analysisModal, setAnalysisModal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploadingNames, setUploadingNames] = useState([]);
  const [uploadError, setUploadError] = useState(null);
  const fileInputRef = useRef(null);

  useEffect(() => { load(); }, [projectId]);

  async function load() {
    setLoading(true);
    try {
      setDatasets(await api.get(`/api/projects/${projectId}/datasets`));
    } catch (err) {
      console.error("Chargement datasets échoué:", err);
    } finally {
      setLoading(false);
    }
  }

  const handleFiles = async (fileList) => {
    setUploadError(null);
    for (const file of Array.from(fileList)) {
      setUploadingNames((n) => [...n, file.name]);
      try {
        await api.upload(`/api/projects/${projectId}/datasets`, file);
        await load();
      } catch (err) {
        setUploadError(`${file.name} : ${err.message}`);
      } finally {
        setUploadingNames((n) => n.filter((x) => x !== file.name));
      }
    }
  };

  return (
    <div style={{ width: "100%", minHeight: 700, fontFamily: "var(--meva-font)", background: "#0B1120", borderRadius: 12, border: "1px solid #1E293B", overflow: "hidden", color: "#E2E8F0" }}>
      <div style={{ padding: "22px 28px", borderBottom: "1px solid #1E293B", background: "radial-gradient(600px 200px at 0% 0%, rgba(20,184,166,0.08), transparent)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
          <Sparkles size={16} color={TEAL} />
          <span style={{ fontSize: 18, fontWeight: 700, letterSpacing: "-0.01em" }}>Analyse avancée</span>
        </div>
        <p style={{ fontSize: 12.5, color: "#8B95A7", margin: 0 }}>
          Zip, SPSS (.sav), Stata (.dta), Excel, CSV, JSON — MEVA détecte le format, extrait les variables et propose des analyses.
        </p>
      </div>

      <div style={{ padding: 24 }}>
        <div
          onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => { e.preventDefault(); setIsDragging(false); handleFiles(e.dataTransfer.files); }}
          onClick={() => fileInputRef.current?.click()}
          style={{ border: `1px solid ${isDragging ? TEAL : "#1E293B"}`, background: isDragging ? "rgba(20,184,166,0.06)" : "rgba(255,255,255,0.02)", borderRadius: 12, padding: "26px 20px", textAlign: "center", cursor: "pointer", marginBottom: 24, transition: "all 0.15s ease" }}
        >
          <UploadCloud size={24} color={TEAL} style={{ marginBottom: 8 }} />
          <div style={{ fontSize: 13.5, fontWeight: 600, color: "#F1F5F9" }}>Dépose un dataset — même une archive zip complète</div>
          <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 3 }}>.zip · .sav · .dta · .xlsx · .csv · .json</div>
          <input ref={fileInputRef} type="file" multiple hidden onChange={(e) => e.target.files && handleFiles(e.target.files)} />
        </div>

        {uploadError && (
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "#F87171", marginBottom: 14 }}>
            <AlertTriangle size={13} /> {uploadError}
          </div>
        )}

        {loading ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#64748B", fontSize: 13 }}>
            <Loader2 size={15} className="meva-spin" /> Chargement…
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {uploadingNames.map((name) => (
              <div key={name} style={{ display: "flex", alignItems: "center", gap: 10, padding: "13px 16px", border: "1px solid #1E293B", borderRadius: 10, background: "rgba(255,255,255,0.02)" }}>
                <Loader2 size={14} color="#64748B" className="meva-spin" />
                <span style={{ fontSize: 13, color: "#94A3B8" }}>{name} — envoi et ingestion en cours…</span>
              </div>
            ))}
            {datasets.length === 0 && uploadingNames.length === 0 && (
              <div style={{ fontSize: 13, color: "#64748B", textAlign: "center", padding: 20 }}>
                Aucun dataset pour ce projet. Dépose un fichier pour commencer.
              </div>
            )}
            {datasets.map((ds) => (
              <DatasetCard
                key={ds.id}
                dataset={ds}
                expanded={expandedId === ds.id}
                onToggle={() => setExpandedId(expandedId === ds.id ? null : ds.id)}
                onAnalyze={(tableId) => setAnalysisModal({ tableId })}
              />
            ))}
          </div>
        )}
      </div>

      {analysisModal && <AnalysisModal tableId={analysisModal.tableId} onClose={() => setAnalysisModal(null)} />}
    </div>
  );
}

function DatasetCard({ dataset, expanded, onToggle, onAnalyze }) {
  const Icon = FORMAT_ICON[dataset.original_file_type] || Table2;
  const tables = dataset.tables || [];
  return (
    <div style={{ border: "1px solid #1E293B", borderRadius: 10, background: "rgba(255,255,255,0.02)", overflow: "hidden" }}>
      <div onClick={dataset.status === "ready" ? onToggle : undefined} style={{ display: "flex", alignItems: "center", gap: 12, padding: "13px 16px", cursor: dataset.status === "ready" ? "pointer" : "default" }}>
        <div style={{ width: 34, height: 34, borderRadius: 8, flexShrink: 0, background: "rgba(20,184,166,0.1)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Icon size={15} color={TEAL} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 600, color: "#F1F5F9" }}>{dataset.name}</div>
          <div style={{ fontSize: 11.5, color: "#64748B" }}>
            {dataset.status === "ready"
              ? `${tables.length} table${tables.length > 1 ? "s" : ""} · .${dataset.original_file_type}`
              : dataset.status === "error"
              ? `Échec : ${dataset.error_message || "erreur inconnue"}`
              : "Ingestion en cours…"}
          </div>
        </div>
        {dataset.status === "extracting" || dataset.status === "uploaded" ? (
          <Loader2 size={15} color="#64748B" className="meva-spin" />
        ) : dataset.status === "error" ? (
          <AlertTriangle size={15} color="#F87171" />
        ) : (
          expanded ? <ChevronDown size={16} color="#64748B" /> : <ChevronRight size={16} color="#64748B" />
        )}
      </div>

      {expanded && dataset.status === "ready" && (
        <div style={{ borderTop: "1px solid #1E293B", padding: "10px 16px 14px" }}>
          {tables.map((t) => (
            <div key={t.id} style={{ marginBottom: 10 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: "#F1F5F9" }}>
                  {t.table_name} — {t.row_count?.toLocaleString("fr-FR")} lignes, {t.column_count} variables
                </span>
                <button onClick={() => onAnalyze(t.id)} style={{ display: "flex", alignItems: "center", gap: 6, background: TEAL, color: "#0F1729", border: "none", borderRadius: 7, padding: "5px 10px", fontSize: 11.5, fontWeight: 600, cursor: "pointer" }}>
                  <Play size={11} /> Analyser
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const ANALYSIS_TYPES = [
  { id: "descriptive", label: "Statistiques descriptives", icon: BarChart3 },
  { id: "crosstab", label: "Tableau croisé", icon: Table2 },
  { id: "ttest", label: "Test de significativité", icon: Sigma },
];

function AnalysisModal({ tableId, onClose }) {
  const [selected, setSelected] = useState("descriptive");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const run = async () => {
    setRunning(true);
    setResult(null);
    setError(null);
    try {
      const res = await api.post(`/api/dataset-tables/${tableId}/analyze`, {
        analysisType: selected,
        parameters: {},
      });
      setResult(res.narrative || "Analyse terminée.");
    } catch (err) {
      setError(err.message);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#0F1729", border: "1px solid #1E293B", borderRadius: 12, padding: 22, width: 440, color: "#E2E8F0" }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 14 }}>
          <div style={{ fontSize: 14.5, fontWeight: 700 }}>Lancer une analyse</div>
          <button onClick={onClose} style={{ background: "transparent", border: "none", cursor: "pointer" }}><X size={16} color="#64748B" /></button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 16 }}>
          {ANALYSIS_TYPES.map((a) => (
            <button key={a.id} onClick={() => setSelected(a.id)} style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 12px", borderRadius: 8, border: `1px solid ${selected === a.id ? TEAL : "#1E293B"}`, background: selected === a.id ? "rgba(20,184,166,0.08)" : "transparent", color: "#E2E8F0", fontSize: 13, cursor: "pointer", textAlign: "left" }}>
              <a.icon size={14} color={selected === a.id ? TEAL : "#64748B"} /> {a.label}
            </button>
          ))}
        </div>

        <button onClick={run} disabled={running} style={{ width: "100%", background: TEAL, color: "#0F1729", border: "none", borderRadius: 8, padding: "9px 12px", fontSize: 13, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
          {running ? <Loader2 size={13} className="meva-spin" /> : <Sparkles size={13} />} {running ? "Calcul en cours…" : "Lancer l'analyse"}
        </button>

        {error && <div style={{ marginTop: 12, fontSize: 12.5, color: "#F87171" }}>{error}</div>}
        {result && (
          <div style={{ marginTop: 14, padding: 12, borderRadius: 8, background: "rgba(20,184,166,0.06)", border: "1px solid rgba(20,184,166,0.25)", fontSize: 12.5, lineHeight: 1.55, color: "#CBD5E1" }}>
            {result}
          </div>
        )}
      </div>
    </div>
  );
}
