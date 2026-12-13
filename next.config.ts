import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // 프로덕션 빌드에서 console 제거
  compiler: {
    removeConsole: process.env.NODE_ENV === 'production',
  },

  // 개발에서는 FastAPI가 별도 포트에 뜬다. 배포에서는 vercel.json이 같은 경로를 처리하므로
  // 프론트는 양쪽 모두 상대 경로 '/api/py/*'만 쓴다.
  async rewrites() {
    if (process.env.NODE_ENV !== 'development') return [];
    return [
      {
        source: '/api/py/:path*',
        destination: 'http://localhost:8000/api/py/:path*',
      },
    ];
  },

  // OpenLayers 관련 설정
  webpack: (config) => {
    config.module.rules.push({
      test: /\.(csv|xlsx|xls)$/,
      loader: 'file-loader',
    });

    return config;
  },
};

export default nextConfig;
