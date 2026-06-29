/**
 * 商品圖選色解析 — 依顧客選中的變體,挑出「色正確」的商品圖餵給試穿。
 *
 * 優先序(見計畫 §9.5):
 *   1. gallery_variant:gallery 中 variantOption 屬於該變體的圖(單色乾淨圖)
 *   2. color_lock_fallback:找不到該色單圖 → 用首圖,並帶 colorJp 讓 prompt 色鎖
 *
 * 呼叫端須以 depth>=2 載入 product(gallery.image 與 variants 需解析成物件)。
 */
import type { SourceImageStrategy } from './types'

const idOf = (ref: unknown): string | null => {
  if (!ref) return null
  if (typeof ref === 'string') return ref
  if (typeof ref === 'object' && 'id' in (ref as any)) return String((ref as any).id)
  return null
}

export type ResolvedImage = {
  sourceImageId: string
  sourceImageUrl: string
  colorJp: string | null
  strategy: SourceImageStrategy
}

type GalleryEntry = { image?: any; variantOption?: unknown }

function pickImage(image: any): { id: string; url: string } | null {
  if (!image || typeof image !== 'object') return null
  const id = idOf(image)
  const url = image.url
  if (!id || !url) return null
  return { id, url }
}

/**
 * @returns null 表示此商品沒有任何可用圖
 */
export function resolveColorCorrectImage(product: any, variantId?: string | null): ResolvedImage | null {
  const gallery: GalleryEntry[] = Array.isArray(product?.gallery) ? product.gallery : []
  if (gallery.length === 0) return null

  // 取選中變體的顏色 option ids + colorJp
  let variantOptionIds: string[] = []
  let colorJp: string | null = null
  if (variantId) {
    const variants = product?.variants?.docs ?? product?.variants ?? []
    const variant = (Array.isArray(variants) ? variants : []).find(
      (v: any) => idOf(v) === variantId || String(v?.id) === variantId,
    )
    if (variant) {
      colorJp = variant.colorJp ?? null
      const opts = Array.isArray(variant.options) ? variant.options : []
      variantOptionIds = opts.map(idOf).filter(Boolean) as string[]
    }
  }

  // 1. gallery_variant:找 variantOption 屬於該變體的圖
  if (variantOptionIds.length > 0) {
    const match = gallery.find((g) => {
      const optId = idOf(g.variantOption)
      return optId && variantOptionIds.includes(optId)
    })
    if (match) {
      const img = pickImage(match.image)
      if (img) {
        return { sourceImageId: img.id, sourceImageUrl: img.url, colorJp, strategy: 'gallery_variant' }
      }
    }
  }

  // 2. fallback:首張可用圖 + 色鎖(若有 colorJp)
  for (const g of gallery) {
    const img = pickImage(g.image)
    if (img) {
      return {
        sourceImageId: img.id,
        sourceImageUrl: img.url,
        colorJp,
        strategy: colorJp ? 'color_lock_fallback' : 'gallery_variant',
      }
    }
  }

  return null
}
