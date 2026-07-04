'use client'
import React from 'react'
import { Sparkles } from 'lucide-react'
import { useOutfitTray } from './OutfitTrayProvider'

/** 浮動膠囊鈕:托盤有 ≥1 件且功能開啟時,右下浮出「搭配試穿 (N)」 */
export function OutfitTrayTrigger() {
  const { count, enabled, isOpen, openTray } = useOutfitTray()
  if (!enabled || count === 0 || isOpen) return null

  return (
    <button
      type="button"
      onClick={openTray}
      aria-label={`搭配試穿,已選 ${count} 件`}
      className="fixed right-4 z-40 flex min-h-[48px] items-center gap-2 rounded-full bg-[#C89B6D] px-4 text-sm font-semibold text-white shadow-lg transition-transform hover:-translate-y-0.5"
      style={{ bottom: 'max(1.25rem, calc(env(safe-area-inset-bottom) + 4.5rem))', touchAction: 'manipulation' }}
    >
      <Sparkles className="h-4 w-4" />
      搭配試穿
      <span className="flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-white px-1 text-xs font-bold text-[#C89B6D]">
        {count}
      </span>
    </button>
  )
}
