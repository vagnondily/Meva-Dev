import { useState, useRef, useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { chatApi } from '../lib/api'
import { Send, Plus, Trash2, FileText, Bot, User } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import clsx from 'clsx'

export default function ChatPage() {
  const { id: projectId } = useParams()
  const [activeConvId, setActiveConvId] = useState(null)
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [currentSources, setCurrentSources] = useState([])
  const scrollRef = useRef(null)
  const queryClient = useQueryClient()

  const { data: conversations } = useQuery({
    queryKey: ['conversations', projectId],
    queryFn: () => chatApi.conversations(projectId).then(r => r.data.conversations)
  })

  useEffect(() => {
    if (activeConvId) {
      chatApi.messages(activeConvId).then(r => setMessages(r.data.messages))
    } else {
      setMessages([])
    }
  }, [activeConvId])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages])

  const sendMessage = async () => {
    if (!input.trim() || streaming) return
    const userMessage = input
    setInput('')
    setStreaming(true)
    setCurrentSources([])

    setMessages(prev => [...prev, { role: 'user', content: userMessage, id: 'temp-user' }])
    setMessages(prev => [...prev, { role: 'assistant', content: '', id: 'temp-assistant' }])

    try {
      const token = localStorage.getItem('meva_token')
      const response = await fetch('/api/chat/message', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ conversationId: activeConvId, message: userMessage, projectId })
      })

      const convIdHeader = response.headers.get('X-Conversation-Id')
      if (convIdHeader && !activeConvId) {
        setActiveConvId(convIdHeader)
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let fullText = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        const chunk = decoder.decode(value)
        const lines = chunk.split('\n\n').filter(l => l.startsWith('data: '))

        for (const line of lines) {
          try {
            const data = JSON.parse(line.replace('data: ', ''))
            if (data.token) {
              fullText += data.token
              setMessages(prev => prev.map(m => m.id === 'temp-assistant' ? { ...m, content: fullText } : m))
            }
            if (data.sources) setCurrentSources(data.sources)
            if (data.error) {
              fullText = `⚠️ ${data.error}`
              setMessages(prev => prev.map(m => m.id === 'temp-assistant' ? { ...m, content: fullText } : m))
            }
          } catch {}
        }
      }

      queryClient.invalidateQueries(['conversations', projectId])
    } catch (err) {
      setMessages(prev => prev.map(m =>
        m.id === 'temp-assistant' ? { ...m, content: '⚠️ Erreur de connexion au serveur IA.' } : m
      ))
    } finally {
      setStreaming(false)
    }
  }

  return (
    <div className="flex h-screen">
      {/* Sidebar conversations */}
      <div className="w-72 border-r border-meva-line bg-white flex flex-col">
        <div className="p-4 border-b border-meva-line">
          <button
            onClick={() => setActiveConvId(null)}
            className="w-full flex items-center justify-center gap-2 py-2.5 bg-meva-ocean text-white rounded-lg text-sm font-medium hover:bg-meva-deep transition-colors"
          >
            <Plus size={16} /> Nouvelle conversation
          </button>
        </div>
        <div className="flex-1 overflow-y-auto scrollbar-thin p-2">
          {(conversations || []).map(conv => (
            <button
              key={conv.id}
              onClick={() => setActiveConvId(conv.id)}
              className={clsx(
                'w-full text-left px-3 py-2.5 rounded-lg text-sm mb-1 transition-colors truncate',
                activeConvId === conv.id ? 'bg-meva-ocean/10 text-meva-ocean' : 'text-meva-ink/70 hover:bg-meva-mist'
              )}
            >
              {conv.title}
            </button>
          ))}
        </div>
      </div>

      {/* Zone de conversation */}
      <div className="flex-1 flex flex-col">
        <div ref={scrollRef} className="flex-1 overflow-y-auto scrollbar-thin px-6 py-6">
          <div className="max-w-2xl mx-auto space-y-6">
            {messages.length === 0 && (
              <div className="text-center py-20">
                <Bot size={32} className="mx-auto text-meva-ocean/40 mb-3" />
                <p className="text-meva-ink/40">Posez une question sur vos données de suivi & évaluation</p>
              </div>
            )}

            {messages.map((msg, i) => (
              <div key={msg.id || i} className="flex gap-3 animate-fade-in">
                <div className={clsx(
                  'w-7 h-7 rounded-full flex items-center justify-center shrink-0',
                  msg.role === 'user' ? 'bg-meva-sand' : 'bg-meva-ocean text-white'
                )}>
                  {msg.role === 'user' ? <User size={14} /> : <Bot size={14} />}
                </div>
                <div className="flex-1 prose prose-sm max-w-none prose-p:my-1.5 prose-headings:font-display">
                  <ReactMarkdown>{msg.content || '…'}</ReactMarkdown>
                </div>
              </div>
            ))}

            {currentSources.length > 0 && (
              <div className="flex flex-wrap gap-2 pl-10">
                {currentSources.map((s, i) => (
                  <span key={i} className="flex items-center gap-1 text-xs px-2 py-1 bg-meva-sand/40 rounded-full text-meva-ink/60">
                    <FileText size={11} /> {s}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="border-t border-meva-line p-4">
          <div className="max-w-2xl mx-auto flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), sendMessage())}
              placeholder="Posez votre question…"
              disabled={streaming}
              className="flex-1 px-4 py-2.5 rounded-lg border border-meva-line text-sm focus:outline-none focus:ring-2 focus:ring-meva-ocean/30 focus:border-meva-ocean"
            />
            <button
              onClick={sendMessage}
              disabled={streaming || !input.trim()}
              className="px-4 py-2.5 bg-meva-ocean text-white rounded-lg hover:bg-meva-deep transition-colors disabled:opacity-50"
            >
              <Send size={16} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
