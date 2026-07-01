import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './hooks/useAuth.jsx'
import Layout from './components/Layout.jsx'
import LoginPage from './pages/LoginPage.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import ProjectsPage from './pages/ProjectsPage.jsx'
import ProjectDetailPage from './pages/ProjectDetailPage.jsx'
import ChatPage from './pages/ChatPage.jsx'
import DocumentsPage from './pages/DocumentsPage.jsx'
import IndicatorsPage from './pages/IndicatorsPage.jsx'
import AlertsPage from './pages/AlertsPage.jsx'
import AdminPage from './pages/AdminPage.jsx'
import TrainingPage from './pages/TrainingPage.jsx'
import DatasetsPage from './pages/DatasetsPage.jsx'
import ProjectDashboardPage from './pages/ProjectDashboardPage.jsx'

function PrivateRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-meva-ocean text-sm animate-pulse">Chargement MEVA…</div>
    </div>
  )
  if (!user) return <Navigate to="/login" replace />
  return children
}

export default function App() {
  const { user } = useAuth()
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route path="/" element={<PrivateRoute><Layout /></PrivateRoute>}>
        <Route index element={<DashboardPage />} />
        <Route path="projects" element={<ProjectsPage />} />
        <Route path="projects/:id" element={<ProjectDetailPage />} />
        <Route path="projects/:id/chat" element={<ChatPage />} />
        <Route path="projects/:id/documents" element={<DocumentsPage />} />
        <Route path="projects/:id/indicators" element={<IndicatorsPage />} />
        <Route path="projects/:id/datasets" element={<DatasetsPage />} />
        <Route path="projects/:id/analytics" element={<ProjectDashboardPage />} />
        <Route path="projects/:id/training" element={<TrainingPage />} />
        <Route path="chat" element={<ChatPage />} />
        <Route path="alerts" element={<AlertsPage />} />
        <Route path="admin" element={<AdminPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
