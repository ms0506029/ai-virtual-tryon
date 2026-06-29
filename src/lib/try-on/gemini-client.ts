/**
 * Gemini 影像生成客戶端 — 虛擬試穿。
 *
 * 模型 gemini-3.1-flash-image(Nano Banana 2,付費)。已於 POC 2026-06-17 實測:
 * selfie + 商品圖 + prompt → 多圖輸入 → 回傳合成試穿圖 buffer(~14-19s / $0.0672)。
 */
import { GoogleGenAI } from '@google/genai'
import sharp from 'sharp'

const MODEL = 'gemini-3.1-flash-image'
const MAX_EDGE = 1024

/** 安全擋(如泳裝)— 不可重試,標記 blocked */
export class TryOnSafetyError extends Error {
  constructor(message = '內容被安全政策擋下') {
    super(message)
    this.name = 'TryOnSafetyError'
  }
}

/** 沒有回傳影像 — 不可重試 */
export class TryOnNoImageError extends Error {
  constructor(message = '模型未回傳影像') {
    super(message)
    this.name = 'TryOnNoImageError'
  }
}

/** 暫時性錯誤(429/5xx/網路)— 交給佇列重試 */
export class TryOnTransientError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TryOnTransientError'
  }
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) throw new Error('GEMINI_API_KEY 未設定')
  return new GoogleGenAI({ apiKey })
}

/** 將任意圖 buffer 正規化成 1024px jpeg base64,降低 token/成本 */
async function toInlinePart(buf: Buffer): Promise<{ inlineData: { mimeType: string; data: string } }> {
  const out = await sharp(buf)
    .rotate()
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 90 })
    .toBuffer()
  return { inlineData: { mimeType: 'image/jpeg', data: out.toString('base64') } }
}

export type GenerateTryOnArgs = {
  selfieBuffer: Buffer
  /** 商品圖 buffers,順序須對齊 prompt 內 IMAGE 2..N+1 */
  productImageBuffers: Buffer[]
  prompt: string
}

export type GenerateTryOnResult = {
  imageBuffer: Buffer
  latencyMs: number
  inputTokens?: number
  outputTokens?: number
}

/**
 * 生成一張試穿圖。
 * @throws TryOnSafetyError / TryOnNoImageError(終端)、TryOnTransientError(可重試)
 */
export async function generateTryOnImage(args: GenerateTryOnArgs): Promise<GenerateTryOnResult> {
  const ai = getClient()

  const parts = [
    await toInlinePart(args.selfieBuffer),
    ...(await Promise.all(args.productImageBuffers.map((b) => toInlinePart(b)))),
    { text: args.prompt },
  ]

  const t0 = Date.now()
  let response: any
  try {
    response = await ai.models.generateContent({ model: MODEL, contents: parts })
  } catch (err: any) {
    const status = err?.status
    const message = err?.message || String(err)
    // 429/5xx/網路 → 可重試;其餘(400 等)視為終端但用 transient 包裝交佇列判斷 attempts
    if (status === 429 || (typeof status === 'number' && status >= 500) || /fetch failed|ETIMEDOUT|ECONNRESET/i.test(message)) {
      throw new TryOnTransientError(`Gemini 暫時性錯誤(${status ?? 'network'}): ${message}`)
    }
    throw new TryOnTransientError(`Gemini 呼叫失敗(${status ?? '?'}): ${message}`)
  }
  const latencyMs = Date.now() - t0

  const cand = response?.candidates?.[0]
  const finishReason: string | undefined = cand?.finishReason
  const blockReason: string | undefined = response?.promptFeedback?.blockReason

  // 安全擋判斷
  if (
    /SAFETY|PROHIBITED|BLOCK/i.test(finishReason || '') ||
    /SAFETY|PROHIBITED|BLOCK/i.test(blockReason || '')
  ) {
    throw new TryOnSafetyError(`內容被擋(${finishReason || blockReason})`)
  }

  const respParts: any[] = cand?.content?.parts || []
  const imagePart = respParts.find((p) => p?.inlineData?.data)
  if (!imagePart) {
    const text = respParts.find((p) => p?.text)?.text
    throw new TryOnNoImageError(text ? `未回傳影像,模型訊息:${text}` : '未回傳影像')
  }

  const usage = response?.usageMetadata
  return {
    imageBuffer: Buffer.from(imagePart.inlineData.data, 'base64'),
    latencyMs,
    inputTokens: usage?.promptTokenCount,
    outputTokens: usage?.candidatesTokenCount ?? usage?.totalTokenCount,
  }
}
