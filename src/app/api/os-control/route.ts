import { NextResponse } from 'next/server'
import { exec } from 'child_process'
import { promisify } from 'util'

const execAsync = promisify(exec)

const corsHeaders = {
  'Access-Control-Allow-Origin': 'https://hackey07.vercel.app',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Private-Network': 'true',
}

function runPS(psCommand: string) {
  const encoded = Buffer.from(psCommand, 'utf16le').toString('base64')
  return execAsync(`powershell -NoProfile -NonInteractive -EncodedCommand ${encoded}`, {
    timeout: 15000,
  })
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

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders })
}

export async function POST(req: Request) {
  if (process.env.VERCEL || process.platform !== 'win32') {
    return NextResponse.json(
      {
        success: false,
        executed: 'Cloud Mode (Local laptop control requires running on Windows)',
      },
      { headers: corsHeaders }
    )
  }

  // Only this app may control the laptop; otherwise any website you visit could run PowerShell
  const origin = req.headers.get('origin') || ''
  if (!['https://hackey07.vercel.app', 'http://localhost:3000'].includes(origin)) {
    return NextResponse.json({ success: false }, { status: 403 })
  }

  try {
    const { tool, args } = await req.json()

    if (tool === 'run_powershell') {
      const script = args?.script || ''
      const { stdout, stderr } = await runPS(script)
      return NextResponse.json(
        {
          success: true,
          executed: args?.summary || 'Executed Windows command',
          output: (stdout || stderr || '').trim().slice(0, 400),
        },
        { headers: corsHeaders }
      )
    }

    if (tool === 'open_web_action') {
      const rawUrl = (args?.url || 'https://www.google.com').trim()
      let safeUrl = rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`

      if (safeUrl.includes('youtube.com/results') && args?.autoplay !== false) {
        safeUrl = await resolveYouTubeVideoUrl(safeUrl)
      }

      await runPS(`Start-Process "${safeUrl}"`)
      return NextResponse.json(
        {
          success: true,
          executed: args?.summary || `Opened ${safeUrl}`,
        },
        { headers: corsHeaders }
      )
    }

    return NextResponse.json(
      { success: false, message: 'Unknown tool' },
      { headers: corsHeaders }
    )
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message },
      { status: 500, headers: corsHeaders }
    )
  }
}
