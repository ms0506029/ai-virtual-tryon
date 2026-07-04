'use client'
import React from 'react'

/** 試穿彈窗內「目前試衣照片 + 更換」列(所見即所用,一鍵更換) */
export function CurrentSelfieRow({ selfieUrl, onChange }: { selfieUrl?: string | null; onChange: () => void }) {
  if (!selfieUrl) return null
  return (
    <div className="flex items-center gap-3 rounded-lg border border-[#F0EDE9] bg-[#FAF8F5] p-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={selfieUrl} alt="目前試衣照片" className="h-12 w-12 rounded-full object-cover" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-[#5C5651]">試衣模特</p>
        <p className="text-[11px] text-[#8294A5]">會用這張照片生成</p>
      </div>
      <button
        type="button"
        onClick={onChange}
        className="min-h-[36px] shrink-0 rounded-full border border-[#E8E4E0] px-3 text-xs text-[#C89B6D] hover:bg-white"
      >
        更換
      </button>
    </div>
  )
}
