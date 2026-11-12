// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import vercel from '@astrojs/vercel';

const isDevServer = process.argv.includes('dev');

// https://astro.build/config
export default defineConfig({
  output: 'server',
  adapter: vercel({
    staticHeaders: true,
  }),
  integrations: [react()],
  // Enable strict SHA-256 hash CSP for production builds; Astro dev/Vite HMR emits unhashed inline island scripts
  ...(isDevServer
    ? {}
    : {
        security: {
          csp: {
            algorithm: 'SHA-256',
            scriptDirective: {
              resources: [
                "'self'",
                'https://vercel.live',
                'https://*.vercel-insights.com',
                'https://va.vercel-scripts.com',
              ],
            },
            styleDirective: {
              resources: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
            },
            directives: [
              "default-src 'self'",
              "font-src 'self' data: https://fonts.gstatic.com",
              "img-src 'self' data:",
              "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.vercel-insights.com https://va.vercel-scripts.com",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
            ],
          },
        },
      }),
  devToolbar: {
    enabled: false,
  },
  vite: {
    plugins: [tailwindcss()],
    server: {
      fs: {
        strict: false,
      },
    },
    optimizeDeps: {
      exclude: ['@astrojs/vercel'],
    },
  },
});
