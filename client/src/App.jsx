import React from "react";
import { Routes, Route, NavLink, Navigate } from "react-router-dom";
import {
  UploadCloud, FileText, Sparkles, Users, Loader2, LogOut
} from "lucide-react";

import { useApp } from "./lib/AppContext.jsx";
import Login from "./pages/Login.jsx";
import ReportCanvas from "./pages/ReportCanvas.jsx";
import KnowledgeTraining from "./pages/KnowledgeTraining.jsx";
import DataAnalysis from "./pages/DataAnalysis.jsx";
import UserManagement from "./pages/UserManagement.jsx";

const NAV_SECTIONS = [
  {
    label: "Opérations",
    items: [
      { to: "/data-analysis", label: "Analyse avancée", icon: UploadCloud },
      { to: "/report", label: "Rapport (canvas)", icon: FileText },
    ],
  },
  {
    label: "Intelligence",
    items: [{ to: "/knowledge", label: "Formation MEVA", icon: Sparkles }],
  },
  {
    label: "Administration",
    items: [{ to: "/users", label: "Utilisateurs", icon: Users, minRole: "superuser" }],
  },
];

export default function App() {
  const { isAuthenticated, ready, project, conversation, user } = useApp();

  if (!isAuthenticated) {
    return (
      <Routes>
        <Route path="*" element={<Login />} />
      </Routes>
    );
  }

  if (!ready || !project || !conversation) {
    return (
      <div
        style={{
          minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center",
          background: "var(--meva-sidebar)", color: "#8B95A7", gap: 8, fontFamily: "var(--meva-font)",
        }}
      >
        <Loader2 size={16} className="meva-spin" /> Chargement de l'espace de travail…
      </div>
    );
  }

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "var(--meva-bg)" }}>
      <Sidebar userRole={user?.role} />
      <main style={{ flex: 1, padding: 24 }}>
        <Routes>
          <Route path="/" element={<Navigate to="/report" replace />} />
          <Route path="/login" element={<Navigate to="/report" replace />} />
          <Route
            path="/report"
            element={<ReportCanvas projectId={project.id} conversationId={conversation.id} />}
          />
          <Route path="/knowledge" element={<KnowledgeTraining />} />
          <Route path="/data-analysis" element={<DataAnalysis projectId={project.id} />} />
          <Route path="/users" element={<UserManagement />} />
        </Routes>
      </main>
    </div>
  );
}

function Sidebar({ userRole }) {
  const { logout, user } = useApp();
  return (
    <aside
      style={{
        width: 240, flexShrink: 0, background: "var(--meva-sidebar)",
        color: "var(--meva-text-on-dark)", display: "flex", flexDirection: "column", padding: "18px 12px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 8px 20px" }}>
        <div
          style={{
            width: 30, height: 30, borderRadius: 8, background: "var(--meva-teal)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontWeight: 700, color: "var(--meva-sidebar)", fontSize: 14,
          }}
        >
          M
        </div>
        <div>
          <div style={{ fontWeight: 700, fontSize: 14 }}>MEVA AI</div>
          <div style={{ fontSize: 10.5, color: "var(--meva-text-on-dark-muted)" }}>M&E COPILOT</div>
        </div>
      </div>

      <div style={{ flex: 1 }}>
        {NAV_SECTIONS.map((section) => (
          <div key={section.label} style={{ marginBottom: 14 }}>
            <div
              style={{
                fontSize: 10, fontWeight: 700, letterSpacing: "0.05em",
                color: "var(--meva-text-on-dark-muted)", padding: "0 10px 6px", textTransform: "uppercase",
              }}
            >
              {section.label}
            </div>
            {section.items
              .filter((item) => !item.minRole || item.minRole === userRole)
              .map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  style={({ isActive }) => ({
                    display: "flex", alignItems: "center", gap: 9, padding: "8px 10px",
                    borderRadius: 8, marginBottom: 2, fontSize: 13, textDecoration: "none",
                    color: isActive ? "#fff" : "var(--meva-text-on-dark)",
                    background: isActive ? "rgba(20,184,166,0.15)" : "transparent",
                    fontWeight: isActive ? 600 : 500,
                  })}
                >
                  <item.icon size={15} />
                  {item.label}
                </NavLink>
              ))}
          </div>
        ))}
      </div>

      <div style={{ borderTop: "1px solid rgba(255,255,255,0.08)", paddingTop: 12 }}>
        <div style={{ fontSize: 12, fontWeight: 600, padding: "0 8px" }}>{user?.name}</div>
        <button
          onClick={logout}
          style={{
            display: "flex", alignItems: "center", gap: 7, width: "100%", background: "transparent",
            border: "none", color: "var(--meva-text-on-dark-muted)", fontSize: 12,
            padding: "8px", cursor: "pointer", marginTop: 4,
          }}
        >
          <LogOut size={13} /> Déconnexion
        </button>
      </div>
    </aside>
  );
}
