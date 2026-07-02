import React, { useState, useRef, useCallback, useEffect } from "react";
import {
  UploadCloud, FileText, CheckCircle2, Loader2, AlertCircle,
  BookOpen, FlaskConical, LayoutTemplate, ShieldCheck,
  Trash2, Eye, X, TrendingUp
} from "lucide-react";
import { api } from "../lib/api";

const TEAL = "#14B8A6";

const CATEGORY_ICONS = {
  "stats-methodology": { icon: FlaskConical, color: "#14B8A6" },
  spss: { icon: BookOpen, color: "#6366F1" },
  "report-templates": { icon: LayoutTemplate, color: "#F59E0B" },
  "wfp-standards": { icon: ShieldCheck, color: "#EC4899" },
};

export default function KnowledgeTraining() {
  const [categories, setCategories] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [activeCategory, setActiveCategory] = useState("all");
  const [isDragging, setIsDragging] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploadError, setUploadError] = useState(null);
  const fileInputRef = useRef(null);
  const pollTimer = useRef(null);

  useEffect(() => {
    load();
    return () => clearTimeout(pollTimer.current);
  }, []);

  async function load() {
    try {
      const [cats, docs] = await Promise.all([
        api.get("/api/knowledge/categories"),
        api.get("/api/knowledge/documents"),
      ]);
      setCategories(cats);
      setDocuments(docs);
    } catch (err) {
      console.error("Chargement Formation MEVA échoué:", err);
    } finally {
      setLoading(false);
    }
  }

  // Tant qu'un document est en "processing", on repolle toutes les 2s
  // (pas de websocket ici — volontairement simple).
  useEffect(() => {
    const hasProcessing = documents.some((d) => d.status === "processing");
    if (hasProcessing) {
      pollTimer.current = setTimeout(load, 2000);
    }
    return () => clearTimeout(pollTimer.current);
  }, [documents]);

  const filtered = activeCategory === "all" ? documents : documents.filter((d) => d.category_slug === activeCategory);

  const handleFiles = async (fileList) => {
    setUploadError(null);
    for (const file of Array.from(fileList)) {
      const category = activeCategory !== "all" ? activeCategory : "stats-methodology";
      try {
        await api.upload("/api/knowledge/documents", file, { category });
        await load();
      } catch (err) {
        setUploadError(`${file.name} : ${err.message}`);
      }
    }
  };

  const removeDoc = async (id) => {
    await api.del(`/api/knowledge/documents/${id}`);
    setDocuments((docs) => docs.filter((d) => d.id !== id));
    if (previewDoc?.id === id) setPreviewDoc(null);
  };

  if (loading) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 400, color: "#94A3B8" }}>
        <Loader2 size={18} className="meva-spin" style={{ marginRight: 8 }} /> Chargement…
      </div>
    );
  }

  return (
    <div style={{ width: "100%", minHeight: 700, fontFamily: "var(--meva-font)", background: "#F4F6F8", borderRadius: 12, border: "1px solid #E2E8F0", overflow: "hidden" }}>
      <div style={{ padding: "20px 28px", background: "#0F1729", color: "#fff" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
          <div style={{ width: 28, height: 28, borderRadius: 7, background: TEAL, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, color: "#0F1729", fontSize: 13 }}>M</div>
          <span style={{ fontSize: 18, fontWeight: 700 }}>Formation MEVA</span>
        </div>
        <p style={{ fontSize: 12.5, color: "#8B95A7", margin: 0, maxWidth: 560 }}>
          Les documents ajoutés ici enrichissent la connaissance de MEVA dans tous les projets — méthodologie, procédures, templates.
        </p>
      </div>

      <div style={{ display: "flex" }}>
        <div style={{ width: 220, padding: "18px 12px", borderRight: "1px solid #E2E8F0", background: "#fff" }}>
          <CategoryItem label="Toutes les catégories" count={documents.length} active={activeCategory === "all"} onClick={() => setActiveCategory("all")} />
          {categories.map((c) => (
            <CategoryItem
              key={c.slug}
              label={c.label}
              icon={CATEGORY_ICONS[c.slug]?.icon}
              color={CATEGORY_ICONS[c.slug]?.color}
              count={documents.filter((d) => d.category_slug === c.slug).length}
              active={activeCategory === c.slug}
              onClick={() => setActiveCategory(c.slug)}
            />
          ))}
        </div>

        <div style={{ flex: 1, padding: 24 }}>
          <div
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => { e.preventDefault(); setIsDragging(false); handleFiles(e.dataTransfer.files); }}
            onClick={() => fileInputRef.current?.click()}
            style={{ border: `2px dashed ${isDragging ? TEAL : "#CBD5E1"}`, background: isDragging ? "rgba(20,184,166,0.06)" : "#fff", borderRadius: 12, padding: "28px 20px", textAlign: "center", cursor: "pointer", marginBottom: 16, transition: "all 0.15s ease" }}
          >
            <UploadCloud size={26} color={TEAL} style={{ marginBottom: 8 }} />
            <div style={{ fontSize: 13.5, fontWeight: 600, color: "#0F1729" }}>Dépose un document, ou clique pour choisir un fichier</div>
            <div style={{ fontSize: 12, color: "#94A3B8", marginTop: 3 }}>
              PDF, Word, texte, syntaxe SPSS (.sps), CSV — MEVA l'assimile automatiquement
              {activeCategory !== "all" && <> dans « {categories.find((c) => c.slug === activeCategory)?.label} »</>}
            </div>
            <input ref={fileInputRef} type="file" multiple hidden onChange={(e) => e.target.files && handleFiles(e.target.files)} />
          </div>

          {uploadError && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "#EF4444", marginBottom: 14 }}>
              <AlertCircle size={13} /> {uploadError}
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {filtered.length === 0 && (
              <div style={{ fontSize: 13, color: "#94A3B8", textAlign: "center", padding: 20 }}>
                Aucun document dans cette catégorie pour le moment.
              </div>
            )}
            {filtered.map((doc) => (
              <DocumentRow key={doc.id} doc={doc} onPreview={() => setPreviewDoc(doc)} onRemove={() => removeDoc(doc.id)} />
            ))}
          </div>
        </div>
      </div>

      {previewDoc && <PreviewModal doc={previewDoc} onClose={() => setPreviewDoc(null)} />}
    </div>
  );
}

function CategoryItem({ label, count, active, onClick, icon: Icon, color }) {
  return (
    <button onClick={onClick} style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "8px 10px", borderRadius: 8, border: "none", background: active ? "rgba(20,184,166,0.1)" : "transparent", color: active ? "#0F1729" : "#64748B", fontWeight: active ? 600 : 500, fontSize: 13, cursor: "pointer", marginBottom: 2, textAlign: "left" }}>
      {Icon ? <Icon size={14} color={active ? color : "#94A3B8"} /> : <span style={{ width: 14 }} />}
      <span style={{ flex: 1 }}>{label}</span>
      <span style={{ fontSize: 11, color: "#94A3B8" }}>{count}</span>
    </button>
  );
}

function DocumentRow({ doc, onPreview, onRemove }) {
  const catMeta = CATEGORY_ICONS[doc.category_slug] || { color: "#94A3B8" };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", background: "#fff", border: "1px solid #E2E8F0", borderRadius: 10 }}>
      <div style={{ width: 34, height: 34, borderRadius: 8, flexShrink: 0, background: `${catMeta.color}18`, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <FileText size={15} color={catMeta.color} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 600, color: "#0F1729", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{doc.title}</div>
        <div style={{ fontSize: 11.5, color: "#94A3B8", display: "flex", alignItems: "center", gap: 6 }}>
          {doc.filename} <span>·</span> <span style={{ color: catMeta.color }}>{doc.category_label}</span>
        </div>
      </div>
      {doc.status === "processing" ? (
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#94A3B8" }}>
          <Loader2 size={13} className="meva-spin" /> Assimilation…
        </div>
      ) : doc.status === "error" ? (
        <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "#EF4444" }}>
          <AlertCircle size={13} /> Échec
        </div>
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, color: "#94A3B8" }}>
            <TrendingUp size={12} /> utilisé {doc.usage_count}×
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: TEAL, fontWeight: 600 }}>
            <CheckCircle2 size={13} /> Prêt
          </div>
        </>
      )}
      <button onClick={onPreview} style={iconBtnStyle} title="Voir le résumé d'ingestion"><Eye size={14} color="#64748B" /></button>
      <button onClick={onRemove} style={iconBtnStyle} title="Retirer"><Trash2 size={14} color="#94A3B8" /></button>
    </div>
  );
}

const iconBtnStyle = { background: "transparent", border: "none", cursor: "pointer", padding: 5, display: "flex", borderRadius: 6 };

function PreviewModal({ doc, onClose }) {
  const catMeta = CATEGORY_ICONS[doc.category_slug] || { color: "#94A3B8" };
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(15,23,41,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 12, padding: 22, width: 420, boxShadow: "0 20px 40px rgba(0,0,0,0.2)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, color: "#0F1729" }}>{doc.title}</div>
            <div style={{ fontSize: 11.5, color: catMeta.color, marginTop: 2 }}>{doc.category_label}</div>
          </div>
          <button onClick={onClose} style={iconBtnStyle}><X size={16} color="#64748B" /></button>
        </div>
        <div style={{ fontSize: 12.5, fontWeight: 600, color: "#64748B", marginBottom: 6 }}>Ce que MEVA en a retenu :</div>
        <div style={{ fontSize: 13, color: "#334155", lineHeight: 1.6, background: "#F8FAFC", padding: 12, borderRadius: 8 }}>
          {doc.ingestion_summary || "Résumé en cours de génération…"}
        </div>
        <div style={{ marginTop: 12, fontSize: 11.5, color: "#94A3B8", display: "flex", alignItems: "center", gap: 5 }}>
          <AlertCircle size={12} /> Mobilisé automatiquement quand une question correspond à cette catégorie.
        </div>
      </div>
    </div>
  );
}
