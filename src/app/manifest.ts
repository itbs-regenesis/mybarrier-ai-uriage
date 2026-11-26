import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'URIAGE Skin Barrier Check',
    short_name: 'Skin Barrier',
    start_url: '/toko',
    display: 'standalone',
    orientation: 'any',
    background_color: '#eef5fb',
    theme_color: '#003a8c',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  };
}
