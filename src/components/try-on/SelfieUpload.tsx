'use client'
import React, { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Loader2, Upload } from 'lucide-react'
import { toast } from 'sonner'

const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic'
const MAX_MB = 10

interface SelfieUploadProps {
  onUploaded: (data: { mediaId: string; url: string }) => void
  /** 更換照片時(已同意過)預先勾選同意框,減少重複摩擦 */
  defaultConsent?: boolean
  /** 送出鈕文案,預設「儲存並開始試穿」;更換情境可傳「儲存照片」 */
  submitLabel?: string
}

/** 自拍上傳:選圖 → 預覽 + 同意 → 上傳到 /api/try-on/selfie(後端 sharp 處理尺寸) */
export function SelfieUpload({ onUploaded, defaultConsent = false, submitLabel = '儲存並開始試穿' }: SelfieUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [consent, setConsent] = useState(defaultConsent)
  const [busy, setBusy] = useState(false)

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f) return
    if (f.size > MAX_MB * 1024 * 1024) {
      toast.error(`照片太大,請選 ${MAX_MB}MB 以下`)
      return
    }
    setFile(f)
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setPreviewUrl(URL.createObjectURL(f))
  }

  const upload = async () => {
    if (!file) return
    if (!consent) {
      toast.error('請先勾選同意 AI 處理您的照片')
      return
    }
    setBusy(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('consent', 'true')
      const res = await fetch('/api/try-on/selfie', { method: 'POST', credentials: 'include', body: fd })
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json?.error?.message || '上傳失敗')
      toast.success('自拍已儲存')
      onUploaded({ mediaId: json.data.mediaId, url: json.data.url })
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-[#5C5651]">上傳一張您的照片(建議背景單純的全身正面照)</p>

      <input ref={inputRef} type="file" accept={ACCEPT} className="hidden" onChange={onPick} />

      {previewUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={previewUrl} alt="自拍預覽" className="mx-auto max-h-72 rounded-lg object-contain" />
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex min-h-[160px] flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-[#E8E4E0] text-[#9A9590]"
        >
          <Upload className="h-6 w-6" />
          <span className="text-sm">點此選擇照片</span>
        </button>
      )}

      {previewUrl && (
        <button type="button" onClick={() => inputRef.current?.click()} className="text-xs text-[#C89B6D] underline">
          重新選擇
        </button>
      )}

      <label className="flex items-start gap-2 text-xs text-[#5C5651]">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" />
        <span>我同意上傳本人(或已獲同意者)的照片,並由 AI 用於生成試穿示意圖。照片僅供本帳號使用,可隨時刪除。</span>
      </label>

      <Button onClick={upload} disabled={!file || !consent || busy} className="min-h-[44px] w-full">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : submitLabel}
      </Button>
    </div>
  )
}
