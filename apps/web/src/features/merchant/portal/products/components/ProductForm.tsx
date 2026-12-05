'use client';

import React from 'react';
import { ProductFormProps } from './product-form/types';
import { useProductForm } from './product-form/useProductForm';
import { ProductFormHeader } from './product-form/ProductFormHeader';
import { BasicInfoSection } from './product-form/BasicInfoSection';
import { MediaGallerySection } from './product-form/MediaGallerySection';
import { VariantsSection } from './product-form/VariantsSection';
import { FeaturesSection } from './product-form/FeaturesSection';
import { PublishingStatusSection } from './product-form/PublishingStatusSection';
import { ProductFormFooter } from './product-form/ProductFormFooter';

export function ProductForm({
  initialProduct,
  merchantCode,
  isPublishedEditMode,
  onSave,
}: ProductFormProps) {
  const form = useProductForm({
    initialProduct,
    merchantCode,
    isPublishedEditMode,
    onSave,
  });

  const { media, variants } = form;

  return (
    <div className="max-w-4xl mx-auto pb-32">
      <ProductFormHeader
        isEdit={form.isEdit}
        title={form.title}
        masterSku={form.masterSku}
        merchantCode={merchantCode}
        status={form.status}
        isPublishedEdit={form.isPublishedEdit}
        isApprovedByAdmin={form.isApprovedByAdmin}
        isAcceptedByAdmin={form.isAcceptedByAdmin}
        isBlockedFromEdit={form.isBlockedFromEdit}
        isInitialDraft={form.isInitialDraft}
        isSubmitting={form.isSubmitting}
        submitError={form.submitError}
        initialProduct={initialProduct}
        onDismissError={() => form.setSubmitError(null)}
        onSubmit={(actionType) => form.handleSubmit(actionType)}
      />

      {/* Form Body: Immaculate Single-Column Clean Surface Stack */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          form.handleSubmit('PENDING_APPROVAL', e);
        }}
        className="space-y-8"
      >
        {/* Section 1: Product Core Details */}
        <BasicInfoSection
          title={form.title}
          onTitleChange={form.setTitle}
          masterSku={form.masterSku}
          onMasterSkuChange={form.setMasterSku}
          copiedSku={form.copiedSku}
          onCopySku={form.handleCopySku}
          onGenerateNewSku={form.handleGenerateNewSku}
          isPublishedEdit={form.isPublishedEdit}
          declaredValue={form.declaredValue}
          onDeclaredValueChange={form.setDeclaredValue}
          category={form.category}
          onCategoryChange={form.setCategory}
          subcategory={form.subcategory}
          onSubcategoryChange={form.setSubcategory}
          categories={form.categories}
          description={form.description}
          onDescriptionChange={form.setDescription}
        />

        {/* Section 2: Media & Product Images */}
        <MediaGallerySection
          imageUrl={media.imageUrl}
          galleryImages={media.galleryImages}
          imageInputMode={media.imageInputMode}
          onImageInputModeChange={media.setImageInputMode}
          urlInput={media.urlInput}
          onUrlInputChange={media.setUrlInput}
          urlError={media.urlError}
          onClearUrlError={() => media.setUrlError(null)}
          onAddUrlImage={media.handleAddUrlImage}
          onApplyPreset={media.handleApplyPreset}
          onSetAsMainPhoto={media.handleSetAsMainPhoto}
          onRemovePhoto={media.handleRemovePhoto}
          onTriggerMainUpload={() => media.mainImageInputRef.current?.click()}
          onTriggerGalleryUpload={() => media.galleryFileInputRef.current?.click()}
        />

        {/* Section 3: Product Archetype & Variants */}
        <VariantsSection
          productType={form.productType}
          onProductTypeChange={form.handleProductTypeChange}
          imageUrl={media.imageUrl}
          isAcceptedByAdmin={form.isAcceptedByAdmin}
          colors={variants.colors}
          allSizes={variants.allSizes}
          customSizeInputs={variants.customSizeInputs}
          onCustomSizeInputsChange={variants.setCustomSizeInputs}
          onAddColor={variants.handleAddColor}
          onUpdateColorHex={variants.handleUpdateColorHex}
          onUpdateColorName={variants.handleUpdateColorName}
          onTriggerColorUpload={media.triggerColorUpload}
          onRemoveColor={variants.handleRemoveColor}
          onToggleColorSize={variants.handleToggleColorSize}
          onAddCustomSizeToColor={variants.handleAddCustomSizeToColor}
          electronicStorages={variants.electronicStorages}
          setElectronicStorages={variants.setElectronicStorages}
          newStorageInput={variants.newStorageInput}
          setNewStorageInput={variants.setNewStorageInput}
          beautyVolumes={variants.beautyVolumes}
          setBeautyVolumes={variants.setBeautyVolumes}
          newVolumeInput={variants.newVolumeInput}
          setNewVolumeInput={variants.setNewVolumeInput}
          groceryPacks={variants.groceryPacks}
          setGroceryPacks={variants.setGroceryPacks}
          newPackInput={variants.newPackInput}
          setNewPackInput={variants.setNewPackInput}
          generatedVariants={variants.generatedVariants}
          computedTotalStock={variants.computedTotalStock}
          bulkStockValue={variants.bulkStockValue}
          onBulkStockValueChange={variants.setBulkStockValue}
          onBulkApplyStock={variants.handleBulkApplyStock}
          onStockChange={variants.handleStockChange}
          onRemoveVariant={variants.handleRemoveVariant}
          standardStock={variants.standardStock}
          onStandardStockChange={variants.setStandardStock}
        />

        {/* Section 4: Key Features & Bullet Highlights */}
        <FeaturesSection
          features={form.features}
          newFeatureText={form.newFeatureText}
          onNewFeatureTextChange={form.setNewFeatureText}
          onAddFeature={form.handleAddFeature}
          onRemoveFeature={form.handleRemoveFeature}
        />

        {/* Section 7: Storefront Visibility Status (hidden for published product pending edits) */}
        {!form.isPublishedEdit && (
          <PublishingStatusSection
            isApprovedByAdmin={form.isApprovedByAdmin}
            status={form.status}
            onStatusChange={form.setStatus}
          />
        )}

        {/* Bottom Actions */}
        <ProductFormFooter
          isAcceptedByAdmin={form.isAcceptedByAdmin}
          isSubmitting={form.isSubmitting}
          isBlockedFromEdit={form.isBlockedFromEdit}
          isPublishedEdit={form.isPublishedEdit}
          isInitialDraft={form.isInitialDraft}
          initialProduct={initialProduct}
          onSubmit={(actionType) => form.handleSubmit(actionType)}
        />
      </form>

      {/* Hidden file inputs */}
      <input
        type="file"
        ref={media.mainImageInputRef}
        onChange={media.handleMainImageChange}
        accept="image/*"
        className="hidden"
      />
      <input
        type="file"
        ref={media.colorFileInputRef}
        onChange={media.handleColorFileChange}
        accept="image/*"
        className="hidden"
      />
      <input
        type="file"
        ref={media.galleryFileInputRef}
        onChange={media.handleGalleryFileChange}
        accept="image/*"
        multiple
        className="hidden"
      />
    </div>
  );
}
