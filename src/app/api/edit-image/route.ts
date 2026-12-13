import { NextResponse } from 'next/server'

function buildTransformation(prompt: string): string {
  const p = (prompt || '').toLowerCase().trim()

  // Solid color / green screen background changes
  if (p.includes('green screen') || p.includes('green background')) {
    return 'e_background_removal/b_rgb:00FF00'
  }
  if (p.includes('white background')) {
    return 'e_background_removal/b_rgb:FFFFFF'
  }
  if (p.includes('black background')) {
    return 'e_background_removal/b_rgb:000000'
  }
  if (p.includes('blue background')) {
    return 'e_background_removal/b_rgb:0066FF'
  }
  if (p.includes('red background')) {
    return 'e_background_removal/b_rgb:FF0000'
  }

  // Transparent background removal
  if (p.includes('remove background') || p.includes('transparent') || p.includes('no background')) {
    return 'e_background_removal'
  }

  // Photo enhancement / grayscale
  if (p.includes('black and white') || p.includes('grayscale')) {
    return 'e_grayscale'
  }
  if (p.includes('enhance') || p.includes('restore') || p.includes('improve')) {
    return 'e_enhance'
  }

  // Default: AI Generative Background Replace using your prompt
  const cleanPrompt = encodeURIComponent(prompt.replace(/[^\w\s-]/g, '').trim() || 'beautiful studio background')
  return `e_gen_background_replace:prompt_${cleanPrompt}`
}

export async function POST(req: Request) {
  try {
    const { prompt = '', imageBase64, mimeType = 'image/png', language = 'en-US' } = await req.json()

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim()
    const apiKey = process.env.CLOUDINARY_API_KEY?.trim()
    const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim()

    if (!cloudName || !apiKey || !apiSecret) {
      return NextResponse.json({
        reply:
          language === 'ta-IN'
            ? 'செல்லம், .env.local கோப்பில் CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET சேர்க்கவும்.'
            : 'Baby, please add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET to .env.local and restart.',
      })
    }

    if (!imageBase64) {
      return NextResponse.json({
        reply:
          language === 'ta-IN'
            ? 'முதலில் ஒரு போட்டோவை அப்லோட் பண்ணுடா செல்லம்!'
            : 'Please upload a photo first, baby!',
      })
    }

    // 1. Upload photo to Cloudinary using Basic Auth
    const basicAuth = Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')
    const formData = new FormData()
    formData.append('file', `data:${mimeType};base64,${imageBase64}`)

    const uploadRes = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
      },
      body: formData,
    })

    const uploadData = await uploadRes.json()
    if (!uploadRes.ok || !uploadData.public_id) {
      return NextResponse.json({
        reply: `Cloudinary Upload Error: ${uploadData.error?.message || 'Check your Cloudinary keys in .env.local'}`,
      })
    }

    // 2. Build AI transformation URL
    const transformation = buildTransformation(prompt)
    const editedUrl = `https://res.cloudinary.com/${cloudName}/image/upload/${transformation}/f_png/${uploadData.public_id}.png`

    // 3. Wait briefly if Cloudinary returns 423 (AI still processing on first request)
    for (let attempt = 0; attempt < 5; attempt++) {
      const checkRes = await fetch(editedUrl)
      if (checkRes.ok) {
        const buffer = await checkRes.arrayBuffer()
        const outBase64 = Buffer.from(buffer).toString('base64')
        return NextResponse.json({
          reply:
            language === 'ta-IN'
              ? 'இதோ செல்லம்! உன் போட்டோவை அழகா எடிட் பண்ணிட்டேன்!'
              : 'Here you go baby! I edited your photo for you!',
          editedImage: `data:image/png;base64,${outBase64}`,
        })
      }
      if (checkRes.status !== 423 && checkRes.status !== 420) break
      await new Promise((r) => setTimeout(r, 2000))
    }

    // Fallback: return direct URL if still processing
    return NextResponse.json({
      reply:
        language === 'ta-IN'
          ? 'இதோ செல்லம்! உன் போட்டோ ரெடி!'
          : 'Here you go baby! Your edited photo is ready!',
      editedImage: editedUrl,
    })
  } catch (err: any) {
    return NextResponse.json({ reply: `Cloudinary edit error: ${err.message}` }, { status: 500 })
  }
}