/**
 * 試穿選色/顯示工具(client 安全,純函式)
 * 從 PDP 的完整 product 取「色正確縮圖 + 中文色名」,供 TryOnButton 選色器與
 * AddToOutfitTrayButton 共用。中文色名來自 variantOption.label,colorJp(日文)僅後備。
 */
import type { Product } from '@/payload-types'

export type ColorChoice = { variantId: string; label: string; thumbUrl?: string }

const idOf = (ref: unknown): string | null => {
  if (!ref) return null
  if (typeof ref === 'string') return ref
  if (typeof ref === 'object' && 'id' in (ref as any)) return String((ref as any).id)
  return null
}

function galleryList(product: Product): any[] {
  return Array.isArray((product as any).gallery) ? (product as any).gallery : []
}

function firstImageUrl(gallery: any[]): string | undefined {
  const g = gallery.find((x) => typeof x?.image === 'object' && x.image?.url)
  return g ? (g.image.url as string) : undefined
}

/** 每個顏色一個代表變體(中文色名 + 縮圖),供選色器 */
export function getColorChoices(product: Product): ColorChoice[] {
  const variants = ((product.variants as any)?.docs || []).filter((v: any) => v && typeof v === 'object')
  const gallery = galleryList(product)
  const map = new Map<string, ColorChoice>()
  for (const v of variants) {
    const color = v.colorJp
    if (!color || map.has(color)) continue
    const optIds = (Array.isArray(v.options) ? v.options : []).map(idOf).filter(Boolean) as string[]
    const g = gallery.find((entry) => {
      const voId = idOf(entry.variantOption)
      return voId && optIds.includes(voId)
    })
    const thumbUrl = g && typeof g.image === 'object' && g.image ? (g.image.url as string | undefined) : undefined
    const colorOpt = g?.variantOption
    const zhLabel =
      colorOpt && typeof colorOpt === 'object' && (colorOpt as any).label ? ((colorOpt as any).label as string) : null
    map.set(color, { variantId: String(v.id), label: zhLabel || color, thumbUrl })
  }
  return [...map.values()]
}

/** 給定一個明確 variantId,取其中文色名 + 色正確縮圖(找不到則退首圖) */
export function getVariantDisplay(
  product: Product,
  variantId: string | null,
): { colorLabel?: string; thumbUrl?: string } {
  const gallery = galleryList(product)
  const variants = ((product.variants as any)?.docs || []).filter((v: any) => v && typeof v === 'object')
  const variant = variantId ? variants.find((v: any) => String(v.id) === String(variantId)) : null
  if (!variant) return { thumbUrl: firstImageUrl(gallery) }

  const optIds = (Array.isArray(variant.options) ? variant.options : []).map(idOf).filter(Boolean) as string[]
  const g = gallery.find((entry) => {
    const voId = idOf(entry.variantOption)
    return voId && optIds.includes(voId)
  })
  const colorOpt = g?.variantOption
  const colorLabel =
    colorOpt && typeof colorOpt === 'object' && (colorOpt as any).label
      ? ((colorOpt as any).label as string)
      : variant.colorJp || undefined
  const thumbUrl =
    g && typeof g.image === 'object' && g.image ? (g.image.url as string) : firstImageUrl(gallery)
  return { colorLabel, thumbUrl }
}
