'use client'
import React, { useState } from 'react'
import { Trash2, X } from 'lucide-react'
import { toast } from 'sonner'

export type FittingRoomItem = { jobId: string; url: string }

export function FittingRoomGrid({ initialItems }: { initialItems: FittingRoomItem[] }) {
  const [items, setItems] = useState<FittingRoomItem[]>(initialItems)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [lightbox, setLightbox] = useState<FittingRoomItem | null>(null)

  const remove = async (jobId: string) => {
    if (!window.confirm('確定刪除這張試穿照?')) return
    setDeleting(jobId)
    try {
      const res = await fetch(`/api/try-on/jobs/${jobId}`, { method: 'DELETE', credentials: 'include' })
      if (!res.ok) throw new Error()
      setItems((prev) => prev.filter((i) => i.jobId !== jobId))
      setLightbox((lb) => (lb?.jobId === jobId ? null : lb))
      toast.success('已刪除')
    } catch {
      toast.error('刪除失敗')
    } finally {
      setDeleting(null)
    }
  }

  if (items.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-[#E8E4E0] py-12 text-center text-sm text-[#8294A5] font-serif-ed">
        還沒有儲存的試穿結果。到商品頁點「AI 試穿」試試看吧。
      </div>
    )
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {items.map((item) => (
          <div key={item.jobId} className="relative overflow-hidden rounded-lg bg-[#F0EDE9]">
            <button
              type="button"
              onClick={() => setLightbox(item)}
              aria-label="放大檢視"
              className="block w-full"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={item.url} alt="試穿結果" className="aspect-[3/4] w-full object-cover" />
            </button>
            <button
              type="button"
              onClick={() => remove(item.jobId)}
              disabled={deleting === item.jobId}
              aria-label="刪除"
              className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-transform active:scale-90 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>

      {lightbox && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85"
          style={{
            paddingTop: 'max(1rem, env(safe-area-inset-top))',
            paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
          }}
          onClick={() => setLightbox(null)}
        >
          {/* 工具列 */}
          <div className="absolute right-3 top-3 z-10 flex items-center gap-2" style={{ top: 'max(0.75rem, env(safe-area-inset-top))' }}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                remove(lightbox.jobId)
              }}
              disabled={deleting === lightbox.jobId}
              aria-label="刪除"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm active:scale-90 disabled:opacity-50"
            >
              <Trash2 className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setLightbox(null)
              }}
              aria-label="關閉"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-sm active:scale-90"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightbox.url}
            alt="試穿結果"
            className="max-h-[90vh] max-w-[92vw] rounded-lg object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </>
  )
}
