import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import { sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import { restaurants } from './src/db/schema.ts';
import { APP_CONFIG } from './src/server/config.ts';
import { validateGeminiStartup } from './src/server/gemini.ts';
import { apiRouter } from './src/server/routes.ts';
import { handleMcpHttpRequest } from './src/server/mcp.ts';
import { importDatasetToDatabase } from './scripts/import-dataset.ts';

function isAllowedOrigin(origin: string, req: Request, allowedOrigins: Set<string>): boolean {
  if (allowedOrigins.has(origin)) return true;

  // Allow AI Studio preview and published Cloud Run origins
  if (/^https:\/\/ais-(dev|pre)-[a-z0-9-]+\.[a-z0-9.-]+\.run\.app$/i.test(origin)) {
    return true;
  }

  // Allow same-host HTTPS/HTTP origin behind reverse proxy
  try {
    const parsedOrigin = new URL(origin);
    const forwardedHost = (req.headers['x-forwarded-host'] as string | undefined)
      ?.split(',')[0]
      ?.trim();
    const requestHost = forwardedHost || req.headers.host;
    if (requestHost && parsedOrigin.host === requestHost) {
      return true;
    }
    if (!APP_CONFIG.isProduction && (parsedOrigin.hostname === 'localhost' || parsedOrigin.hostname === '127.0.0.1')) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

export async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Security & HTTPS transport headers
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    if (isHttps) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  const allowedOrigins = new Set([
    ...APP_CONFIG.corsOrigins,
    ...(process.env['APP_URL'] ? [process.env['APP_URL'].trim()] : []),
  ]);

  app.use(
    cors((req, callback) => {
      const origin = req.headers.origin;
      if (!origin || isAllowedOrigin(origin, req, allowedOrigins)) {
        callback(null, {
          origin: true,
          credentials: true,
          allowedHeaders: ['Content-Type', 'Authorization', 'Mcp-Session-Id'],
          exposedHeaders: ['Mcp-Session-Id'],
        });
        return;
      }
      callback(null, { origin: false });
    }),
  );

  app.use('/api/snap/analyze', express.json({ limit: '8mb' }));
  app.use(express.json({ limit: '1mb' }));

  // Lightweight Cloud Run / load balancer liveness & DB readiness check
  app.get('/healthz', async (_req, res) => {
    try {
      await db.execute(sql`SELECT 1`);
      res.status(200).json({ status: 'ok', service: 'twiggy-genie' });
    } catch {
      res.status(503).json({ status: 'degraded' });
    }
  });

  // Twiggy Remote MCP Server (Streamable HTTP)
  app.post('/mcp', async (req, res) => {
    await handleMcpHttpRequest(req, res);
  });

  app.get('/mcp', (_req, res) => {
    res.status(405).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Method not allowed. Send Streamable HTTP JSON-RPC requests via POST /mcp with Authorization: Bearer <USER_TOKEN>.',
      },
      id: null,
    });
  });

  app.delete('/mcp', (_req, res) => {
    res.status(405).json({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Stateless MCP server does not maintain DELETE sessions.' },
      id: null,
    });
  });

  // Commerce API + Auth + Agent + Evaluation Token routes
  app.use('/api', apiRouter);

  // Global error handler — never expose internal stack traces or secrets
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const errObj = err as { status?: number; type?: string; message?: string } | null;
    if (err instanceof SyntaxError && errObj?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON request body.', code: 'INVALID_JSON' });
      return;
    }
    if (errObj?.status === 413 || errObj?.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request payload is too large.', code: 'PAYLOAD_TOO_LARGE' });
      return;
    }
    console.error('Unhandled Express error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error.', code: 'INTERNAL_ERROR' });
    }
  });

  return app;
}

async function ensureCatalogReady() {
  try {
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(restaurants);
    if (count === 0) {
      console.log('Empty catalog detected — seeding Twiggy Genie dataset...');
      const summary = await importDatasetToDatabase();
      console.log(
        `Seeded ${summary.restaurantsInserted} restaurants and ${summary.dishesInserted} dishes.`,
      );
    }
  } catch (err) {
    console.error('Startup catalog readiness check failed:', err);
  }
}

async function startServer() {
  validateGeminiStartup();
  await ensureCatalogReady();
  const app = await createApp();
  const isProd = APP_CONFIG.isProduction;

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (!fs.existsSync(path.join(distDir, 'index.html'))) {
      throw new Error('Production build missing (dist/index.html). Run `npm run build` first.');
    }
    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '1d',
      }),
    );
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path === '/mcp' || req.path === '/healthz') {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(APP_CONFIG.port, '0.0.0.0', () => {
    console.log(
      `Twiggy Genie server running at http://0.0.0.0:${APP_CONFIG.port} (${isProd ? 'production' : 'development'})`,
    );
    console.log(`Remote MCP endpoint ready at POST /mcp`);
  });
}

// Only bind port when executed directly (so Supertest can import createApp safely)
const isDirectRun =
  process.argv[1]?.endsWith('server.ts') || process.argv[1]?.endsWith('server.js');
if (isDirectRun) {
  startServer().catch((err) => {
    console.error('Fatal server startup error:', err);
    process.exit(1);
  });
}
