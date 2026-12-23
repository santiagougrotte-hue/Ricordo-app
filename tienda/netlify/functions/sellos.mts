import type { Config, Context } from '@netlify/functions';
import { handleSellos } from '../../server/sellos';
import { query } from '../../server/db';

// Cartoncito de sellos: lo que hace el cliente al escanear el QR de su pedido.
export default async (req: Request, context: Context) => {
  const body = await req.json().catch(() => null);
  try {
    return await handleSellos(body, { query, fetch, siteUrl: Netlify.env.get('URL'), ip: context.ip, secret: Netlify.env.get('SESSION_SECRET') ?? 'ricordo' });
  } catch (e) {
    console.error('[sellos]', e);
    return Response.json({ error: 'No pudimos cargar tu cartoncito. Probá de nuevo.' }, { status: 500 });
  }
};

export const config: Config = { path: '/api/sellos', method: 'POST' };
