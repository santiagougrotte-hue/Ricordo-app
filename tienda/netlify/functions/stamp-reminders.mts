import type { Config } from '@netlify/functions';
import { runStampReminders } from '../../server/sellos';
import { query } from '../../server/db';

// Todos los días a las 11 de Argentina (14 UTC): aviso a quien hace 3 semanas que no compra.
export default async () => {
  console.log('[sellos]', JSON.stringify(await runStampReminders({ query, fetch, siteUrl: Netlify.env.get('URL') })));
};

export const config: Config = { schedule: '0 14 * * *' };
