import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'URIAGE AI-Based Skin Barrier Analysis',
    short_name: 'Skin Barrier',
    start_url: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#eef5fb',
    theme_color: '#003a8c',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  };
}
