'use client';

import { useEffect, useState, useCallback } from 'react';
import type { CustomerNoteFont, CustomerNoteTheme } from './CustomerNoteCard';

export type CustomerNoteBorderStyle =
  | 'botanical'
  | 'editorial'
  | 'thermal'
  | 'double'
  | 'minimal';

export interface CustomerNoteDesignPreset {
  id: string;
  name: string;
  subtitle: string;
  isCustom?: boolean;
  /** Legacy theme fallback for built-in presets */
  baseTheme?: CustomerNoteTheme;
  font: CustomerNoteFont;
  borderStyle: CustomerNoteBorderStyle;
  eyebrowText: string;
  headingText: string;
  signoffLabel: string;
  bgColor: string;
  outerBorderColor: string;
  innerBorderColor: string;
  accentColor: string;
  textColor: string;
  mutedColor: string;
  sealBgColor: string;
  backgroundImageUrl?: string;
  showRecipient: boolean;
  showSender: boolean;
  showOrderRef: boolean;
}

export const STORAGE_KEY_CUSTOM_NOTE_DESIGNS = 'fulfillio_custom_note_designs_v1';
export const STORAGE_KEY_ACTIVE_NOTE_DESIGN_ID = 'fulfillio_active_note_design_id_v1';
export const NOTE_DESIGN_SYNC_EVENT = 'fulfillio-note-design-sync';

export const BUILTIN_CUSTOMER_NOTE_DESIGNS: CustomerNoteDesignPreset[] = [
  {
    id: 'botanical',
    name: 'Botanical Ivory',
    subtitle: 'Warm cream stationery & flourishes',
    isCustom: false,
    baseTheme: 'botanical',
    font: 'signature',
    borderStyle: 'botanical',
    eyebrowText: 'With Love & Care',
    headingText: 'A Note For You',
    signoffLabel: 'Warmly,',
    bgColor: '#FFFDF7',
    outerBorderColor: '#C7A27C',
    innerBorderColor: '#DEC4A5',
    accentColor: '#A67346',
    textColor: '#231B15',
    mutedColor: '#7B6756',
    sealBgColor: '#F6ECE0',
    showRecipient: true,
    showSender: true,
    showOrderRef: true,
  },
  {
    id: 'editorial',
    name: 'Minimalist Atelier',
    subtitle: 'Clean gallery luxury card',
    isCustom: false,
    baseTheme: 'editorial',
    font: 'calligraphy',
    borderStyle: 'editorial',
    eyebrowText: 'Personal Message',
    headingText: 'A Note For You',
    signoffLabel: 'Warmly,',
    bgColor: '#FFFFFF',
    outerBorderColor: '#1E293B',
    innerBorderColor: '#CBD5E1',
    accentColor: '#334155',
    textColor: '#0F172A',
    mutedColor: '#64748B',
    sealBgColor: '#F8FAFC',
    showRecipient: true,
    showSender: true,
    showOrderRef: true,
  },
  {
    id: 'thermal',
    name: 'Thermal Crisp B&W',
    subtitle: 'High-contrast for 4x6" thermal',
    isCustom: false,
    baseTheme: 'thermal',
    font: 'natural',
    borderStyle: 'thermal',
    eyebrowText: 'With Love & Care',
    headingText: 'A Note For You',
    signoffLabel: 'Warmly,',
    bgColor: '#FFFFFF',
    outerBorderColor: '#000000',
    innerBorderColor: '#000000',
    accentColor: '#000000',
    textColor: '#000000',
    mutedColor: '#111111',
    sealBgColor: '#FFFFFF',
    showRecipient: true,
    showSender: true,
    showOrderRef: true,
  },
];

export const DEFAULT_NOTE_DESIGN_ID = 'botanical';

function notifyNoteDesignSync() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(NOTE_DESIGN_SYNC_EVENT));
}

export function getCustomCustomerNoteDesigns(): CustomerNoteDesignPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CUSTOM_NOTE_DESIGNS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is CustomerNoteDesignPreset => Boolean(item && item.id && item.name))
      .map((item) => ({ ...item, isCustom: true }));
  } catch {
    return [];
  }
}

export function getAllCustomerNoteDesigns(): CustomerNoteDesignPreset[] {
  return [...BUILTIN_CUSTOMER_NOTE_DESIGNS, ...getCustomCustomerNoteDesigns()];
}

export function getActiveCustomerNoteDesignId(): string {
  if (typeof window === 'undefined') return DEFAULT_NOTE_DESIGN_ID;
  try {
    const saved = localStorage.getItem(STORAGE_KEY_ACTIVE_NOTE_DESIGN_ID);
    if (!saved) return DEFAULT_NOTE_DESIGN_ID;
    const all = getAllCustomerNoteDesigns();
    if (all.some((d) => d.id === saved)) return saved;
    return DEFAULT_NOTE_DESIGN_ID;
  } catch {
    return DEFAULT_NOTE_DESIGN_ID;
  }
}

export function getActiveCustomerNoteDesign(): CustomerNoteDesignPreset {
  const all = getAllCustomerNoteDesigns();
  const activeId = getActiveCustomerNoteDesignId();
  return all.find((d) => d.id === activeId) || BUILTIN_CUSTOMER_NOTE_DESIGNS[0];
}

export function setActiveCustomerNoteDesignId(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_ACTIVE_NOTE_DESIGN_ID, id);
    notifyNoteDesignSync();
  } catch {
    // ignore storage errors
  }
}

export function addCustomCustomerNoteDesign(
  input: Omit<CustomerNoteDesignPreset, 'id' | 'isCustom'>,
  setAsActive = true
): CustomerNoteDesignPreset {
  const newDesign: CustomerNoteDesignPreset = {
    ...input,
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    isCustom: true,
  };
  if (typeof window !== 'undefined') {
    try {
      const existing = getCustomCustomerNoteDesigns();
      const next = [...existing, newDesign];
      localStorage.setItem(STORAGE_KEY_CUSTOM_NOTE_DESIGNS, JSON.stringify(next));
      if (setAsActive) {
        localStorage.setItem(STORAGE_KEY_ACTIVE_NOTE_DESIGN_ID, newDesign.id);
      }
      notifyNoteDesignSync();
    } catch {
      // ignore storage quota errors
    }
  }
  return newDesign;
}

export function deleteCustomCustomerNoteDesign(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = getCustomCustomerNoteDesigns();
    const next = existing.filter((d) => d.id !== id);
    localStorage.setItem(STORAGE_KEY_CUSTOM_NOTE_DESIGNS, JSON.stringify(next));
    const currentActive = localStorage.getItem(STORAGE_KEY_ACTIVE_NOTE_DESIGN_ID);
    if (currentActive === id) {
      localStorage.setItem(STORAGE_KEY_ACTIVE_NOTE_DESIGN_ID, DEFAULT_NOTE_DESIGN_ID);
    }
    notifyNoteDesignSync();
  } catch {
    // ignore storage errors
  }
}

export function useCustomerNoteDesigns() {
  const [designs, setDesigns] = useState<CustomerNoteDesignPreset[]>(BUILTIN_CUSTOMER_NOTE_DESIGNS);
  const [activeDesignId, setActiveIdState] = useState<string>(DEFAULT_NOTE_DESIGN_ID);

  const refresh = useCallback(() => {
    setDesigns(getAllCustomerNoteDesigns());
    setActiveIdState(getActiveCustomerNoteDesignId());
  }, []);

  useEffect(() => {
    refresh();
    const onSync = () => refresh();
    window.addEventListener(NOTE_DESIGN_SYNC_EVENT, onSync);
    window.addEventListener('storage', onSync);
    return () => {
      window.removeEventListener(NOTE_DESIGN_SYNC_EVENT, onSync);
      window.removeEventListener('storage', onSync);
    };
  }, [refresh]);

  const activeDesign =
    designs.find((d) => d.id === activeDesignId) || BUILTIN_CUSTOMER_NOTE_DESIGNS[0];

  const selectDesign = useCallback((id: string) => {
    setActiveCustomerNoteDesignId(id);
  }, []);

  const addDesign = useCallback(
    (input: Omit<CustomerNoteDesignPreset, 'id' | 'isCustom'>, setAsActive = true) => {
      return addCustomCustomerNoteDesign(input, setAsActive);
    },
    []
  );

  const removeDesign = useCallback((id: string) => {
    deleteCustomCustomerNoteDesign(id);
  }, []);

  return {
    designs,
    activeDesignId,
    activeDesign,
    selectDesign,
    addDesign,
    removeDesign,
  };
}
