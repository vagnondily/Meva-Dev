import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import { LayoutDashboard, FolderKanban, MessageSquare, LogOut, Activity, Bell, Shield } from 'lucide-react'
import { useAuth } from '../hooks/useAuth.jsx'
import { useEffect, useState } from 'react'
import { statusApi, alertsApi } from '../lib/api'

export default function Layout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [health, setHealth] = useState(null)
  const [alertCount, setAlertCount] = useState(0)

  useEffect(() => {
    const check = () => statusApi.check().then(r => setHealth(r.data)).catch(() => setHealth({ ollama: false }))
    check(); const i = setInterval(check, 30000); return () => clearInterval(i)
  }, [])

  useEffect(() => {
    const check = () => alertsApi.count().then(r => setAlertCount(r.data.total)).catch(() => {})
    check(); const i = setInterval(check, 30000); return () => clearInterval(i)
  }, [])

  const navItems = [
    { to: '/',        icon: LayoutDashboard, label: 'Tableau de bord', end: true },
    { to: '/projects', icon: FolderKanban,  label: 'Projets' },
    { to: '/chat',    icon: MessageSquare,  label: 'Assistant IA' },
    { to: '/alerts',  icon: Bell,           label: 'Alertes', badge: alertCount },
    ...(user?.role === 'admin' ? [{ to: '/admin', icon: Shield, label: 'Administration' }] : [])
  ]

  return (
    <div className="min-h-screen flex bg-meva-mist">
      <aside className="w-64 bg-meva-ink text-meva-mist flex flex-col shrink-0">
        {/* Logo */}
        <div className="px-6 py-6 border-b border-white/10">
          <h1 className="text-2xl font-display font-semibold tracking-tight">MEVA</h1>
          <p className="text-[10px] text-meva-sky/70 mt-0.5 font-mono uppercase tracking-widest">Intelligence Platform</p>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-3 py-5 space-y-0.5">
          {navItems.map(({ to, icon: Icon, label, end, badge }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                  isActive ? 'bg-meva-ocean text-white' : 'text-meva-mist/70 hover:bg-white/5 hover:text-meva-mist'
                }`
              }>
              <Icon size={17} strokeWidth={1.75} />
              <span className="flex-1">{label}</span>
              {!!badge && (
                <span className="px-1.5 py-0.5 rounded-full bg-meva-terra text-white text-[10px] font-mono leading-none">
                  {badge > 99 ? '99+' : badge}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Statut système */}
        <div className="px-4 pb-3">
          <div className="rounded-lg bg-white/5 p-3 text-xs">
            <div className="flex items-center gap-2 text-meva-mist/50 mb-2">
              <Activity size={11} />
              <span className="font-mono uppercase tracking-wider">Système</span>
            </div>
            <StatusDot label="IA (Ollama)" ok={health?.ollama} detail={health?.models?.[0]} />
            <StatusDot label="Base de données" ok={health?.postgres} />
            <StatusDot label="Cache Redis" ok={health?.redis} />
          </div>
        </div>

        {/* User */}
        <div className="px-4 py-4 border-t border-white/10 flex items-center justify-between">
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">{user?.name}</p>
            <p className="text-[10px] text-meva-mist/40 uppercase tracking-wide">{user?.role}</p>
          </div>
          <button onClick={() => { logout(); navigate('/login') }}
            className="p-2 rounded-lg hover:bg-white/10 transition-colors shrink-0" title="Déconnexion">
            <LogOut size={15} />
          </button>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto scrollbar-thin">
        <Outlet />
      </main>
    </div>
  )
}

function StatusDot({ label, ok, detail }) {
  return (
    <div className="flex items-center justify-between py-0.5">
      <span className="text-meva-mist/60 truncate">{label}{detail ? ` (${detail.split(':')[0]})` : ''}</span>
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ml-2 ${ok === undefined ? 'bg-white/20' : ok ? 'bg-green-400' : 'bg-meva-terra animate-pulse'}`} />
    </div>
  )
}
