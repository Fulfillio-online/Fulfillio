'use client';

import React from 'react';
import type { CustomerNoteDesignPreset } from './customerNoteDesigns';
import { NOTE_FONT_FAMILIES, NOTE_FONT_VARIABLES_CLASS } from './noteFonts';
import { sanitizeSafeMediaSrc } from '@/lib/urlSafety';

export type CustomerNoteTheme = 'botanical' | 'editorial' | 'thermal';
export type CustomerNoteFont = 'signature' | 'natural' | 'calligraphy';

export interface CustomerNotePrintOptions {
  noteText: string;
  recipientName?: string;
  showRecipient?: boolean;
  senderName?: string;
  showSender?: boolean;
  showOrderRef?: boolean;
  theme: CustomerNoteTheme;
  font: CustomerNoteFont;
  design?: CustomerNoteDesignPreset;
}

export interface CustomerNoteCardProps {
  orderId: string;
  noteText: string;
  recipientName?: string;
  showRecipient?: boolean;
  senderName?: string;
  showSender?: boolean;
  storeName?: string;
  logoUrl?: string;
  showOrderRef?: boolean;
  orderDate?: string;
  theme?: CustomerNoteTheme;
  font?: CustomerNoteFont;
  design?: CustomerNoteDesignPreset;
}

export const CUSTOMER_NOTE_FONT_STACKS: Record<
  CustomerNoteFont,
  { label: string; subtitle: string; family: string; lineHeight: number }
> = {
  signature: {
    label: 'Signature Script',
    subtitle: 'Warm flowing cursive',
    family: NOTE_FONT_FAMILIES.signature,
    lineHeight: 1.48,
  },
  natural: {
    label: 'Natural Pen',
    subtitle: 'Personal hand-penned feel',
    family: NOTE_FONT_FAMILIES.natural,
    lineHeight: 1.42,
  },
  calligraphy: {
    label: 'Royal Calligraphy',
    subtitle: 'Luxury boutique script',
    family: NOTE_FONT_FAMILIES.calligraphy,
    lineHeight: 1.55,
  },
};

const SERIF_FONT = NOTE_FONT_FAMILIES.serif;

function computeBodyFontSize(text: string, font: CustomerNoteFont): number {
  const len = (text || '').trim().length;
  const lines = (text || '').split(/\r?\n/).length;
  const effectiveLen = len + Math.max(0, lines - 2) * 32;

  const boost = font === 'calligraphy' ? 3 : font === 'natural' ? 1 : 0;

  if (effectiveLen <= 55) return 29 + boost;
  if (effectiveLen <= 115) return 25 + boost;
  if (effectiveLen <= 190) return 21 + boost;
  if (effectiveLen <= 280) return 18 + boost;
  return 16;
}

function getInitials(name?: string): string {
  const clean = (name || '').trim();
  if (!clean) return '✦';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function BotanicalCorner({
  className,
  stroke,
}: {
  className?: string;
  stroke: string;
}) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Delicate corner stem */}
      <path
        d="M6 54 C6 26, 26 6, 54 6"
        stroke={stroke}
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      {/* Subtle inner arc */}
      <path
        d="M12 44 C13 26, 26 13, 44 12"
        stroke={stroke}
        strokeWidth="0.75"
        strokeOpacity="0.65"
        strokeLinecap="round"
      />
      {/* Leaf 1 */}
      <path
        d="M18 28 C12 22, 14 14, 22 16 C23 22, 21 26, 18 28 Z"
        stroke={stroke}
        strokeWidth="1.1"
        fill={stroke}
        fillOpacity="0.12"
      />
      {/* Leaf 2 */}
      <path
        d="M28 18 C22 12, 14 14, 16 22 C22 23, 26 21, 28 18 Z"
        stroke={stroke}
        strokeWidth="1.1"
        fill={stroke}
        fillOpacity="0.12"
      />
      {/* Small buds */}
      <circle cx="9" cy="40" r="1.6" fill={stroke} />
      <circle cx="40" cy="9" r="1.6" fill={stroke} />
      <circle cx="13" cy="13" r="2.1" fill={stroke} fillOpacity="0.85" />
    </svg>
  );
}

function DividerFlourish({ color, isThermal }: { color: string; isThermal?: boolean }) {
  return (
    <svg
      viewBox="0 0 180 18"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-36 h-4 mx-auto"
      aria-hidden="true"
    >
      <line
        x1="4"
        y1="9"
        x2="72"
        y2="9"
        stroke={color}
        strokeWidth={isThermal ? '1.3' : '0.9'}
        strokeOpacity={isThermal ? '1' : '0.65'}
      />
      <line
        x1="108"
        y1="9"
        x2="176"
        y2="9"
        stroke={color}
        strokeWidth={isThermal ? '1.3' : '0.9'}
        strokeOpacity={isThermal ? '1' : '0.65'}
      />
      <path
        d="M90 2 L96 9 L90 16 L84 9 Z"
        stroke={color}
        strokeWidth={isThermal ? '1.4' : '1'}
        fill={isThermal ? color : color}
        fillOpacity={isThermal ? '0.9' : '0.18'}
      />
      <circle cx="77" cy="9" r="1.5" fill={color} />
      <circle cx="103" cy="9" r="1.5" fill={color} />
    </svg>
  );
}

export function CustomerNoteCard({
  orderId,
  noteText,
  recipientName,
  showRecipient,
  senderName,
  showSender,
  storeName,
  logoUrl,
  showOrderRef,
  orderDate,
  theme = 'botanical',
  font = 'signature',
  design,
}: CustomerNoteCardProps) {
  const effectiveFont: CustomerNoteFont = design?.font || font || 'signature';
  const fontSpec =
    CUSTOMER_NOTE_FONT_STACKS[effectiveFont] || CUSTOMER_NOTE_FONT_STACKS.signature;
  const trimmedNote = (noteText || '').trim();
  const displayNote =
    trimmedNote || 'Wishing you joy and warmth with this special package.';
  const bodyFontSize = computeBodyFontSize(displayNote, effectiveFont);
  const cleanOrderId = (orderId || '').replace(/^#/, '');
  const displayDate =
    orderDate ||
    new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

  const resolvedShowRecipient =
    showRecipient !== undefined ? showRecipient : (design?.showRecipient ?? true);
  const resolvedShowSender =
    showSender !== undefined ? showSender : (design?.showSender ?? true);
  const resolvedShowOrderRef =
    showOrderRef !== undefined ? showOrderRef : (design?.showOrderRef ?? true);

  const borderStyle = design?.borderStyle || theme;
  const isBotanical = borderStyle === 'botanical';
  const isEditorial = borderStyle === 'editorial';
  const isThermal = borderStyle === 'thermal';
  const isMinimal = borderStyle === 'minimal';
  const isDouble = borderStyle === 'double';

  // Theme color palette (uses custom design colors when provided)
  const palette = design
    ? {
        bg: design.bgColor || '#FFFDF7',
        outerBorder: design.outerBorderColor || '#C7A27C',
        innerBorder: design.innerBorderColor || '#DEC4A5',
        accent: design.accentColor || '#A67346',
        eyebrow: design.accentColor || '#9A6B41',
        heading: design.textColor || '#2C221B',
        ink: design.textColor || '#231B15',
        muted: design.mutedColor || '#7B6756',
        sealBg: design.sealBgColor || '#F6ECE0',
        sealBorder: design.outerBorderColor || '#C7A27C',
      }
    : isBotanical
    ? {
        bg: '#FFFDF7',
        outerBorder: '#C7A27C',
        innerBorder: '#DEC4A5',
        accent: '#A67346',
        eyebrow: '#9A6B41',
        heading: '#2C221B',
        ink: '#231B15',
        muted: '#7B6756',
        sealBg: '#F6ECE0',
        sealBorder: '#C7A27C',
      }
    : isEditorial
    ? {
        bg: '#FFFFFF',
        outerBorder: '#1E293B',
        innerBorder: '#CBD5E1',
        accent: '#334155',
        eyebrow: '#64748B',
        heading: '#0F172A',
        ink: '#0F172A',
        muted: '#64748B',
        sealBg: '#F8FAFC',
        sealBorder: '#334155',
      }
    : {
        bg: '#FFFFFF',
        outerBorder: '#000000',
        innerBorder: '#000000',
        accent: '#000000',
        eyebrow: '#000000',
        heading: '#000000',
        ink: '#000000',
        muted: '#111111',
        sealBg: '#FFFFFF',
        sealBorder: '#000000',
      };

  const eyebrowLabel =
    design?.eyebrowText?.trim() || (isEditorial ? 'Personal Message' : 'With Love & Care');
  const headingLabel = design?.headingText?.trim() || 'A Note For You';
  const signoffLabel = design?.signoffLabel?.trim() || 'Warmly,';
  const backgroundImageUrl = sanitizeSafeMediaSrc(design?.backgroundImageUrl);
  const safeLogoSrc = sanitizeSafeMediaSrc(logoUrl);

  const resolvedSender = (senderName || storeName || '').trim();
  const monogram = getInitials(resolvedSender || recipientName);

  return (
    <div
      className={`mx-auto select-none overflow-hidden shadow-2xl print:shadow-none ${NOTE_FONT_VARIABLES_CLASS}`}
      style={{
        width: '384px',
        height: '576px',
        backgroundColor: palette.bg,
        color: palette.ink,
        padding: '16px',
        boxSizing: 'border-box',
        position: 'relative',
      }}
    >
      {/* Optional custom card background image */}
      {backgroundImageUrl && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: `url("${backgroundImageUrl.replace(/"/g, '%22')}")`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            opacity: 0.24,
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Subtle archival paper grain tint for Botanical Ivory */}
      {isBotanical && !backgroundImageUrl && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'radial-gradient(circle at 20% 15%, rgba(235, 211, 181, 0.22) 0%, transparent 55%), radial-gradient(circle at 85% 85%, rgba(217, 178, 138, 0.18) 0%, transparent 55%)',
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Outer Frame */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          border: isMinimal
            ? `1px solid ${palette.outerBorder}`
            : isDouble
            ? `3px double ${palette.outerBorder}`
            : isThermal
            ? `2px solid ${palette.outerBorder}`
            : `1.5px solid ${palette.outerBorder}`,
          padding: isEditorial ? '10px' : isMinimal ? '4px' : '7px',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Editorial corner registration ticks */}
        {isEditorial && (
          <>
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: '-4px',
                left: '-4px',
                width: '12px',
                height: '12px',
                borderTop: `2.5px solid ${palette.outerBorder}`,
                borderLeft: `2.5px solid ${palette.outerBorder}`,
              }}
            />
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: '-4px',
                right: '-4px',
                width: '12px',
                height: '12px',
                borderTop: `2.5px solid ${palette.outerBorder}`,
                borderRight: `2.5px solid ${palette.outerBorder}`,
              }}
            />
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                bottom: '-4px',
                left: '-4px',
                width: '12px',
                height: '12px',
                borderBottom: `2.5px solid ${palette.outerBorder}`,
                borderLeft: `2.5px solid ${palette.outerBorder}`,
              }}
            />
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                bottom: '-4px',
                right: '-4px',
                width: '12px',
                height: '12px',
                borderBottom: `2.5px solid ${palette.outerBorder}`,
                borderRight: `2.5px solid ${palette.outerBorder}`,
              }}
            />
          </>
        )}

        {/* Inner Decorative Mat */}
        <div
          style={{
            position: 'relative',
            flex: 1,
            border: isMinimal
              ? 'none'
              : isThermal
              ? `1px dashed ${palette.innerBorder}`
              : `1px solid ${palette.innerBorder}`,
            padding: safeLogoSrc ? '16px 24px 16px' : '22px 24px 18px',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          {/* Botanical / Thermal Corner Flourishes */}
          {(isBotanical || isThermal) && (
            <>
              <BotanicalCorner
                className="w-11 h-11 absolute top-1.5 left-1.5 pointer-events-none"
                stroke={palette.accent}
              />
              <BotanicalCorner
                className="w-11 h-11 absolute top-1.5 right-1.5 -scale-x-100 pointer-events-none"
                stroke={palette.accent}
              />
              <BotanicalCorner
                className="w-11 h-11 absolute bottom-1.5 left-1.5 -scale-y-100 pointer-events-none"
                stroke={palette.accent}
              />
              <BotanicalCorner
                className="w-11 h-11 absolute bottom-1.5 right-1.5 -scale-x-100 -scale-y-100 pointer-events-none"
                stroke={palette.accent}
              />
            </>
          )}

          {/* TOP HEADER */}
          <div className="text-center space-y-1.5 relative z-10 pt-0.5">
            {safeLogoSrc && (
              <div className="flex justify-center pb-0.5">
                <div
                  className="h-9 max-w-[128px] px-2 py-1 rounded-md flex items-center justify-center overflow-hidden"
                  style={{
                    backgroundColor: isThermal ? '#FFFFFF' : 'rgba(255, 255, 255, 0.88)',
                    border: `${isThermal ? '1.5px' : '1px'} solid ${palette.innerBorder}`,
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={safeLogoSrc}
                    alt={resolvedSender || 'Store logo'}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              </div>
            )}
            <p
              style={{
                fontFamily: SERIF_FONT,
                fontSize: '9.5px',
                letterSpacing: '0.28em',
                textTransform: 'uppercase',
                fontWeight: 600,
                color: palette.eyebrow,
              }}
            >
              {eyebrowLabel}
            </p>
            <h2
              style={{
                fontFamily: SERIF_FONT,
                fontSize: '23px',
                fontStyle: 'italic',
                fontWeight: 600,
                lineHeight: 1.1,
                color: palette.heading,
                letterSpacing: '0.01em',
              }}
            >
              {headingLabel}
            </h2>
            <div className="pt-0.5">
              <DividerFlourish color={palette.accent} isThermal={isThermal} />
            </div>
          </div>

          {/* CENTER HANDWRITTEN MESSAGE BODY */}
          <div className="flex-1 flex flex-col justify-center py-3 px-1 relative z-10">
            {resolvedShowRecipient && recipientName && recipientName.trim() && (
              <p
                className="mb-2.5 text-left"
                style={{
                  fontFamily: fontSpec.family,
                  fontSize: `${Math.min(27, bodyFontSize + 2)}px`,
                  fontWeight: 600,
                  lineHeight: 1.25,
                  color: palette.heading,
                }}
              >
                Dear {recipientName.trim()},
              </p>
            )}

            {/* Subtle opening quote mark */}
            <div className="relative">
              <span
                aria-hidden="true"
                style={{
                  fontFamily: SERIF_FONT,
                  fontSize: '42px',
                  lineHeight: 0.6,
                  color: palette.accent,
                  opacity: isThermal ? 0.35 : 0.25,
                  position: 'absolute',
                  top: '-6px',
                  left: '-8px',
                  pointerEvents: 'none',
                }}
              >
                &ldquo;
              </span>
              <p
                className="whitespace-pre-line break-words text-center px-2"
                style={{
                  fontFamily: fontSpec.family,
                  fontSize: `${bodyFontSize}px`,
                  fontWeight: effectiveFont === 'calligraphy' ? 400 : 600,
                  lineHeight: fontSpec.lineHeight,
                  color: palette.ink,
                }}
              >
                {displayNote}
              </p>
            </div>
          </div>

          {/* BOTTOM SIGNATURE & SEAL */}
          <div className="relative z-10 pt-2 space-y-2.5">
            {resolvedShowSender && resolvedSender && (
              <div className="text-right pr-2">
                <p
                  style={{
                    fontFamily: SERIF_FONT,
                    fontSize: '10px',
                    fontStyle: 'italic',
                    letterSpacing: '0.08em',
                    color: palette.muted,
                  }}
                >
                  {signoffLabel}
                </p>
                <p
                  style={{
                    fontFamily: fontSpec.family,
                    fontSize: '23px',
                    fontWeight: 600,
                    lineHeight: 1.15,
                    color: palette.heading,
                  }}
                >
                  {resolvedSender}
                </p>
              </div>
            )}

            {/* Monogram Wax-Seal Emblem & Subtle Order Ref */}
            <div
              className="pt-2.5 flex items-center justify-between gap-2"
              style={{
                borderTop: `1px solid ${palette.innerBorder}`,
              }}
            >
              <div className="min-w-0">
                {resolvedShowOrderRef && cleanOrderId ? (
                  <p
                    className="truncate"
                    style={{
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                      fontSize: '8.5px',
                      letterSpacing: '0.08em',
                      color: palette.muted,
                      fontWeight: isThermal ? 700 : 500,
                    }}
                  >
                    #{cleanOrderId}
                  </p>
                ) : (
                  <p
                    style={{
                      fontFamily: SERIF_FONT,
                      fontSize: '9px',
                      fontStyle: 'italic',
                      color: palette.muted,
                    }}
                  >
                    Packed with care
                  </p>
                )}
              </div>

              {/* Center Monogram Seal */}
              <div
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '9999px',
                  backgroundColor: palette.sealBg,
                  border: `${isThermal ? '1.5px' : '1px'} solid ${palette.sealBorder}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <span
                  style={{
                    fontFamily: SERIF_FONT,
                    fontSize: '10px',
                    fontWeight: 600,
                    letterSpacing: '0.05em',
                    color: palette.heading,
                  }}
                >
                  {monogram}
                </span>
              </div>

              <div className="min-w-0 text-right">
                <p
                  className="truncate"
                  style={{
                    fontFamily: SERIF_FONT,
                    fontSize: '9px',
                    letterSpacing: '0.06em',
                    color: palette.muted,
                    fontWeight: isThermal ? 700 : 500,
                  }}
                >
                  {displayDate}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
