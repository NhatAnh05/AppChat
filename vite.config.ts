import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { createLocalMediaProxy } from './scripts/local-media-proxy.ts';

const localKey = process.env.LYRA_LOCAL_MEDIA_KEY || '';
const local = process.env.LYRA_LOCAL_MEDIA_MODE === '1' && /^[a-f0-9]{64}$/.test(localKey);
export default defineConfig(({mode}) => {
  const env = loadEnv(mode, process.cwd(), '');
  const gateway = local ? undefined : (process.env.MEDIA_GATEWAY_URL || env.MEDIA_GATEWAY_URL);
  if (gateway && new URL(gateway).protocol !== 'https:') throw new Error('MEDIA_GATEWAY_URL must use HTTPS');
  const localProxy = local ? createLocalMediaProxy(Number(process.env.MEDIA_PORT),localKey) : null;
  return {
    plugins: [react(), {
      name: 'lyra-local-media-guard',
      configureServer(server) {
        if(localProxy)server.middlewares.use(localProxy);
        server.middlewares.use((req, res, next) => {
          if (!req.url?.startsWith('/api/media/')) return next();
          const localRoute=req.url.startsWith('/api/media/local/');
          if(!localRoute && gateway)return next();
          req.resume();
          res.writeHead(localRoute?403:503, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
          res.end(JSON.stringify({error:localRoute?'Media thử nghiệm chỉ mở khi chạy npm run dev trên localhost.':'Media HTTPS chưa cấu hình. Để thử media trên cùng máy, chạy npm run dev trong thư mục source mới.'}));
        });
      },
    }],
    server: {
      ...(local ? {host:'127.0.0.1',strictPort:true} : {}),
      proxy: gateway ? {
        '/api/media': {
          target: gateway,
          changeOrigin: true,
          configure(proxy) {
            proxy.on('proxyReq', proxyReq => {
              proxyReq.removeHeader('x-lyra-local-gateway');
              proxyReq.removeHeader('x-lyra-media-authorization');
            });
          },
        },
      } : {},
    },
  };
});
