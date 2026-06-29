/**
 * 試穿結果快取鍵。
 *
 * 同一顧客 selfie + 同一組商品(含變體與解析出的商品圖)+ 同一 prompt 版本
 * → 同一把 key → 命中已成功的 job 即秒回(不再呼叫 Gemini、不計額度)。
 *
 * key 含 sourceImageId:後台換了 gallery 圖 → media id 變 → key 自動失效。
 * key 含 promptVersion:改 prompt 模板 → 全部失效。
 * selfie media id 為 per-user,故跨用戶不可能碰撞,無結果外洩。
 */
import { createHash } from 'crypto'
import type { TryOnItem } from './types'

export function buildCacheKey(args: {
  selfieMediaId: string
  promptVersion: string
  items: Pick<TryOnItem, 'productId' | 'variantId' | 'sourceImageId'>[]
}): string {
  const itemsPart = args.items
    .map((i) => `${i.productId}|${i.variantId ?? ''}|${i.sourceImageId}`)
    .sort() // 順序無關:同一組商品不論排列產生相同 key
    .join(',')

  const raw = `${args.selfieMediaId}:${args.promptVersion}:${itemsPart}`
  return createHash('sha256').update(raw).digest('hex')
}
