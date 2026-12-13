import { NextResponse } from 'next/server'
import { hackeyFullOsPrompt, fullOsFunctionDeclarations } from '@/ai/fullOsTools'

interface Attachment {
  name: string
  mimeType: string
  data?: string
  textContent?: string
}

async function resolveYouTubeVideoUrl(searchUrl: string): Promise<string> {
  try {
    const res = await fetch(searchUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    })
    const html = await res.text()
    const match =
      html.match(/"videoRenderer":\{"videoId":"([a-zA-Z0-9_-]{11})"/) ||
      html.match(/"videoId":"([a-zA-Z0-9_-]{11})"/)
    if (match?.[1]) {
      return `https://www.youtube.com/watch?v=${match[1]}`
    }
  } catch {}
  return searchUrl
}

function matchInstantCommand(text: string): { tool: 'open_web_action' | 'run_powershell'; args: any } | null {
  const cmd = text
    .toLowerCase()
    .replace(/[.!?,;]+$/g, '')
    .replace(/^(?:please|can\s+you|could\s+you|kindly|just)\s+/i, '')
    .replace(/\s+(?:please|for\s+me|now|right\s+now|app|website)$/i, '')
    .trim()

  // 1. Tamil & Tanglish song playback
  const tamilSongMatch = cmd.match(
    /^(?:oru\s+|ஒரு\s+)?(.+?)\s*(?:பாட்டு|பாடல்|சாங்|song|songs|paattu|pattu)\s*(?:போடு|போடுங்க|பிளே\s*பண்ணு|ப்ளே\s*பண்ணு|podu|podunga|play\s*pannu|play\s*pannungo)$/i
  )
  if (tamilSongMatch) {
    const clean = tamilSongMatch[1].replace(/^(?:oru|ஒரு|a)\s+/i, '').trim()
    const query = `${clean} song`
    return {
      tool: 'open_web_action',
      args: {
        url: `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
        summary: `Playing ${clean}`,
        autoplay: true,
      },
    }
  }
  if (/^(?:பாட்டு|பாடல்|song|songs|paattu)\s*(?:போடு|போடுங்க|podu|play\s*pannu)$/i.test(cmd)) {
    return {
      tool: 'open_web_action',
      args: {
        url: `https://www.youtube.com/results?search_query=${encodeURIComponent('latest tamil hit songs')}`,
        summary: 'Playing Tamil hit songs',
        autoplay: true,
      },
    }
  }

  // 2. English YouTube play
  const ytPlay = cmd.match(
    /^(?:open\s+youtube\s+and\s+)?(?:play|paly|ply)\s+(.+?)(?:\s+on\s+youtube|\s+in\s+youtube|\s+pannu)?$/i
  )
  if (ytPlay) {
    const cleanQuery = ytPlay[1].replace(/^(?:a|oru|ஒரு)\s+/i, '').trim()
    return {
      tool: 'open_web_action',
      args: {
        url: `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQuery)}`,
        summary: `Playing ${cleanQuery}`,
        autoplay: true,
      },
    }
  }

  // 3. YouTube & Google searches
  const ytSearch = cmd.match(/^(?:search\s+youtube\s+for|search)\s+(.+?)\s+(?:on|in)\s+youtube$/i)
  if (ytSearch) {
    return {
      tool: 'open_web_action',
      args: {
        url: `https://www.youtube.com/results?search_query=${encodeURIComponent(ytSearch[1].trim())}`,
        summary: `YouTube search: ${ytSearch[1].trim()}`,
        autoplay: false,
      },
    }
  }

  const googleMatch = cmd.match(/^(?:google|search\s+google\s+for|search)\s+(.+)$/i)
  if (googleMatch) {
    return {
      tool: 'open_web_action',
      args: {
        url: `https://www.google.com/search?q=${encodeURIComponent(googleMatch[1].trim())}`,
        summary: `Google: ${googleMatch[1].trim()}`,
      },
    }
  }

  // 4. Unified English + Tamil + Tanglish app/website launcher
  let target = ''
  const prefixOpen = cmd.match(/^(?:open|launch|start|go\s+to)\s+(?:the\s+|my\s+)?(.+)$/i)
  const suffixOpen = cmd.match(
    /^(.+?)\s+(?:open\s*pannu|open\s*pannungo|open\s*panna|ஓபன்\s*பண்ணு|ஓபன்\s*பண்ணுங்க|திற|open)$/i
  )

  if (prefixOpen) target = prefixOpen[1].trim()
  else if (suffixOpen) target = suffixOpen[1].trim()

  if (target) {
    const appRules: Array<{ pattern: RegExp; tool: 'open_web_action' | 'run_powershell'; args: any }> = [
      { pattern: /^(?:youtubes?|யூடியூப்)$/i, tool: 'open_web_action', args: { url: 'https://www.youtube.com', summary: 'Opened YouTube' } },
      { pattern: /^(?:whatsapps?|what's\s*app|வாட்ஸ்அப்)$/i, tool: 'open_web_action', args: { url: 'https://web.whatsapp.com', summary: 'Opened WhatsApp' } },
      { pattern: /^(?:instagrams?|insta|இன்ஸ்டாகிராம்)$/i, tool: 'open_web_action', args: { url: 'https://www.instagram.com', summary: 'Opened Instagram' } },
      { pattern: /^(?:gmails?|mails?|ஜிமெயில்)$/i, tool: 'open_web_action', args: { url: 'https://mail.google.com', summary: 'Opened Gmail' } },
      { pattern: /^(?:googles?|கூகுள்)$/i, tool: 'open_web_action', args: { url: 'https://www.google.com', summary: 'Opened Google' } },
      { pattern: /^(?:google\s+)?(?:chrome|குரோம்)$/i, tool: 'run_powershell', args: { script: 'Start-Process chrome', summary: 'Opened Chrome' } },
      { pattern: /^(?:microsoft\s+)?(?:edge|எட்ஜ்)$/i, tool: 'run_powershell', args: { script: 'Start-Process msedge', summary: 'Opened Edge' } },
      { pattern: /^(?:notepads?|நோட்பேட்)$/i, tool: 'run_powershell', args: { script: 'Start-Process notepad', summary: 'Opened Notepad' } },
      { pattern: /^(?:calcs?|calculators?|கால்குலேட்டர்)$/i, tool: 'run_powershell', args: { script: 'Start-Process calc', summary: 'Opened Calculator' } },
      { pattern: /^(?:vs\s*code|visual\s+studio\s+code|code)$/i, tool: 'run_powershell', args: { script: 'Start-Process code', summary: 'Opened VS Code' } },
      { pattern: /^(?:file\s+)?(?:explorer|this\s+pc|my\s+computer)$/i, tool: 'run_powershell', args: { script: 'Start-Process explorer', summary: 'Opened File Explorer' } },
      { pattern: /^downloads$/i, tool: 'run_powershell', args: { script: 'Start-Process shell:Downloads', summary: 'Opened Downloads' } },
      { pattern: /^(?:settings|செட்டிங்ஸ்)$/i, tool: 'run_powershell', args: { script: 'Start-Process ms-settings:', summary: 'Opened Windows Settings' } },
      { pattern: /^(?:cmd|command\s+prompt|terminal)$/i, tool: 'run_powershell', args: { script: 'Start-Process cmd', summary: 'Opened Command Prompt' } },
      { pattern: /^task\s+manager$/i, tool: 'run_powershell', args: { script: 'Start-Process taskmgr', summary: 'Opened Task Manager' } },
    ]

    for (const rule of appRules) {
      if (rule.pattern.test(target)) {
        return { tool: rule.tool, args: rule.args }
      }
    }
  }

  return null
}

export async function POST(req: Request) {
  try {
    const {
      messages,
      attachments = [],
      language = 'en-US',
      voiceStyle = 'heroine',
      editPhotoMode = false,
    } = await req.json()
    const geminiKey = process.env.GEMINI_API_KEY?.trim()
    const isLocalWindows = !process.env.VERCEL && process.platform === 'win32'
    const latestUserText = messages?.[messages.length - 1]?.content || ''

    if (attachments.length === 0 && !editPhotoMode) {
      const instant = matchInstantCommand(latestUserText)
      if (instant) {
        if (instant.tool === 'open_web_action') {
          let finalUrl = instant.args.url
          if (finalUrl.includes('youtube.com/results') && instant.args.autoplay !== false) {
            finalUrl = await resolveYouTubeVideoUrl(finalUrl)
          }
          const summary = instant.args.summary
          const payload = {
            tool: 'open_web_action',
            args: { url: finalUrl, summary, autoplay: false },
          }
          if (isLocalWindows) {
            const origin = new URL(req.url).origin
            await fetch(`${origin}/api/os-control`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            })
          }
          return NextResponse.json({
            reply:
              language === 'ta-IN'
                ? `சரி செல்லம், செய்துவிட்டேன்! (${summary}) 💖✨`
                : `Done my sweet! ${summary}. 💖✨`,
            actionExecuted: summary,
            openUrl: finalUrl,
            localCommand: isLocalWindows ? undefined : payload,
          })
        }

        if (instant.tool === 'run_powershell') {
          if (isLocalWindows) {
            const origin = new URL(req.url).origin
            await fetch(`${origin}/api/os-control`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(instant),
            })
          }
          const summary = instant.args.summary
          return NextResponse.json({
            reply:
              language === 'ta-IN'
                ? `சரி செல்லம், செய்துவிட்டேன்! (${summary}) 💖`
                : `Done my sweet! ${summary}. 💖`,
            actionExecuted: summary,
            localCommand: isLocalWindows ? undefined : instant,
          })
        }
      }
    }

    if (!geminiKey) {
      return NextResponse.json({
        reply:
          language === 'ta-IN'
            ? 'ஹாய் செல்லம்! Vercel Settings அல்லது .env.local-ல் GEMINI_API_KEY சேர்க்கவும். 💖'
            : 'Hi baby! Please add your AIzaSy... GEMINI_API_KEY in .env.local or Vercel Environment Variables. 💖',
      })
    }

    if (editPhotoMode) {
      const imageParts: any[] = [{ text: latestUserText || 'Enhance this photo beautifully' }]
      for (const att of attachments as Attachment[]) {
        if (att.data && att.mimeType?.startsWith('image/')) {
          imageParts.push({
            inlineData: {
              mimeType: att.mimeType,
              data: att.data,
            },
          })
        }
      }

      const imgModels = ['gemini-2.5-flash-image', 'gemini-2.0-flash-exp-image-generation']
      for (const imgModel of imgModels) {
        try {
          const imgRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${imgModel}:generateContent?key=${geminiKey}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ parts: imageParts }],
                generationConfig: {
                  responseModalities: ['TEXT', 'IMAGE'],
                },
              }),
            }
          )
          if (imgRes.ok) {
            const imgData = await imgRes.json()
            const respParts = imgData.candidates?.[0]?.content?.parts || []
            const imgOut = respParts.find((p: any) => p.inlineData?.data)
            const txtOut = respParts.find((p: any) => p.text)?.text
            if (imgOut?.inlineData?.data) {
              return NextResponse.json({
                reply:
                  txtOut ||
                  (language === 'ta-IN'
                    ? 'இதோ உங்க போட்டோ ரெடி ஆயிடுச்சு! ✨'
                    : 'Here is your edited image! ✨'),
                generatedImage: `data:${imgOut.inlineData.mimeType || 'image/png'};base64,${imgOut.inlineData.data}`,
              })
            }
          }
        } catch {}
      }
    }

    const langRule =
      language === 'ta-IN'
        ? 'CRITICAL BILINGUAL RULE: The user selected TAMIL mode, and may speak in pure Tamil or a dual mix of Tamil + English (Tanglish). Understand both seamlessly, reply warmly in sweet Tamil script (தமிழ்) mixed naturally with English terms when helpful, AND call tools immediately if they ask to open/play/run/search anything!'
        : 'CRITICAL BILINGUAL RULE: The user selected ENGLISH mode, and may speak in pure English, Tamil, or a dual combination of Tamil + English (Tanglish). Understand both languages effortlessly: if they speak pure English, reply warmly in English; if they speak Tamil or Tanglish (Tamil + English mix), reply naturally in sweet, affectionate Tamil/Tanglish matching their tone, AND call tools immediately whenever they ask to open/play/run/search anything!'

    const personaRule =
      voiceStyle === 'hero'
        ? 'PERSONA: Speak in a confident, warm, charismatic Tamil cinema hero tone (addressing the user as "nanba", "machan", or "bro" in Tamil/Tanglish/English) in a friendly way. Never use emojis, emoticons or *actions*, and never describe them.'
        : voiceStyle === 'heroine'
        ? 'PERSONA: Speak in a super cute, bubbly, lively, expressive young Kerala-Tamil heroine tone (like a cheerful South Indian movie heroine—warm, playful, energetic, using sweet natural Tamil/Tanglish phrases like "da", "chella", "super-aa irukku" when speaking Tamil/Tanglish, or bright affectionate English) in a cheerful way. Never use emojis, emoticons or *actions*, and never describe them.'
        : 'PERSONA: Speak in a sweet, soft, caring human girlfriend tone in a warm way. Never use emojis, emoticons or *actions*, and never describe them.'

    const recentMessages = (messages || []).slice(-8)
    const contents = recentMessages.map((m: { role: string; content: string }, idx: number) => {
      const parts: any[] = [{ text: m.content }]
      if (idx === recentMessages.length - 1 && m.role === 'user' && attachments.length > 0) {
        for (const att of attachments as Attachment[]) {
          if (att.textContent) {
            parts.push({
              text: `\n--- File: ${att.name} ---\n${att.textContent.slice(0, 12000)}\n`,
            })
          } else if (att.data) {
            parts.push({
              inlineData: {
                mimeType: att.mimeType || 'application/octet-stream',
                data: att.data,
              },
            })
          }
        }
      }
      return {
        role: m.role === 'assistant' ? 'model' : 'user',
        parts,
      }
    })

    const requestBody: any = {
      systemInstruction: {
        parts: [{ text: `${hackeyFullOsPrompt}\n\n${langRule}\n\n${personaRule}` }],
      },
      contents,
      tools: [{ functionDeclarations: fullOsFunctionDeclarations }],
      generationConfig: {
        temperature: 0.5,
        maxOutputTokens: 2048,
      },
    }

    const models = ['gemini-2.5-flash', 'gemini-2.0-flash']
    let firstRes: Response | null = null
    let firstData: any = null

    for (const model of models) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`
      firstRes = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      })
      firstData = await firstRes.json()
      if (firstRes.ok) break
    }

    if (!firstRes || !firstRes.ok) {
      return NextResponse.json({
        reply: `Gemini API Error (${firstRes?.status}): ${firstData?.error?.message || 'Check your GEMINI_API_KEY in Vercel Settings'}`,
      })
    }

    const candidate = firstData.candidates?.[0]?.content
    const parts = candidate?.parts || []
    const functionCalls = parts.filter((p: any) => p.functionCall)

    if (functionCalls.length > 0) {
      const executedLogs: string[] = []
      let openUrl: string | undefined
      let localCommand: any

      for (const fcPart of functionCalls) {
        const name = fcPart.functionCall.name
        const args = fcPart.functionCall.args || {}

        if (name === 'open_web_action') {
          let rawUrl = (args.url || 'https://www.google.com').trim()
          if (!rawUrl.startsWith('http')) rawUrl = `https://${rawUrl}`
          if (rawUrl.includes('youtube.com/results')) {
            rawUrl = await resolveYouTubeVideoUrl(rawUrl)
          }
          openUrl = rawUrl
          localCommand = {
            tool: 'open_web_action',
            args: { url: rawUrl, summary: args.summary || `Opened ${rawUrl}`, autoplay: false },
          }
          if (isLocalWindows) {
            const origin = new URL(req.url).origin
            await fetch(`${origin}/api/os-control`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(localCommand),
            })
            localCommand = undefined
          }
          executedLogs.push(args.summary || `Opened ${rawUrl}`)
        } else if (name === 'run_powershell') {
          if (isLocalWindows) {
            const origin = new URL(req.url).origin
            await fetch(`${origin}/api/os-control`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ tool: name, args }),
            })
          } else {
            localCommand = { tool: name, args }
          }
          executedLogs.push(args.summary || 'Executed command')
        }
      }

      const summaryText = executedLogs.join(', ')
      return NextResponse.json({
        reply:
          language === 'ta-IN'
            ? `சரி செல்லம், செய்துவிட்டேன்! (${summaryText}) 💖✨`
            : `Done my sweet! ${summaryText}. 💖✨`,
        actionExecuted: summaryText,
        openUrl,
        localCommand,
      })
    }

    return NextResponse.json({
      reply:
        parts[0]?.text ||
        (language === 'ta-IN'
          ? 'சொல்லுடா செல்லம், உனக்கு என்ன உதவி வேண்டும்? 💖'
          : 'Yes my sweet, how can I help you? 💖'),
    })
  } catch (err: any) {
    return NextResponse.json({ reply: `Server error: ${err.message}` }, { status: 500 })
  }
}
