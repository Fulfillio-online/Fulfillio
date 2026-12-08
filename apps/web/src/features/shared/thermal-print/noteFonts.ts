import {
  Atma,
  Caveat,
  Cormorant_Garamond,
  Dancing_Script,
  Galada,
  Great_Vibes,
} from 'next/font/google';

const atma = Atma({
  subsets: ['latin', 'bengali'],
  weight: ['400', '500', '600'],
  display: 'swap',
  variable: '--font-atma',
});

const caveat = Caveat({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  display: 'swap',
  variable: '--font-caveat',
});

const cormorantGaramond = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  style: ['normal', 'italic'],
  display: 'swap',
  variable: '--font-cormorant-garamond',
});

const dancingScript = Dancing_Script({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  display: 'swap',
  variable: '--font-dancing-script',
});

const galada = Galada({
  subsets: ['latin', 'bengali'],
  weight: '400',
  display: 'swap',
  variable: '--font-galada',
});

const greatVibes = Great_Vibes({
  subsets: ['latin'],
  weight: '400',
  display: 'swap',
  variable: '--font-great-vibes',
});

export const NOTE_FONT_VARIABLES_CLASS = [
  atma.variable,
  caveat.variable,
  cormorantGaramond.variable,
  dancingScript.variable,
  galada.variable,
  greatVibes.variable,
].join(' ');

export const NOTE_FONT_FAMILIES = {
  signature: `${dancingScript.style.fontFamily}, ${galada.style.fontFamily}, 'Segoe Script', cursive`,
  natural: `${caveat.style.fontFamily}, ${atma.style.fontFamily}, 'Segoe Script', cursive`,
  calligraphy: `${greatVibes.style.fontFamily}, ${galada.style.fontFamily}, 'Brush Script MT', cursive`,
  serif: `${cormorantGaramond.style.fontFamily}, Georgia, 'Times New Roman', serif`,
};
