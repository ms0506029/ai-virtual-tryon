import React from 'react'

/** 全域 AI 試衣提醒(文字由 SiteSettings.tryOn.reminderText 提供) */
export function AiTryOnReminder({ text }: { text?: string | null }) {
  if (!text) return null
  return (
    <div
      className="rounded-lg border p-3 text-[12px] leading-relaxed"
      style={{ background: '#FAF8F5', borderColor: '#E8E4E0', color: '#5C5651' }}
    >
      <p className="mb-1 text-[12px] font-semibold" style={{ color: '#C89B6D' }}>
        AI 試衣小提醒
      </p>
      {text.split('\n').map((line, i) => (
        <p key={i}>{line}</p>
      ))}
    </div>
  )
}
