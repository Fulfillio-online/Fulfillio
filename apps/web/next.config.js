/** @type {import('next').NextConfig} */
const rawPublicApiUrl = process.env.NEXT_PUBLIC_API_URL?.trim() || '';
const isProd = process.env.NODE_ENV === 'production';

const apiBaseUrl = (
  process.env.INTERNAL_API_URL ||
  rawPublicApiUrl ||
  'http://localhost:4000/api'
).replace(/\/$/, '');

const publicApiUrl = (
  rawPublicApiUrl ||
  (isProd ? 'https://api.fulfillio.online/api' : 'http://localhost:4000/api')
).replace(/\/$/, '');

let publicApiOrigin = '';
try {
  publicApiOrigin = new URL(publicApiUrl).origin;
} catch {
  publicApiOrigin = '';
}

const connectSources = Array.from(
  new Set(
    [
      "'self'",
      publicApiOrigin,
      ...(!isProd
        ? ['http://localhost:4000', 'http://127.0.0.1:4000', 'ws:', 'wss:']
        : []),
    ].filter(Boolean)
  )
).join(' ');

const imgSources = [
  "'self'",
  'data:',
  'blob:',
  'https:',
  ...(!isProd ? ['http://localhost:4000', 'http://127.0.0.1:4000'] : []),
].join(' ');

const cspDirectives = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? '' : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  `img-src ${imgSources}`,
  `connect-src ${connectSources}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
].join('; ');

const enableStandalone =
  process.env.NEXT_OUTPUT_STANDALONE === 'true' ||
  (process.env.NEXT_OUTPUT_STANDALONE !== 'false' && process.platform !== 'win32');

const nextConfig = {
  ...(enableStandalone ? { output: 'standalone' } : {}),
  compress: true,
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: ['lucide-react', '@tanstack/react-query', 'recharts'],
  },
  ...(rawPublicApiUrl ? { env: { NEXT_PUBLIC_API_URL: rawPublicApiUrl } } : {}),
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [],
  },
  async headers() {
    const securityHeaders = [
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
      { key: 'Content-Security-Policy', value: cspDirectives },
    ];

    if (isProd) {
      securityHeaders.push({
        key: 'Strict-Transport-Security',
        value: 'max-age=31536000; includeSubDomains',
      });
    }

    return [
      {
        source: '/_next/static/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      {
        source: '/images/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${apiBaseUrl}/:path*`,
      },
    ];
  },
};

module.exports = nextConfig;
