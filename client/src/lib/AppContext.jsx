// client/src/lib/AppContext.jsx
//
// Contexte global : utilisateur connecté, projet actif, conversation
// active. Au premier chargement après login, si l'utilisateur n'a aucun
// projet, on lui en crée un par défaut pour ne pas bloquer sur un écran
// vide — il pourra en créer/choisir d'autres plus tard (UI de sélection
// de projet non couverte ici, cf. limitations).

import React, { createContext, useContext, useEffect, useState } from "react";
import { api, getToken, setToken } from "./api";

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [project, setProject] = useState(null);
  const [conversation, setConversation] = useState(null);
  const [ready, setReady] = useState(false);
  const [authError, setAuthError] = useState(null);

  useEffect(() => {
    bootstrap();
  }, []);

  async function bootstrap() {
    if (!getToken()) {
      setReady(true);
      return;
    }
    try {
      if (!user) {
        const me = await api.get("/api/auth/me");
        setUser(me);
      }

      const projects = await api.get("/api/projects");
      let activeProject = projects[0];
      if (!activeProject) {
        activeProject = await api.post("/api/projects", {
          name: "Projet par défaut",
          description: "Créé automatiquement au premier lancement",
        });
      }
      setProject(activeProject);

      const conversations = await api.get(`/api/projects/${activeProject.id}/conversations`);
      let activeConversation = conversations[0];
      if (!activeConversation) {
        activeConversation = await api.post(`/api/projects/${activeProject.id}/conversations`, {
          title: "Discussion initiale",
        });
      }
      setConversation(activeConversation);
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setReady(true);
    }
  }

  async function login(email, password) {
    const { token, user: u } = await api.post("/api/auth/login", { email, password });
    setToken(token);
    setUser(u);
    await bootstrap();
  }

  function logout() {
    setToken(null);
    setUser(null);
    setProject(null);
    setConversation(null);
    window.location.href = "/login";
  }

  return (
    <AppContext.Provider
      value={{ user, project, conversation, ready, authError, login, logout, isAuthenticated: !!getToken() }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp doit être utilisé dans <AppProvider>");
  return ctx;
}
