'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

export type VoiceStyle = 'heroine' | 'girl' | 'hero'

function stripEmojisForSpeech(text: string): string {
  return text
    .replace(/[(\[*][^()\[\]*]{0,40}\b(emoji|smil\w*|wink\w*|laugh\w*|giggl\w*|blush\w*)\b[^()\[\]*]{0,40}[)\]*]/gi, '')
    .replace(/(^|\s)(:-?[)(DPp]|;-?\)|<3|\^_\^)(?=\s|$)/g, '$1')
    .replace(/\u20E3/g, '')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u200D]/gu, '')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}]/gu, '')
    .replace(/[*#_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function playWakeChime() {
  if (typeof window === 'undefined') return
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
    const ctx = new AudioCtx()
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {})
    }
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(659.25, ctx.currentTime)
    osc.frequency.setValueAtTime(987.77, ctx.currentTime + 0.08)
    gain.gain.setValueAtTime(0.14, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.2)
  } catch {}
}

export function useHeyHackey() {
  const [isHandsFreeActive, setIsHandsFreeActive] = useState(false)
  const [wakeWordOnly, setWakeWordOnly] = useState(true)
  const [isAwake, setIsAwake] = useState(false)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [liveHeard, setLiveHeard] = useState('')
  const [voiceError, setVoiceError] = useState('')
  const [language, setLanguage] = useState<'en-US' | 'ta-IN'>('en-US')
  const [voiceStyle, setVoiceStyle] = useState<VoiceStyle>('heroine')

  const recognitionRef = useRef<any>(null)
  const playerRef = useRef<HTMLAudioElement | null>(null)
  const currentBlobUrlRef = useRef<string | null>(null)
  const silenceTimerRef = useRef<any>(null)
  const awakeTimeoutRef = useRef<any>(null)
  const speakSafetyRef = useRef<any>(null)
  const watchdogRef = useRef<any>(null)
  const gestureCleanupRef = useRef<(() => void) | null>(null)
  const activeRef = useRef(false)
  const stayAwakeRef = useRef(false)
  const isListeningRef = useRef(false)
  const awakeRef = useRef(false)
  const wakeWordOnlyRef = useRef(true)
  const speakingRef = useRef(false)
  const processingRef = useRef(false)
  const lastHandledRef = useRef<{ text: string; time: number }>({ text: '', time: 0 })
  const langRef = useRef<'en-US' | 'ta-IN'>('en-US')
  const voiceStyleRef = useRef<VoiceStyle>('heroine')
  const onCommandRef = useRef<((cmd: string) => Promise<string>) | null>(null)

  const isMobileDevice = () =>
    typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)

  const getRecognitionLocale = (lang: 'en-US' | 'ta-IN') =>
    lang === 'ta-IN' ? 'ta-IN' : 'en-IN'

  const unlockMobileAudio = useCallback(() => {
    if (typeof window === 'undefined') return
    try {
      if (!playerRef.current) {
        playerRef.current = new Audio()
      }
      playerRef.current.src =
        'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA'
      playerRef.current.play().then(() => playerRef.current?.pause()).catch(() => {})

      if ('speechSynthesis' in window) {
        window.speechSynthesis.getVoices()
      }
    } catch {}
  }, [])

  const resetAwakeWindow = useCallback((durationMs = 30000) => {
    if (awakeTimeoutRef.current) clearTimeout(awakeTimeoutRef.current)
    awakeTimeoutRef.current = setTimeout(() => {
      setIsAwake(false)
      awakeRef.current = false
    }, durationMs)
  }, [])

  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.getVoices()
      window.speechSynthesis.onvoiceschanged = () => {
        window.speechSynthesis.getVoices()
      }
    }
  }, [])

  useEffect(() => {
    activeRef.current = isHandsFreeActive
  }, [isHandsFreeActive])

  useEffect(() => {
    awakeRef.current = isAwake
  }, [isAwake])

  useEffect(() => {
    wakeWordOnlyRef.current = wakeWordOnly
  }, [wakeWordOnly])

  useEffect(() => {
    voiceStyleRef.current = voiceStyle
  }, [voiceStyle])

  useEffect(() => {
    langRef.current = language
    if (recognitionRef.current && activeRef.current && !speakingRef.current) {
      try {
        recognitionRef.current.lang = getRecognitionLocale(language)
        recognitionRef.current.stop()
        isListeningRef.current = false
      } catch {}
    }
  }, [language])

  const safeStartRecognition = useCallback(() => {
    if (
      !activeRef.current ||
      speakingRef.current ||
      processingRef.current ||
      isListeningRef.current ||
      !recognitionRef.current
    ) {
      return
    }
    try {
      recognitionRef.current.lang = getRecognitionLocale(langRef.current)
      recognitionRef.current.start()
    } catch {}
  }, [])

  const resumeMicAfterSpeaking = useCallback(() => {
    if (speakSafetyRef.current) clearTimeout(speakSafetyRef.current)
    const delay = isMobileDevice() ? 550 : 260
    setTimeout(() => {
      speakingRef.current = false
      setIsSpeaking(false)
      isListeningRef.current = false
      // Stay awake after a voice command so follow-ups need no wake word
      if (stayAwakeRef.current && activeRef.current) {
        setIsAwake(true)
        awakeRef.current = true
        resetAwakeWindow(60000)
      }
      safeStartRecognition()
    }, delay)
  }, [safeStartRecognition, resetAwakeWindow])

  const speakGirlVoice = useCallback(
    async (rawText: string) => {
      if (typeof window === 'undefined' || !rawText) return

      // Strip emojis ONLY for speech output; chat bubbles keep all emojis intact
      const text = stripEmojisForSpeech(rawText)
      if (!text) return

      const hasTamil = /[\u0B80-\u0BFF]/.test(text)
      const effectiveLang = hasTamil ? 'ta-IN' : langRef.current
      const currentStyle = voiceStyleRef.current

      speakingRef.current = true
      setIsSpeaking(true)
      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current)
      if (speakSafetyRef.current) clearTimeout(speakSafetyRef.current)

      const estimatedDurationMs = Math.min(90000, Math.max(20000, text.length * 95))
      speakSafetyRef.current = setTimeout(() => {
        if (speakingRef.current) {
          resumeMicAfterSpeaking()
        }
      }, estimatedDurationMs)

      if (recognitionRef.current && isListeningRef.current) {
        try {
          recognitionRef.current.abort()
          isListeningRef.current = false
        } catch {}
      }

      if (playerRef.current) {
        playerRef.current.pause()
      }
      if (currentBlobUrlRef.current) {
        URL.revokeObjectURL(currentBlobUrlRef.current)
        currentBlobUrlRef.current = null
      }
      if ('speechSynthesis' in window) window.speechSynthesis.cancel()

      try {
        const controller = new AbortController()
        const fetchTimeout = setTimeout(() => controller.abort(), 14000)
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            language: effectiveLang,
            voiceStyle: currentStyle,
          }),
          signal: controller.signal,
        })
        clearTimeout(fetchTimeout)

        if (res.ok) {
          const blob = await res.blob()
          const url = URL.createObjectURL(blob)
          currentBlobUrlRef.current = url

          if (!playerRef.current) {
            playerRef.current = new Audio()
          }
          const audio = playerRef.current
          audio.src = url
          audio.playbackRate = 1.0

          audio.onended = () => {
            if (currentBlobUrlRef.current) {
              URL.revokeObjectURL(currentBlobUrlRef.current)
              currentBlobUrlRef.current = null
            }
            resumeMicAfterSpeaking()
          }
          audio.onerror = () => {
            resumeMicAfterSpeaking()
          }
          await audio.play()
          return
        }
      } catch {}

      if ('speechSynthesis' in window) {
        const utterance = new SpeechSynthesisUtterance(text)
        utterance.lang = effectiveLang
        utterance.pitch = currentStyle === 'hero' ? 0.9 : currentStyle === 'heroine' ? 1.08 : 1.02
        utterance.rate = currentStyle === 'hero' ? 0.98 : currentStyle === 'heroine' ? 1.05 : 1.02

        const voices = window.speechSynthesis.getVoices()
        const langPrefix = effectiveLang === 'ta-IN' ? 'ta' : 'en'
        const preferredVoice =
          currentStyle === 'hero'
            ? voices.find(
                (v) =>
                  v.lang.toLowerCase().includes(langPrefix) &&
                  /(valluvar|prabhat|ravi|david|mark|male|google)/i.test(v.name)
              )
            : voices.find(
                (v) =>
                  v.lang.toLowerCase().includes(langPrefix) &&
                  /(pallavi|neerja|aria|jenny|zira|heera|female|google)/i.test(v.name)
              )
        const fallbackVoice = voices.find((v) => v.lang.toLowerCase().includes(langPrefix))
        if (preferredVoice || fallbackVoice) {
          utterance.voice = (preferredVoice || fallbackVoice)!
        }

        utterance.onend = () => resumeMicAfterSpeaking()
        utterance.onerror = () => resumeMicAfterSpeaking()
        window.speechSynthesis.speak(utterance)
      } else {
        resumeMicAfterSpeaking()
      }
    },
    [resumeMicAfterSpeaking]
  )

  const handleFinalTranscript = useCallback(
    async (transcript: string) => {
      if (!transcript || transcript.length < 2 || speakingRef.current || processingRef.current) return

      const now = Date.now()
      if (
        transcript.toLowerCase() === lastHandledRef.current.text &&
        now - lastHandledRef.current.time < 2000
      ) {
        return
      }
      lastHandledRef.current = { text: transcript.toLowerCase(), time: now }

      const wakeRegex =
        /(?:hey|hi|ok|okay|hello|a|eh|ஹே|ஹேய்|ஹாய்|ஏய்|ஏ|ஓகே)[\s,.;:!?-]*(?:hackey|hacky|hecky|hockey|haki|hagi|ஹகி|hack|hacker|khaki|aki|jackie|rocky|lucky|vicky|nikki|becky|ஹேக்கி|ஹாக்கி|ஹெக்கி|ஹக்கி|ஏக்கி)|(?:hackey|hacky|hecky|hockey|haki|hacker|khaki|ஹேக்கி|ஹாக்கி|ஹெக்கி|ஹக்கி|ஏக்கி)/gi

      const stripEdgePunctuation = (s: string) =>
        s.replace(/^[\s,.;:!?-]+|[\s,.;:!?-]+$/g, '').trim()

      processingRef.current = true
      try {
        const spoken = stripEdgePunctuation(transcript.replace(wakeRegex, ''))
        if (/^(stop|sleep|go to sleep|stop listening|bye|bye bye|தூங்கு|நிறுத்து)$/i.test(spoken)) {
          stayAwakeRef.current = false
          awakeRef.current = false
          setIsAwake(false)
          return
        }
        if (!wakeWordOnlyRef.current) {
          const cleaned =
            stripEdgePunctuation(transcript.replace(wakeRegex, '')) || stripEdgePunctuation(transcript)
          if (cleaned.length >= 2 && onCommandRef.current) {
            const reply = await onCommandRef.current(cleaned)
            await speakGirlVoice(reply)
          }
          return
        }

        if (wakeRegex.test(transcript)) {
          wakeRegex.lastIndex = 0
          const commandPart = stripEdgePunctuation(transcript.replace(wakeRegex, ''))
          const isJustGreeting =
            !commandPart || /^(hey|hi|ok|okay|hello|a|eh|ஹே|ஹேய்|ஹாய்|ஏய்|ஏ)$/i.test(commandPart)

          if (isJustGreeting) {
            setIsAwake(true)
            awakeRef.current = true
            stayAwakeRef.current = true
            playWakeChime()
            resetAwakeWindow(30000)
            return
          }

          stayAwakeRef.current = true
          if (onCommandRef.current) {
            const reply = await onCommandRef.current(commandPart)
            await speakGirlVoice(reply)
          }
          return
        }

        if (awakeRef.current) {
          const cleanCmd = stripEdgePunctuation(transcript)
          if (cleanCmd.length >= 2) {
            stayAwakeRef.current = true
            if (onCommandRef.current) {
              const reply = await onCommandRef.current(cleanCmd)
              await speakGirlVoice(reply)
            }
          }
        }
      } finally {
        processingRef.current = false
        setLiveHeard('')
        if (activeRef.current && !speakingRef.current) {
          setTimeout(() => safeStartRecognition(), isMobileDevice() ? 450 : 180)
        }
      }
    },
    [resetAwakeWindow, safeStartRecognition, speakGirlVoice]
  )

  const startHandsFree = useCallback(
    (onCommand: (commandText: string) => Promise<string>) => {
      if (typeof window === 'undefined') return
      onCommandRef.current = onCommand
      setVoiceError('')
      unlockMobileAudio()

      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition

      if (!SpeechRecognition) {
        setVoiceError(
          'Voice recognition is not supported in this browser. Open in Chrome, Edge, or Safari.'
        )
        return
      }

      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop()
        } catch {}
      }

      const mobile = isMobileDevice()
      const recognition = new SpeechRecognition()
      recognition.lang = getRecognitionLocale(langRef.current)
      recognition.continuous = !mobile
      recognition.interimResults = !mobile

      recognition.onstart = () => {
        isListeningRef.current = true
        setIsHandsFreeActive(true)
        setVoiceError('')
        activeRef.current = true
      }

      recognition.onresult = (event: any) => {
        if (speakingRef.current || processingRef.current) return

        if (awakeRef.current) {
          resetAwakeWindow(30000)
        }

        let fullTranscript = ''
        for (let i = event.resultIndex; i < event.results.length; i++) {
          fullTranscript += event.results[i][0].transcript
        }
        const transcript = fullTranscript.trim()
        const lastResult = event.results[event.results.length - 1]
        setLiveHeard(transcript)

        if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current)

        if (lastResult.isFinal) {
          handleFinalTranscript(transcript)
        } else if (transcript.length >= 2) {
          silenceTimerRef.current = setTimeout(() => {
            try { recognition.stop() } catch {} // forces a final result, so nothing runs twice
          }, 2400)
        }
      }

      recognition.onerror = (event: any) => {
        isListeningRef.current = false
        const err = event?.error || ''
        if (err === 'no-speech' || err === 'aborted') {
          return
        }
        if (err === 'not-allowed' || err === 'service-not-allowed') {
          activeRef.current = false
          setIsHandsFreeActive(false)
          setVoiceError('Microphone blocked. Tap the lock/site icon in your browser address bar and Allow Microphone.')
          return
        }
        if (err === 'audio-capture') {
          setVoiceError('Microphone is busy in another app. Close other mic apps and tap Listen again.')
        }
      }

      recognition.onend = () => {
        isListeningRef.current = false
        if (activeRef.current && !speakingRef.current && !processingRef.current) {
          setTimeout(() => safeStartRecognition(), mobile ? 600 : 180)
        } else if (!activeRef.current) {
          setIsHandsFreeActive(false)
        }
      }

      recognitionRef.current = recognition
      activeRef.current = true
      safeStartRecognition()

      if (gestureCleanupRef.current) gestureCleanupRef.current()
      const unlockOnGesture = () => {
        unlockMobileAudio()
        if (activeRef.current && !isListeningRef.current && !speakingRef.current) {
          safeStartRecognition()
        }
      }
      window.addEventListener('pointerdown', unlockOnGesture)
      gestureCleanupRef.current = () => window.removeEventListener('pointerdown', unlockOnGesture)

      if (watchdogRef.current) clearInterval(watchdogRef.current)
      watchdogRef.current = setInterval(() => {
        if (activeRef.current && !speakingRef.current && !processingRef.current && !isListeningRef.current) {
          safeStartRecognition()
        }
      }, mobile ? 4000 : 2000)
    },
    [handleFinalTranscript, resetAwakeWindow, safeStartRecognition, unlockMobileAudio]
  )

  const stopHandsFree = useCallback(() => {
    activeRef.current = false
    stayAwakeRef.current = false
    awakeRef.current = false
    speakingRef.current = false
    processingRef.current = false
    isListeningRef.current = false
    if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current)
    if (awakeTimeoutRef.current) clearTimeout(awakeTimeoutRef.current)
    if (speakSafetyRef.current) clearTimeout(speakSafetyRef.current)
    if (watchdogRef.current) clearInterval(watchdogRef.current)
    if (gestureCleanupRef.current) {
      gestureCleanupRef.current()
      gestureCleanupRef.current = null
    }
    setIsHandsFreeActive(false)
    setIsAwake(false)
    setVoiceError('')
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch {}
      recognitionRef.current = null
    }
    if (playerRef.current) {
      playerRef.current.pause()
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
  }, [])

  return {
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
  }
}
