'use client'
import React from 'react'
import { Button } from '@/components/ui/button'
import { Loader2 } from 'lucide-react'

export type TryOnViewerPhase = 'generating' | 'done' | 'blocked' | 'error'

interface TryOnResultViewerProps {
  phase: TryOnViewerPhase
  resultUrl?: string | null
  message?: string
  saved?: boolean
  onSave?: () => void
  onRetry?: () => void
  onChangeColor?: () => void
}

/**
 * 共用試穿結果檢視:生成中 / 完成(圖+存檔+再試) / 被擋 / 失敗。
 * 單件(TryOnButton)與整套(OutfitTray)共用。
 */
export function TryOnResultViewer({
  phase,
  resultUrl,
  message,
  saved,
  onSave,
  onRetry,
  onChangeColor,
}: TryOnResultViewerProps) {
  if (phase === 'generating') {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-12 text-[#5C5651]">
        <Loader2 className="h-8 w-8 animate-spin text-[#C89B6D]" />
        <p className="text-sm">AI 生成中,約 15-40 秒…</p>
      </div>
    )
  }

  if (phase === 'done' && resultUrl) {
    return (
      <div className="flex flex-col gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={resultUrl} alt="試穿結果" className="w-full rounded-lg object-contain" />
        <div className="flex gap-2">
          {onSave && (
            <Button onClick={onSave} disabled={saved} className="min-h-[44px] flex-1">
              {saved ? '已儲存' : '存到我的試衣間'}
            </Button>
          )}
          {onRetry && (
            <Button variant="outline" onClick={onRetry} className="min-h-[44px]">
              再試一次
            </Button>
          )}
        </div>
        {onChangeColor && (
          <button type="button" onClick={onChangeColor} className="text-xs text-[#C89B6D] underline">
            換顏色
          </button>
        )}
      </div>
    )
  }

  if (phase === 'blocked' || phase === 'error') {
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-center text-[#5C5651]">
        <p className="text-sm">{message}</p>
        {phase === 'error' && onRetry && (
          <Button variant="outline" onClick={onRetry} className="min-h-[44px]">
            重試
          </Button>
        )}
      </div>
    )
  }

  return null
}
