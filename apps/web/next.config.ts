import type { NextConfig } from 'next';

const apiUrl = process.env.API_URL ?? 'http://localhost:3001';

const nextConfig: NextConfig = {
  rewrites: async () => [{ source: '/api/:path*', destination: `${apiUrl}/api/:path*` }],
};

export default nextConfig;
