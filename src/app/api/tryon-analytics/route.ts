/**
 * AI 試衣數據分析 API(admin-gated)
 * GET /api/tryon-analytics → 使用 / 模式 / 品質 / 轉換 / uplift 聚合
 *
 * 快取:Redis 30 分(getCachedData),保護 1 vCPU。
 */
import { checkRole } from '@/access/utilities'
import { getTryOnAnalytics } from '@/lib/analytics/tryon-analytics'
import { CACHE_KEYS, CACHE_TTL, getCachedData } from '@/lib/cache/dashboard-cache'
import config from '@payload-config'
import { NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'

export const maxDuration = 30
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    if (!user || !checkRole(['admin', 'super-admin'], user)) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const data = await getCachedData(
      CACHE_KEYS.TRYON_ANALYTICS,
      CACHE_TTL.TRYON_ANALYTICS,
      getTryOnAnalytics,
    )

    return NextResponse.json({ success: true, data })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to get analytics'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
