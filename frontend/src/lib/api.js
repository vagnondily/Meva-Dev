import axios from 'axios'

const api = axios.create({
  baseURL: '/api'
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('meva_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('meva_token')
      localStorage.removeItem('meva_user')
      window.location.href = '/login'
    }
    return Promise.reject(err)
  }
)

export default api

// ─── Helpers spécifiques ───────────────────────
export const authApi = {
  login: (email, password) => api.post('/auth/login', { email, password }),
  me: () => api.get('/auth/me')
}

export const projectsApi = {
  list: () => api.get('/projects'),
  get: (id) => api.get(`/projects/${id}`),
  create: (data) => api.post('/projects', data),
  update: (id, data) => api.put(`/projects/${id}`, data),
  remove: (id) => api.delete(`/projects/${id}`)
}

export const documentsApi = {
  list: (projectId) => api.get('/documents', { params: { projectId } }),
  upload: (file, projectId, onProgress) => {
    const formData = new FormData()
    formData.append('file', file)
    return api.post(`/documents/upload?projectId=${projectId || ''}`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: onProgress
    })
  },
  remove: (id) => api.delete(`/documents/${id}`)
}

export const indicatorsApi = {
  list: (projectId) => api.get('/indicators', { params: { projectId } }),
  create: (data) => api.post('/indicators', data),
  update: (id, data) => api.put(`/indicators/${id}`, data),
  addValue: (id, data) => api.post(`/indicators/${id}/values`, data),
  remove: (id) => api.delete(`/indicators/${id}`)
}

export const alertsApi = {
  list: (projectId, acknowledged) => api.get('/alerts', { params: { projectId, acknowledged } }),
  count: (projectId) => api.get('/alerts/count', { params: { projectId } }),
  acknowledge: (id) => api.put(`/alerts/${id}/acknowledge`),
  acknowledgeAll: (projectId) => api.put('/alerts/acknowledge-all', null, { params: { projectId } })
}

export const exportApi = {
  excelUrl: (projectId) => `/api/export/${projectId}/excel`,
  pdfUrl: (projectId) => `/api/export/${projectId}/pdf`,
  download: async (projectId, format) => {
    const token = localStorage.getItem('meva_token')
    const res = await fetch(`/api/export/${projectId}/${format}`, {
      headers: { Authorization: `Bearer ${token}` }
    })
    const blob = await res.blob()
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `rapport-meva.${format === 'excel' ? 'xlsx' : 'pdf'}`
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.URL.revokeObjectURL(url)
  }
}

export const dashboardApi = {
  overview: () => api.get('/dashboard/overview'),
  activity: () => api.get('/dashboard/activity'),
  projectsComparison: () => api.get('/dashboard/projects-comparison'),
  regions: () => api.get('/dashboard/regions')
}

export const chatApi = {
  conversations: (projectId) => api.get('/chat/conversations', { params: { projectId } }),
  messages: (convId) => api.get(`/chat/conversations/${convId}/messages`),
  createConversation: (projectId, title) => api.post('/chat/conversations', { projectId, title }),
  deleteConversation: (id) => api.delete(`/chat/conversations/${id}`)
}

export const statusApi = {
  check: () => api.get('/status')
}
