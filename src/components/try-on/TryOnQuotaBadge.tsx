import React from 'react'
import { Sparkles } from 'lucide-react'

export type TryOnQuota = {
  remaining: number
  max: number
  unlimited?: boolean
}

/**
 * 試穿剩餘額度條(純展示,無 hooks)。
 * 單件彈窗 / 整套彈窗 / 我的試衣間頁(server)共用。
 * - admin / 無限:管理員・不限次數
 * - 0 次:今日次數已用完・每日 00:00 重置
 * - 有額度:今日剩餘 N／M 次・每日 00:00 重置
 */
export function TryOnQuotaBadge({ quota }: { quota: TryOnQuota | null | undefined }) {
  if (!quota) return null

  const exhausted = !quota.unlimited && quota.remaining <= 0

  return (
    <div
      className={[
        'flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs',
        exhausted ? 'bg-[#FBF3E8] text-[#9A6A2F]' : 'bg-[#F0EDE9] text-[#5C5651]',
      ].join(' ')}
    >
      <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#C89B6D]" />
      {quota.unlimited ? (
        <span>管理員・不限次數</span>
      ) : exhausted ? (
        <span>今日次數已用完・每日 00:00 重置</span>
      ) : (
        <span>
          今日剩餘 <strong className="font-semibold text-[#2D2926]">{quota.remaining}</strong>／
          {quota.max} 次・每日 00:00 重置
        </span>
      )}
    </div>
  )
}
