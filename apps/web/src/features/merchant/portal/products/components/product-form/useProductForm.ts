import { useState, useEffect, useMemo, useRef } from 'react';
import { useMerchant } from '@/features/merchant/portal/MerchantContext';
import { ProductType } from '../../types';
import { ProductFormProps } from './types';
import {
  DEFAULT_FEATURES,
  deriveProductStageFlags,
  getArchetypeCategoryDefaults,
} from './variantGenerator';
import { useProductVariants } from './useProductVariants';
import { useProductMedia } from './useProductMedia';
import { useProductSubmit } from './useProductSubmit';

export function useProductForm({
  initialProduct,
  merchantCode,
  isPublishedEditMode,
  onSave,
}: ProductFormProps) {
  const { categories } = useMerchant();

  const stage = deriveProductStageFlags(initialProduct, isPublishedEditMode);
  const {
    isEdit,
    isInitialDraft,
    isPublishedEdit,
    isAcceptedByAdmin,
    isBlockedFromEdit,
    canDirectEdit,
    isApprovedByAdmin,
    editSeed,
  } = stage;

  const [copiedSku, setCopiedSku] = useState(false);

  // 1. Core Identification
  const [title, setTitle] = useState(editSeed?.title || '');
  const [masterSku, setMasterSku] = useState(
    initialProduct?.sku || `${merchantCode}-PRD-${Math.floor(100 + Math.random() * 900)}`
  );
  const [category, setCategory] = useState(editSeed?.category || 'Fashion');
  const [subcategory, setSubcategory] = useState(
    (editSeed as any)?.subcategory || initialProduct?.subcategory || 'Hoodie'
  );
  const [description, setDescription] = useState(editSeed?.description || '');

  // 2. Valuation & Commercials
  const [declaredValue, setDeclaredValue] = useState(String(editSeed?.price || 850));
  const [costPrice, setCostPrice] = useState(
    String(editSeed?.costPrice || initialProduct?.costPrice || 600)
  );

  // 3. Archetype
  const [productType, setProductType] = useState<ProductType>(
    ((editSeed as any)?.productType as ProductType) || initialProduct?.productType || 'FASHION'
  );

  // 4. Variants & Stock
  const variants = useProductVariants({
    editSeed,
    initialProduct,
    productType,
    masterSku,
    isPublishedEdit,
  });

  // 5. Visual Media
  const media = useProductMedia({
    editSeed,
    initialProduct,
    setColors: variants.setColors,
  });

  // 6. Features & Highlights
  const [features, setFeatures] = useState<string[]>(
    editSeed?.keyFeatures && editSeed.keyFeatures.length > 0
      ? editSeed.keyFeatures
      : initialProduct?.keyFeatures && initialProduct.keyFeatures.length > 0
      ? initialProduct.keyFeatures
      : DEFAULT_FEATURES
  );
  const [newFeatureText, setNewFeatureText] = useState('');

  // 7. Visibility Status
  const [status, setStatus] = useState<'PUBLISHED' | 'DRAFT'>(
    initialProduct?.status === 'PUBLISHED' || isPublishedEdit ? 'PUBLISHED' : 'DRAFT'
  );

  // Track the hydrated product identity so background React Query refetches do not wipe unsaved edits
  const hydratedKeyRef = useRef<string | null>(
    initialProduct
      ? `${initialProduct.id}:${isPublishedEdit ? 'pub' : 'dir'}:${initialProduct.editState || 'none'}`
      : null
  );

  // Sync state ONLY when navigating to a different product or edit mode changes
  useEffect(() => {
    if (!initialProduct) return;
    const nextKey = `${initialProduct.id}:${isPublishedEdit ? 'pub' : 'dir'}:${initialProduct.editState || 'none'}`;
    if (hydratedKeyRef.current === nextKey) return;
    hydratedKeyRef.current = nextKey;

    const seed =
      isPublishedEdit &&
      initialProduct.editState === 'EDIT_APPROVAL_PENDING' &&
      initialProduct.pendingEdit?.status === 'PENDING'
        ? initialProduct.pendingEdit.proposedSnapshot
        : initialProduct;

    setTitle(seed?.title || '');
    setMasterSku(initialProduct.sku || '');
    setCategory(seed?.category || 'Fashion');
    setSubcategory((seed as any)?.subcategory || initialProduct.subcategory || 'Hoodie');
    setDescription(seed?.description || '');
    setDeclaredValue(String(seed?.price || 850));
    setCostPrice(
      String(seed?.costPrice || initialProduct.costPrice || Math.round((seed?.price || 850) * 0.7))
    );
    setProductType(((seed as any)?.productType as ProductType) || initialProduct.productType || 'FASHION');
    const nextMain = seed?.imageUrl ?? initialProduct.imageUrl ?? '';
    media.setImageUrl(nextMain);
    if (seed?.images && seed.images.length > 0) {
      media.setGalleryImages(seed.images.filter((img) => img !== nextMain));
    } else if (initialProduct.images && initialProduct.images.length > 0) {
      media.setGalleryImages(initialProduct.images.filter((img) => img !== nextMain));
    } else {
      media.setGalleryImages([]);
    }
    if (seed?.colors && seed.colors.length > 0) {
      variants.setColors(
        seed.colors.map((c) => ({
          ...c,
          originalName: (c as any).originalName || c.name,
        }))
      );
    }
    if (seed?.sizes && seed.sizes.length > 0) {
      variants.setAllSizes((prev) => Array.from(new Set([...prev, ...seed.sizes!])));
    }
    if (seed?.keyFeatures && seed.keyFeatures.length > 0) {
      setFeatures(seed.keyFeatures);
    }
    if (initialProduct.stock !== undefined) {
      variants.setStandardStock(String(initialProduct.stock));
    }
    setStatus(initialProduct.status === 'PUBLISHED' || isPublishedEdit ? 'PUBLISHED' : 'DRAFT');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialProduct?.id, initialProduct?.editState, isPublishedEdit]);

  const handleProductTypeChange = (type: ProductType) => {
    setProductType(type);
    if (!isEdit) {
      const defaults = getArchetypeCategoryDefaults(type);
      setCategory(defaults.category);
      setSubcategory(defaults.subcategory);
    }
  };

  const handleAddFeature = () => {
    if (!newFeatureText.trim()) return;
    setFeatures([...features, newFeatureText.trim()]);
    setNewFeatureText('');
  };

  const handleRemoveFeature = (idx: number) => {
    setFeatures(features.filter((_, i) => i !== idx));
  };

  const handleGenerateNewSku = () => {
    const rand = Math.floor(100 + Math.random() * 900);
    setMasterSku(`${merchantCode}-PRD-${rand}`);
  };

  const handleCopySku = () => {
    if (typeof navigator !== 'undefined') {
      navigator.clipboard.writeText(masterSku);
      setCopiedSku(true);
      setTimeout(() => setCopiedSku(false), 2000);
    }
  };

  const activeBarcodeString = useMemo(() => {
    return initialProduct?.barcode || `890${Math.floor(1000000000 + Math.random() * 9000000000)}`;
  }, [initialProduct?.barcode]);

  const { isSubmitting, submitError, setSubmitError, handleSubmit } = useProductSubmit({
    isEdit,
    isPublishedEdit,
    isAcceptedByAdmin,
    canDirectEdit,
    initialProduct,
    title,
    masterSku,
    activeBarcodeString,
    category,
    subcategory,
    productType,
    description,
    declaredValue,
    costPrice,
    computedTotalStock: variants.computedTotalStock,
    status,
    imageUrl: media.imageUrl,
    galleryImages: media.galleryImages,
    features,
    colors: variants.colors,
    allSizes: variants.allSizes,
    generatedVariants: variants.generatedVariants,
    onSave,
  });

  return {
    categories,
    isEdit,
    isInitialDraft,
    isPublishedEdit,
    isAcceptedByAdmin,
    isBlockedFromEdit,
    isApprovedByAdmin,
    isSubmitting,
    submitError,
    setSubmitError,
    copiedSku,
    title,
    setTitle,
    masterSku,
    setMasterSku,
    category,
    setCategory,
    subcategory,
    setSubcategory,
    description,
    setDescription,
    declaredValue,
    setDeclaredValue,
    productType,
    handleProductTypeChange,
    features,
    newFeatureText,
    setNewFeatureText,
    handleAddFeature,
    handleRemoveFeature,
    status,
    setStatus,
    handleGenerateNewSku,
    handleCopySku,
    handleSubmit,
    variants,
    media,
  };
}
