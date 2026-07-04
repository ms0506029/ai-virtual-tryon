'use client'
import React, { useState } from 'react'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'

import { SelfieUpload } from './SelfieUpload'

/** 我的試衣間頁 — 試衣照片管理卡(查看 / 更換 / 刪除) */
export function SelfieManager({
  currentUrl,
  hasConsented,
}: {
  currentUrl?: string | null
  hasConsented?: boolean
}) {
  const [url, setUrl] = useState<string | null>(currentUrl ?? null)
  const [changing, setChanging] = useState(false)
  const [busy, setBusy] = useState(false)

  const onUploaded = (data: { mediaId: string; url: string }) => {
    setUrl(data.url)
    setChanging(false)
    toast.success('試衣照片已更新')
  }

  const onDelete = async () => {
    if (!window.confirm('確定要刪除試衣照片?下次試穿會請你重新上傳。')) return
    setBusy(true)
    try {
      const res = await fetch('/api/try-on/selfie', { method: 'DELETE', credentials: 'include' })
      if (!res.ok) throw new Error()
      setUrl(null)
      toast.success('已刪除試衣照片')
    } catch {
      toast.error('刪除失敗')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-lg border border-[#F0EDE9] bg-white p-4">
      <h2 className="font-display text-base font-semibold text-[#2D2926]">我的試衣照片</h2>
      <p className="mt-0.5 text-xs text-[#8294A5]">AI 試穿會用這張照片生成(僅你可見)</p>

      {changing ? (
        <div className="mt-3">
          <SelfieUpload onUploaded={onUploaded} defaultConsent={Boolean(hasConsented)} submitLabel="儲存照片" />
          <button type="button" onClick={() => setChanging(false)} className="mt-2 text-xs text-[#8294A5] underline">
            取消
          </button>
        </div>
      ) : (
        <div className="mt-3 flex items-center gap-4">
          <div className="h-24 w-24 shrink-0 overflow-hidden rounded-lg bg-[#F0EDE9]">
            {url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url} alt="目前試衣照片" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[11px] text-[#9A9590]">尚未上傳</div>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <Button onClick={() => setChanging(true)} className="min-h-[40px]">
              {url ? '更換照片' : '上傳照片'}
            </Button>
            {url && (
              <Button variant="outline" onClick={onDelete} disabled={busy} className="min-h-[40px]">
                刪除照片
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
