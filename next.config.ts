import type { NextConfig } from 'next';

/**
 * Security headers that do not depend on the request. The Content-Security-Policy (with a per-request
 * nonce) and HSTS are set in src/proxy.ts.
 */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(self), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=()',
  },
];

const nextConfig: NextConfig = {
  output: 'standalone',
  // A separate build directory lets the e2e build (NEXT_PUBLIC_E2E=1) live next to the normal one.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  poweredByHeader: false,
  reactStrictMode: true,
  serverExternalPackages: ['@node-rs/argon2', 'pino', 'postgres'],
  outputFileTracingIncludes: { '/api/**/*': ['./prompts/**/*'] },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      {
        source: '/vendor/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
    ];
  },
};

export default nextConfig;
