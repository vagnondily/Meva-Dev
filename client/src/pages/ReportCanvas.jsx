import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Send, FileText, Sparkles, Download, ChevronRight, Plus,
  Check, Loader2, Pencil, Trash2, GripVertical
} from "lucide-react";
import { api } from "../lib/api";

/**
 * ReportCanvas — connecté au vrai backend.
 * - Charge l'historique des messages et le brouillon existant au montage
 * - Envoie les messages via SSE réel (api.streamChat) vers meva-qwen
 * - Extrait les blocs <draft>...</draft> renvoyés par le backend
 * - Sauvegarde le brouillon en base (debounce 800ms) à chaque modification
 */

const TEAL = "#14B8A6";

function uid(prefix = "id") {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export default function ReportCanvas({ projectId, conversationId }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [isThinking, setIsThinking] = useState(false);
  const [sections, setSections] = useState([]);
  const [reportTitle, setReportTitle] = useState("Rapport en cours");
  const [editingId, setEditingId] = useState(null);
  const [saveState, setSaveState] = useState("saved"); // saved | saving | unsaved
  const [loading, setLoading] = useState(true);
  const chatEndRef = useRef(null);
  const saveTimer = useRef(null);
  const streamingMsgId = useRef(null);

  // ---------- Chargement initial ----------
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const [history, draft] = await Promise.all([
          api.get(`/api/conversations/${conversationId}/messages`),
          api.get(`/api/conversations/${conversationId}/report-draft`),
        ]);
        if (cancelled) return;
        setMessages(
          history.length
            ? history.map((m) => ({ id: m.id, role: m.role, text: m.content }))
            : [
                {
                  id: uid("m"),
                  role: "assistant",
                  text: "Bonjour. Dis-moi de quoi tu veux parler et je proposerai un paragraphe à insérer dans le rapport.",
                },
              ]
        );
        if (draft) {
          setSections(draft.sections || []);
          setReportTitle(draft.title || "Rapport en cours");
        }
      } catch (err) {
        console.error("Chargement échoué:", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [conversationId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isThinking]);

  // ---------- Sauvegarde debounced du brouillon ----------
  const persistDraft = useCallback((newSections, newTitle) => {
    setSaveState("unsaved");
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      setSaveState("saving");
      try {
        await api.put(`/api/conversations/${conversationId}/report-draft`, {
          projectId,
          title: newTitle,
          sections: newSections,
        });
        setSaveState("saved");
      } catch (err) {
        console.error("Sauvegarde échouée:", err);
        setSaveState("unsaved");
      }
    }, 800);
  }, [conversationId, projectId]);

  const updateSections = (updater) => {
    setSections((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      persistDraft(next, reportTitle);
      return next;
    });
  };

  // ---------- Envoi de message (streaming réel) ----------
  const sendMessage = async () => {
    const text = input.trim();
    if (!text || isThinking) return;
    setInput("");
    setMessages((m) => [...m, { id: uid("m"), role: "user", text }]);
    setIsThinking(true);

    const assistantId = uid("m");
    streamingMsgId.current = assistantId;
    setMessages((m) => [...m, { id: assistantId, role: "assistant", text: "", draft: null, inserted: false }]);

    let fullText = "";
    await api.streamChat(conversationId, text, {
      onToken: (token) => {
        fullText += token;
        setMessages((m) =>
          m.map((msg) => (msg.id === assistantId ? { ...msg, text: stripDraftTags(fullText) } : msg))
        );
      },
      onDone: (draft) => {
        setIsThinking(false);
        setMessages((m) =>
          m.map((msg) =>
            msg.id === assistantId ? { ...msg, text: stripDraftTags(fullText), draft: draft || null } : msg
          )
        );
      },
      onError: (err) => {
        setIsThinking(false);
        setMessages((m) =>
          m.map((msg) =>
            msg.id === assistantId
              ? { ...msg, text: `Erreur : ${err.message}. Vérifie qu'Ollama et le backend sont accessibles.` }
              : msg
          )
        );
      },
    });
  };

  const insertDraft = (messageId, draftText) => {
    const newSection = { id: uid("s"), title: "Nouvelle section", content: draftText };
    updateSections((s) => [...s, newSection]);
    setMessages((m) => m.map((msg) => (msg.id === messageId ? { ...msg, inserted: true } : msg)));
    setEditingId(newSection.id);
  };

  const updateSection = (id, patch) => {
    updateSections((s) => s.map((sec) => (sec.id === id ? { ...sec, ...patch } : sec)));
  };

  const removeSection = (id) => {
    updateSections((s) => s.filter((sec) => sec.id !== id));
  };

  const addEmptySection = () => {
    const s = { id: uid("s"), title: "Nouvelle section", content: "" };
    updateSections((prev) => [...prev, s]);
    setEditingId(s.id);
  };

  const handleExport = () => {
    const md = sections.map((s) => `## ${s.title}\n\n${s.content}`).join("\n\n");
    const blob = new Blob([md], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "rapport.md";
    a.click();
    URL.revokeObjectURL(url);
    // Export DOCX WFP : à brancher sur un futur endpoint /api/reports/:id/export-docx
  };

  if (loading) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 400, color: "#94A3B8" }}>
        <Loader2 size={18} className="meva-spin" style={{ marginRight: 8 }} /> Chargement…
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex", height: "700px", width: "100%",
        fontFamily: "var(--meva-font)", background: "#F4F6F8",
        borderRadius: 12, overflow: "hidden", border: "1px solid #E2E8F0",
      }}
    >
      {/* ---------- Colonne chat ---------- */}
      <div style={{ width: "38%", minWidth: 320, display: "flex", flexDirection: "column", background: "#0F1729", color: "#E2E8F0" }}>
        <div style={{ padding: "16px 18px", borderBottom: "1px solid rgba(255,255,255,0.08)", display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 30, height: 30, borderRadius: 8, background: TEAL, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, color: "#0F1729", fontSize: 14 }}>M</div>
          <div>
            <div style={{ fontWeight: 600, fontSize: 13.5 }}>MEVA AI</div>
            <div style={{ fontSize: 11, color: "#8B95A7" }}>Assistant de rédaction</div>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "14px 16px" }}>
          {messages.map((msg) => (
            <ChatBubble key={msg.id} msg={msg} onInsert={() => insertDraft(msg.id, msg.draft)} />
          ))}
          {isThinking && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#8B95A7", fontSize: 13, padding: "6px 2px" }}>
              <Loader2 size={14} className="meva-spin" /> meva-qwen rédige…
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        <div style={{ padding: 14, borderTop: "1px solid rgba(255,255,255,0.08)" }}>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 8, background: "rgba(255,255,255,0.06)", borderRadius: 10, padding: "8px 8px 8px 12px" }}>
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
              placeholder="Parle-moi d'une section à rédiger…"
              rows={1}
              style={{ flex: 1, resize: "none", background: "transparent", border: "none", outline: "none", color: "#E2E8F0", fontSize: 13.5, lineHeight: 1.5, maxHeight: 90, fontFamily: "inherit" }}
            />
            <button
              onClick={sendMessage}
              disabled={!input.trim() || isThinking}
              style={{ background: input.trim() ? TEAL : "rgba(255,255,255,0.1)", border: "none", borderRadius: 8, width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center", cursor: input.trim() ? "pointer" : "default", flexShrink: 0 }}
            >
              <Send size={14} color={input.trim() ? "#0F1729" : "#8B95A7"} />
            </button>
          </div>
        </div>
      </div>

      {/* ---------- Colonne document ---------- */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", background: "#FFFFFF" }}>
        <div style={{ padding: "14px 24px", borderBottom: "1px solid #E2E8F0", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <FileText size={16} color="#64748B" />
            <span style={{ fontSize: 13, color: "#64748B" }}>Rapport</span>
            <ChevronRight size={13} color="#CBD5E1" />
            <span style={{ fontSize: 13, fontWeight: 600, color: "#0F1729" }}>Brouillon</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <SaveIndicator state={saveState} />
            <button onClick={handleExport} style={{ display: "flex", alignItems: "center", gap: 6, background: TEAL, color: "#0F1729", border: "none", borderRadius: 8, padding: "7px 12px", fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}>
              <Download size={13} /> Exporter
            </button>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "26px 36px" }}>
          <input
            value={reportTitle}
            onChange={(e) => { setReportTitle(e.target.value); persistDraft(sections, e.target.value); }}
            style={{ fontSize: 22, fontWeight: 700, color: "#0F1729", border: "none", outline: "none", width: "100%", marginBottom: 20 }}
          />

          {sections.length === 0 && (
            <div style={{ fontSize: 13, color: "#94A3B8", marginBottom: 16 }}>
              Le rapport est vide. Discute avec MEVA à gauche, ou ajoute une section manuellement.
            </div>
          )}

          {sections.map((sec) => (
            <SectionBlock
              key={sec.id}
              section={sec}
              isEditing={editingId === sec.id}
              onFocus={() => setEditingId(sec.id)}
              onBlur={() => setEditingId(null)}
              onChange={(patch) => updateSection(sec.id, patch)}
              onDelete={() => removeSection(sec.id)}
            />
          ))}

          <button
            onClick={addEmptySection}
            style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8, background: "transparent", border: "1px dashed #CBD5E1", borderRadius: 8, padding: "9px 14px", fontSize: 13, color: "#64748B", cursor: "pointer", width: "100%", justifyContent: "center" }}
          >
            <Plus size={14} /> Ajouter une section
          </button>
        </div>
      </div>
    </div>
  );
}

function stripDraftTags(text) {
  return text.replace(/<draft>[\s\S]*?<\/draft>/g, "").trim();
}

function ChatBubble({ msg, onInsert }) {
  const isUser = msg.role === "user";
  return (
    <div style={{ marginBottom: 14, display: "flex", flexDirection: "column", alignItems: isUser ? "flex-end" : "flex-start" }}>
      <div style={{ maxWidth: "92%", background: isUser ? TEAL : "rgba(255,255,255,0.07)", color: isUser ? "#0F1729" : "#E2E8F0", borderRadius: isUser ? "12px 12px 2px 12px" : "12px 12px 12px 2px", padding: "9px 12px", fontSize: 13.5, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>
        {msg.text || (msg.role === "assistant" ? "…" : "")}
      </div>

      {msg.draft && (
        <div style={{ maxWidth: "92%", marginTop: 6, background: "rgba(20,184,166,0.08)", border: "1px solid rgba(20,184,166,0.35)", borderRadius: 10, padding: "10px 12px" }}>
          <div style={{ fontSize: 12.5, color: "#CBD5E1", lineHeight: 1.5, marginBottom: 8 }}>{msg.draft}</div>
          <button
            onClick={onInsert}
            disabled={msg.inserted}
            style={{ display: "flex", alignItems: "center", gap: 5, background: msg.inserted ? "transparent" : TEAL, color: msg.inserted ? "#5EEAD4" : "#0F1729", border: msg.inserted ? "1px solid #5EEAD4" : "none", borderRadius: 6, padding: "5px 10px", fontSize: 11.5, fontWeight: 600, cursor: msg.inserted ? "default" : "pointer" }}
          >
            {msg.inserted ? (<><Check size={12} /> Inséré dans le rapport</>) : (<><Sparkles size={12} /> Insérer dans le rapport</>)}
          </button>
        </div>
      )}
    </div>
  );
}

function SectionBlock({ section, isEditing, onFocus, onBlur, onChange, onDelete }) {
  return (
    <div onFocus={onFocus} style={{ position: "relative", marginBottom: 22, padding: 14, borderRadius: 10, border: isEditing ? `1px solid ${TEAL}` : "1px solid transparent", background: isEditing ? "rgba(20,184,166,0.04)" : "transparent", transition: "all 0.15s ease" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
        <GripVertical size={13} color="#CBD5E1" />
        <input
          value={section.title}
          onChange={(e) => onChange({ title: e.target.value })}
          onFocus={onFocus}
          onBlur={onBlur}
          style={{ fontSize: 15.5, fontWeight: 700, color: "#0F1729", border: "none", outline: "none", background: "transparent", flex: 1 }}
        />
        {isEditing && (
          <button onClick={onDelete} style={{ background: "transparent", border: "none", cursor: "pointer", color: "#94A3B8", display: "flex", padding: 4 }} title="Supprimer la section">
            <Trash2 size={13} />
          </button>
        )}
      </div>
      <textarea
        value={section.content}
        onChange={(e) => onChange({ content: e.target.value })}
        onFocus={onFocus}
        onBlur={onBlur}
        placeholder="Écris ou colle un paragraphe, ou demande à l'assistant d'en proposer un…"
        rows={Math.max(3, Math.ceil(section.content.length / 90))}
        style={{ width: "100%", border: "none", outline: "none", resize: "none", fontSize: 13.5, lineHeight: 1.6, color: "#334155", fontFamily: "inherit", background: "transparent" }}
      />
    </div>
  );
}

function SaveIndicator({ state }) {
  const map = {
    saved: { label: "Enregistré", color: "#64748B", icon: <Check size={12} /> },
    saving: { label: "Enregistrement…", color: "#94A3B8", icon: <Loader2 size={12} className="meva-spin" /> },
    unsaved: { label: "Non enregistré", color: "#CBD5E1", icon: <Pencil size={12} /> },
  };
  const s = map[state];
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, color: s.color }}>
      {s.icon} {s.label}
    </div>
  );
}
