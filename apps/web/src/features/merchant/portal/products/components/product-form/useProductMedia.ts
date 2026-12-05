import React, { useState, useRef } from 'react';
import { MerchantProductItem } from '../../../types';
import { ColorSwatch } from '../../types';
import { compressImage, compressThumbnail } from '../../utils/imageCompressor';
import { ImageInputMode, ProductEditSeed } from './types';

interface UseProductMediaParams {
  editSeed: ProductEditSeed;
  initialProduct?: MerchantProductItem | null;
  setColors: React.Dispatch<React.SetStateAction<ColorSwatch[]>>;
}

export function useProductMedia({
  editSeed,
  initialProduct,
  setColors,
}: UseProductMediaParams) {
  const mainImageInputRef = useRef<HTMLInputElement>(null);
  const colorFileInputRef = useRef<HTMLInputElement>(null);
  const galleryFileInputRef = useRef<HTMLInputElement>(null);
  const [activeColorUploadId, setActiveColorUploadId] = useState<string | null>(null);

  const [imageUrl, setImageUrl] = useState(editSeed?.imageUrl ?? initialProduct?.imageUrl ?? '');
  const [galleryImages, setGalleryImages] = useState<string[]>(() => {
    const imgs = editSeed?.images || initialProduct?.images || [];
    const main = editSeed?.imageUrl ?? initialProduct?.imageUrl ?? '';
    return imgs.filter((img) => img !== main);
  });
  const [imageInputMode, setImageInputMode] = useState<ImageInputMode>('UPLOAD');
  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);

  const handleMainImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const compressed = await compressImage(file);
      setImageUrl(compressed);
      setColors((prev) =>
        prev.map((c, idx) => (idx === 0 && !c.imageUrl ? { ...c, imageUrl: compressed } : c))
      );
    } catch (err) {
      console.error('Failed to compress image:', err);
    } finally {
      if (mainImageInputRef.current) mainImageInputRef.current.value = '';
    }
  };

  const handleGalleryFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    try {
      for (const file of files) {
        const compressed = await compressImage(file, 600, 600, 0.75);
        if (!imageUrl) {
          setImageUrl(compressed);
        } else {
          setGalleryImages((prev) => {
            if (!prev.includes(compressed)) return [...prev, compressed];
            return prev;
          });
        }
      }
    } catch (err) {
      console.error('Failed to compress gallery image:', err);
    } finally {
      if (galleryFileInputRef.current) galleryFileInputRef.current.value = '';
    }
  };

  const handleAddUrlImage = () => {
    const trimmed = (urlInput || '').trim();
    if (!trimmed) {
      setUrlError('Please enter a valid image URL');
      return;
    }
    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://') && !trimmed.startsWith('data:')) {
      setUrlError('URL must start with http:// or https://');
      return;
    }
    setUrlError(null);
    if (!imageUrl) {
      setImageUrl(trimmed);
      setColors((prev) =>
        prev.map((c, idx) => (idx === 0 && !c.imageUrl ? { ...c, imageUrl: trimmed } : c))
      );
    } else {
      setGalleryImages((prev) => (!prev.includes(trimmed) ? [...prev, trimmed] : prev));
    }
    setUrlInput('');
  };

  const handleApplyPreset = (presetUrl: string) => {
    if (!imageUrl) {
      setImageUrl(presetUrl);
      setColors((prev) =>
        prev.map((c, idx) => (idx === 0 && !c.imageUrl ? { ...c, imageUrl: presetUrl } : c))
      );
    } else {
      setGalleryImages((prev) => (!prev.includes(presetUrl) ? [...prev, presetUrl] : prev));
    }
  };

  const handleSetAsMainPhoto = (newMainUrl: string) => {
    if (!newMainUrl || newMainUrl === imageUrl) return;
    const oldMain = imageUrl;
    setImageUrl(newMainUrl);
    setGalleryImages((prev) => {
      const filtered = prev.filter((u) => u !== newMainUrl);
      return oldMain ? [oldMain, ...filtered] : filtered;
    });
  };

  const handleRemovePhoto = (targetUrl: string) => {
    if (targetUrl === imageUrl) {
      if (galleryImages.length > 0) {
        const nextMain = galleryImages[0];
        setImageUrl(nextMain);
        setGalleryImages((prev) => prev.slice(1));
      } else {
        setImageUrl('');
      }
    } else {
      setGalleryImages((prev) => prev.filter((u) => u !== targetUrl));
    }
  };

  const handleColorFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeColorUploadId) return;

    try {
      const compressed = await compressThumbnail(file);
      setColors((prev) =>
        prev.map((c) => (c.id === activeColorUploadId ? { ...c, imageUrl: compressed } : c))
      );
      if (!imageUrl) setImageUrl(compressed);
    } catch (err) {
      console.error('Image compression error:', err);
    } finally {
      setActiveColorUploadId(null);
      if (colorFileInputRef.current) colorFileInputRef.current.value = '';
    }
  };

  const triggerColorUpload = (colorId: string) => {
    setActiveColorUploadId(colorId);
    colorFileInputRef.current?.click();
  };

  return {
    mainImageInputRef,
    colorFileInputRef,
    galleryFileInputRef,
    imageUrl,
    setImageUrl,
    galleryImages,
    setGalleryImages,
    imageInputMode,
    setImageInputMode,
    urlInput,
    setUrlInput,
    urlError,
    setUrlError,
    handleMainImageChange,
    handleGalleryFileChange,
    handleAddUrlImage,
    handleApplyPreset,
    handleSetAsMainPhoto,
    handleRemovePhoto,
    handleColorFileChange,
    triggerColorUpload,
  };
}
