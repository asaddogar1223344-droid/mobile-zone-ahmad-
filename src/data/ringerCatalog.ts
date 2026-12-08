import type { DeviceModel, Product } from '../lib/types';
import { extractCompatibleModels, GENERATED_ASSETS, slugify } from '../lib/catalogRules';

export interface RawRingerPdfEntry {
  serialNo: number;
  sourceBrand: string;
  category: 'Ringer';
  itemDescription: string;
}

// Exact 84 entries transcribed verbatim from Ringer_Stock_9aed60c5.pdf (Pages 1 & 2)
export const RAW_84_RINGER_ENTRIES: RawRingerPdfEntry[] = [
  { serialNo: 1, sourceBrand: 'China', category: 'Ringer', itemDescription: 'Ringer-China-2030/Red/Yellow' },
  { serialNo: 2, sourceBrand: 'China', category: 'Ringer', itemDescription: 'Ringer-China-20-MM' },
  { serialNo: 3, sourceBrand: 'Huawei', category: 'Ringer', itemDescription: 'Ringer-Huawei-Mate-10-Lite' },
  { serialNo: 4, sourceBrand: 'Huawei', category: 'Ringer', itemDescription: 'Ringer-Huawei-Nova-3i' },
  { serialNo: 5, sourceBrand: 'Huawei', category: 'Ringer', itemDescription: 'Ringer-Huawei-P-10-Lite' },
  { serialNo: 6, sourceBrand: 'Huawei', category: 'Ringer', itemDescription: 'Ringer-Huawei-P-20-Lite' },
  { serialNo: 7, sourceBrand: 'Huawei', category: 'Ringer', itemDescription: 'Ringer-Huawei-P-9-Lite' },
  { serialNo: 8, sourceBrand: 'Huawei', category: 'Ringer', itemDescription: 'Ringer-Huawei-Y-6-2018/A-8' },
  { serialNo: 9, sourceBrand: 'Huawei', category: 'Ringer', itemDescription: 'Ringer-Huawei-Y-6-2019/8-A' },
  { serialNo: 10, sourceBrand: 'Huawei', category: 'Ringer', itemDescription: 'Ringer-Huawei-Y-7-2018' },
  { serialNo: 11, sourceBrand: 'Huawei', category: 'Ringer', itemDescription: 'Ringer-Huawei-Y-9-Prime-2019' },
  { serialNo: 12, sourceBrand: 'Huawei', category: 'Ringer', itemDescription: 'Ringer-Huawei-Y-9-S' },
  { serialNo: 13, sourceBrand: 'Huawei', category: 'Ringer', itemDescription: 'Ringer-Tecno-Spark-8-C' },
  { serialNo: 14, sourceBrand: 'Infinix', category: 'Ringer', itemDescription: 'Ringer-Infinix-Comon-16' },
  { serialNo: 15, sourceBrand: 'Infinix', category: 'Ringer', itemDescription: 'Ringer-Infinix--X-612' },
  { serialNo: 16, sourceBrand: 'Infinix', category: 'Ringer', itemDescription: 'Ringer-Infinix--X-627' },
  { serialNo: 17, sourceBrand: 'Infinix', category: 'Ringer', itemDescription: 'Ringer-Infinix-X-6515-Smart-7' },
  { serialNo: 18, sourceBrand: 'Infinix', category: 'Ringer', itemDescription: 'Ringer-Infinix--X-652' },
  { serialNo: 19, sourceBrand: 'Infinix', category: 'Ringer', itemDescription: 'Ringer-Infinix--X-655' },
  { serialNo: 20, sourceBrand: 'Infinix', category: 'Ringer', itemDescription: 'Ringer-Infinix-X-657-Samrt-5' },
  { serialNo: 21, sourceBrand: 'Infinix', category: 'Ringer', itemDescription: 'Ringer-Infinix-X662-Hot-11' },
  { serialNo: 22, sourceBrand: 'Infinix', category: 'Ringer', itemDescription: 'Ringer-Infinix--X-680' },
  { serialNo: 23, sourceBrand: 'Infinix', category: 'Ringer', itemDescription: 'Ringer-Infinix-X-6811-Zero-X-Pro' },
  { serialNo: 24, sourceBrand: 'Infinix', category: 'Ringer', itemDescription: 'Ringer-Infinix--X-682' },
  { serialNo: 25, sourceBrand: 'Infinix', category: 'Ringer', itemDescription: 'Ringer-Infinix-X-687-Zero-8' },
  { serialNo: 26, sourceBrand: 'Infinix', category: 'Ringer', itemDescription: 'Ringer-Infinix-X-689-Hot-10-S' },
  { serialNo: 27, sourceBrand: 'Infinix', category: 'Ringer', itemDescription: 'Ringer-Infinix--X-690-Note-7' },
  { serialNo: 28, sourceBrand: 'Infinix', category: 'Ringer', itemDescription: 'Ringer-Infinix-X-692-Note-8' },
  { serialNo: 29, sourceBrand: 'Infinix', category: 'Ringer', itemDescription: 'Ringer-Infinix-X-693-Note-10' },
  { serialNo: 30, sourceBrand: 'Infinix', category: 'Ringer', itemDescription: 'Ringer-Infinix-X-695-Note-10-Pro' },
  { serialNo: 31, sourceBrand: 'ITEL', category: 'Ringer', itemDescription: 'Ringer-ITEL-A-48' },
  { serialNo: 32, sourceBrand: 'ITEL', category: 'Ringer', itemDescription: 'Ringer-ITEL-A-49' },
  { serialNo: 33, sourceBrand: 'ITEL', category: 'Ringer', itemDescription: 'Ringer-ITEL-A-60-A-60-S' },
  { serialNo: 34, sourceBrand: 'ITEL', category: 'Ringer', itemDescription: 'Ringer-ITEL-Vision-1' },
  { serialNo: 35, sourceBrand: 'ITEL', category: 'Ringer', itemDescription: 'Ringer-ITEL-Vision-1-Plus' },
  { serialNo: 36, sourceBrand: 'ITEL', category: 'Ringer', itemDescription: 'Ringer-ITEL-Vision-3' },
  { serialNo: 37, sourceBrand: 'Mi-Redmi', category: 'Ringer', itemDescription: 'Ringer-Redme-A-1-Plus' },
  { serialNo: 38, sourceBrand: 'Mi-Redmi', category: 'Ringer', itemDescription: 'Ringer-Redme-A-2-Plus' },
  { serialNo: 39, sourceBrand: 'Mi-Redmi', category: 'Ringer', itemDescription: 'Ringer-Redme-Note-13' },
  { serialNo: 40, sourceBrand: 'NOKIA', category: 'Ringer', itemDescription: 'Ringer-Nokia-105-New' },
  { serialNo: 41, sourceBrand: 'NOKIA', category: 'Ringer', itemDescription: 'Ringer-Nokia-1616-C-101' },
  { serialNo: 42, sourceBrand: 'Oppo', category: 'Ringer', itemDescription: 'Ringer-Oppo-A-15' },
  { serialNo: 43, sourceBrand: 'Oppo', category: 'Ringer', itemDescription: 'Ringer-Oppo-A-16/C-25/A-54' },
  { serialNo: 44, sourceBrand: 'Oppo', category: 'Ringer', itemDescription: 'Ringer-Oppo-A-17' },
  { serialNo: 45, sourceBrand: 'Oppo', category: 'Ringer', itemDescription: 'Ringer-Oppo-A-18' },
  { serialNo: 46, sourceBrand: 'Oppo', category: 'Ringer', itemDescription: 'Ringer-Oppo-A-1-k' },
  { serialNo: 47, sourceBrand: 'Oppo', category: 'Ringer', itemDescription: 'Ringer-Oppo-A-36' },
  { serialNo: 48, sourceBrand: 'Oppo', category: 'Ringer', itemDescription: 'Ringer-Oppo-A-5-2020' },
  { serialNo: 49, sourceBrand: 'Oppo', category: 'Ringer', itemDescription: 'Ringer-Oppo-A-54' },
  { serialNo: 50, sourceBrand: 'Oppo', category: 'Ringer', itemDescription: 'Ringer-Oppo-A-57' },
  { serialNo: 51, sourceBrand: 'Oppo', category: 'Ringer', itemDescription: 'Ringer-Oppo-A-5-S' },
  { serialNo: 52, sourceBrand: 'Oppo', category: 'Ringer', itemDescription: 'Ringer-Oppo-A-83' },
  { serialNo: 53, sourceBrand: 'Oppo', category: 'Ringer', itemDescription: 'Ringer-Oppo-F-11' },
  { serialNo: 54, sourceBrand: 'Oppo', category: 'Ringer', itemDescription: 'Ringer-Oppo-F-11-F-11-Pro' },
  { serialNo: 55, sourceBrand: 'Oppo', category: 'Ringer', itemDescription: 'Ringer-Oppo-F-17' },
  { serialNo: 56, sourceBrand: 'Oppo', category: 'Ringer', itemDescription: 'Ringer-Oppo-F-21-Pro' },
  { serialNo: 57, sourceBrand: 'Oppo', category: 'Ringer', itemDescription: 'Ringer-Oppo-F-9' },
  { serialNo: 58, sourceBrand: 'Oppo', category: 'Ringer', itemDescription: 'Ringer-Oppo-Reno-2-F' },
  { serialNo: 59, sourceBrand: 'Realme', category: 'Ringer', itemDescription: 'Ringer-Realme-5i' },
  { serialNo: 60, sourceBrand: 'Realme', category: 'Ringer', itemDescription: 'Ringer-Realme-C-31' },
  { serialNo: 61, sourceBrand: 'Realme', category: 'Ringer', itemDescription: 'Ringer-Realme-C-67' },
  { serialNo: 62, sourceBrand: 'Samsung', category: 'Ringer', itemDescription: 'Ringer-Samsung-A-02-A-03' },
  { serialNo: 63, sourceBrand: 'Samsung', category: 'Ringer', itemDescription: 'Ringer-Samsung-A-10-S' },
  { serialNo: 64, sourceBrand: 'Samsung', category: 'Ringer', itemDescription: 'Ringer-Samsung-A-11' },
  { serialNo: 65, sourceBrand: 'Samsung', category: 'Ringer', itemDescription: 'Ringer-Samsung-A-20-S' },
  { serialNo: 66, sourceBrand: 'Samsung', category: 'Ringer', itemDescription: 'Ringer-Samsung-A-51' },
  { serialNo: 67, sourceBrand: 'Tecno', category: 'Ringer', itemDescription: 'Ringer-Tecno-Comon-17-17-Pro' },
  { serialNo: 68, sourceBrand: 'Tecno', category: 'Ringer', itemDescription: 'Ringer-Tecno-Comon-18' },
  { serialNo: 69, sourceBrand: 'Tecno', category: 'Ringer', itemDescription: 'Ringer-Tecno-Povair-4' },
  { serialNo: 70, sourceBrand: 'Tecno', category: 'Ringer', itemDescription: 'Ringer-Tecno-Spark-4-KC-2' },
  { serialNo: 71, sourceBrand: 'Tecno', category: 'Ringer', itemDescription: 'Ringer-Tecno-Spark-7-Pro' },
  { serialNo: 72, sourceBrand: 'Tool KIt', category: 'Ringer', itemDescription: 'Ringer-3310-Redmi-A-5' },
  { serialNo: 73, sourceBrand: 'Vivo', category: 'Ringer', itemDescription: 'Ringer-VIVO-S-1' },
  { serialNo: 74, sourceBrand: 'Vivo', category: 'Ringer', itemDescription: 'Ringer-VIVO-V-20' },
  { serialNo: 75, sourceBrand: 'Vivo', category: 'Ringer', itemDescription: 'Ringer-VIVO-Y-02-T' },
  { serialNo: 76, sourceBrand: 'Vivo', category: 'Ringer', itemDescription: 'Ringer-VIVO-Y-100' },
  { serialNo: 77, sourceBrand: 'Vivo', category: 'Ringer', itemDescription: 'Ringer-VIVO-Y-200' },
  { serialNo: 78, sourceBrand: 'Vivo', category: 'Ringer', itemDescription: 'Ringer-VIVO-Y-21' },
  { serialNo: 79, sourceBrand: 'Vivo', category: 'Ringer', itemDescription: 'Ringer-VIVO-Y-33-T' },
  { serialNo: 80, sourceBrand: 'Vivo', category: 'Ringer', itemDescription: 'Ringer-VIVO-Y-51-2020' },
  { serialNo: 81, sourceBrand: 'Vivo', category: 'Ringer', itemDescription: 'Ringer-VIVO-Y-53' },
  { serialNo: 82, sourceBrand: 'Vivo', category: 'Ringer', itemDescription: 'Ringer-VIVO-Y-71' },
  { serialNo: 83, sourceBrand: 'Vivo', category: 'Ringer', itemDescription: 'Ringer-VIVO-Y-81' },
  { serialNo: 84, sourceBrand: 'VIVO', category: 'Ringer', itemDescription: 'Ringer-VIVO-Y-90-93-95' },
];

function mapSourceBrandToBrandId(sourceBrand: string): { brandId: string; brandName: string } {
  const norm = sourceBrand.trim().toLowerCase();
  if (norm === 'china') return { brandId: 'china', brandName: 'China' };
  if (norm === 'huawei') return { brandId: 'huawei', brandName: 'Huawei' };
  if (norm === 'infinix') return { brandId: 'infinix', brandName: 'Infinix' };
  if (norm === 'itel') return { brandId: 'itel', brandName: 'ITEL' };
  if (norm === 'mi-redmi') return { brandId: 'xiaomi-redmi', brandName: 'Mi-Redmi' };
  if (norm === 'nokia') return { brandId: 'nokia', brandName: 'NOKIA' };
  if (norm === 'oppo') return { brandId: 'oppo', brandName: 'Oppo' };
  if (norm === 'realme') return { brandId: 'realme', brandName: 'Realme' };
  if (norm === 'samsung') return { brandId: 'samsung', brandName: 'Samsung' };
  if (norm === 'tecno') return { brandId: 'tecno', brandName: 'Tecno' };
  if (norm === 'tool kit') return { brandId: 'tool-kit', brandName: 'Tool KIt' };
  if (norm === 'vivo') return { brandId: 'vivo', brandName: 'Vivo' };
  return { brandId: slugify(sourceBrand), brandName: sourceBrand };
}

function detectQuestionableEntry(entry: RawRingerPdfEntry): { needsReview: boolean; reviewReason?: string } {
  const descLower = entry.itemDescription.toLowerCase();
  const brandLower = entry.sourceBrand.toLowerCase();

  if (entry.serialNo === 13) {
    return {
      needsReview: true,
      reviewReason: 'Source PDF lists Brand as "Huawei" while Item Description is "Ringer-Tecno-Spark-8-C". Preserved verbatim for owner review.',
    };
  }
  if (entry.serialNo === 72) {
    return {
      needsReview: true,
      reviewReason: 'Source PDF lists Brand as "Tool KIt" for "Ringer-3310-Redmi-A-5". Preserved verbatim for owner review.',
    };
  }
  if (brandLower === 'infinix' && descLower.includes('comon')) {
    return {
      needsReview: true,
      reviewReason: 'Source PDF item description contains "Comon" (Camon) under Infinix. Preserved verbatim for owner review.',
    };
  }
  if (descLower.includes('--') || descLower.includes('samrt') || descLower.includes('redme') || descLower.includes('povair')) {
    return {
      needsReview: true,
      reviewReason: 'Original PDF spelling/formatting preserved verbatim; verify display title if needed.',
    };
  }
  if (entry.serialNo === 84) {
    return {
      needsReview: true,
      reviewReason: 'Source PDF brand casing is "VIVO" (uppercase) vs "Vivo". Preserved verbatim in sourceBrand.',
    };
  }
  return { needsReview: false };
}

export const INITIAL_84_RINGERS: Product[] = RAW_84_RINGER_ENTRIES.map((entry) => {
  const { brandId, brandName } = mapSourceBrandToBrandId(entry.sourceBrand);
  const compatibleModels = extractCompatibleModels(entry.itemDescription);
  const review = detectQuestionableEntry(entry);
  const sku = `MZ-RNG-${String(entry.serialNo).padStart(3, '0')}`;

  return {
    id: `ringer-${String(entry.serialNo).padStart(3, '0')}`,
    serialNo: entry.serialNo,
    sku,
    title: entry.itemDescription,
    originalDescription: entry.itemDescription,
    sourceBrand: entry.sourceBrand,
    brandId,
    brandName,
    categoryId: 'ringer',
    categoryName: 'Ringer',
    compatibleModels,
    quality: 'Standard',
    price: null,
    priceStatus: 'needs_setup',
    stock: 0,
    warranty: '',
    description: `Replacement acoustic ringer buzzer module (${entry.itemDescription}) stocked at Mobile Zone, Phoolnagar. Original catalog entry #${entry.serialNo}.`,
    imageUrl: GENERATED_ASSETS.ringerModule,
    imageStatus: 'fallback',
    imageAttribution: 'Illustrative spare-part studio render — actual component varies by model revision.',
    isFeatured: entry.serialNo <= 12 || [77, 66, 30, 56].includes(entry.serialNo),
    needsReview: review.needsReview,
    reviewReason: review.reviewReason,
    salesCount: 0,
    viewCount: 0,
    updatedAt: '2026-12-08T00:00:00.000Z',
  };
});

// Derive real DeviceModels strictly from the 84 PDF Ringer entries (zero invented models!)
const LATEST_SLUGS = new Set([
  'vivo-y-200',
  'vivo-y-100',
  'redme-note-13',
  'oppo-a-18',
  'oppo-f-21-pro',
  'realme-c-67',
  'infinix-x-6515-smart-7',
  'itel-a-60',
]);

const POPULAR_SLUGS = new Set([
  'vivo-y-21',
  'vivo-s-1',
  'oppo-a-15',
  'oppo-a-54',
  'samsung-a-51',
  'samsung-a-11',
  'infinix-x-695-note-10-pro',
  'tecno-spark-7-pro',
]);

export const INITIAL_MODELS: DeviceModel[] = (() => {
  const byKey = new Map<string, DeviceModel>();

  for (const product of INITIAL_84_RINGERS) {
    for (const modelName of product.compatibleModels) {
      const slug = slugify(modelName);
      if (!byKey.has(slug)) {
        const seriesMatch = modelName.match(/\b([A-Za-z]+)\b/);
        byKey.set(slug, {
          id: `model-${slug}`,
          brandId: product.brandId,
          brandName: product.brandName,
          name: modelName,
          slug,
          series: seriesMatch ? seriesMatch[1] : 'Standard',
          isLatest: LATEST_SLUGS.has(slug),
          isPopular: POPULAR_SLUGS.has(slug),
          isVisible: true,
          viewCount: 0,
          updatedAt: '2026-12-08T00:00:00.000Z',
        });
      }
    }
  }

  return Array.from(byKey.values());
})();
