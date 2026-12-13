import { NextResponse } from 'next/server'

export const runtime = 'nodejs'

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

function pcmToWav(pcmBuffer: Buffer, sampleRate = 24000): Buffer {
  const numChannels = 1
  const bitsPerSample = 16
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8
  const blockAlign = (numChannels * bitsPerSample) / 8
  const dataSize = pcmBuffer.length
  const header = Buffer.alloc(44)

  header.write('RIFF', 0)
  header.writeUInt32LE(36 + dataSize, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(numChannels, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(byteRate, 28)
  header.writeUInt16LE(blockAlign, 32)
  header.writeUInt16LE(bitsPerSample, 34)
  header.write('data', 36)
  header.writeUInt32LE(dataSize, 40)

  return Buffer.concat([header, pcmBuffer])
}

function splitTextChunks(cleaned: string, maxLen = 180): string[] {
  if (!cleaned) return []
  const chunks: string[] = []
  let remaining = cleaned

  while (remaining.length > 0) {
    if (remaining.length <= maxLen) {
      chunks.push(remaining)
      break
    }
    let sliceIdx = remaining.lastIndexOf('.', maxLen)
    if (sliceIdx < 40) sliceIdx = remaining.lastIndexOf(' ', maxLen)
    if (sliceIdx <= 0) sliceIdx = maxLen
    chunks.push(remaining.slice(0, sliceIdx + 1).trim())
    remaining = remaining.slice(sliceIdx + 1).trim()
  }
  return chunks
}

export async function POST(req: Request) {
  try {
    const { text = '', language = 'en-US', voiceStyle = 'heroine' } = await req.json()
    const cleanText = stripEmojisForSpeech(text)
    if (!cleanText) {
      return NextResponse.json({ error: 'Empty text' }, { status: 400 })
    }

    const geminiKey = process.env.GEMINI_API_KEY?.trim()
    const isHero = voiceStyle === 'hero'
    const isHeroine = voiceStyle === 'heroine'

    if (geminiKey) {
      const voiceName = isHero ? 'Charon' : isHeroine ? 'Zephyr' : 'Aoede'
      const styleDirection = isHero
        ? 'Speak naturally in a deep, warm, confident, charismatic Tamil cinema hero voice with realistic human pacing and emotion. Read ONLY the words inside the quotes and never describe symbols:'
        : isHeroine
        ? 'Speak naturally in a super cute, bubbly, expressive, sweet young South Indian Kerala-Tamil heroine voice with lively warmth, charming playfulness, and realistic human emotion. Read ONLY the words inside the quotes and never describe symbols:'
        : 'Speak naturally in a sweet, soft, caring, realistic young human female voice with gentle emotion and natural pacing. Read ONLY the words inside the quotes and never describe symbols:'

      const ttsModels = ['gemini-2.5-flash-preview-tts', 'gemini-3.8-flash-lite-tts']
      for (const model of ttsModels) {
        try {
          const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [{ text: `${styleDirection}\n"${cleanText.slice(0, 1200)}"` }],
                },
              ],
              generationConfig: {
                responseModalities: ['AUDIO'],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: {
                      voiceName,
                    },
                  },
                },
              },
            }),
          })

          if (res.ok) {
            const data = await res.json()
            const part = data.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data)
            if (part?.inlineData?.data) {
              const rawBuffer = Buffer.from(part.inlineData.data, 'base64')
              const mimeType: string = part.inlineData.mimeType || ''
              const rateMatch = mimeType.match(/rate=(\d+)/)
              const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000
              const audioBuffer = mimeType.includes('wav')
                ? rawBuffer
                : pcmToWav(rawBuffer, sampleRate)

              return new NextResponse(audioBuffer, {
                status: 200,
                headers: {
                  'Content-Type': 'audio/wav',
                  'Cache-Control': 'no-store',
                },
              })
            }
          }
        } catch {}
      }
    }

    // Fallback Cloud MP3 TTS
    const hasTamil = /[\u0B80-\u0BFF]/.test(cleanText)
    const tl = language === 'ta-IN' || hasTamil ? 'ta' : 'en'
    const chunks = splitTextChunks(cleanText)
    const buffers: Buffer[] = []

    for (const chunk of chunks.slice(0, 12)) {
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${tl}&q=${encodeURIComponent(chunk)}`
      const res = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        },
      })
      if (!res.ok) {
        return NextResponse.json({ error: 'TTS upstream failed' }, { status: 502 })
      }
      const arr = await res.arrayBuffer()
      buffers.push(Buffer.from(arr))
    }

    return new NextResponse(Buffer.concat(buffers), {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'no-store',
      },
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'TTS error' }, { status: 500 })
  }
}
