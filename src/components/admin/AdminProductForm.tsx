import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  History,
  ImagePlus,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import {
  calculateDiscountPercent,
  DEFAULT_LOW_STOCK_THRESHOLD,
  formatPKR,
  getEffectivePrice,
  getStockStatus,
  QUALITY_PRESETS,
  RINGER_MIN_PRICE_PKR,
  validateDiscountPrice,
  validateProductPrice,
} from '../../lib/catalogRules';
import type { Product } from '../../lib/types';

interface AdminProductFormProps {
  initialProduct: Product;
  isNew: boolean;
  onCancel: () => void;
  onSaved: () => void;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.readAsDataURL(file);
  });
}

export const AdminProductForm: React.FC<AdminProductFormProps> = ({
  initialProduct,
  isNew,
  onCancel,
  onSaved,
}) => {
  const {
    user,
    brands,
    models,
    categories,
    stockMovements,
    saveProduct,
    loadProductPrivateCost,
    uploadProductImage,
  } = useStore();

  const [draft, setDraft] = useState<Product>({
    ...initialProduct,
    isActive: initialProduct.isActive !== false,
    trackStock: initialProduct.trackStock !== false,
    lowStockThreshold: initialProduct.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD,
    galleryImages: initialProduct.galleryImages || [],
  });
  const [modelsInput, setModelsInput] = useState(initialProduct.compatibleModels.join(', '));
  const [customQualityMode, setCustomQualityMode] = useState(
    !QUALITY_PRESETS.includes(initialProduct.quality || 'Standard'),
  );
  const [loadingCost, setLoadingCost] = useState(!isNew && initialProduct.purchasePrice === undefined);
  const [uploadingPrimary, setUploadingPrimary] = useState(false);
  const [uploadingGallery, setUploadingGallery] = useState(false);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [imageNotice, setImageNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!isNew) {
      setLoadingCost(true);
      void loadProductPrivateCost(initialProduct.id).then((cost) => {
        if (!active) return;
        setDraft((prev) => ({
          ...prev,
          purchasePrice: cost ?? prev.purchasePrice ?? null,
        }));
        setLoadingCost(false);
      });
    }
    return () => {
      active = false;
    };
  }, [initialProduct.id, isNew, loadProductPrivateCost]);

  const topCategories = useMemo(() => categories.filter((c) => !c.parentId), [categories]);
  const subcategories = useMemo(
    () => categories.filter((c) => c.parentId === draft.categoryId),
    [categories, draft.categoryId],
  );
  const brandModels = useMemo(
    () => models.filter((m) => m.brandId === draft.brandId && m.isVisible !== false),
    [draft.brandId, models],
  );
  const productMovements = useMemo(
    () => stockMovements.filter((m) => m.productId === draft.id).slice(0, 8),
    [draft.id, stockMovements],
  );

  const discountPct = calculateDiscountPercent(draft.price, draft.discountPrice);
  const effectivePrice = getEffectivePrice({
    price: draft.price,
    discountPrice: draft.discountPrice,
    priceStatus: draft.price && draft.price > 0 ? 'active' : 'needs_setup',
  });
  const liveStockStatus = getStockStatus(
    draft.stock,
    draft.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD,
    draft.trackStock !== false,
  );

  const toggleModelChip = (modelName: string) => {
    const current = draft.compatibleModels;
    const exists = current.some((m) => m.toLowerCase() === modelName.toLowerCase());
    const next = exists
      ? current.filter((m) => m.toLowerCase() !== modelName.toLowerCase())
      : [...current, modelName].slice(0, 20);
    setDraft({ ...draft, compatibleModels: next });
    setModelsInput(next.join(', '));
  };

  const handlePrimaryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImageNotice(null);
    setFormError(null);
    setUploadingPrimary(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const imageUrl = await uploadProductImage(draft.id, dataUrl);
      setDraft((prev) => ({
        ...prev,
        imageUrl,
        imageStatus: 'manual',
        imageAttribution: 'Uploaded by store owner',
      }));
      setImageNotice('Primary product photo uploaded.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Primary image upload failed.');
    } finally {
      setUploadingPrimary(false);
    }
  };

  const handleGalleryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 5);
    e.target.value = '';
    if (files.length === 0) return;
    setImageNotice(null);
    setFormError(null);
    setUploadingGallery(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of files) {
        const dataUrl = await readFileAsDataUrl(file);
        const url = await uploadProductImage(`${draft.id}-gal`, dataUrl);
        uploadedUrls.push(url);
      }
      setDraft((prev) => ({
        ...prev,
        galleryImages: [...(prev.galleryImages || []), ...uploadedUrls].slice(0, 10),
      }));
      setImageNotice(`Added ${uploadedUrls.length} gallery image(s).`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gallery upload failed.');
    } finally {
      setUploadingGallery(false);
    }
  };

  const handleGenerateAiImage = async () => {
    if (!user) return;
    setImageNotice(null);
    setFormError(null);
    setGeneratingAi(true);
    try {
      const token = await user.getIdToken();
      const resp = await fetch('/api/admin/ai/generate-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          productId: draft.id,
          title: draft.title || draft.sku,
          brandName: draft.brandName,
          categoryName: draft.categoryName,
          compatibleModels: draft.compatibleModels,
        }),
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.imageUrl) {
        setFormError(data?.error || 'AI image generation failed.');
        return;
      }
      setDraft((prev) => ({
        ...prev,
        imageUrl: data.imageUrl,
        imageStatus: 'generated',
        imageAttribution: 'Illustrative AI spare-part visual',
      }));
      setImageNotice('Generated new AI illustrative product visual.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'AI generation failed.');
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedSku = draft.sku.trim();
    const trimmedTitle = draft.title.trim();
    if (trimmedSku.length < 2 || trimmedTitle.length < 2) {
      setFormError('SKU and Product Name must be at least 2 characters.');
      return;
    }

    const priceCheck = validateProductPrice(draft.categoryName, draft.price);
    if (!priceCheck.valid) {
      setFormError(priceCheck.error || 'Invalid selling price.');
      return;
    }

    const discountCheck = validateDiscountPrice(
      draft.categoryName,
      priceCheck.normalizedPrice,
      draft.discountPrice,
    );
    if (!discountCheck.valid) {
      setFormError(discountCheck.error || 'Invalid discount price.');
      return;
    }

    const parsedModels = modelsInput
      .split(/[,;|]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);

    setSaving(true);
    try {
      const nextProd: Product = {
        ...draft,
        sku: trimmedSku,
        title: trimmedTitle,
        originalDescription: (draft.originalDescription || trimmedTitle).trim(),
        compatibleModels: parsedModels,
        quality: (draft.quality || 'Standard').trim() || 'Standard',
        price: priceCheck.normalizedPrice,
        discountPrice: discountCheck.normalizedDiscountPrice,
        priceStatus: priceCheck.normalizedPrice !== null ? 'active' : 'needs_setup',
        stock: Math.max(0, Math.round(Number(draft.stock) || 0)),
        lowStockThreshold: Math.max(0, Math.round(Number(draft.lowStockThreshold ?? 2))),
        trackStock: draft.trackStock !== false,
        isActive: draft.isActive !== false,
        warrantyAvailable: Boolean(draft.warrantyAvailable),
        warrantyDuration: draft.warrantyDuration?.trim() || '',
        warranty: draft.warranty?.trim() || '',
      };
      await saveProduct(nextProd, isNew ? 'Admin created spare part' : 'Admin updated spare part');
      onSaved();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="bg-white border-2 border-[#00C9E8] rounded-xl p-6 space-y-6 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h3 className="font-display text-lg font-bold text-[#071629]">
            {isNew ? 'Add New Spare Part' : `Edit Spare Part · ${draft.sku}`}
          </h3>
          {draft.serialNo && (
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-0.5 inline-block mt-1">
              Original PDF Catalog Serial #{draft.serialNo}: {draft.originalDescription}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-600 hover:bg-slate-50"
        >
          Close Form
        </button>
      </div>

      {/* Section 1: Basic Information */}
      <section className="space-y-4">
        <h4 className="text-xs font-bold uppercase tracking-wider text-[#008ea6]">
          1. Basic Information &amp; Compatibility
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div>
            <label htmlFor="prod-sku" className="block text-xs font-medium text-slate-600 mb-1">
              Product SKU / Unique ID *
            </label>
            <input
              id="prod-sku"
              required
              value={draft.sku}
              onChange={(e) => setDraft({ ...draft, sku: e.target.value })}
              className="w-full h-9 px-3 rounded border border-slate-300 font-mono-tabular"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="prod-title" className="block text-xs font-medium text-slate-600 mb-1">
              Product Name *
            </label>
            <input
              id="prod-title"
              required
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder="e.g. Ringer Vivo Y200 / Display Panel Samsung A51"
              className="w-full h-9 px-3 rounded border border-slate-300"
            />
          </div>

          <div>
            <label htmlFor="prod-category" className="block text-xs font-medium text-slate-600 mb-1">
              Category *
            </label>
            <select
              id="prod-category"
              value={draft.categoryId}
              onChange={(e) => {
                const c = categories.find((ct) => ct.id === e.target.value);
                setDraft({
                  ...draft,
                  categoryId: e.target.value,
                  categoryName: c?.name || e.target.value,
                  subcategoryId: undefined,
                  subcategoryName: undefined,
                });
              }}
              className="w-full h-9 px-3 rounded border border-slate-300 bg-white"
            >
              {topCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="prod-subcategory" className="block text-xs font-medium text-slate-600 mb-1">
              Subcategory (if applicable)
            </label>
            <select
              id="prod-subcategory"
              value={draft.subcategoryId || ''}
              onChange={(e) => {
                const sub = subcategories.find((s) => s.id === e.target.value);
                setDraft({
                  ...draft,
                  subcategoryId: sub ? sub.id : undefined,
                  subcategoryName: sub?.name,
                });
              }}
              disabled={subcategories.length === 0}
              className="w-full h-9 px-3 rounded border border-slate-300 bg-white disabled:bg-slate-50"
            >
              <option value="">
                {subcategories.length === 0 ? 'No subcategories defined' : 'Select subcategory (optional)'}
              </option>
              {subcategories.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="prod-brand" className="block text-xs font-medium text-slate-600 mb-1">
              Brand *
            </label>
            <select
              id="prod-brand"
              value={draft.brandId}
              onChange={(e) => {
                const b = brands.find((br) => br.id === e.target.value);
                setDraft({
                  ...draft,
                  brandId: e.target.value,
                  brandName: b?.name || e.target.value,
                });
              }}
              className="w-full h-9 px-3 rounded border border-slate-300 bg-white"
            >
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3 space-y-2">
            <label htmlFor="prod-models" className="block text-xs font-medium text-slate-600">
              Compatible Mobile Models (comma-separated, max 20)
            </label>
            <input
              id="prod-models"
              value={modelsInput}
              onChange={(e) => {
                setModelsInput(e.target.value);
                setDraft({
                  ...draft,
                  compatibleModels: e.target.value
                    .split(/[,;|]+/)
                    .map((s) => s.trim())
                    .filter(Boolean)
                    .slice(0, 20),
                });
              }}
              placeholder="e.g. Vivo Y200, Vivo Y100"
              className="w-full h-9 px-3 rounded border border-slate-300"
            />
            {brandModels.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {brandModels.slice(0, 16).map((m) => {
                  const selected = draft.compatibleModels.some(
                    (cm) => cm.toLowerCase() === m.name.toLowerCase(),
                  );
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleModelChip(m.name)}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors ${
                        selected
                          ? 'bg-[#071629] text-white border-[#071629]'
                          : 'bg-[#F4F6F9] text-slate-700 border-slate-200 hover:border-[#00C9E8]'
                      }`}
                    >
                      {selected ? '✓ ' : '+ '}
                      {m.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="prod-desc" className="block text-xs font-medium text-slate-600 mb-1">
              Product Description
            </label>
            <textarea
              id="prod-desc"
              rows={2}
              value={draft.description || ''}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              placeholder="Technician installation notes, fitment overview, acoustic/flex details..."
              className="w-full p-2.5 rounded border border-slate-300 text-xs"
            />
          </div>

          <div>
            <label htmlFor="prod-specs" className="block text-xs font-medium text-slate-600 mb-1">
              Technical Specifications
            </label>
            <textarea
              id="prod-specs"
              rows={2}
              value={draft.specifications || ''}
              onChange={(e) => setDraft({ ...draft, specifications: e.target.value })}
              placeholder="e.g. 8 Ohm, 1.2W RMS, Adhesive Strip Included"
              className="w-full p-2.5 rounded border border-slate-300 text-xs"
            />
          </div>
        </div>
      </section>

      {/* Section 2: Pricing (Purchase Cost Admin-Only + Selling + Discount) */}
      <section className="space-y-4 border-t border-slate-100 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#008ea6]">
            2. Pricing &amp; Discounts
          </h4>
          {discountPct > 0 && (
            <span className="px-2.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
              Discount {discountPct}% OFF · Final Customer Price: {formatPKR(effectivePrice)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div>
            <label htmlFor="prod-purchase-price" className="block text-xs font-medium text-slate-600 mb-1">
              Purchase Price (Admin-Only Cost PKR)
            </label>
            <input
              id="prod-purchase-price"
              type="number"
              min={0}
              disabled={loadingCost}
              value={draft.purchasePrice ?? ''}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  purchasePrice: e.target.value === '' ? null : Number(e.target.value),
                })
              }
              placeholder={loadingCost ? 'Loading private cost...' : 'Optional private cost'}
              className="w-full h-9 px-3 rounded border border-amber-300 bg-amber-50/40 font-mono-tabular"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Stored privately under owner-only Firestore rules. Never shown publicly.
            </p>
          </div>

          <div>
            <label htmlFor="prod-price" className="block text-xs font-medium text-slate-600 mb-1">
              Selling Price (PKR){' '}
              {draft.categoryName.toLowerCase().includes('ringer') ? `(Min ${RINGER_MIN_PRICE_PKR})` : ''}
            </label>
            <input
              id="prod-price"
              type="number"
              min={0}
              value={draft.price ?? ''}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  price: e.target.value === '' ? null : Number(e.target.value),
                })
              }
              placeholder="Leave blank if pending"
              className="w-full h-9 px-3 rounded border border-slate-300 font-mono-tabular"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Blank price keeps part non-purchasable (Price Pending Setup).
            </p>
          </div>

          <div>
            <label htmlFor="prod-discount-price" className="block text-xs font-medium text-slate-600 mb-1">
              Discount Price (Optional PKR)
            </label>
            <input
              id="prod-discount-price"
              type="number"
              min={0}
              value={draft.discountPrice ?? ''}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  discountPrice: e.target.value === '' ? null : Number(e.target.value),
                })
              }
              placeholder="Must be lower than Selling Price"
              className="w-full h-9 px-3 rounded border border-slate-300 font-mono-tabular"
            />
          </div>
        </div>
      </section>

      {/* Section 3: Inventory & Quality & Warranty */}
      <section className="space-y-4 border-t border-slate-100 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#008ea6]">
            3. Inventory, Quality &amp; Warranty
          </h4>
          <span
            className={`px-2.5 py-0.5 rounded text-[11px] font-bold ${
              liveStockStatus === 'in_stock'
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : liveStockStatus === 'low_stock'
                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                : 'bg-red-50 text-red-700 border border-red-200'
            }`}
          >
            Status: {liveStockStatus === 'in_stock' ? 'In Stock' : liveStockStatus === 'low_stock' ? 'Low Stock' : 'Out of Stock'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-sm">
          <div>
            <label htmlFor="prod-stock" className="block text-xs font-medium text-slate-600 mb-1">
              Available Stock Qty
            </label>
            <input
              id="prod-stock"
              type="number"
              min={0}
              disabled={draft.trackStock === false}
              value={draft.stock}
              onChange={(e) => setDraft({ ...draft, stock: Number(e.target.value) })}
              className="w-full h-9 px-3 rounded border border-slate-300 font-mono-tabular disabled:bg-slate-100"
            />
          </div>
          <div>
            <label htmlFor="prod-low-threshold" className="block text-xs font-medium text-slate-600 mb-1">
              Low Stock Alert Threshold
            </label>
            <input
              id="prod-low-threshold"
              type="number"
              min={0}
              value={draft.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD}
              onChange={(e) => setDraft({ ...draft, lowStockThreshold: Number(e.target.value) })}
              className="w-full h-9 px-3 rounded border border-slate-300 font-mono-tabular"
            />
          </div>
          <div>
            <label htmlFor="prod-quality" className="block text-xs font-medium text-slate-600 mb-1">
              Quality Grade / Variant
            </label>
            {customQualityMode ? (
              <div className="flex gap-1.5">
                <input
                  id="prod-quality"
                  value={draft.quality}
                  onChange={(e) => setDraft({ ...draft, quality: e.target.value })}
                  placeholder="Custom quality..."
                  className="w-full h-9 px-2.5 rounded border border-slate-300 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    setCustomQualityMode(false);
                    setDraft({ ...draft, quality: 'Standard' });
                  }}
                  className="px-2 rounded border text-[11px] text-slate-600"
                >
                  Preset
                </button>
              </div>
            ) : (
              <div className="flex gap-1.5">
                <select
                  id="prod-quality"
                  value={draft.quality}
                  onChange={(e) => setDraft({ ...draft, quality: e.target.value })}
                  className="w-full h-9 px-2.5 rounded border border-slate-300 bg-white text-xs"
                >
                  {QUALITY_PRESETS.map((q) => (
                    <option key={q} value={q}>
                      {q}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setCustomQualityMode(true)}
                  className="px-2 rounded border text-[11px] text-[#008ea6] font-semibold whitespace-nowrap"
                >
                  Custom
                </button>
              </div>
            )}
          </div>
          <div className="flex items-end pb-1.5">
            <label className="flex items-center gap-2 text-xs font-semibold text-[#071629] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.trackStock !== false}
                onChange={(e) => setDraft({ ...draft, trackStock: e.target.checked })}
              />
              <span>Manage Stock Qty</span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm items-center">
          <label className="flex items-center gap-2 text-xs font-semibold text-[#071629] cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(draft.warrantyAvailable)}
              onChange={(e) => setDraft({ ...draft, warrantyAvailable: e.target.checked })}
            />
            <span>Warranty Available</span>
          </label>
          <div>
            <label htmlFor="prod-warranty-duration" className="block text-xs font-medium text-slate-600 mb-1">
              Warranty Duration
            </label>
            <input
              id="prod-warranty-duration"
              value={draft.warrantyDuration || ''}
              onChange={(e) => setDraft({ ...draft, warrantyDuration: e.target.value })}
              placeholder="e.g. 7 Days Counter Check / 1 Month"
              className="w-full h-9 px-3 rounded border border-slate-300 text-xs"
            />
          </div>
          <div>
            <label htmlFor="prod-warranty-notes" className="block text-xs font-medium text-slate-600 mb-1">
              Warranty Description / Terms
            </label>
            <input
              id="prod-warranty-notes"
              value={draft.warranty || ''}
              onChange={(e) => setDraft({ ...draft, warranty: e.target.value })}
              placeholder="Must retain seal intact before pasting"
              className="w-full h-9 px-3 rounded border border-slate-300 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 pt-1 text-xs font-medium">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.isActive !== false}
              onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })}
            />
            <span>Active (Visible on Storefront)</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(draft.isFeatured)}
              onChange={(e) => setDraft({ ...draft, isFeatured: e.target.checked })}
            />
            <span>Featured Spare Part</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(draft.needsReview)}
              onChange={(e) => setDraft({ ...draft, needsReview: e.target.checked })}
            />
            <span>Flagged for Review</span>
          </label>
          {draft.needsReview && (
            <input
              value={draft.reviewReason || ''}
              onChange={(e) => setDraft({ ...draft, reviewReason: e.target.value })}
              placeholder="Review reason..."
              className="h-8 px-2.5 rounded border border-amber-300 text-xs flex-1 min-w-[200px]"
            />
          )}
        </div>
      </section>

      {/* Section 4: Product Images & Gallery */}
      <section className="space-y-4 border-t border-slate-100 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#008ea6]">
            4. Product Images &amp; Gallery
          </h4>
          {imageNotice && <span className="text-xs text-emerald-700 font-semibold">{imageNotice}</span>}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Primary Image */}
          <div className="p-4 rounded-lg border border-slate-200 bg-[#F4F6F9] space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold text-[#071629]">
              <span>Primary Product Photo</span>
              <span className="text-[11px] font-normal text-slate-500">Status: {draft.imageStatus}</span>
            </div>
            <div className="flex items-center gap-4">
              {draft.imageUrl ? (
                <img
                  src={draft.imageUrl}
                  alt={draft.title || 'Primary product preview'}
                  className="w-24 h-20 object-cover rounded border border-slate-300 bg-white shrink-0"
                />
              ) : (
                <div className="w-24 h-20 rounded border border-dashed border-slate-300 bg-white flex items-center justify-center text-[11px] text-slate-400 shrink-0">
                  No Image
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <label className="px-3 py-1.5 rounded bg-[#071629] text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-[#00C9E8]" />
                  <span>{uploadingPrimary ? 'Uploading...' : 'Upload Photo'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handlePrimaryUpload(e)}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  disabled={generatingAi}
                  onClick={() => void handleGenerateAiImage()}
                  className="px-3 py-1.5 rounded bg-white border border-slate-300 text-[#071629] text-xs font-semibold inline-flex items-center gap-1.5 hover:border-[#00C9E8]"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#008ea6]" />
                  <span>{generatingAi ? 'Generating...' : 'Generate AI'}</span>
                </button>
                {draft.imageUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        imageUrl: undefined,
                        imageStatus: 'fallback',
                        imageAttribution: undefined,
                      })
                    }
                    className="px-2.5 py-1.5 rounded border border-red-200 text-red-700 text-xs hover:bg-red-50 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Gallery Images */}
          <div className="p-4 rounded-lg border border-slate-200 bg-[#F4F6F9] space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold text-[#071629]">
              <span>Additional Gallery Images ({(draft.galleryImages || []).length}/10)</span>
              <label className="px-2.5 py-1 rounded bg-white border border-slate-300 text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 hover:border-[#00C9E8]">
                <ImagePlus className="w-3.5 h-3.5 text-[#008ea6]" />
                <span>{uploadingGallery ? 'Uploading...' : 'Add Gallery'}</span>
                <input
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleGalleryUpload(e)}
                  className="hidden"
                />
              </label>
            </div>
            {(draft.galleryImages || []).length === 0 ? (
              <p className="text-[11px] text-slate-500">
                Upload extra angles, flex connectors, or packaging photos (PNG/JPEG/WebP, max 4MB each).
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {(draft.galleryImages || []).map((url, idx) => (
                  <div key={`${url}-${idx}`} className="relative group border border-slate-300 rounded bg-white p-1">
                    <img src={url} alt={`Gallery ${idx + 1}`} className="w-14 h-14 object-cover rounded" />
                    <div className="flex justify-center gap-1 mt-1">
                      <button
                        type="button"
                        title="Set as Primary"
                        onClick={() => {
                          const prevPrimary = draft.imageUrl;
                          const nextGallery = (draft.galleryImages || []).filter((_, i) => i !== idx);
                          if (prevPrimary) nextGallery.unshift(prevPrimary);
                          setDraft({
                            ...draft,
                            imageUrl: url,
                            imageStatus: 'manual',
                            galleryImages: nextGallery.slice(0, 10),
                          });
                        }}
                        className="text-[10px] text-[#008ea6] font-semibold hover:underline inline-flex items-center"
                      >
                        <Star className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        title="Remove"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            galleryImages: (draft.galleryImages || []).filter((_, i) => i !== idx),
                          })
                        }
                        className="text-[10px] text-red-600 hover:underline inline-flex items-center"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Section 5: Stock Adjustment History (for existing products) */}
      {!isNew && productMovements.length > 0 && (
        <section className="space-y-2 border-t border-slate-100 pt-4">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <History className="w-3.5 h-3.5" />
            <span>Recent Stock Adjustments ({productMovements.length})</span>
          </h4>
          <div className="bg-[#F4F6F9] rounded-lg border border-slate-200 divide-y divide-slate-200 text-[11px]">
            {productMovements.map((mv) => (
              <div key={mv.id} className="px-3 py-1.5 flex items-center justify-between gap-4">
                <span>
                  <strong>{mv.delta >= 0 ? `+${mv.delta}` : mv.delta}</strong> ({mv.previousStock} &rarr; {mv.newStock}) · {mv.reason}
                </span>
                <span className="font-mono-tabular text-slate-500">
                  {typeof mv.createdAt === 'string' ? mv.createdAt.slice(0, 16).replace('T', ' ') : 'Logged'}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {formError && (
        <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <span>{formError}</span>
        </div>
      )}

      <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="px-6 py-2 rounded-lg bg-[#071629] text-white text-xs font-semibold hover:bg-[#0e294a] disabled:opacity-50"
        >
          {saving ? 'Saving Product...' : isNew ? 'Create Spare Part' : 'Save Changes'}
        </button>
      </div>
    </form>
  );
};
