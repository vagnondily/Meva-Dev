import React, { useState, useEffect } from "react";
import {
  UserPlus, Shield, ShieldCheck, User, Eye, MoreVertical,
  X, CheckCircle2, Ban, Search, Loader2, Copy
} from "lucide-react";
import { api } from "../lib/api";

const TEAL = "#14B8A6";

const ROLES = {
  superuser: { label: "Superuser", icon: ShieldCheck, color: "#EC4899" },
  admin: { label: "Admin", icon: Shield, color: "#6366F1" },
  analyst: { label: "Analyste", icon: User, color: TEAL },
  observer: { label: "Observateur", icon: Eye, color: "#94A3B8" },
};

export default function UserManagement() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [menuOpenId, setMenuOpenId] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    try {
      setUsers(await api.get("/api/admin/users"));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const filtered = users.filter(
    (u) => u.full_name.toLowerCase().includes(query.toLowerCase()) || u.email.toLowerCase().includes(query.toLowerCase())
  );

  const changeRole = async (id, role) => {
    setUsers((us) => us.map((u) => (u.id === id ? { ...u, role } : u)));
    setMenuOpenId(null);
    try {
      await api.patch(`/api/admin/users/${id}`, { role });
    } catch (err) {
      setError(err.message);
      load();
    }
  };

  const toggleActive = async (id, current) => {
    setUsers((us) => us.map((u) => (u.id === id ? { ...u, is_active: !current } : u)));
    setMenuOpenId(null);
    try {
      await api.patch(`/api/admin/users/${id}`, { is_active: !current });
    } catch (err) {
      setError(err.message);
      load();
    }
  };

  return (
    <div style={{ width: "100%", minHeight: 640, fontFamily: "var(--meva-font)", background: "#F4F6F8", borderRadius: 12, border: "1px solid #E2E8F0", overflow: "hidden" }}>
      <div style={{ padding: "20px 26px", borderBottom: "1px solid #E2E8F0", background: "#fff", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <div style={{ fontSize: 17, fontWeight: 700, color: "#0F1729" }}>Utilisateurs</div>
          <div style={{ fontSize: 12, color: "#94A3B8" }}>{users.length} comptes · gestion réservée au superuser</div>
        </div>
        <button onClick={() => setInviteOpen(true)} style={{ display: "flex", alignItems: "center", gap: 6, background: TEAL, color: "#0F1729", border: "none", borderRadius: 8, padding: "8px 14px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>
          <UserPlus size={14} /> Inviter
        </button>
      </div>

      {error && (
        <div style={{ padding: "10px 26px", fontSize: 12.5, color: "#EF4444" }}>{error}</div>
      )}

      <div style={{ padding: "14px 26px 0" }}>
        <div style={{ position: "relative", maxWidth: 280 }}>
          <Search size={14} color="#94A3B8" style={{ position: "absolute", left: 10, top: 9 }} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher un utilisateur…" style={{ width: "100%", padding: "7px 10px 7px 30px", fontSize: 13, border: "1px solid #E2E8F0", borderRadius: 8, outline: "none" }} />
        </div>
      </div>

      <div style={{ padding: 26 }}>
        {loading ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#94A3B8", fontSize: 13 }}>
            <Loader2 size={15} className="meva-spin" /> Chargement…
          </div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ textAlign: "left", fontSize: 11, color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.03em" }}>
                <th style={{ padding: "0 0 10px", fontWeight: 600 }}>Utilisateur</th>
                <th style={{ padding: "0 0 10px", fontWeight: 600 }}>Rôle</th>
                <th style={{ padding: "0 0 10px", fontWeight: 600 }}>Statut</th>
                <th style={{ padding: "0 0 10px", fontWeight: 600 }}>Dernière connexion</th>
                <th style={{ padding: "0 0 10px", fontWeight: 600 }}></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((u) => {
                const RoleIcon = ROLES[u.role]?.icon || User;
                return (
                  <tr key={u.id} style={{ borderTop: "1px solid #F1F5F9" }}>
                    <td style={{ padding: "12px 0" }}>
                      <div style={{ fontSize: 13.5, fontWeight: 600, color: "#0F1729" }}>{u.full_name}</div>
                      <div style={{ fontSize: 11.5, color: "#94A3B8" }}>{u.email}</div>
                    </td>
                    <td>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, fontWeight: 600, padding: "3px 9px", borderRadius: 999, background: `${ROLES[u.role]?.color}18`, color: ROLES[u.role]?.color }}>
                        <RoleIcon size={11} /> {ROLES[u.role]?.label || u.role}
                      </span>
                    </td>
                    <td>
                      {u.is_active ? (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: TEAL }}><CheckCircle2 size={12} /> Actif</span>
                      ) : (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "#94A3B8" }}><Ban size={12} /> Désactivé</span>
                      )}
                    </td>
                    <td style={{ fontSize: 12, color: "#64748B" }}>
                      {u.last_login_at ? new Date(u.last_login_at).toLocaleString("fr-FR") : "—"}
                    </td>
                    <td style={{ position: "relative", textAlign: "right" }}>
                      <button onClick={() => setMenuOpenId(menuOpenId === u.id ? null : u.id)} style={{ background: "transparent", border: "none", cursor: "pointer", padding: 4 }}>
                        <MoreVertical size={15} color="#94A3B8" />
                      </button>
                      {menuOpenId === u.id && (
                        <RoleMenu user={u} onChangeRole={(role) => changeRole(u.id, role)} onToggleActive={() => toggleActive(u.id, u.is_active)} onClose={() => setMenuOpenId(null)} />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {inviteOpen && (
        <InviteModal
          onClose={() => setInviteOpen(false)}
          onInvite={async (name, email, role) => {
            const created = await api.post("/api/admin/users", { name, email, role });
            setUsers((us) => [created, ...us]);
            setInviteOpen(false);
            return created;
          }}
        />
      )}
    </div>
  );
}

function RoleMenu({ user, onChangeRole, onToggleActive, onClose }) {
  return (
    <div onMouseLeave={onClose} style={{ position: "absolute", right: 0, top: 28, background: "#fff", border: "1px solid #E2E8F0", borderRadius: 10, boxShadow: "0 8px 24px rgba(15,23,41,0.12)", width: 190, zIndex: 10, padding: 6 }}>
      <div style={{ fontSize: 10.5, color: "#94A3B8", padding: "4px 8px", fontWeight: 600, textTransform: "uppercase" }}>Changer le rôle</div>
      {Object.entries(ROLES).map(([key, r]) => (
        <button key={key} onClick={() => onChangeRole(key)} style={{ display: "flex", alignItems: "center", gap: 7, width: "100%", padding: "7px 8px", fontSize: 12.5, background: user.role === key ? "#F1F5F9" : "transparent", border: "none", borderRadius: 6, cursor: "pointer", textAlign: "left", color: "#0F1729" }}>
          <r.icon size={13} color={r.color} /> {r.label}
        </button>
      ))}
      <div style={{ borderTop: "1px solid #F1F5F9", margin: "6px 0" }} />
      <button onClick={onToggleActive} style={{ display: "flex", alignItems: "center", gap: 7, width: "100%", padding: "7px 8px", fontSize: 12.5, background: "transparent", border: "none", borderRadius: 6, cursor: "pointer", textAlign: "left", color: user.is_active ? "#EF4444" : TEAL }}>
        <Ban size={13} /> {user.is_active ? "Désactiver" : "Réactiver"}
      </button>
    </div>
  );
}

function InviteModal({ onClose, onInvite }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("analyst");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async () => {
    if (!name || !email) return;
    setBusy(true);
    setError(null);
    try {
      const created = await onInvite(name, email, role);
      setResult(created); // affiche le mot de passe temporaire une seule fois
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div onClick={result ? undefined : onClose} style={{ position: "fixed", inset: 0, background: "rgba(15,23,41,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 12, padding: 22, width: 380 }}>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 14 }}>
          <div style={{ fontSize: 14.5, fontWeight: 700, color: "#0F1729" }}>
            {result ? "Utilisateur créé" : "Inviter un utilisateur"}
          </div>
          <button onClick={onClose} style={{ background: "transparent", border: "none", cursor: "pointer" }}><X size={16} color="#64748B" /></button>
        </div>

        {result ? (
          <div>
            <div style={{ fontSize: 12.5, color: "#64748B", marginBottom: 10 }}>
              Communique ce mot de passe temporaire à {result.full_name} — il ne sera plus affiché.
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "9px 12px" }}>
              <code style={{ flex: 1, fontSize: 13 }}>{result.tempPassword}</code>
              <button onClick={() => navigator.clipboard.writeText(result.tempPassword)} style={{ background: "transparent", border: "none", cursor: "pointer" }}>
                <Copy size={14} color="#64748B" />
              </button>
            </div>
          </div>
        ) : (
          <>
            <label style={labelStyle}>Nom complet</label>
            <input value={name} onChange={(e) => setName(e.target.value)} style={inputStyle} placeholder="Prénom Nom" />
            <label style={labelStyle}>Email</label>
            <input value={email} onChange={(e) => setEmail(e.target.value)} style={inputStyle} placeholder="nom@wfp.org" />
            <label style={labelStyle}>Rôle</label>
            <select value={role} onChange={(e) => setRole(e.target.value)} style={inputStyle}>
              {Object.entries(ROLES).map(([key, r]) => <option key={key} value={key}>{r.label}</option>)}
            </select>
            {error && <div style={{ fontSize: 12, color: "#EF4444", marginTop: 6 }}>{error}</div>}
            <button onClick={submit} disabled={busy} style={{ width: "100%", marginTop: 8, background: TEAL, color: "#0F1729", border: "none", borderRadius: 8, padding: "9px 12px", fontSize: 13, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
              {busy && <Loader2 size={13} className="meva-spin" />} Créer l'utilisateur
            </button>
          </>
        )}
      </div>
    </div>
  );
}

const labelStyle = { display: "block", fontSize: 11.5, fontWeight: 600, color: "#64748B", margin: "10px 0 4px" };
const inputStyle = { width: "100%", padding: "8px 10px", fontSize: 13, border: "1px solid #E2E8F0", borderRadius: 8, outline: "none", fontFamily: "inherit", boxSizing: "border-box" };
