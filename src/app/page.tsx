'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useHeyHackey, VoiceStyle } from '@/hooks/useHeyHackey'

interface Attachment {
  name: string
  mimeType: string
  data?: string
  textContent?: string
}

interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  imageUrl?: string
  attachments?: string[]
}

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'json', 'js', 'jsx', 'ts', 'tsx', 'py', 'java', 'c', 'cpp', 'h',
  'cs', 'go', 'rs', 'html', 'css', 'scss', 'xml', 'yaml', 'yml', 'sql', 'sh',
  'bat', 'ps1', 'vbs', 'env', 'csv', 'log',
])

function openExternalUrlSafely(url: string) {
  if (typeof window === 'undefined' || !url) return true
  // 'noopener' makes window.open always return null, which opened tabs twice
  const popup = window.open(url, '_blank')
  if (!popup) return false
  popup.opener = null
  return true
}

export default function HackeyPage() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Hi! I am Hackey. Say "Hey Haki" anytime while using your laptop or phone, OR upload any image, audio, video, file, or folder to ask doubts — or toggle "Edit Photo" to edit your pictures!',
    },
  ])
  const [inputText, setInputText] = useState('')
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [editPhotoMode, setEditPhotoMode] = useState(false)
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null)

  const messagesEndRef = useRef<HTMLDivElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const folderInputRef = useRef<HTMLInputElement | null>(null)
  const messagesRef = useRef<Message[]>(messages)

  useEffect(() => {
    messagesRef.current = messages
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const {
    isHandsFreeActive,
    wakeWordOnly,
    setWakeWordOnly,
    isAwake,
    isSpeaking,
    liveHeard,
    voiceError,
    language,
    setLanguage,
    voiceStyle,
    setVoiceStyle,
    startHandsFree,
    stopHandsFree,
    speakGirlVoice,
  } = useHeyHackey()

  useEffect(() => {
    const handler = (e: any) => {
      e.preventDefault()
      setDeferredPrompt(e)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  const handleInstallClick = async () => {
    if (!deferredPrompt) return
    deferredPrompt.prompt()
    await deferredPrompt.userChoice
    setDeferredPrompt(null)
  }

  const executeCommand = useCallback(
    async (
      rawText: string,
      attachedFiles: Attachment[] = [],
      isPhotoEdit = false
    ): Promise<string> => {
      const trimmed = rawText.trim()
      if (!trimmed && attachedFiles.length === 0) return ''

      const userMsg: Message = {
        id: `${Date.now()}-u`,
        role: 'user',
        content: trimmed || 'Uploaded files',
        attachments: attachedFiles.map((a) => a.name),
      }

      const nextMessages = [...messagesRef.current, userMsg]
      setMessages(nextMessages)
      setIsLoading(true)

      const openOrExplain = (url: string) => {
        if (openExternalUrlSafely(url)) return
        setMessages((prev) => [
          ...prev,
          { id: `${Date.now()}-p`, role: 'assistant', content: `Pop-up blocked. Allow pop-ups for this site, or open: ${url}` },
        ])
      }

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: nextMessages.map((m) => ({ role: m.role, content: m.content })),
            attachments: attachedFiles,
            language,
            voiceStyle,
            editPhotoMode: isPhotoEdit,
          }),
        })

        const data = await res.json()

        // Try local Windows bridge first with a 1.5s timeout; fallback to browser opener on Mobile or if bridge is offline
        if (data.localCommand) {
          const controller = new AbortController()
          const timer = setTimeout(() => controller.abort(), 1500)
          fetch('http://localhost:3000/api/os-control', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data.localCommand),
            signal: controller.signal,
          })
            .then((r) => {
              clearTimeout(timer)
              if (!r.ok && data.openUrl) openOrExplain(data.openUrl)
            })
            .catch(() => {
              clearTimeout(timer)
              if (data.openUrl) openOrExplain(data.openUrl)
            })
        } else if (data.openUrl) {
          openOrExplain(data.openUrl)
        }

        const reply = data.reply || data.error || 'Done!'
        const assistantMsg: Message = {
          id: `${Date.now()}-a`,
          role: 'assistant',
          content: reply,
          imageUrl: data.generatedImage,
        }
        setMessages((prev) => [...prev, assistantMsg])
        return reply
      } catch (err: any) {
        const errReply = `Connection error: ${err.message}`
        setMessages((prev) => [
          ...prev,
          { id: `${Date.now()}-err`, role: 'assistant', content: errReply },
        ])
        return errReply
      } finally {
        setIsLoading(false)
      }
    },
    [language, voiceStyle]
  )

  // Start the mic once; a ref keeps the latest command handler without restarting it
  const commandRef = useRef(executeCommand)
  useEffect(() => {
    commandRef.current = executeCommand
  }, [executeCommand])

  useEffect(() => {
    startHandsFree((cmd) => commandRef.current(cmd, [], false))
    return () => stopHandsFree()
  }, [startHandsFree, stopHandsFree])

  const handleToggleMic = () => {
    if (isHandsFreeActive) {
      stopHandsFree()
    } else {
      startHandsFree((cmd) => executeCommand(cmd, [], false))
    }
  }

  const handleSendSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!inputText.trim() && attachments.length === 0) return
    const textToSend = inputText
    const filesToSend = [...attachments]
    const photoMode = editPhotoMode
    setInputText('')
    setAttachments([])
    const reply = await executeCommand(textToSend, filesToSend, photoMode)
    if (reply) {
      await speakGirlVoice(reply)
    }
  }

  const processSelectedFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return
    const loaded: Attachment[] = []

    for (const file of Array.from(fileList).slice(0, 15)) {
      const ext = file.name.split('.').pop()?.toLowerCase() || ''
      if (TEXT_EXTENSIONS.has(ext) || file.type.startsWith('text/')) {
        const textContent = await file.text()
        loaded.push({
          name: (file as any).webkitRelativePath || file.name,
          mimeType: file.type || 'text/plain',
          textContent,
        })
      } else if (file.size <= 15 * 1024 * 1024) {
        const base64 = await new Promise<string>((resolve) => {
          const reader = new FileReader()
          reader.onload = () => {
            const res = String(reader.result || '')
            resolve(res.split(',')[1] || '')
          }
          reader.readAsDataURL(file)
        })
        loaded.push({
          name: (file as any).webkitRelativePath || file.name,
          mimeType: file.type || 'application/octet-stream',
          data: base64,
        })
      }
    }

    setAttachments((prev) => [...prev, ...loaded])
  }

  return (
    <main className="min-h-screen bg-black text-zinc-100 flex flex-col items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-3xl h-[94vh] bg-zinc-950 border border-zinc-800/90 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Top Header */}
        <header className="px-4 py-3 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 bg-zinc-950/95">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-emerald-500 flex items-center justify-center shadow-lg shadow-emerald-500/20">
              <svg className="w-5 h-5 text-zinc-950" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2L12 2z" />
              </svg>
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold text-emerald-400 leading-tight">
                Hackey AI (ஹேக்கி)
              </h1>
              <p className="text-xs text-zinc-400">
                {isSpeaking
                  ? 'Speaking...'
                  : isAwake
                  ? 'Awake! Listening to your command...'
                  : 'Say "Hey Haki"...'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {deferredPrompt && (
              <button
                onClick={handleInstallClick}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 border border-emerald-500/40 text-xs font-medium transition"
              >
                Install
              </button>
            )}

            <select
              value={voiceStyle}
              onChange={(e) => setVoiceStyle(e.target.value as VoiceStyle)}
              className="bg-zinc-900 text-emerald-300 border border-emerald-500/40 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm outline-none"
              title="Select Voice"
            >
              <option value="heroine">Tamil Heroine (Cute Bubbly)</option>
              <option value="girl">Sweet Girl (Soft)</option>
              <option value="hero">Tamil Hero</option>
            </select>

            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as 'en-US' | 'ta-IN')}
              className="bg-zinc-900 text-zinc-100 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm outline-none"
              title="Select Language"
            >
              <option value="en-US">English</option>
              <option value="ta-IN">தமிழ் (Tamil)</option>
            </select>

            <button
              onClick={handleToggleMic}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium border transition flex items-center gap-1.5 ${
                isHandsFreeActive
                  ? 'bg-red-950/70 hover:bg-red-900/80 text-red-300 border-red-500/40'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-zinc-950 border-emerald-400'
              }`}
            >
              <span>{isHandsFreeActive ? 'Stop' : 'Listen'}</span>
            </button>
          </div>
        </header>

        {/* Controls & Live Hearing Bar */}
        <div className="px-4 py-2.5 border-b border-zinc-900 space-y-2 bg-zinc-950">
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={wakeWordOnly}
                onChange={(e) => setWakeWordOnly(e.target.checked)}
                className="accent-emerald-500 w-3.5 h-3.5 rounded"
              />
              <span>Require &quot;Hey Haki&quot; wake word</span>
            </label>

            <button
              onClick={() => setEditPhotoMode((v) => !v)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition ${
                editPhotoMode
                  ? 'bg-emerald-500 text-zinc-950 border-emerald-400'
                  : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:border-zinc-500'
              }`}
            >
              Edit Photo
            </button>
          </div>

          <div
            className={`px-3 py-2 rounded-xl border text-xs transition ${
              isAwake
                ? 'bg-emerald-950/50 border-emerald-400 text-emerald-200'
                : 'bg-emerald-950/20 border-emerald-500/30 text-emerald-300/90'
            }`}
          >
            <span className="font-semibold">Hearing: </span>
            <span className="italic">
              {liveHeard || (isAwake ? 'Listening for your command...' : 'Say "Hey Haki"...')}
            </span>
          </div>

          {voiceError && (
            <div className="text-xs text-red-400 bg-red-950/50 border border-red-500/40 rounded-lg px-3 py-1.5">
              {voiceError}
            </div>
          )}
        </div>

        {/* Chat Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow ${
                  msg.role === 'user'
                    ? 'bg-emerald-500 text-zinc-950 font-medium'
                    : 'bg-zinc-900 text-zinc-100 border border-zinc-800'
                }`}
              >
                {msg.attachments && msg.attachments.length > 0 && (
                  <div className="mb-1.5 flex flex-wrap gap-1">
                    {msg.attachments.map((name, i) => (
                      <span
                        key={i}
                        className="text-[11px] px-2 py-0.5 rounded bg-black/20 font-normal"
                      >
                        {name}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-start justify-between gap-3">
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                  {msg.role === 'assistant' && (
                    <button
                      onClick={() => speakGirlVoice(msg.content)}
                      className="text-emerald-400 hover:text-emerald-300 shrink-0 mt-0.5"
                      title="Read aloud"
                    >
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M11 5L6 9H2v6h4l5 4V5z" />
                        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                      </svg>
                    </button>
                  )}
                </div>

                {msg.imageUrl && (
                  <img
                    src={msg.imageUrl}
                    alt="Generated output"
                    className="mt-3 rounded-xl max-h-72 w-auto border border-zinc-700"
                  />
                )}
              </div>
            </div>
          ))}

          {isLoading && (
            <div className="flex justify-start">
              <div className="bg-zinc-900 border border-zinc-800 text-emerald-400 text-xs px-4 py-2.5 rounded-2xl">
                Thinking...
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Pending Attachments Preview */}
        {attachments.length > 0 && (
          <div className="px-4 py-2 border-t border-zinc-800/80 bg-zinc-900/60 flex flex-wrap items-center gap-2">
            {attachments.map((att, idx) => (
              <span
                key={idx}
                className="text-xs bg-zinc-800 text-emerald-300 px-2.5 py-1 rounded-lg flex items-center gap-1.5"
              >
                <span>{att.name}</span>
                <button
                  onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-zinc-400 hover:text-red-400"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}

        {/* Bottom Input Bar */}
        <form
          onSubmit={handleSendSubmit}
          className="p-3 border-t border-zinc-800/80 bg-zinc-950 flex items-center gap-2"
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => processSelectedFiles(e.target.files)}
          />
          <input
            ref={folderInputRef}
            type="file"
            multiple
            // @ts-expect-error webkitdirectory is supported in Chromium/Edge/Safari
            webkitdirectory="true"
            className="hidden"
            onChange={(e) => processSelectedFiles(e.target.files)}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="p-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 transition"
            title="Attach files, images, audio, or video"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => folderInputRef.current?.click()}
            className="p-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 transition"
            title="Upload a folder"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
            </svg>
          </button>

          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={
              editPhotoMode
                ? 'Describe how to edit or generate the photo...'
                : language === 'ta-IN'
                ? 'தமிழில் கேளுங்கள் அல்லது ஃபைல் அப்லோட் பண்ணுங்க...'
                : 'Ask any doubt, or attach files/images/audio...'
            }
            className="flex-1 bg-zinc-900 text-zinc-100 placeholder-zinc-500 border border-zinc-800 focus:border-emerald-500/60 rounded-xl px-4 py-2.5 text-sm outline-none"
          />

          <button
            type="submit"
            disabled={isLoading}
            className="p-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-zinc-950 font-semibold transition"
            title="Send"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <line x1="22" y1="2" x2="11" y2="13" />
              <polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          </button>
        </form>
      </div>
    </main>
  )
}
