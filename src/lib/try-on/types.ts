/**
 * 虛擬試穿(Virtual Try-On)共用型別
 */

/** 服飾在身體上的放置區域 */
export type GarmentRegion = 'top' | 'outer' | 'bottom' | 'full' | 'feet' | 'head' | 'carried'

/** region → 中文部位標籤(搭配試穿托盤顯示用) */
export const REGION_LABEL_ZH: Record<GarmentRegion, string> = {
  top: '上衣',
  outer: '外套',
  bottom: '下身',
  full: '連身',
  feet: '鞋',
  head: '帽',
  carried: '包',
}

/** 商品圖選色策略 */
export type SourceImageStrategy = 'gallery_variant' | 'admin_designated' | 'color_lock_fallback'

/** 試穿模式 */
export type TryOnMode = 'single' | 'fittingroom' | 'look'

/** 試穿任務狀態 */
export type TryOnStatus = 'queued' | 'processing' | 'succeeded' | 'failed' | 'blocked'

/** 被擋原因 */
export type TryOnBlockReason = 'SAFETY' | 'NO_IMAGE' | 'UNKNOWN'

/** 組裝 prompt 與解析圖時用的單一品項 */
export type TryOnItem = {
  productId: string
  variantId?: string | null
  /** 日文顏色名(色鎖 fallback 用) */
  colorJp?: string | null
  /** 解析出的服飾類型 region */
  region: GarmentRegion
  /** 服飾類型可讀標籤(例:短袖 / 外套) */
  garmentLabel: string
  /** 解析出的色正確商品圖 media id */
  sourceImageId: string
  /** 商品圖公開 URL */
  sourceImageUrl: string
  /** 選圖策略 */
  sourceImageStrategy: SourceImageStrategy
}
