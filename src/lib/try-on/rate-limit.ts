/**
 * 虛擬試穿 — 每用戶每日額度 + 全站並發守衛(Upstash Redis)
 *
 * - 每用戶:**台灣日曆日**內最多 N 次(預設 5,測試期),每日台灣時間 00:00 整批恢復。
 *   key 以台灣日期分桶(try-on:quota:user:{id}:{YYYYMMDD}),TTL 設到下個台灣午夜 →
 *   跨午夜自動失效 = 自動重置。沿用 ZSET(member=jobId)以支援終端失敗 refund。
 * - 預扣於 enqueue,終端失敗(dead-letter/blocked)時 refund(zrem)。
 * - 並發守衛:try-on:inflight 計數,確保遠低於 Gemini Tier1 10 IPM。
 */
import { redis } from '@/lib/redis'

// 台灣固定 UTC+8(無日光節約)
const TPE_OFFSET_MS = 8 * 60 * 60 * 1000

/** 台灣日期戳記 YYYYMMDD(用於每日額度分桶) */
export function taiwanDayStamp(now: number): string {
  const shifted = new Date(now + TPE_OFFSET_MS)
  const y = shifted.getUTCFullYear()
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const d = String(shifted.getUTCDate()).padStart(2, '0')
  return `${y}${m}${d}`
}

/** 下一個台灣午夜(00:00 UTC+8)的時間點 */
export function nextTaiwanMidnight(now: number): Date {
  const shifted = new Date(now + TPE_OFFSET_MS)
  const y = shifted.getUTCFullYear()
  const m = shifted.getUTCMonth()
  const d = shifted.getUTCDate()
  // 「下一天 00:00」在台灣時區,先以位移空間算出,再轉回真實 epoch
  const nextMidnightShifted = Date.UTC(y, m, d + 1, 0, 0, 0, 0)
  return new Date(nextMidnightShifted - TPE_OFFSET_MS)
}

/** 距離下一個台灣午夜的秒數(至少 1) */
export function secondsUntilNextTaiwanMidnight(now: number): number {
  return Math.max(1, Math.ceil((nextTaiwanMidnight(now).getTime() - now) / 1000))
}

const quotaKey = (userId: string, now: number) =>
  `try-on:quota:user:${userId}:${taiwanDayStamp(now)}`
const INFLIGHT_KEY = 'try-on:inflight'

export type QuotaResult = {
  allowed: boolean
  remaining: number
  retryAfterSeconds: number
  resetAt: Date
}

function fallback(max: number, now: number): QuotaResult {
  return {
    allowed: true,
    remaining: max,
    retryAfterSeconds: secondsUntilNextTaiwanMidnight(now),
    resetAt: nextTaiwanMidnight(now),
  }
}

/** 檢查使用者今日額度(不扣) */
export async function checkTryOnQuota(userId: string, max = 5): Promise<QuotaResult> {
  const now = Date.now()
  if (!redis) return fallback(max, now)
  const key = quotaKey(userId, now)
  try {
    const count = (await redis.zcard(key)) as number
    const allowed = count < max
    return {
      allowed,
      remaining: Math.max(0, max - count),
      retryAfterSeconds: allowed ? 0 : secondsUntilNextTaiwanMidnight(now),
      resetAt: nextTaiwanMidnight(now),
    }
  } catch (err) {
    console.error('[try-on:rate-limit] checkTryOnQuota failed', err)
    return fallback(max, now)
  }
}

/** 預扣一次額度(enqueue 時) */
export async function recordTryOnUse(userId: string, jobId: string): Promise<void> {
  if (!redis) return
  const now = Date.now()
  const key = quotaKey(userId, now)
  try {
    await redis.zadd(key, { score: now, member: jobId })
    // 跨台灣午夜後自動失效 = 自動重置(+1h 緩衝避免邊界)
    await redis.expire(key, secondsUntilNextTaiwanMidnight(now) + 3600)
  } catch (err) {
    console.error('[try-on:rate-limit] recordTryOnUse failed', err)
  }
}

/** 退還額度(終端失敗時) */
export async function refundTryOnUse(userId: string, jobId: string): Promise<void> {
  if (!redis) return
  // 跨午夜退款已無意義(隔天本就滿額),只處理當日 key
  try {
    await redis.zrem(quotaKey(userId, Date.now()), jobId)
  } catch (err) {
    console.error('[try-on:rate-limit] refundTryOnUse failed', err)
  }
}

/**
 * 取得一個並發槽(呼叫 Gemini 前)。回 true 表示可進行;false 表示已達上限,交給 cron 稍後處理。
 */
export async function acquireInflightSlot(max = 2, ttlSeconds = 120): Promise<boolean> {
  if (!redis) return true
  try {
    const count = (await redis.incr(INFLIGHT_KEY)) as number
    // 第一次建立時設保險 TTL,避免崩潰殘留卡死
    if (count === 1) await redis.expire(INFLIGHT_KEY, ttlSeconds)
    if (count > max) {
      await redis.decr(INFLIGHT_KEY)
      return false
    }
    return true
  } catch (err) {
    console.error('[try-on:rate-limit] acquireInflightSlot failed', err)
    return true // 降級放行
  }
}

export async function releaseInflightSlot(): Promise<void> {
  if (!redis) return
  try {
    const count = (await redis.decr(INFLIGHT_KEY)) as number
    if (count < 0) await redis.set(INFLIGHT_KEY, 0)
  } catch (err) {
    console.error('[try-on:rate-limit] releaseInflightSlot failed', err)
  }
}

export function formatRetryAfter(seconds: number): string {
  if (seconds <= 60) return `${seconds} 秒`
  const mins = Math.ceil(seconds / 60)
  if (mins < 60) return `${mins} 分鐘`
  return `${Math.ceil(mins / 60)} 小時`
}
