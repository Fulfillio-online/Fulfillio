import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { MerchantProductItem } from '../../../types';
import { ColorSwatch, ProductType, ProductVariantConfig } from '../../types';
import { SubmitActionType } from './types';
import { buildProductPayload, validateProductSubmission } from './buildProductPayload';

interface UseProductSubmitParams {
  isEdit: boolean;
  isPublishedEdit: boolean;
  isAcceptedByAdmin: boolean;
  canDirectEdit: boolean;
  initialProduct?: MerchantProductItem | null;
  title: string;
  masterSku: string;
  activeBarcodeString: string;
  category: string;
  subcategory: string;
  productType: ProductType;
  description: string;
  declaredValue: string;
  costPrice: string;
  computedTotalStock: number;
  status: 'PUBLISHED' | 'DRAFT';
  imageUrl: string;
  galleryImages: string[];
  features: string[];
  colors: ColorSwatch[];
  allSizes: string[];
  generatedVariants: ProductVariantConfig[];
  onSave: (product: MerchantProductItem) => Promise<{ ok: boolean; error?: string } | void> | void;
}

export function useProductSubmit({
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
  computedTotalStock,
  status,
  imageUrl,
  galleryImages,
  features,
  colors,
  allSizes,
  generatedVariants,
  onSave,
}: UseProductSubmitParams) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleSubmit = useCallback(
    async (actionType: SubmitActionType = 'PENDING_APPROVAL', e?: React.FormEvent) => {
      if (e) e.preventDefault();
      if (isSubmitting) return;

      const validationError = validateProductSubmission({
        actionType,
        isEdit,
        isAcceptedByAdmin,
        canDirectEdit,
        initialProduct,
        title,
        masterSku,
      });

      if (validationError) {
        setSubmitError(validationError);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      setSubmitError(null);
      setIsSubmitting(true);

      const { productPayload, finalProductStatus } = buildProductPayload({
        actionType,
        isEdit,
        isPublishedEdit,
        isAcceptedByAdmin,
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
        computedTotalStock,
        status,
        imageUrl,
        galleryImages,
        features,
        colors,
        allSizes,
        generatedVariants,
      });

      try {
        const res = await onSave(productPayload);
        if (res && typeof res === 'object' && 'ok' in res && !res.ok) {
          setSubmitError(res.error || 'Failed to save product in database.');
          setIsSubmitting(false);
          return;
        }
        if (typeof window !== 'undefined' && !isPublishedEdit) {
          sessionStorage.setItem(
            'fulfillio_products_initial_tab',
            finalProductStatus === 'DRAFT' ? 'DRAFT' : 'PENDING_APPROVAL'
          );
        }
        router.push('/merchant/products');
      } catch (err: any) {
        setSubmitError(err?.message || 'Failed to save product in database.');
        setIsSubmitting(false);
      }
    },
    [
      isSubmitting,
      title,
      masterSku,
      declaredValue,
      costPrice,
      colors,
      allSizes,
      generatedVariants,
      computedTotalStock,
      imageUrl,
      galleryImages,
      isEdit,
      isAcceptedByAdmin,
      isPublishedEdit,
      canDirectEdit,
      initialProduct,
      category,
      subcategory,
      productType,
      description,
      status,
      features,
      activeBarcodeString,
      onSave,
      router,
    ]
  );

  // Keyboard shortcut: Cmd/Ctrl + S
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault();
        handleSubmit();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleSubmit]);

  return {
    isSubmitting,
    submitError,
    setSubmitError,
    handleSubmit,
  };
}
