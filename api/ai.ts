import { createAiGateway, readGatewayEnv } from './_lib/aiGateway.js';

/**
 * Vercel function at /api/ai: the AI gateway. See api/_lib/aiGateway.ts and
 * docs/modules/ai-gateway.md. Settings are read on the first request.
 */

let handler: ((request: Request) => Promise<Response>) | undefined;

const handle = (request: Request) => {
  handler ??= createAiGateway({ env: readGatewayEnv() });
  return handler(request);
};

export function GET(request: Request) {
  return handle(request);
}

export function POST(request: Request) {
  return handle(request);
}
