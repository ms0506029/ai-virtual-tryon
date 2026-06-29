/**
 * 服飾類型判斷 — 從商品推導試穿放置區域(region)。
 *
 * ⚠️ 不可只信 categories.erpInspectType:該欄位預設值就是「生活小物」,
 * 大量衣服分類未改過 → 會被誤判排除。故採多重信號:
 *   1. erpInspectType(非「生活小物」預設值時)
 *   2. 分類標題關鍵字(上衣/T恤/外套/褲/裙/洋裝/帽/鞋/包…)
 *   3. 商品標題關鍵字
 * 只有「完全找不到服飾信號」且(gender=lifestyle 或出現生活小物/雜貨信號)才排除。
 */
import type { GarmentRegion } from './types'

const INSPECT_TYPE_TO_REGION: Record<string, GarmentRegion> = {
  背心: 'top',
  短袖: 'top',
  薄長袖: 'top',
  帽Ｔ: 'top',
  大學T: 'top',
  針織: 'top',
  襯衫: 'top',
  外套: 'outer',
  短褲: 'bottom',
  長褲: 'bottom',
  長裙: 'bottom',
  洋裝: 'full',
  鞋子: 'feet',
  襪子: 'feet',
  帽子: 'head',
  包包: 'carried',
}

// 標題關鍵字 → region(順序重要:特定在前,通用在後)
const TITLE_KEYWORD_REGION: [RegExp, GarmentRegion][] = [
  [/外套|ジャケット|ブルゾン|コート|羽織|アウター|jacket|coat|blouson|parka|風衣/i, 'outer'],
  [/洋裝|連身|ワンピース|dress|サロペット|jumpsuit|オールインワン/i, 'full'],
  [/裙|スカート|skirt/i, 'bottom'],
  [/褲|パンツ|ズボン|デニム|jeans|trouser|slacks|ショーツ|短褲|レギンス|leggings/i, 'bottom'],
  [/鞋|靴|シューズ|スニーカー|ブーツ|サンダル|shoes|sneaker|boots|sandal|loafer|pumps|パンプス/i, 'feet'],
  [/襪|socks|ソックス/i, 'feet'],
  [/帽|キャップ|ハット|cap|hat|beanie|ニット帽/i, 'head'],
  [/包|鞄|バッグ|トート|リュック|ショルダー|bag|tote|backpack|サコッシュ/i, 'carried'],
  [/針織|ニット|セーター|knit|sweater|カーディガン|cardigan/i, 'top'],
  [/襯衫|シャツ|shirt/i, 'top'],
  [
    /t恤|tシャツ|tee|カットソー|ポロ|polo|上衣|トップ|背心|タンク|tank|帽t|パーカー|hoodie|フーディ|スウェット|sweat|大學t|ベスト|vest|blouse|罩衫|衛衣/i,
    'top',
  ],
]

const LIFESTYLE_KEYWORD =
  /生活雑貨|生活雜貨|雑貨|雜貨|小物|文具|ステッカー|sticker|マグ|タンブラー|キーホルダー|keyring|インテリア|家居|寢具|タオル|towel|ぬいぐるみ|plush|香|蠟燭|candle/i

export type GarmentTypeResult = {
  region: GarmentRegion
  label: string
  lowConfidence: boolean
}

type CategoryLike = { title?: string | null; erpInspectType?: string | null } | string | null | undefined
type ProductLike = { gender?: string | null; title?: string | null; categories?: CategoryLike[] | null }

function matchTitle(s?: string | null): GarmentRegion | null {
  if (!s) return null
  for (const [re, region] of TITLE_KEYWORD_REGION) {
    if (re.test(s)) return region
  }
  return null
}

export function deriveGarmentType(product: ProductLike): GarmentTypeResult | null {
  if (product?.gender === 'lifestyle') return null

  const categories = (Array.isArray(product?.categories) ? product.categories : []).filter(
    (c): c is { title?: string | null; erpInspectType?: string | null } => Boolean(c) && typeof c === 'object',
  )

  // 1. erpInspectType(略過預設值「生活小物」)
  for (const cat of categories) {
    const t = cat.erpInspectType
    if (t && t !== '生活小物' && INSPECT_TYPE_TO_REGION[t]) {
      return { region: INSPECT_TYPE_TO_REGION[t], label: t, lowConfidence: false }
    }
  }

  // 2. 分類標題關鍵字
  for (const cat of categories) {
    const region = matchTitle(cat.title)
    if (region) return { region, label: cat.title || '服飾', lowConfidence: false }
  }

  // 3. 商品標題關鍵字
  const fromProductTitle = matchTitle(product?.title)
  if (fromProductTitle) return { region: fromProductTitle, label: '服飾', lowConfidence: true }

  // 4. 無服飾信號 → 若有生活小物/雜貨信號則排除
  const hasLifestyleSignal =
    categories.some((c) => c.erpInspectType === '生活小物') ||
    categories.some((c) => LIFESTYLE_KEYWORD.test(c.title || '')) ||
    LIFESTYLE_KEYWORD.test(product?.title || '')
  if (hasLifestyleSignal) return null

  // 5. fallback:非 lifestyle 且無明確信號 → 允許當上衣(低信心)
  return { region: 'top', label: '服飾', lowConfidence: true }
}

export function isTryOnEligible(product: ProductLike): boolean {
  return deriveGarmentType(product) !== null
}
