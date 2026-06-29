/**
 * 試穿任務佇列 — enqueue + 立即嘗試 + cron 批次處理(仿 logistics/notification-queue)
 *
 * 每次生成成本 $0.0672,故 MAX_ATTEMPTS 低(3)。終端失敗(dead-letter/blocked)退還額度。
 * 呼叫 Gemini 前用 Redis in-flight 並發守衛,確保不超過 Tier1 10 IPM。
 */
import type { Payload } from 'payload'

import { assembleTryOnPrompt } from './prompt-assembler'
import {
  generateTryOnImage,
  TryOnSafetyError,
  TryOnNoImageError,
  TryOnTransientError,
} from './gemini-client'
import { acquireInflightSlot, releaseInflightSlot, refundTryOnUse } from './rate-limit'
import type { TryOnItem, TryOnMode } from './types'

const COLLECTION = 'try-on-jobs'
const MAX_ATTEMPTS = 3
const RETRY_INTERVAL_MS = 2 * 60 * 1000

type EnqueueArgs = {
  userId: string
  mode: TryOnMode
  selfieMediaId: string
  items: TryOnItem[]
  cacheKey: string
  promptVersion: string
  lookSourcePostId?: string | null
}

/** 寫入一筆試穿任務(冪等:同 user + cacheKey 已有 queued/processing 則重用) */
export async function enqueueTryOnJob(payload: Payload, args: EnqueueArgs): Promise<string | null> {
  try {
    const existing = await payload.find({
      collection: COLLECTION as never,
      where: {
        and: [
          { user: { equals: args.userId } },
          { cacheKey: { equals: args.cacheKey } },
          { status: { in: ['queued', 'processing'] } },
        ],
      } as never,
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    if (existing.docs.length > 0) return String((existing.docs[0] as any).id)

    const created = await payload.create({
      collection: COLLECTION as never,
      data: {
        user: args.userId,
        status: 'queued',
        mode: args.mode,
        inputSelfie: args.selfieMediaId,
        cacheKey: args.cacheKey,
        promptVersion: args.promptVersion,
        lookSourcePost: args.lookSourcePostId || undefined,
        attempts: 0,
        items: args.items.map((i) => ({
          product: i.productId,
          variantId: i.variantId || undefined,
          colorJp: i.colorJp || undefined,
          region: i.region,
          garmentLabel: i.garmentLabel,
          sourceImage: i.sourceImageId,
          sourceImageUrl: i.sourceImageUrl,
          sourceImageStrategy: i.sourceImageStrategy,
        })),
      } as never,
      overrideAccess: true,
    })
    return String((created as any).id)
  } catch (err) {
    console.error('[try-on:queue] enqueue failed', err)
    return null
  }
}

async function fetchBuffer(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  if (!res.ok) throw new TryOnTransientError(`圖片下載失敗 HTTP ${res.status}: ${url}`)
  return Buffer.from(await res.arrayBuffer())
}

type ProcessResult = 'success' | 'failed' | 'dead_letter' | 'blocked' | 'deferred'

/** 處理單一任務(立即嘗試與 cron 共用) */
async function runJob(payload: Payload, job: any): Promise<ProcessResult> {
  const jobId = String(job.id)
  const userId = typeof job.user === 'string' ? job.user : job.user?.id
  const items = Array.isArray(job.items) ? job.items : []

  // 並發守衛:額滿則保持 queued,交給下一輪 cron
  const slot = await acquireInflightSlot(2)
  if (!slot) return 'deferred'

  try {
    await payload.update({
      collection: COLLECTION as never,
      id: jobId,
      data: { status: 'processing', lastAttemptAt: new Date().toISOString() } as never,
      overrideAccess: true,
    })

    // selfie url(depth 1 解析 inputSelfie)
    const selfieUrl =
      typeof job.inputSelfie === 'object' ? job.inputSelfie?.url : null
    const resolvedSelfieUrl =
      selfieUrl ||
      (await payload
        .findByID({ collection: 'media', id: job.inputSelfie, depth: 0, overrideAccess: true })
        .then((m: any) => m?.url)
        .catch(() => null))
    if (!resolvedSelfieUrl) throw new TryOnTransientError('找不到 selfie 圖')

    const selfieBuffer = await fetchBuffer(resolvedSelfieUrl)
    const productBuffers = await Promise.all(
      items.map((i: any) => fetchBuffer(i.sourceImageUrl)),
    )

    const { promptText } = assembleTryOnPrompt(
      items.map((i: any) => ({
        region: i.region,
        garmentLabel: i.garmentLabel,
        colorJp: i.colorJp,
        sourceImageStrategy: i.sourceImageStrategy,
      })),
      job.promptVersion,
    )

    const result = await generateTryOnImage({
      selfieBuffer,
      productImageBuffers: productBuffers,
      prompt: promptText,
    })

    // 上傳結果到 Media(R2)
    const media = await payload.create({
      collection: 'media',
      data: { alt: `試穿結果 ${jobId}` } as any,
      file: {
        data: result.imageBuffer,
        mimetype: 'image/png',
        name: `tryon-${jobId}-${Date.now()}.png`,
        size: result.imageBuffer.length,
      },
      overrideAccess: true,
    })

    await payload.update({
      collection: COLLECTION as never,
      id: jobId,
      data: {
        status: 'succeeded',
        resultImage: media.id,
        completedAt: new Date().toISOString(),
        geminiLatencyMs: result.latencyMs,
      } as never,
      overrideAccess: true,
    })
    // 首次 AI 試衣徽章(純成就,無 mile;冪等)
    if (userId) {
      try {
        const { unlockBadge } = await import('@/lib/mile')
        await unlockBadge(String(userId), 'first-try-on')
      } catch {
        /* badge 解鎖失敗不影響試衣 */
      }
    }
    return 'success'
  } catch (err) {
    if (err instanceof TryOnSafetyError || err instanceof TryOnNoImageError) {
      const reason = err instanceof TryOnSafetyError ? 'SAFETY' : 'NO_IMAGE'
      await markTerminal(payload, jobId, 'blocked', reason, err.message)
      if (userId) await refundTryOnUse(userId, jobId)
      return 'blocked'
    }
    // 暫時性 → 重試 / dead-letter
    const msg = err instanceof Error ? err.message : 'unknown'
    const res = await markFailed(payload, jobId, job.attempts || 0, msg)
    if (res === 'dead_letter' && userId) await refundTryOnUse(userId, jobId)
    return res
  } finally {
    await releaseInflightSlot()
  }
}

async function markTerminal(
  payload: Payload,
  jobId: string,
  status: 'blocked',
  blockReason: string,
  error: string,
): Promise<void> {
  try {
    await payload.update({
      collection: COLLECTION as never,
      id: jobId,
      data: {
        status,
        blockReason,
        lastError: error.slice(0, 500),
        quotaRefunded: true,
        completedAt: new Date().toISOString(),
      } as never,
      overrideAccess: true,
    })
  } catch (err) {
    console.error('[try-on:queue] markTerminal failed', err)
  }
}

async function markFailed(
  payload: Payload,
  jobId: string,
  currentAttempts: number,
  error: string,
): Promise<'failed' | 'dead_letter'> {
  const newAttempts = currentAttempts + 1
  const isDead = newAttempts >= MAX_ATTEMPTS
  try {
    await payload.update({
      collection: COLLECTION as never,
      id: jobId,
      data: {
        status: isDead ? 'failed' : 'queued',
        attempts: newAttempts,
        lastAttemptAt: new Date().toISOString(),
        lastError: error.slice(0, 500),
        ...(isDead ? { deadLetterAt: new Date().toISOString(), quotaRefunded: true } : {}),
      } as never,
      overrideAccess: true,
    })
  } catch (err) {
    console.error('[try-on:queue] markFailed failed', err)
  }
  return isDead ? 'dead_letter' : 'failed'
}

/** 立即嘗試處理(generate endpoint fire-and-forget 呼叫) */
export async function tryProcessImmediately(payload: Payload, jobId: string): Promise<void> {
  try {
    const job = await payload
      .findByID({ collection: COLLECTION as never, id: jobId, depth: 1, overrideAccess: true })
      .catch(() => null)
    if (!job || (job as any).status === 'succeeded') return
    await runJob(payload, job)
  } catch (err) {
    console.warn('[try-on:queue] immediate process failed', jobId, err)
  }
}

/** cron 批次處理:撈 queued(含重試)任務,限量(1 vCPU + IPM 上限) */
export async function processTryOnQueue(
  payload: Payload,
  limit = 3,
): Promise<{ scanned: number; succeeded: number; failed: number; blocked: number; deferred: number }> {
  const cutoff = new Date(Date.now() - RETRY_INTERVAL_MS).toISOString()
  const { docs } = await payload.find({
    collection: COLLECTION as never,
    where: {
      and: [
        { status: { equals: 'queued' } },
        { attempts: { less_than: MAX_ATTEMPTS } },
        { or: [{ lastAttemptAt: { exists: false } }, { lastAttemptAt: { less_than: cutoff } }] },
      ],
    } as never,
    limit,
    depth: 1,
    sort: 'createdAt',
    overrideAccess: true,
  })

  let succeeded = 0,
    failed = 0,
    blocked = 0,
    deferred = 0
  for (const job of docs as any[]) {
    const r = await runJob(payload, job)
    if (r === 'success') succeeded++
    else if (r === 'blocked') blocked++
    else if (r === 'deferred') {
      deferred++
      break // 並發已滿,停止本輪
    } else failed++
  }
  return { scanned: docs.length, succeeded, failed, blocked, deferred }
}
