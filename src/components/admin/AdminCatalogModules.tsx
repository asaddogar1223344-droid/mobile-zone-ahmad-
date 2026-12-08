import React, { useMemo, useState } from 'react';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Info,
  Plus,
  RefreshCw,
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
  parseAndValidateBulkRows,
  RINGER_MIN_PRICE_PKR,
  searchAndFilterProducts,
  slugify,
  validateProductPrice,
  type BulkImportRowInput,
} from '../../lib/catalogRules';
import type { Brand, Category, DeviceModel, Product, SearchSortMode, StockStatus } from '../../lib/types';
import { AdminProductForm } from './AdminProductForm';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

// --- 2. COMPLETE PRODUCTS MANAGEMENT ---
export const AdminProductsModule: React.FC = () => {
  const {
    products,
    brands,
    categories,
    saveProduct,
    bulkUpdateProducts,
    duplicateProduct,
    deleteProduct,
  } = useStore();

  const [search, setSearch] = useState('');
  const [filterBrandId, setFilterBrandId] = useState('');
  const [filterCategoryId, setFilterCategoryId] = useState('');
  const [filterActive, setFilterActive] = useState<'all' | 'active' | 'inactive'>('all');
  const [filterStock, setFilterStock] = useState<'all' | StockStatus>('all');
  const [filterPriceStatus, setFilterPriceStatus] = useState<'all' | 'active' | 'needs_setup'>('all');
  const [filterFlagged, setFilterFlagged] = useState(false);
  const [sortMode, setSortMode] = useState<SearchSortMode>('serial_asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const [editing, setEditing] = useState<Product | null>(null);
  const [editingIsNew, setEditingIsNew] = useState(false);
  const [confirmDeleteProduct, setConfirmDeleteProduct] = useState<Product | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Bulk toolbar states
  const [bulkCatId, setBulkCatId] = useState(categories[0]?.id || 'ringer');
  const [bulkPriceInput, setBulkPriceInput] = useState('');
  const [bulkStockInput, setBulkStockInput] = useState('');
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const filtered = useMemo(() => {
    const pre = products.filter((p) => {
      if (filterFlagged && !p.needsReview) return false;
      if (filterActive === 'active' && p.isActive === false) return false;
      if (filterActive === 'inactive' && p.isActive !== false) return false;
      if (filterPriceStatus === 'active' && (p.price === null || p.priceStatus !== 'active')) return false;
      if (filterPriceStatus === 'needs_setup' && p.price !== null && p.priceStatus === 'active') return false;
      return true;
    });
    return searchAndFilterProducts(pre, {
      q: search,
      brandId: filterBrandId || undefined,
      categoryId: filterCategoryId || undefined,
      stockStatus: filterStock === 'all' ? undefined : filterStock,
      includeInactive: true,
      sort: sortMode,
      page: 1,
      pageSize: 1000,
    }).items;
  }, [
    filterActive,
    filterBrandId,
    filterCategoryId,
    filterFlagged,
    filterPriceStatus,
    filterStock,
    products,
    search,
    sortMode,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const startNewProduct = () => {
    const firstBrand = brands[0];
    const firstCat = categories.find((c) => !c.parentId) || categories[0];
    setEditingIsNew(true);
    setEditing({
      id: `prod-${Date.now()}`,
      sku: `MZ-PRT-${String(products.length + 1).padStart(3, '0')}`,
      title: '',
      originalDescription: '',
      brandId: firstBrand?.id || 'vivo',
      brandName: firstBrand?.name || 'Vivo',
      categoryId: firstCat?.id || 'ringer',
      categoryName: firstCat?.name || 'Ringer',
      subcategoryId: undefined,
      compatibleModels: [],
      quality: 'Standard',
      purchasePrice: null,
      price: null,
      discountPrice: null,
      priceStatus: 'needs_setup',
      stock: 0,
      lowStockThreshold: DEFAULT_LOW_STOCK_THRESHOLD,
      trackStock: true,
      isActive: true,
      warrantyAvailable: false,
      warrantyDuration: '',
      warranty: '',
      description: '',
      specifications: '',
      imageStatus: 'fallback',
      galleryImages: [],
      isFeatured: false,
      needsReview: false,
      salesCount: 0,
      viewCount: 0,
    });
  };

  const toggleRowSelection = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectPage = () => {
    const pageIds = paged.map((p) => p.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const selectedProducts = useMemo(
    () => products.filter((p) => selectedIds.includes(p.id)),
    [products, selectedIds],
  );

  const runBulkAction = async (
    reason: string,
    mapper: (p: Product) => Product,
    successText: string,
  ) => {
    if (selectedProducts.length === 0) return;
    setBulkBusy(true);
    setBulkError(null);
    setBulkNotice(null);
    try {
      await bulkUpdateProducts(selectedProducts.map((p) => ({ product: mapper(p), reason })));
      setBulkNotice(successText);
      setSelectedIds([]);
    } catch (err) {
      setBulkError(err instanceof Error ? err.message : 'Bulk update failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkPrice = async () => {
    if (!bulkPriceInput.trim()) return;
    const num = Number(bulkPriceInput);
    if (!Number.isFinite(num) || num <= 0) {
      setBulkError('Enter a valid positive PKR selling price.');
      return;
    }
    for (const p of selectedProducts) {
      const check = validateProductPrice(p.categoryName, num);
      if (!check.valid) {
        setBulkError(`${p.sku}: ${check.error}`);
        return;
      }
    }
    await runBulkAction(
      'Bulk owner price update',
      (p) => ({
        ...p,
        price: Math.round(num),
        discountPrice: p.discountPrice && p.discountPrice < Math.round(num) ? p.discountPrice : null,
        priceStatus: 'active',
      }),
      `Updated selling price to PKR ${Math.round(num)} for ${selectedProducts.length} product(s).`,
    );
    setBulkPriceInput('');
  };

  const handleBulkStock = async () => {
    if (!bulkStockInput.trim()) return;
    const qty = Number(bulkStockInput);
    if (!Number.isInteger(qty) || qty < 0) {
      setBulkError('Stock quantity must be a non-negative integer.');
      return;
    }
    await runBulkAction(
      'Bulk owner stock update',
      (p) => ({ ...p, stock: qty }),
      `Set stock quantity to ${qty} for ${selectedProducts.length} product(s).`,
    );
    setBulkStockInput('');
  };

  const exportProductsList = (list: Product[], format: 'csv' | 'xlsx') => {
    const rows = list.map((p) => ({
      serialNo: p.serialNo ?? '',
      sku: p.sku,
      title: p.title,
      originalDescription: p.originalDescription,
      brandName: p.brandName,
      categoryName: p.categoryName,
      subcategoryName: p.subcategoryName || '',
      compatibleModels: p.compatibleModels.join('; '),
      quality: p.quality,
      price: p.price ?? '',
      discountPrice: p.discountPrice ?? '',
      stock: p.stock,
      lowStockThreshold: p.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD,
      isActive: p.isActive !== false ? 'true' : 'false',
      isFeatured: p.isFeatured ? 'true' : 'false',
      warrantyAvailable: p.warrantyAvailable ? 'true' : 'false',
      warrantyDuration: p.warrantyDuration || '',
    }));
    if (format === 'csv') {
      const csv = Papa.unparse(rows);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mobile-zone-products-${list.length}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } else {
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Products');
      XLSX.writeFile(wb, `mobile-zone-products-${list.length}.xlsx`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#071629]">
            Product Management ({products.length})
          </h2>
          <p className="text-xs text-slate-600">
            Manage all mobile spare parts dynamically. Ringer selling &amp; discount prices remain strictly &ge; PKR {RINGER_MIN_PRICE_PKR}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => exportProductsList(filtered, 'csv')}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => exportProductsList(filtered, 'xlsx')}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={startNewProduct}
            className="px-4 py-2 rounded-lg bg-[#071629] text-white text-xs font-semibold flex items-center gap-2 hover:bg-[#0e294a]"
          >
            <Plus className="w-4 h-4 text-[#00C9E8]" />
            <span>Add New Product</span>
          </button>
        </div>
      </div>

      {/* Filters & Sort */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search SKU, title, model, PDF desc..."
            className="h-9 px-3 rounded-lg border border-slate-300 lg:col-span-2"
          />
          <select
            value={filterCategoryId}
            onChange={(e) => {
              setFilterCategoryId(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by category"
            className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={filterBrandId}
            onChange={(e) => {
              setFilterBrandId(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by brand"
            className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
          >
            <option value="">All Brands</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <select
            value={filterStock}
            onChange={(e) => {
              setFilterStock(e.target.value as 'all' | StockStatus);
              setPage(1);
            }}
            aria-label="Filter by stock status"
            className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
          >
            <option value="all">All Stock Statuses</option>
            <option value="in_stock">In Stock</option>
            <option value="low_stock">Low Stock</option>
            <option value="out_of_stock">Out of Stock</option>
          </select>
          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SearchSortMode)}
            aria-label="Sort products"
            className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white"
          >
            <option value="serial_asc">Sort: Default / PDF Serial</option>
            <option value="newest">Sort: Recently Updated</option>
            <option value="featured">Sort: Featured First</option>
            <option value="price_asc">Sort: Price Low &rarr; High</option>
            <option value="price_desc">Sort: Price High &rarr; Low</option>
            <option value="name_asc">Sort: Name A–Z</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs pt-1 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-4">
            <select
              value={filterActive}
              onChange={(e) => {
                setFilterActive(e.target.value as 'all' | 'active' | 'inactive');
                setPage(1);
              }}
              aria-label="Filter active status"
              className="h-8 px-2.5 rounded border border-slate-300 bg-white"
            >
              <option value="all">Status: All</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive Only</option>
            </select>
            <select
              value={filterPriceStatus}
              onChange={(e) => {
                setFilterPriceStatus(e.target.value as 'all' | 'active' | 'needs_setup');
                setPage(1);
              }}
              aria-label="Filter price setup"
              className="h-8 px-2.5 rounded border border-slate-300 bg-white"
            >
              <option value="all">Pricing: All</option>
              <option value="active">Priced</option>
              <option value="needs_setup">Price Pending Setup</option>
            </select>
            <label className="flex items-center gap-1.5 font-medium text-[#071629] cursor-pointer">
              <input
                type="checkbox"
                checked={filterFlagged}
                onChange={(e) => {
                  setFilterFlagged(e.target.checked);
                  setPage(1);
                }}
              />
              <span>Review Flagged Only</span>
            </label>
          </div>
          <div className="flex items-center gap-2 text-slate-600">
            <span>Showing {filtered.length} matching item(s)</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              aria-label="Rows per page"
              className="h-8 px-2 rounded border border-slate-300 bg-white font-mono-tabular"
            >
              <option value={15}>15 / page</option>
              <option value={30}>30 / page</option>
              <option value={50}>50 / page</option>
            </select>
          </div>
        </div>
      </div>

      {/* Add / Edit Form */}
      {editing && (
        <AdminProductForm
          key={`${editing.id}-${editingIsNew ? 'new' : 'edit'}`}
          initialProduct={editing}
          isNew={editingIsNew}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setBulkNotice('Product saved and synced with catalog.');
          }}
        />
      )}

      {/* Bulk Actions Toolbar */}
      {selectedIds.length > 0 && (
        <div className="bg-[#071629] text-white rounded-xl p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-semibold">
              {selectedIds.length} product(s) selected
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() =>
                  void runBulkAction(
                    'Bulk activate',
                    (p) => ({ ...p, isActive: true }),
                    `Activated ${selectedProducts.length} product(s).`,
                  )
                }
                className="px-3 py-1.5 rounded bg-emerald-600 font-semibold hover:bg-emerald-500 disabled:opacity-50"
              >
                Activate
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() =>
                  void runBulkAction(
                    'Bulk deactivate',
                    (p) => ({ ...p, isActive: false }),
                    `Deactivated ${selectedProducts.length} product(s).`,
                  )
                }
                className="px-3 py-1.5 rounded bg-slate-600 font-semibold hover:bg-slate-500 disabled:opacity-50"
              >
                Deactivate
              </button>
              <button
                type="button"
                onClick={() => exportProductsList(selectedProducts, 'csv')}
                className="px-3 py-1.5 rounded bg-white/10 border border-white/20 font-semibold hover:bg-white/20"
              >
                Export Selected CSV
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="px-2.5 py-1.5 rounded text-slate-300 hover:text-white"
              >
                Clear Selection
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-2 border-t border-white/10">
            <div className="flex gap-1.5">
              <select
                value={bulkCatId}
                onChange={(e) => setBulkCatId(e.target.value)}
                className="flex-1 h-8 px-2 rounded bg-white text-[#071629]"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => {
                  const target = categories.find((c) => c.id === bulkCatId);
                  if (!target) return;
                  void runBulkAction(
                    'Bulk assign category',
                    (p) => ({ ...p, categoryId: target.id, categoryName: target.name }),
                    `Assigned ${selectedProducts.length} product(s) to ${target.name}.`,
                  );
                }}
                className="px-3 h-8 rounded bg-[#00C9E8] text-[#071629] font-bold"
              >
                Assign Cat
              </button>
            </div>
            <div className="flex gap-1.5">
              <input
                type="number"
                min={1}
                value={bulkPriceInput}
                onChange={(e) => setBulkPriceInput(e.target.value)}
                placeholder="Bulk Price PKR"
                className="flex-1 h-8 px-2.5 rounded bg-white text-[#071629] font-mono-tabular"
              />
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void handleBulkPrice()}
                className="px-3 h-8 rounded bg-[#D6AD55] text-[#071629] font-bold"
              >
                Set Price
              </button>
            </div>
            <div className="flex gap-1.5">
              <input
                type="number"
                min={0}
                value={bulkStockInput}
                onChange={(e) => setBulkStockInput(e.target.value)}
                placeholder="Bulk Stock Qty"
                className="flex-1 h-8 px-2.5 rounded bg-white text-[#071629] font-mono-tabular"
              />
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void handleBulkStock()}
                className="px-3 h-8 rounded bg-white text-[#071629] font-bold"
              >
                Set Stock
              </button>
            </div>
          </div>
        </div>
      )}

      {bulkError && (
        <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
          {bulkError}
        </div>
      )}
      {bulkNotice && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{bulkNotice}</span>
          <button type="button" onClick={() => setBulkNotice(null)} className="underline text-[11px]">
            Dismiss
          </button>
        </div>
      )}

      {/* Delete Confirmation Banner */}
      {confirmDeleteProduct && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-300 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5 text-red-900">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <div>
              <div className="font-bold">
                Confirm Deletion: {confirmDeleteProduct.title} ({confirmDeleteProduct.sku})
              </div>
              {confirmDeleteProduct.serialNo && (
                <div className="mt-0.5 text-red-700">
                  Warning: This is PDF Serial #{confirmDeleteProduct.serialNo} from Ringer Stock.pdf. Prefer deactivating instead of permanent deletion if you may need historical SKU records.
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmDeleteProduct(null)}
              className="px-3 py-1.5 rounded bg-white border border-slate-300 font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                void deleteProduct(confirmDeleteProduct.id);
                setConfirmDeleteProduct(null);
              }}
              className="px-3 py-1.5 rounded bg-red-700 text-white font-bold hover:bg-red-800"
            >
              Confirm Permanent Delete
            </button>
          </div>
        </div>
      )}

      {/* Products Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-[#F4F6F9] border-b border-slate-200 text-slate-600">
            <tr>
              <th className="p-3 w-8">
                <input
                  type="checkbox"
                  aria-label="Select all visible products"
                  checked={paged.length > 0 && paged.every((p) => selectedIds.includes(p.id))}
                  onChange={toggleSelectPage}
                />
              </th>
              <th className="p-3">SKU</th>
              <th className="p-3">Product / Compatibility</th>
              <th className="p-3">Brand · Category</th>
              <th className="p-3 text-right">Price (PKR)</th>
              <th className="p-3 text-right">Stock</th>
              <th className="p-3 text-center">Visibility</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {paged.map((p) => {
              const status = getStockStatus(p.stock, p.lowStockThreshold, p.trackStock !== false);
              const effPrice = getEffectivePrice(p);
              const discPct = calculateDiscountPercent(p.price, p.discountPrice);
              const active = p.isActive !== false;
              return (
                <tr key={p.id} className={`hover:bg-[#F4F6F9]/60 ${!active ? 'opacity-65 bg-slate-50/70' : ''}`}>
                  <td className="p-3">
                    <input
                      type="checkbox"
                      aria-label={`Select ${p.title}`}
                      checked={selectedIds.includes(p.id)}
                      onChange={() => toggleRowSelection(p.id)}
                    />
                  </td>
                  <td className="p-3 font-mono-tabular whitespace-nowrap">
                    <div>{p.sku}</div>
                    {p.needsReview && (
                      <span title={p.reviewReason} className="text-[10px] text-amber-700 inline-flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" /> Review
                      </span>
                    )}
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-2.5">
                      {p.imageUrl ? (
                        <img
                          src={p.imageUrl}
                          alt={p.title}
                          className="w-9 h-9 rounded object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded bg-[#F4F6F9] border border-slate-200 flex items-center justify-center text-[10px] font-mono-tabular text-slate-400 shrink-0">
                          {p.categoryName.slice(0, 3).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-[#071629] flex items-center gap-1.5">
                          <span className="truncate max-w-[260px]">{p.title}</span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-medium text-slate-600 shrink-0">
                            {p.quality}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[300px]">
                          {p.originalDescription !== p.title ? `PDF: ${p.originalDescription} · ` : ''}
                          {p.compatibleModels.slice(0, 2).join(', ')}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    <div className="font-medium text-[#071629]">{p.brandName}</div>
                    <div className="text-[11px] text-slate-500">
                      {p.categoryName}
                      {p.subcategoryName ? ` / ${p.subcategoryName}` : ''}
                    </div>
                  </td>
                  <td className="p-3 text-right font-mono-tabular whitespace-nowrap">
                    {discPct > 0 ? (
                      <div>
                        <div className="font-bold text-emerald-700">{formatPKR(effPrice)}</div>
                        <div className="text-[10px] text-slate-400 line-through">{formatPKR(p.price)}</div>
                      </div>
                    ) : (
                      <span>{formatPKR(p.price)}</span>
                    )}
                  </td>
                  <td className="p-3 text-right whitespace-nowrap">
                    <div className="font-mono-tabular font-semibold">
                      {p.trackStock === false ? 'Unlimited' : p.stock}
                    </div>
                    <div
                      className={`text-[10px] font-semibold ${
                        status === 'in_stock'
                          ? 'text-emerald-700'
                          : status === 'low_stock'
                          ? 'text-amber-700'
                          : 'text-red-600'
                      }`}
                    >
                      {status === 'in_stock' ? 'In Stock' : status === 'low_stock' ? 'Low Stock' : 'Out of Stock'}
                    </div>
                  </td>
                  <td className="p-3 text-center whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void saveProduct({ ...p, isActive: !active }, active ? 'Deactivate product' : 'Activate product')}
                        title={active ? 'Click to deactivate' : 'Click to activate'}
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold inline-flex items-center gap-1 ${
                          active
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {active ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                        <span>{active ? 'Active' : 'Hidden'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void saveProduct({ ...p, isFeatured: !p.isFeatured }, 'Toggle featured')}
                        aria-label={`Toggle featured for ${p.title}`}
                        title={p.isFeatured ? 'Featured on homepage' : 'Mark as featured'}
                        className={`p-1 rounded border ${
                          p.isFeatured
                            ? 'bg-[#D6AD55]/20 border-[#D6AD55] text-[#9b7621]'
                            : 'border-slate-200 text-slate-400 hover:text-[#071629]'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${p.isFeatured ? 'fill-[#D6AD55]' : ''}`} />
                      </button>
                    </div>
                  </td>
                  <td className="p-3 text-right whitespace-nowrap space-x-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingIsNew(false);
                        setEditing(p);
                      }}
                      className="text-[#008ea6] font-semibold hover:underline inline-flex items-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      title={`Duplicate ${p.sku}`}
                      aria-label={`Duplicate ${p.title}`}
                      onClick={() => void duplicateProduct(p)}
                      className="text-slate-600 hover:text-[#071629] inline-flex items-center"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title={`Delete ${p.sku}`}
                      aria-label={`Delete ${p.title}`}
                      onClick={() => setConfirmDeleteProduct(p)}
                      className="text-slate-500 hover:text-red-600 inline-flex items-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs">
          <span className="font-mono-tabular text-slate-500">
            Page {safePage} of {totalPages} ({filtered.length} products)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded border bg-white disabled:opacity-40"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 rounded border bg-white disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// --- 3. BRANDS MANAGEMENT ---
export const AdminBrandsModule: React.FC = () => {
  const { brands, models, products, saveBrand, deleteBrand } = useStore();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [editingBrand, setEditingBrand] = useState<Brand | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Brand | null>(null);

  const sortedBrands = useMemo(
    () => [...brands].sort((a, b) => a.displayOrder - b.displayOrder),
    [brands],
  );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const slug = slugify(name);
    const brand: Brand = {
      id: slug,
      name: name.trim(),
      slug,
      description: description.trim(),
      isVisible: true,
      displayOrder: brands.length + 1,
    };
    await saveBrand(brand);
    setName('');
    setDescription('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-[#071629]">Brands Management ({brands.length})</h2>
        <p className="text-xs text-slate-600">
          Manage smartphone brands, display order, visibility, and inspect linked models and spare parts.
        </p>
      </div>

      <form onSubmit={(e) => void handleAdd(e)} className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New Brand Name (e.g. OnePlus)"
          className="h-9 px-3 rounded border border-slate-300 text-sm"
        />
        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Short description..."
          className="h-9 px-3 rounded border border-slate-300 text-sm"
        />
        <button type="submit" className="h-9 px-4 rounded bg-[#071629] text-white text-xs font-semibold">
          Add Brand
        </button>
      </form>

      {confirmDelete && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-300 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="text-red-900">
            <strong>Delete Brand "{confirmDelete.name}"?</strong>{' '}
            {products.filter((p) => p.brandId === confirmDelete.id).length} spare part(s) and{' '}
            {models.filter((m) => m.brandId === confirmDelete.id).length} model(s) currently link to this brand. Reassign or hide instead of deleting if parts remain in stock.
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmDelete(null)}
              className="px-3 py-1.5 rounded bg-white border border-slate-300 font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                void deleteBrand(confirmDelete.id);
                setConfirmDelete(null);
              }}
              className="px-3 py-1.5 rounded bg-red-700 text-white font-bold"
            >
              Confirm Delete Brand
            </button>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {sortedBrands.map((b) => {
          const prodCount = products.filter((p) => p.brandId === b.id).length;
          const modCount = models.filter((m) => m.brandId === b.id).length;
          const isEditing = editingBrand?.id === b.id;

          return (
            <div key={b.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-sm">
              {isEditing && editingBrand ? (
                <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    value={editingBrand.name}
                    onChange={(e) => setEditingBrand({ ...editingBrand, name: e.target.value })}
                    className="h-8 px-2.5 rounded border border-slate-300 text-xs font-semibold"
                  />
                  <input
                    value={editingBrand.description || ''}
                    onChange={(e) => setEditingBrand({ ...editingBrand, description: e.target.value })}
                    className="h-8 px-2.5 rounded border border-slate-300 text-xs"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      value={editingBrand.displayOrder}
                      onChange={(e) =>
                        setEditingBrand({ ...editingBrand, displayOrder: Number(e.target.value) || 0 })
                      }
                      aria-label="Brand display order"
                      className="w-16 h-8 px-2 rounded border border-slate-300 text-xs font-mono-tabular"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        void saveBrand(editingBrand);
                        setEditingBrand(null);
                      }}
                      className="px-3 h-8 rounded bg-[#071629] text-white text-xs font-semibold"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingBrand(null)}
                      className="px-2 h-8 text-xs text-slate-500"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="font-semibold text-[#071629] flex items-center gap-2">
                    <span>{b.name}</span>
                    <span className="text-[11px] font-mono-tabular text-slate-400">#{b.displayOrder}</span>
                  </div>
                  <div className="text-xs text-slate-500">
                    {b.description || 'Smartphone spare parts'} ·{' '}
                    <span className="font-mono-tabular">{modCount} models · {prodCount} parts</span>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-3 text-xs shrink-0">
                <button
                  type="button"
                  onClick={() => setEditingBrand(b)}
                  className="text-[#008ea6] font-semibold hover:underline"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => void saveBrand({ ...b, isVisible: !b.isVisible })}
                  className={`px-2.5 py-1 rounded border ${
                    b.isVisible ? 'border-emerald-300 text-emerald-700' : 'border-slate-300 text-slate-500'
                  }`}
                >
                  {b.isVisible ? 'Active' : 'Hidden'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(b)}
                  className="text-red-600 hover:underline"
                >
                  Delete
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// --- 4. MODELS MANAGEMENT (Latest, Popular & Active Controls) ---
export const AdminModelsModule: React.FC = () => {
  const { models, brands, products, saveModel, deleteModel } = useStore();
  const [search, setSearch] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [newName, setNewName] = useState('');
  const [newBrandId, setNewBrandId] = useState(brands[0]?.id || 'vivo');
  const [newSeries, setNewSeries] = useState('');
  const [editingModel, setEditingModel] = useState<DeviceModel | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<DeviceModel | null>(null);

  const filtered = useMemo(() => {
    return models
      .filter((m) => {
        if (brandFilter && m.brandId !== brandFilter) return false;
        if (search.trim()) {
          return `${m.name} ${m.brandName} ${m.series || ''}`.toLowerCase().includes(search.toLowerCase());
        }
        return true;
      })
      .sort((a, b) => (a.displayOrder ?? 9999) - (b.displayOrder ?? 9999) || a.name.localeCompare(b.name));
  }, [brandFilter, models, search]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const brand = brands.find((b) => b.id === newBrandId);
    const slug = slugify(newName);
    const model: DeviceModel = {
      id: `model-${slug}`,
      brandId: newBrandId,
      brandName: brand?.name || newBrandId,
      name: newName.trim(),
      slug,
      series: newSeries.trim() || undefined,
      displayOrder: models.length + 1,
      isLatest: true,
      isPopular: false,
      isVisible: true,
      viewCount: 0,
    };
    await saveModel(model);
    setNewName('');
    setNewSeries('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-[#071629]">
          Models &amp; Featured Controls ({models.length})
        </h2>
        <p className="text-xs text-slate-600">
          Manage Latest Models, Popular Models, ordering, series tags, and visibility per brand.
        </p>
      </div>

      <form onSubmit={(e) => void handleAdd(e)} className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <select
          value={newBrandId}
          onChange={(e) => setNewBrandId(e.target.value)}
          className="h-9 px-3 rounded border border-slate-300 text-sm bg-white"
        >
          {brands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <input
          required
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Model Name (e.g. Vivo V30)"
          className="h-9 px-3 rounded border border-slate-300 text-sm"
        />
        <input
          value={newSeries}
          onChange={(e) => setNewSeries(e.target.value)}
          placeholder="Series (optional, e.g. Y Series)"
          className="h-9 px-3 rounded border border-slate-300 text-sm"
        />
        <button type="submit" className="h-9 px-4 rounded bg-[#071629] text-white text-xs font-semibold">
          Add Model
        </button>
      </form>

      <div className="flex flex-wrap gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter models..."
          className="flex-1 min-w-[200px] h-9 px-3 rounded-lg border border-slate-300 text-sm bg-white"
        />
        <select
          value={brandFilter}
          onChange={(e) => setBrandFilter(e.target.value)}
          aria-label="Filter models by brand"
          className="h-9 px-3 rounded-lg border border-slate-300 text-sm bg-white"
        >
          <option value="">All Brands</option>
          {brands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>

      {confirmDelete && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-300 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="text-red-900">
            <strong>Delete Model "{confirmDelete.name}"?</strong>{' '}
            {
              products.filter((p) =>
                p.compatibleModels.some((cm) => cm.toLowerCase() === confirmDelete.name.toLowerCase()),
              ).length
            }{' '}
            spare part(s) list this model as compatible.
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmDelete(null)}
              className="px-3 py-1.5 rounded bg-white border border-slate-300 font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                void deleteModel(confirmDelete.id);
                setConfirmDelete(null);
              }}
              className="px-3 py-1.5 rounded bg-red-700 text-white font-bold"
            >
              Confirm Delete
            </button>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-[#F4F6F9] border-b border-slate-200">
            <tr>
              <th className="p-3">Order</th>
              <th className="p-3">Model</th>
              <th className="p-3">Brand</th>
              <th className="p-3">Linked Parts</th>
              <th className="p-3">Latest</th>
              <th className="p-3">Popular</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.slice(0, 80).map((m) => {
              const linkedParts = products.filter(
                (p) =>
                  p.compatibleModels.some((cm) => slugify(cm) === m.slug) ||
                  slugify(p.originalDescription).includes(m.slug),
              ).length;
              const isEditing = editingModel?.id === m.id;

              return (
                <tr key={m.id}>
                  <td className="p-3 font-mono-tabular">
                    {isEditing && editingModel ? (
                      <input
                        type="number"
                        value={editingModel.displayOrder ?? 1}
                        onChange={(e) =>
                          setEditingModel({ ...editingModel, displayOrder: Number(e.target.value) || 0 })
                        }
                        className="w-14 h-7 px-1.5 rounded border border-slate-300"
                      />
                    ) : (
                      m.displayOrder ?? '—'
                    )}
                  </td>
                  <td className="p-3 font-semibold text-[#071629]">
                    {isEditing && editingModel ? (
                      <input
                        value={editingModel.name}
                        onChange={(e) => setEditingModel({ ...editingModel, name: e.target.value })}
                        className="h-7 px-2 rounded border border-slate-300"
                      />
                    ) : (
                      m.name
                    )}
                  </td>
                  <td className="p-3">{m.brandName}</td>
                  <td className="p-3 font-mono-tabular">{linkedParts}</td>
                  <td className="p-3">
                    <button
                      type="button"
                      onClick={() => void saveModel({ ...m, isLatest: !m.isLatest })}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                        m.isLatest ? 'bg-[#00C9E8]/20 text-[#071629]' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {m.isLatest ? 'Latest' : 'Standard'}
                    </button>
                  </td>
                  <td className="p-3">
                    <button
                      type="button"
                      onClick={() => void saveModel({ ...m, isPopular: !m.isPopular })}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                        m.isPopular ? 'bg-[#D6AD55]/30 text-[#071629]' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {m.isPopular ? 'Popular' : 'Standard'}
                    </button>
                  </td>
                  <td className="p-3">
                    <button
                      type="button"
                      onClick={() => void saveModel({ ...m, isVisible: m.isVisible === false ? true : false })}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                        m.isVisible !== false ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {m.isVisible !== false ? 'Active' : 'Inactive'}
                    </button>
                  </td>
                  <td className="p-3 text-right space-x-2 whitespace-nowrap">
                    {isEditing && editingModel ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            void saveModel(editingModel);
                            setEditingModel(null);
                          }}
                          className="text-[#071629] font-bold hover:underline"
                        >
                          Save
                        </button>
                        <button type="button" onClick={() => setEditingModel(null)} className="text-slate-500">
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setEditingModel(m)}
                          className="text-[#008ea6] font-semibold hover:underline"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(m)}
                          className="text-red-600 hover:underline"
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// --- 5. CATEGORY MANAGEMENT (Structure CRUD & Safe Deletion — Strictly Separate from Category Settings!) ---
export const AdminCategoriesManagementModule: React.FC = () => {
  const {
    categories,
    products,
    saveCategory,
    deleteCategory,
    bulkUpdateProducts,
    uploadCategoryImage,
  } = useStore();

  const [name, setName] = useState('');
  const [parentId, setParentId] = useState<string>('');
  const [desc, setDesc] = useState('');
  const [newImageUrl, setNewImageUrl] = useState('');
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [editingCat, setEditingCat] = useState<Category | null>(null);

  const [bulkCatId, setBulkCatId] = useState(categories[0]?.id || 'ringer');
  const [bulkKeyword, setBulkKeyword] = useState('');
  const [bulkMsg, setBulkMsg] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [reassignTargetId, setReassignTargetId] = useState('');
  const [catError, setCatError] = useState<string | null>(null);

  const handleUploadNewImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCatError(null);
    setUploadingId('new');
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const url = await uploadCategoryImage(slugify(name || 'category'), dataUrl);
      setNewImageUrl(url);
    } catch (err) {
      setCatError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingId(null);
    }
  };

  const handleUploadExistingImage = async (cat: Category, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCatError(null);
    setUploadingId(cat.id);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const url = await uploadCategoryImage(cat.id, dataUrl);
      await saveCategory({ ...cat, imageUrl: url });
    } catch (err) {
      setCatError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const slug = slugify(name);
    const nextCat: Category = {
      id: slug,
      name: name.trim(),
      slug,
      parentId: parentId || null,
      description: desc.trim(),
      imageUrl: newImageUrl || undefined,
      isVisible: true,
      showOnHomepage: false,
      showInNavigation: true,
      isFeatured: false,
      displayOrder: categories.length + 1,
      productsPerPage: 24,
      defaultSort: 'featured',
      layoutMode: 'grid',
      brandDisplayMode: 'cards',
    };
    await saveCategory(nextCat);
    setName('');
    setDesc('');
    setParentId('');
    setNewImageUrl('');
  };

  const handleBulkAssign = async () => {
    if (!bulkKeyword.trim()) return;
    const targetCat = categories.find((c) => c.id === bulkCatId);
    if (!targetCat) return;
    const matched = products.filter((p) => p.title.toLowerCase().includes(bulkKeyword.toLowerCase()));
    if (matched.length === 0) {
      setBulkMsg('No matching products found.');
      return;
    }
    await bulkUpdateProducts(
      matched.map((p) => ({
        product: { ...p, categoryId: targetCat.id, categoryName: targetCat.name },
        reason: `Bulk assign keyword "${bulkKeyword}" to ${targetCat.name}`,
      })),
    );
    setBulkMsg(`Assigned ${matched.length} product(s) to ${targetCat.name}.`);
  };

  const handleSafeDeleteClick = (cat: Category) => {
    const childSubs = categories.filter((c) => c.parentId === cat.id);
    const linkedProds = products.filter((p) => p.categoryId === cat.id || p.subcategoryId === cat.id);
    if (childSubs.length === 0 && linkedProds.length === 0) {
      void deleteCategory(cat.id);
      return;
    }
    const fallbackTarget = categories.find((c) => c.id !== cat.id && !c.parentId);
    setReassignTargetId(fallbackTarget?.id || '');
    setDeleteTarget(cat);
  };

  const executeSafeDeleteWithReassign = async () => {
    if (!deleteTarget) return;
    const targetCat = categories.find((c) => c.id === reassignTargetId);
    if (!targetCat) return;

    const linkedProds = products.filter((p) => p.categoryId === deleteTarget.id || p.subcategoryId === deleteTarget.id);
    if (linkedProds.length > 0) {
      await bulkUpdateProducts(
        linkedProds.map((p) => ({
          product:
            p.categoryId === deleteTarget.id
              ? { ...p, categoryId: targetCat.id, categoryName: targetCat.name, subcategoryId: undefined, subcategoryName: undefined }
              : { ...p, subcategoryId: undefined, subcategoryName: undefined },
          reason: `Reassigned before deleting category ${deleteTarget.name}`,
        })),
      );
    }

    const childSubs = categories.filter((c) => c.parentId === deleteTarget.id);
    for (const sub of childSubs) {
      await saveCategory({ ...sub, parentId: targetCat.id });
    }

    await deleteCategory(deleteTarget.id);
    setDeleteTarget(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-[#071629]">Category Management</h2>
        <p className="text-xs text-slate-600">
          Create/edit categories &amp; subcategories, upload category images, assign products, and safely reassign items before removing a category. (Display &amp; homepage controls live in Category Settings.)
        </p>
      </div>

      {catError && (
        <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
          {catError}
        </div>
      )}

      <form onSubmit={(e) => void handleCreate(e)} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Category or Subcategory Name"
            className="h-9 px-3 rounded border border-slate-300 text-sm"
          />
          <select
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
            className="h-9 px-3 rounded border border-slate-300 text-sm bg-white"
          >
            <option value="">Top-Level Category</option>
            {categories
              .filter((c) => !c.parentId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  Subcategory of {c.name}
                </option>
              ))}
          </select>
          <input
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="Technical description..."
            className="h-9 px-3 rounded border border-slate-300 text-sm"
          />
          <button type="submit" className="h-9 px-4 rounded bg-[#071629] text-white text-xs font-semibold">
            Add Category
          </button>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <label className="px-3 py-1.5 rounded border border-slate-300 bg-[#F4F6F9] font-semibold cursor-pointer inline-flex items-center gap-1.5">
            <Upload className="w-3.5 h-3.5 text-[#008ea6]" />
            <span>{uploadingId === 'new' ? 'Uploading...' : 'Upload Category Image (Optional)'}</span>
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void handleUploadNewImage(e)} className="hidden" />
          </label>
          {newImageUrl && <span className="text-emerald-700 font-medium">Image ready: {newImageUrl}</span>}
        </div>
      </form>

      {deleteTarget && (
        <div className="p-5 rounded-xl bg-amber-50 border-2 border-amber-400 space-y-3 text-xs">
          <div className="flex items-start gap-2.5 text-amber-950">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <div>
              <div className="font-bold">Safe Deletion Required for "{deleteTarget.name}"</div>
              <p className="mt-0.5">
                {products.filter((p) => p.categoryId === deleteTarget.id || p.subcategoryId === deleteTarget.id).length} product(s) and{' '}
                {categories.filter((c) => c.parentId === deleteTarget.id).length} subcategory(ies) reference this category. Choose a replacement category to preserve all products cleanly:
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={reassignTargetId}
              onChange={(e) => setReassignTargetId(e.target.value)}
              className="h-9 px-3 rounded border border-slate-300 bg-white"
            >
              {categories
                .filter((c) => c.id !== deleteTarget.id && !c.parentId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    Reassign to {c.name}
                  </option>
                ))}
            </select>
            <button
              type="button"
              onClick={() => void executeSafeDeleteWithReassign()}
              className="px-4 h-9 rounded bg-red-700 text-white font-bold"
            >
              Reassign Products &amp; Delete Category
            </button>
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="px-3 h-9 rounded bg-white border border-slate-300 font-semibold"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-[#071629]">Bulk Assign Products by Keyword</h3>
        <div className="flex flex-wrap gap-3">
          <input
            value={bulkKeyword}
            onChange={(e) => setBulkKeyword(e.target.value)}
            placeholder="Title keyword (e.g. Oppo)"
            className="h-9 px-3 rounded border border-slate-300 text-sm"
          />
          <select
            value={bulkCatId}
            onChange={(e) => setBulkCatId(e.target.value)}
            className="h-9 px-3 rounded border border-slate-300 text-sm bg-white"
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void handleBulkAssign()}
            className="h-9 px-4 rounded bg-[#00C9E8] text-[#071629] text-xs font-bold"
          >
            Assign Matching Products
          </button>
        </div>
        {bulkMsg && <p className="text-xs text-emerald-700 font-medium">{bulkMsg}</p>}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        {categories.map((c) => {
          const count = products.filter((p) => p.categoryId === c.id || p.subcategoryId === c.id).length;
          const isEditing = editingCat?.id === c.id;
          return (
            <div key={c.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
              {isEditing && editingCat ? (
                <div className="flex-1 grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    value={editingCat.name}
                    onChange={(e) => setEditingCat({ ...editingCat, name: e.target.value })}
                    className="h-8 px-2.5 rounded border border-slate-300 font-semibold"
                  />
                  <select
                    value={editingCat.parentId || ''}
                    onChange={(e) => setEditingCat({ ...editingCat, parentId: e.target.value || null })}
                    className="h-8 px-2 rounded border border-slate-300 bg-white"
                  >
                    <option value="">Top-Level</option>
                    {categories
                      .filter((p) => !p.parentId && p.id !== c.id)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          Sub of {p.name}
                        </option>
                      ))}
                  </select>
                  <input
                    value={editingCat.description || ''}
                    onChange={(e) => setEditingCat({ ...editingCat, description: e.target.value })}
                    className="h-8 px-2.5 rounded border border-slate-300"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void saveCategory(editingCat);
                        setEditingCat(null);
                      }}
                      className="px-3 h-8 rounded bg-[#071629] text-white font-semibold"
                    >
                      Save
                    </button>
                    <button type="button" onClick={() => setEditingCat(null)} className="text-slate-500">
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  {c.imageUrl ? (
                    <img
                      src={c.imageUrl}
                      alt={c.name}
                      className="w-10 h-10 rounded object-cover border border-slate-200 shrink-0"
                    />
                  ) : null}
                  <div>
                    <div className="font-semibold text-sm text-[#071629]">
                      {c.name}{' '}
                      {c.parentId ? (
                        <span className="text-slate-500 font-normal">(Subcategory of {c.parentId})</span>
                      ) : null}
                    </div>
                    <div className="text-slate-600 mt-0.5">{c.description}</div>
                  </div>
                </div>
              )}
              <div className="flex items-center gap-3 shrink-0">
                <span className="font-mono-tabular text-slate-500">{count} products</span>
                <label className="text-[#071629] font-medium hover:underline cursor-pointer">
                  {uploadingId === c.id ? 'Uploading...' : 'Upload Image'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleUploadExistingImage(c, e)}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setEditingCat(c)}
                  className="text-[#008ea6] font-semibold hover:underline"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleSafeDeleteClick(c)}
                  className="text-red-600 hover:underline"
                >
                  Delete
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// --- 6. CATEGORY SETTINGS (Independent Display Configuration Module) ---
export const AdminCategorySettingsModule: React.FC = () => {
  const { categories, saveCategory, uploadCategoryImage } = useStore();
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const sorted = [...categories].sort((a, b) => a.displayOrder - b.displayOrder);

  const handleUpload = async (cat: Category, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingId(cat.id);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const url = await uploadCategoryImage(cat.id, dataUrl);
      await saveCategory({ ...cat, imageUrl: url });
    } finally {
      setUploadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-[#071629]">
          Category Settings (Display &amp; Presentation)
        </h2>
        <p className="text-xs text-slate-600">
          Control homepage visibility, navigation links, featured toggles, display order, layout mode, products per page, icon names, and sorting behavior independently from Category Management.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-[#F4F6F9] border-b border-slate-200">
            <tr>
              <th className="p-3">Category</th>
              <th className="p-3">Order</th>
              <th className="p-3">Visible</th>
              <th className="p-3">Homepage</th>
              <th className="p-3">In Nav</th>
              <th className="p-3">Featured</th>
              <th className="p-3">Per Page</th>
              <th className="p-3">Layout</th>
              <th className="p-3">Default Sort</th>
              <th className="p-3">Image</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sorted.map((cat) => (
              <tr key={cat.id}>
                <td className="p-3 font-semibold text-[#071629] whitespace-nowrap">{cat.name}</td>
                <td className="p-3">
                  <input
                    type="number"
                    value={cat.displayOrder}
                    onChange={(e) => void saveCategory({ ...cat, displayOrder: Number(e.target.value) })}
                    className="w-16 h-8 px-2 rounded border border-slate-300 font-mono-tabular"
                  />
                </td>
                <td className="p-3">
                  <input
                    type="checkbox"
                    checked={cat.isVisible}
                    onChange={(e) => void saveCategory({ ...cat, isVisible: e.target.checked })}
                  />
                </td>
                <td className="p-3">
                  <input
                    type="checkbox"
                    checked={cat.showOnHomepage}
                    onChange={(e) => void saveCategory({ ...cat, showOnHomepage: e.target.checked })}
                  />
                </td>
                <td className="p-3">
                  <input
                    type="checkbox"
                    checked={cat.showInNavigation !== false}
                    onChange={(e) => void saveCategory({ ...cat, showInNavigation: e.target.checked })}
                  />
                </td>
                <td className="p-3">
                  <input
                    type="checkbox"
                    checked={cat.isFeatured}
                    onChange={(e) => void saveCategory({ ...cat, isFeatured: e.target.checked })}
                  />
                </td>
                <td className="p-3">
                  <input
                    type="number"
                    min={4}
                    max={100}
                    value={cat.productsPerPage ?? 24}
                    onChange={(e) =>
                      void saveCategory({
                        ...cat,
                        productsPerPage: Math.min(100, Math.max(4, Number(e.target.value) || 24)),
                      })
                    }
                    className="w-16 h-8 px-2 rounded border border-slate-300 font-mono-tabular"
                  />
                </td>
                <td className="p-3">
                  <select
                    value={cat.layoutMode || 'grid'}
                    onChange={(e) =>
                      void saveCategory({ ...cat, layoutMode: e.target.value as Category['layoutMode'] })
                    }
                    className="h-8 px-2 rounded border border-slate-300 bg-white"
                  >
                    <option value="grid">Grid</option>
                    <option value="compact">Compact</option>
                    <option value="technical">Technical</option>
                  </select>
                </td>
                <td className="p-3">
                  <select
                    value={cat.defaultSort || 'featured'}
                    onChange={(e) =>
                      void saveCategory({ ...cat, defaultSort: e.target.value as Category['defaultSort'] })
                    }
                    className="h-8 px-2 rounded border border-slate-300 bg-white"
                  >
                    <option value="featured">Featured</option>
                    <option value="price_asc">Price Asc</option>
                    <option value="price_desc">Price Desc</option>
                    <option value="newest">Newest</option>
                    <option value="name_asc">Name A–Z</option>
                  </select>
                </td>
                <td className="p-3 whitespace-nowrap">
                  <div className="flex items-center gap-1.5">
                    <input
                      key={`${cat.id}-${cat.imageUrl || ''}`}
                      type="text"
                      defaultValue={cat.imageUrl || ''}
                      onBlur={(e) => {
                        const nextUrl = e.target.value.trim();
                        if (nextUrl !== (cat.imageUrl || '')) {
                          void saveCategory({ ...cat, imageUrl: nextUrl });
                        }
                      }}
                      placeholder="/uploads/..."
                      className="w-32 h-8 px-2 rounded border border-slate-300 text-[11px]"
                    />
                    <label className="px-2 py-1 rounded border border-slate-300 bg-[#F4F6F9] text-[11px] font-semibold cursor-pointer">
                      {uploadingId === cat.id ? '...' : 'Upload'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => void handleUpload(cat, e)}
                        className="hidden"
                      />
                    </label>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// --- 7. INVENTORY & BULK CSV/EXCEL IMPORT/EXPORT ---
const SAMPLE_IMPORT_ROWS = [
  {
    sku: 'MZ-LCD-SAM-A51',
    title: 'LCD Display Samsung A51 OLED Module',
    brandName: 'Samsung',
    categoryName: 'LCD / Displays',
    subcategoryName: '',
    compatibleModels: 'Samsung A51',
    quality: 'OLED',
    purchasePrice: 3200,
    price: 4500,
    discountPrice: 4200,
    stock: 4,
    lowStockThreshold: 2,
    warrantyAvailable: 'true',
    warrantyDuration: '7 Days Counter Check',
    warranty: 'Must check flex before removing screen film',
    description: 'Replacement OLED display assembly for Samsung Galaxy A51.',
    specifications: '6.5-inch Super AMOLED capacitive panel',
    isActive: 'true',
    isFeatured: 'false',
  },
  {
    sku: 'MZ-BAT-VIV-Y20',
    title: 'Battery Vivo Y20 Original 5000mAh',
    brandName: 'Vivo',
    categoryName: 'Batteries',
    subcategoryName: '',
    compatibleModels: 'Vivo Y20; Vivo Y12s; Vivo Y21',
    quality: 'Original',
    purchasePrice: 900,
    price: 1550,
    discountPrice: '',
    stock: 6,
    lowStockThreshold: 2,
    warrantyAvailable: 'true',
    warrantyDuration: '1 Month',
    warranty: 'Covers backup & charging IC protection',
    description: 'High-capacity B-O5 lithium-ion replacement battery.',
    specifications: '5000mAh / 3.85V',
    isActive: 'true',
    isFeatured: 'true',
  },
];

export const AdminInventoryModule: React.FC = () => {
  const {
    products,
    brands,
    categories,
    models,
    saveBrand,
    saveCategory,
    bulkUpdateProducts,
    saveProduct,
  } = useStore();
  const [importPreview, setImportPreview] = useState<ReturnType<typeof parseAndValidateBulkRows> | null>(null);
  const [autoCreateMissing, setAutoCreateMissing] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const downloadSampleTemplate = (format: 'csv' | 'xlsx') => {
    if (format === 'csv') {
      const csv = Papa.unparse(SAMPLE_IMPORT_ROWS);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'mobile-zone-import-template.csv';
      a.click();
      URL.revokeObjectURL(url);
    } else {
      const ws = XLSX.utils.json_to_sheet(SAMPLE_IMPORT_ROWS);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Template');
      XLSX.writeFile(wb, 'mobile-zone-import-template.xlsx');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStatusMsg(null);
    setImportError(null);

    let parsedRows: BulkImportRowInput[] = [];
    if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls')) {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const sheet = wb.Sheets[wb.SheetNames[0]];
      parsedRows = XLSX.utils.sheet_to_json<BulkImportRowInput>(sheet);
    } else {
      const text = await file.text();
      const res = Papa.parse<BulkImportRowInput>(text, { header: true, skipEmptyLines: true });
      parsedRows = res.data;
    }

    const existingSkus = new Set(products.map((p) => p.sku));
    const existingTitles = new Set(products.map((p) => p.title.toLowerCase()));
    const knownBrands = new Set(brands.map((b) => slugify(b.name)));
    const knownCategories = new Set(categories.map((c) => slugify(c.name)));
    const knownModels = new Set(models.map((m) => slugify(m.name)));

    const validated = parseAndValidateBulkRows(parsedRows, existingSkus, {
      existingTitles,
      knownBrands,
      knownCategories,
      knownModels,
    });
    setImportPreview(validated);
  };

  const commitValidRows = async () => {
    if (!importPreview || importPreview.validRows.length === 0) return;
    setImporting(true);
    setImportError(null);
    setImportProgress(25);

    try {
      const brandBySlug = new Map(brands.map((b) => [slugify(b.name), b]));
      const catBySlug = new Map(categories.map((c) => [slugify(c.name), c]));

      if (autoCreateMissing) {
        let bOrder = brands.length + 1;
        let cOrder = categories.length + 1;
        for (const row of importPreview.validRows) {
          const bSlug = slugify(row.brandName);
          if (!brandBySlug.has(bSlug)) {
            const newB: Brand = {
              id: bSlug,
              name: row.brandName,
              slug: bSlug,
              description: `${row.brandName} spare parts`,
              isVisible: true,
              displayOrder: bOrder++,
            };
            await saveBrand(newB);
            brandBySlug.set(bSlug, newB);
          }
          const cSlug = slugify(row.categoryName);
          if (!catBySlug.has(cSlug)) {
            const newC: Category = {
              id: cSlug,
              name: row.categoryName,
              slug: cSlug,
              parentId: null,
              description: `${row.categoryName} replacement spare parts`,
              isVisible: true,
              showOnHomepage: false,
              showInNavigation: true,
              isFeatured: false,
              displayOrder: cOrder++,
              productsPerPage: 24,
              defaultSort: 'featured',
              layoutMode: 'grid',
              brandDisplayMode: 'cards',
            };
            await saveCategory(newC);
            catBySlug.set(cSlug, newC);
          }
        }
      }

      setImportProgress(60);

      const updates = importPreview.validRows.map((row, idx) => {
        const matchedBrand = brandBySlug.get(slugify(row.brandName));
        const matchedCat = catBySlug.get(slugify(row.categoryName));
        const product: Product = {
          id: `imp-${slugify(row.sku)}-${Date.now()}-${idx}`,
          sku: row.sku,
          title: row.title,
          originalDescription: row.originalDescription,
          brandId: matchedBrand?.id || slugify(row.brandName),
          brandName: matchedBrand?.name || row.brandName,
          categoryId: matchedCat?.id || slugify(row.categoryName),
          categoryName: matchedCat?.name || row.categoryName,
          subcategoryName: row.subcategoryName,
          compatibleModels: row.compatibleModels,
          quality: row.quality,
          purchasePrice: row.purchasePrice,
          price: row.price,
          discountPrice: row.discountPrice,
          priceStatus: row.price !== null ? 'active' : 'needs_setup',
          stock: row.stock,
          lowStockThreshold: row.lowStockThreshold,
          trackStock: true,
          isActive: row.isActive,
          isFeatured: row.isFeatured,
          warrantyAvailable: row.warrantyAvailable,
          warrantyDuration: row.warrantyDuration,
          warranty: row.warranty,
          description: row.description,
          specifications: row.specifications,
          imageStatus: 'fallback',
          galleryImages: [],
          salesCount: 0,
          viewCount: 0,
        };
        return { product, reason: 'Bulk CSV/Excel Import' };
      });

      await bulkUpdateProducts(updates);
      setImportProgress(100);
      setStatusMsg(`Imported ${updates.length} validated product(s) cleanly.`);
      setImportPreview(null);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Bulk import failed.');
    } finally {
      setImporting(false);
    }
  };

  const downloadFailedRows = () => {
    if (!importPreview) return;
    const csv = Papa.unparse(
      importPreview.errors.map((err) => ({
        rowNumber: err.rowNumber,
        sku: err.sku,
        errorReason: err.reason,
        ...err.raw,
      })),
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mobile-zone-failed-import-rows.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportCatalog = (format: 'csv' | 'xlsx') => {
    const rows = products.map((p) => ({
      serialNo: p.serialNo ?? '',
      sku: p.sku,
      title: p.title,
      originalDescription: p.originalDescription,
      brandName: p.brandName,
      categoryName: p.categoryName,
      subcategoryName: p.subcategoryName || '',
      compatibleModels: p.compatibleModels.join('; '),
      quality: p.quality,
      price: p.price ?? '',
      discountPrice: p.discountPrice ?? '',
      stock: p.stock,
      lowStockThreshold: p.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD,
      isActive: p.isActive !== false ? 'true' : 'false',
      isFeatured: p.isFeatured ? 'true' : 'false',
      warrantyAvailable: p.warrantyAvailable ? 'true' : 'false',
      warrantyDuration: p.warrantyDuration || '',
    }));
    if (format === 'csv') {
      const csv = Papa.unparse(rows);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'mobile-zone-inventory.csv';
      a.click();
      URL.revokeObjectURL(url);
    } else {
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Inventory');
      XLSX.writeFile(wb, 'mobile-zone-inventory.xlsx');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#071629]">Inventory &amp; Bulk Operations</h2>
          <p className="text-xs text-slate-600">
            CSV / Excel import &amp; export with sample templates, duplicate SKU/title detection, missing brand/category warnings, and PKR {RINGER_MIN_PRICE_PKR} Ringer validation.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => downloadSampleTemplate('csv')}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-[#008ea6]" />
            <span>Sample CSV Template</span>
          </button>
          <button
            type="button"
            onClick={() => downloadSampleTemplate('xlsx')}
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#008ea6]" />
            <span>Sample Excel Template</span>
          </button>
          <button
            type="button"
            onClick={() => exportCatalog('csv')}
            className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export All CSV</span>
          </button>
          <button
            type="button"
            onClick={() => exportCatalog('xlsx')}
            className="px-3.5 py-2 rounded-lg bg-[#071629] text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-[#00C9E8]" />
            <span>Export All Excel</span>
          </button>
        </div>
      </div>

      {/* Column Guide */}
      <div className="bg-[#F4F6F9] border border-slate-200 rounded-xl p-4 text-xs space-y-1.5">
        <div className="font-bold text-[#071629] flex items-center gap-1.5">
          <Info className="w-4 h-4 text-[#008ea6]" />
          <span>CSV / Excel Column Format Guide</span>
        </div>
        <p className="text-slate-600 leading-relaxed">
          Required: <code className="font-mono-tabular font-semibold">sku</code>,{' '}
          <code className="font-mono-tabular font-semibold">title</code> (or <code className="font-mono-tabular">originalDescription</code>),{' '}
          <code className="font-mono-tabular font-semibold">brandName</code>,{' '}
          <code className="font-mono-tabular font-semibold">categoryName</code>. Optional:{' '}
          <code className="font-mono-tabular">subcategoryName, compatibleModels, quality, purchasePrice, price, discountPrice, stock, lowStockThreshold, warrantyAvailable, warrantyDuration, warranty, description, specifications, isActive, isFeatured</code>.
        </p>
      </div>

      {/* Bulk Upload */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="font-semibold text-sm text-[#071629]">Upload CSV or Excel (.xlsx / .xls)</h3>
            <p className="text-xs text-slate-500">
              Preview all rows with validation errors and warnings before committing anything to the database.
            </p>
          </div>
          <label className="px-4 py-2 rounded-lg bg-[#00C9E8] text-[#071629] text-xs font-bold cursor-pointer flex items-center gap-2">
            <Upload className="w-4 h-4" />
            <span>Select Spreadsheet File</span>
            <input type="file" accept=".csv,.xlsx,.xls" onChange={(e) => void handleFileUpload(e)} className="hidden" />
          </label>
        </div>

        {statusMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold">
            {statusMsg}
          </div>
        )}
        {importError && (
          <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {importError}
          </div>
        )}

        {importPreview && (
          <div className="space-y-4 pt-3 border-t border-slate-100 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-800 font-semibold">
                Valid Rows: {importPreview.validRows.length}
              </span>
              <span className="px-2.5 py-1 rounded bg-red-50 text-red-800 font-semibold">
                Error Rows: {importPreview.errors.length}
              </span>
              <span className="px-2.5 py-1 rounded bg-amber-50 text-amber-800 font-semibold">
                Duplicate SKUs: {importPreview.duplicateSkus.length}
              </span>
              <span className="px-2.5 py-1 rounded bg-slate-100 text-slate-700 font-semibold">
                Warnings: {importPreview.warnings.length}
              </span>
            </div>

            {importPreview.errors.length > 0 && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-red-800">Rejected Rows (Cannot Import)</span>
                  <button
                    type="button"
                    onClick={downloadFailedRows}
                    className="text-red-800 underline font-semibold"
                  >
                    Download Failed Rows CSV
                  </button>
                </div>
                <ul className="space-y-1 max-h-40 overflow-y-auto text-red-700">
                  {importPreview.errors.map((err) => (
                    <li key={`${err.rowNumber}-${err.sku}`}>
                      Row {err.rowNumber} ({err.sku}): {err.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {importPreview.warnings.length > 0 && (
              <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 space-y-2">
                <div className="font-bold text-amber-900">Catalog Warnings</div>
                <ul className="space-y-1 max-h-32 overflow-y-auto text-amber-800">
                  {importPreview.warnings.map((w, i) => (
                    <li key={`${w.rowNumber}-${i}`}>
                      Row {w.rowNumber} ({w.sku}): {w.warning}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {importPreview.validRows.length > 0 && (
              <div className="space-y-3">
                <label className="flex items-center gap-2 font-medium text-[#071629] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoCreateMissing}
                    onChange={(e) => setAutoCreateMissing(e.target.checked)}
                  />
                  <span>Auto-create any missing Brand or Category entries from the spreadsheet</span>
                </label>

                <div className="overflow-x-auto border border-slate-200 rounded-lg max-h-56 overflow-y-auto">
                  <table className="w-full text-[11px] text-left">
                    <thead className="bg-[#F4F6F9] border-b border-slate-200">
                      <tr>
                        <th className="p-2">Row</th>
                        <th className="p-2">SKU</th>
                        <th className="p-2">Title</th>
                        <th className="p-2">Brand · Category</th>
                        <th className="p-2 text-right">Price</th>
                        <th className="p-2 text-right">Stock</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {importPreview.validRows.slice(0, 25).map((r) => (
                        <tr key={`${r.rowNumber}-${r.sku}`}>
                          <td className="p-2 font-mono-tabular">{r.rowNumber}</td>
                          <td className="p-2 font-mono-tabular font-semibold">{r.sku}</td>
                          <td className="p-2">{r.title}</td>
                          <td className="p-2">
                            {r.brandName} · {r.categoryName}
                          </td>
                          <td className="p-2 text-right font-mono-tabular">{formatPKR(r.price)}</td>
                          <td className="p-2 text-right font-mono-tabular">{r.stock}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={importing}
                    onClick={() => void commitValidRows()}
                    className="px-4 py-2 rounded-lg bg-[#071629] text-white font-semibold disabled:opacity-50"
                  >
                    {importing
                      ? `Importing (${importProgress}%)...`
                      : `Confirm & Import ${importPreview.validRows.length} Valid Row(s)`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportPreview(null)}
                    className="px-3 py-2 rounded-lg border border-slate-300 text-slate-600"
                  >
                    Discard Preview
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Quick Stock Adjustment Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-[#F4F6F9] border-b border-slate-200">
            <tr>
              <th className="p-3">SKU</th>
              <th className="p-3">Product</th>
              <th className="p-3">Status</th>
              <th className="p-3">Stock Qty</th>
              <th className="p-3">Quick Adjust</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {products.slice(0, 20).map((p) => {
              const st = getStockStatus(p.stock, p.lowStockThreshold, p.trackStock !== false);
              return (
                <tr key={p.id}>
                  <td className="p-3 font-mono-tabular">{p.sku}</td>
                  <td className="p-3 font-medium text-[#071629]">{p.title}</td>
                  <td className="p-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                        st === 'in_stock'
                          ? 'bg-emerald-50 text-emerald-700'
                          : st === 'low_stock'
                          ? 'bg-amber-50 text-amber-800'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {st === 'in_stock' ? 'In Stock' : st === 'low_stock' ? 'Low Stock' : 'Out of Stock'}
                    </span>
                  </td>
                  <td className="p-3 font-mono-tabular font-bold">{p.stock}</td>
                  <td className="p-3 space-x-2">
                    <button
                      type="button"
                      onClick={() => void saveProduct({ ...p, stock: p.stock + 5 }, 'Quick +5 stock')}
                      className="px-2 py-1 rounded bg-[#F4F6F9] border border-slate-200 font-semibold"
                    >
                      +5
                    </button>
                    <button
                      type="button"
                      onClick={() => void saveProduct({ ...p, stock: p.stock + 10 }, 'Quick +10 stock')}
                      className="px-2 py-1 rounded bg-[#F4F6F9] border border-slate-200 font-semibold"
                    >
                      +10
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// --- 8. PRICING & BULK RINGER PRICE SETUP (PKR 250 Minimum Enforced) ---
export const AdminPricingModule: React.FC = () => {
  const { products, bulkUpdateProducts } = useStore();
  const [bulkPrice, setBulkPrice] = useState('350');
  const [bulkStock, setBulkStock] = useState('10');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const unpricedRingers = products.filter((p) => p.price === null || p.priceStatus === 'needs_setup');

  const handleBulkApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    const numPrice = Number(bulkPrice);
    const numStock = Number(bulkStock);
    const check = validateProductPrice('Ringer', numPrice);
    if (!check.valid) {
      setError(check.error || 'Invalid Ringer price.');
      return;
    }
    if (!Number.isInteger(numStock) || numStock < 0) {
      setError('Stock must be a non-negative integer.');
      return;
    }

    setBusy(true);
    try {
      await bulkUpdateProducts(
        unpricedRingers.map((p) => ({
          product: {
            ...p,
            price: check.normalizedPrice,
            priceStatus: 'active',
            stock: p.stock > 0 ? p.stock : numStock,
          },
          reason: 'Bulk Ringer owner price setup',
        })),
      );
      setMessage(`Updated ${unpricedRingers.length} Ringer(s) to PKR ${check.normalizedPrice}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk update failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-[#071629]">Pricing &amp; Bulk Price Setup</h2>
        <p className="text-xs text-slate-600">
          All Ringers from Ringer Stock.pdf import without invented prices. Minimum selling price is strictly PKR {RINGER_MIN_PRICE_PKR}.
        </p>
      </div>

      <form onSubmit={(e) => void handleBulkApply(e)} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-sm text-[#071629]">
            Bulk Set Price &amp; Initial Stock for Pending Ringers ({unpricedRingers.length} pending)
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Ringer Price (PKR &ge; {RINGER_MIN_PRICE_PKR})
            </label>
            <input
              type="number"
              required
              value={bulkPrice}
              onChange={(e) => setBulkPrice(e.target.value)}
              className="w-full h-10 px-3 rounded border border-slate-300 font-mono-tabular text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Default Stock (if 0)</label>
            <input
              type="number"
              min={0}
              required
              value={bulkStock}
              onChange={(e) => setBulkStock(e.target.value)}
              className="w-full h-10 px-3 rounded border border-slate-300 font-mono-tabular text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={busy || unpricedRingers.length === 0}
            className="h-10 px-5 rounded-lg bg-[#071629] text-white text-xs font-bold disabled:opacity-50"
          >
            {busy ? 'Applying...' : 'Apply to Pending Ringers'}
          </button>
        </div>

        {error && (
          <div className="p-3 rounded bg-red-50 border border-red-200 text-xs text-red-800">{error}</div>
        )}
        {message && (
          <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{message}</span>
          </div>
        )}
      </form>
    </div>
  );
};

// --- 12. AI IMAGE MANAGER ---
export const AdminAiImageManagerModule: React.FC = () => {
  const { user, products, saveProduct } = useStore();
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [statusLog, setStatusLog] = useState<string[]>([]);

  const generateSingle = async (prod: Product) => {
    if (!user) return;
    setGeneratingId(prod.id);
    try {
      const token = await user.getIdToken();
      const resp = await fetch('/api/admin/ai/generate-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          productId: prod.id,
          title: prod.title,
          brandName: prod.brandName,
          categoryName: prod.categoryName,
          compatibleModels: prod.compatibleModels,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setStatusLog((prev) => [`${prod.sku}: ${data.error || 'Failed'}`, ...prev.slice(0, 14)]);
        return;
      }
      await saveProduct(
        { ...prod, imageUrl: data.imageUrl, imageStatus: 'generated' },
        'AI generated product image',
      );
      setStatusLog((prev) => [`${prod.sku}: Generated ${data.imageUrl}`, ...prev.slice(0, 14)]);
    } finally {
      setGeneratingId(null);
    }
  };

  const generateNextBatch = async () => {
    const pending = products.filter((p) => p.imageStatus !== 'generated' && p.imageStatus !== 'manual').slice(0, 5);
    if (pending.length === 0) return;
    setBatchBusy(true);
    for (const p of pending) {
      await generateSingle(p);
    }
    setBatchBusy(false);
  };

  const generatedCount = products.filter((p) => p.imageStatus === 'generated').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#071629]">AI Product Image Manager</h2>
          <p className="text-xs text-slate-600">
            Generate illustrative spare-part visuals per product via server-side Gemini image generation ({generatedCount}/{products.length} generated).
          </p>
        </div>
        <button
          type="button"
          disabled={batchBusy}
          onClick={() => void generateNextBatch()}
          className="px-4 py-2 rounded-lg bg-[#071629] text-white text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
        >
          <Sparkles className="w-4 h-4 text-[#00C9E8]" />
          <span>{batchBusy ? 'Generating Batch (5)...' : 'Generate Next Batch of 5'}</span>
        </button>
      </div>

      {statusLog.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 text-xs space-y-1 font-mono-tabular">
          {statusLog.map((line, i) => (
            <div key={i} className="text-slate-700">
              {line}
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {products.slice(0, 24).map((p) => (
          <div key={p.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono-tabular font-semibold">{p.sku}</span>
              <span className="text-slate-500">{p.imageStatus}</span>
            </div>
            <div className="text-sm font-semibold text-[#071629] truncate">{p.title}</div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={generatingId === p.id}
                onClick={() => void generateSingle(p)}
                className="flex-1 py-1.5 rounded bg-[#00C9E8]/15 text-[#071629] text-xs font-semibold flex items-center justify-center gap-1"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${generatingId === p.id ? 'animate-spin' : ''}`} />
                <span>{generatingId === p.id ? 'Generating...' : 'Generate AI Image'}</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
