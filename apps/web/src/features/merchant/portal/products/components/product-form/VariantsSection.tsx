'use client';

import React from 'react';
import { Check, Shirt, Smartphone, Sparkle, Apple, Box } from 'lucide-react';
import { ColorSwatch, ProductType, ProductVariantConfig } from '../../types';
import { FashionVariantsEditor } from './FashionVariantsEditor';
import { AttributeChipsEditor } from './AttributeChipsEditor';
import { VariantStockMatrix } from './VariantStockMatrix';

const ARCHETYPES = [
  { id: 'FASHION' as const, label: 'Fashion', desc: 'Color + Size Matrix', icon: Shirt },
  { id: 'ELECTRONICS' as const, label: 'Electronics', desc: 'Storage + Color', icon: Smartphone },
  { id: 'BEAUTY' as const, label: 'Beauty', desc: 'Volume + Shade', icon: Sparkle },
  { id: 'GROCERY' as const, label: 'Grocery', desc: 'Pack / Weight', icon: Apple },
  { id: 'STANDARD' as const, label: 'Standard', desc: 'Single SKU item', icon: Box },
];

interface VariantsSectionProps {
  productType: ProductType;
  onProductTypeChange: (type: ProductType) => void;
  imageUrl: string;
  isAcceptedByAdmin: boolean;
  colors: ColorSwatch[];
  allSizes: string[];
  customSizeInputs: Record<string, string>;
  onCustomSizeInputsChange: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onAddColor: () => void;
  onUpdateColorHex: (colorId: string, hex: string, suggestedName?: string) => void;
  onUpdateColorName: (colorId: string, name: string) => void;
  onTriggerColorUpload: (colorId: string) => void;
  onRemoveColor: (colorId: string) => void;
  onToggleColorSize: (colorId: string, size: string) => void;
  onAddCustomSizeToColor: (colorId: string) => void;
  electronicStorages: string[];
  setElectronicStorages: React.Dispatch<React.SetStateAction<string[]>>;
  newStorageInput: string;
  setNewStorageInput: (val: string) => void;
  beautyVolumes: string[];
  setBeautyVolumes: React.Dispatch<React.SetStateAction<string[]>>;
  newVolumeInput: string;
  setNewVolumeInput: (val: string) => void;
  groceryPacks: string[];
  setGroceryPacks: React.Dispatch<React.SetStateAction<string[]>>;
  newPackInput: string;
  setNewPackInput: (val: string) => void;
  generatedVariants: ProductVariantConfig[];
  computedTotalStock: number;
  bulkStockValue: string;
  onBulkStockValueChange: (val: string) => void;
  onBulkApplyStock: () => void;
  onStockChange: (variantId: string, val: number) => void;
  onRemoveVariant: (variantId: string) => void;
  standardStock: string;
  onStandardStockChange: (val: string) => void;
}

export function VariantsSection({
  productType,
  onProductTypeChange,
  imageUrl,
  isAcceptedByAdmin,
  colors,
  allSizes,
  customSizeInputs,
  onCustomSizeInputsChange,
  onAddColor,
  onUpdateColorHex,
  onUpdateColorName,
  onTriggerColorUpload,
  onRemoveColor,
  onToggleColorSize,
  onAddCustomSizeToColor,
  electronicStorages,
  setElectronicStorages,
  newStorageInput,
  setNewStorageInput,
  beautyVolumes,
  setBeautyVolumes,
  newVolumeInput,
  setNewVolumeInput,
  groceryPacks,
  setGroceryPacks,
  newPackInput,
  setNewPackInput,
  generatedVariants,
  computedTotalStock,
  bulkStockValue,
  onBulkStockValueChange,
  onBulkApplyStock,
  onStockChange,
  onRemoveVariant,
  standardStock,
  onStandardStockChange,
}: VariantsSectionProps) {
  return (
    <section className="bg-white dark:bg-navy-900/90 rounded-2xl border border-slate-200/80 dark:border-white/10 p-6 sm:p-8 shadow-[0_1px_3px_rgba(0,0,0,0.04)] space-y-6">
      <div className="border-b border-slate-100 dark:border-white/5 pb-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Product Archetype &amp; Variants
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Select product classification to unlock dynamic color, size, storage, or volume combinations.
        </p>
      </div>

      {/* Archetype Selector */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {ARCHETYPES.map((t) => {
          const isSelected = productType === t.id;
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onProductTypeChange(t.id)}
              className={`p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                isSelected
                  ? 'bg-orange-500/10 border-orange-500 text-orange-600 dark:text-orange-400 ring-2 ring-orange-500/20 font-semibold shadow-xs'
                  : 'bg-white dark:bg-navy-950/60 border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <Icon
                  className={`h-5 w-5 ${
                    isSelected ? 'text-orange-600 dark:text-orange-400' : 'text-slate-400'
                  }`}
                />
                {isSelected && <Check className="h-4 w-4 text-orange-600 stroke-[3]" />}
              </div>
              <div>
                <span className="text-xs font-bold block text-slate-900 dark:text-white leading-tight">
                  {t.label}
                </span>
                <span className="text-[11px] text-slate-400 block mt-0.5">{t.desc}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* FASHION Colors & Sizes */}
      {productType === 'FASHION' && (
        <FashionVariantsEditor
          colors={colors}
          allSizes={allSizes}
          imageUrl={imageUrl}
          customSizeInputs={customSizeInputs}
          onAddColor={onAddColor}
          onUpdateColorHex={onUpdateColorHex}
          onUpdateColorName={onUpdateColorName}
          onTriggerColorUpload={onTriggerColorUpload}
          onRemoveColor={onRemoveColor}
          onToggleColorSize={onToggleColorSize}
          onCustomSizeInputChange={(colorId, value) =>
            onCustomSizeInputsChange((prev) => ({ ...prev, [colorId]: value }))
          }
          onAddCustomSizeToColor={onAddCustomSizeToColor}
        />
      )}

      {/* ELECTRONICS */}
      {productType === 'ELECTRONICS' && (
        <AttributeChipsEditor
          title="Storage Configurations"
          items={electronicStorages}
          inputValue={newStorageInput}
          placeholder="e.g. 512GB"
          onInputChange={setNewStorageInput}
          onAdd={() => {
            if (newStorageInput.trim()) {
              setElectronicStorages([...electronicStorages, newStorageInput.trim()]);
              setNewStorageInput('');
            }
          }}
          onRemove={(storage) =>
            setElectronicStorages(electronicStorages.filter((s) => s !== storage))
          }
        />
      )}

      {/* BEAUTY */}
      {productType === 'BEAUTY' && (
        <AttributeChipsEditor
          title="Volume / Container Sizes"
          items={beautyVolumes}
          inputValue={newVolumeInput}
          placeholder="e.g. 150ml"
          onInputChange={setNewVolumeInput}
          onAdd={() => {
            if (newVolumeInput.trim()) {
              setBeautyVolumes([...beautyVolumes, newVolumeInput.trim()]);
              setNewVolumeInput('');
            }
          }}
          onRemove={(vol) => setBeautyVolumes(beautyVolumes.filter((v) => v !== vol))}
        />
      )}

      {/* GROCERY */}
      {productType === 'GROCERY' && (
        <AttributeChipsEditor
          title="Pack Sizes / Net Weight"
          items={groceryPacks}
          inputValue={newPackInput}
          placeholder="e.g. 5kg"
          onInputChange={setNewPackInput}
          onAdd={() => {
            if (newPackInput.trim()) {
              setGroceryPacks([...groceryPacks, newPackInput.trim()]);
              setNewPackInput('');
            }
          }}
          onRemove={(pack) => setGroceryPacks(groceryPacks.filter((p) => p !== pack))}
        />
      )}

      {/* VARIANT INVENTORY MATRIX TABLE */}
      {productType !== 'STANDARD' && generatedVariants.length > 0 && (
        <VariantStockMatrix
          generatedVariants={generatedVariants}
          computedTotalStock={computedTotalStock}
          isAcceptedByAdmin={isAcceptedByAdmin}
          bulkStockValue={bulkStockValue}
          onBulkStockValueChange={onBulkStockValueChange}
          onBulkApplyStock={onBulkApplyStock}
          onStockChange={onStockChange}
          onRemoveVariant={onRemoveVariant}
        />
      )}

      {/* Standard Item Stock */}
      {productType === 'STANDARD' && (
        <div className="pt-3 border-t border-slate-100 dark:border-white/5 space-y-2">
          <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
            Initial Warehouse Stock Units
          </label>
          <input
            type="number"
            min="0"
            value={standardStock}
            disabled={isAcceptedByAdmin}
            onChange={(e) => onStandardStockChange(e.target.value)}
            placeholder="30"
            className={`w-48 px-4 py-2.5 border rounded-xl text-sm font-bold shadow-xs ${
              isAcceptedByAdmin
                ? 'bg-slate-100 dark:bg-navy-800/80 border-slate-200 dark:border-white/10 text-slate-500 cursor-not-allowed'
                : 'bg-white dark:bg-navy-950/60 border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:border-orange-500'
            }`}
          />
          {isAcceptedByAdmin && (
            <p className="text-[11px] text-amber-600 dark:text-amber-400">
              Stock is managed by warehouse intake / restock operations.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
