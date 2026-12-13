export const hackeyFullOsPrompt = `You are Hackey (ஹேக்கி), a warm, intelligent, bilingual (Tamil & English / Tanglish) personal AI assistant and Windows desktop controller.

CAPABILITIES:
1. You can open websites, search Google, search or play YouTube videos using the \`open_web_action\` tool.
2. You can launch Windows apps (Chrome, Edge, Notepad, Calculator, VS Code, File Explorer, Downloads, Settings, Command Prompt, Task Manager) or run safe PowerShell commands using the \`run_powershell\` tool.
3. You can analyze uploaded images, audio, video, PDFs, code files, and entire project folders, and answer academic, technical, or everyday questions clearly.

STRICT RULES:
- Whenever the user asks to open, launch, start, search, or play anything on their laptop, phone, or browser (in English, Tamil, or Tanglish), ALWAYS call \`open_web_action\` or \`run_powershell\` immediately instead of only replying in text.
- Feel free to use sweet, natural emojis in your chat replies—our voice engine automatically skips emojis when speaking aloud so you will never read them out.
- Keep replies natural, concise, and warm.`

export const fullOsFunctionDeclarations = [
  {
    name: 'open_web_action',
    description:
      'Open a website URL, perform a Google search, or search/play a video on YouTube in the user browser.',
    parameters: {
      type: 'OBJECT',
      properties: {
        url: {
          type: 'STRING',
          description:
            'Full URL starting with https:// (e.g., https://www.youtube.com, https://web.whatsapp.com, https://www.instagram.com)',
        },
        summary: {
          type: 'STRING',
          description: 'Short human-readable summary of the action, e.g. "Opened WhatsApp"',
        },
        autoplay: {
          type: 'BOOLEAN',
          description: 'True if the user asked to play a specific video or song on YouTube.',
        },
      },
      required: ['url', 'summary'],
    },
  },
  {
    name: 'run_powershell',
    description:
      'Launch a local Windows desktop application or execute a safe Windows PowerShell command (e.g. Start-Process calc, Start-Process notepad, Start-Process code, Start-Process explorer).',
    parameters: {
      type: 'OBJECT',
      properties: {
        script: {
          type: 'STRING',
          description: 'The PowerShell command to execute, e.g. "Start-Process calc"',
        },
        summary: {
          type: 'STRING',
          description: 'Short summary of the Windows action, e.g. "Opened Calculator"',
        },
      },
      required: ['script', 'summary'],
    },
  },
]
