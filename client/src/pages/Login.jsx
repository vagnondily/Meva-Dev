import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { LogIn, Loader2 } from "lucide-react";
import { useApp } from "../lib/AppContext.jsx";

const TEAL = "#14B8A6";

export default function Login() {
  const { login } = useApp();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(email, password);
      navigate("/report");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center",
        background: "var(--meva-sidebar)", fontFamily: "var(--meva-font)",
      }}
    >
      <form
        onSubmit={submit}
        style={{
          background: "#131C31", border: "1px solid #1E293B", borderRadius: 14,
          padding: 32, width: 340, color: "#E2E8F0",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 22 }}>
          <div
            style={{
              width: 32, height: 32, borderRadius: 8, background: TEAL,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontWeight: 700, color: "#0F1729",
            }}
          >
            M
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>MEVA AI</div>
            <div style={{ fontSize: 11, color: "#8B95A7" }}>Connexion</div>
          </div>
        </div>

        <label style={labelStyle}>Email</label>
        <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required style={inputStyle} />

        <label style={labelStyle}>Mot de passe</label>
        <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" required style={inputStyle} />

        {error && (
          <div style={{ fontSize: 12, color: "#F87171", marginTop: 8 }}>{error}</div>
        )}

        <button
          type="submit"
          disabled={loading}
          style={{
            width: "100%", marginTop: 18, background: TEAL, color: "#0F1729",
            border: "none", borderRadius: 8, padding: "10px 12px", fontSize: 13.5,
            fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center",
            justifyContent: "center", gap: 6,
          }}
        >
          {loading ? <Loader2 size={14} className="meva-spin" /> : <LogIn size={14} />}
          Se connecter
        </button>

        <div style={{ fontSize: 11, color: "#64748B", marginTop: 14, lineHeight: 1.5 }}>
          Premier lancement : crée le superuser via <code>POST /api/auth/bootstrap-superuser</code>
          (voir README) avant de te connecter ici.
        </div>
      </form>
    </div>
  );
}

const labelStyle = { display: "block", fontSize: 11.5, color: "#8B95A7", margin: "10px 0 4px" };
const inputStyle = {
  width: "100%", padding: "9px 10px", fontSize: 13.5, borderRadius: 8,
  border: "1px solid #1E293B", background: "#0F1729", color: "#E2E8F0",
  outline: "none", boxSizing: "border-box", fontFamily: "inherit",
};
