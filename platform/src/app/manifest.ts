import type { MetadataRoute } from 'next';

/** Web app manifest (served at /manifest.webmanifest). Icons are made from the approved INOK mark; see MITRA-Landing tools/make_icons.py. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'INOK',
    short_name: 'INOK',
    description: 'Discover verified suppliers, government assistance, financing and business opportunities.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#981B40',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
