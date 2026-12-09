import { importPKCS8, SignJWT } from 'jose';
import type { Env } from '../types';
import { getSetting, putSetting } from './util';

// Google access through a service account (the "robot account"), like LDB Orders.
// Sheets: read-only, limited to workbooks shared with the robot.
// Gmail: send-only, acting as ORDER_SENDER through domain-wide delegation.
// See docs/google-setup.md.

type ServiceAccount = { client_email: string; private_key: string };

export function serviceAccount(env: Env): ServiceAccount | null {
  if (!env.GOOGLE_SERVICE_ACCOUNT) return null;
  try {
    const sa = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT) as Partial<ServiceAccount>;
    return sa.client_email && sa.private_key ? { client_email: sa.client_email, private_key: sa.private_key } : null;
  } catch {
    return null;
  }
}

/** A one-hour Google token, cached in D1 `settings` (never logged, never returned to a browser). */
export async function googleToken(env: Env, scope: string, subject?: string): Promise<string> {
  const cacheKey = `google_token:${scope}:${subject ?? ''}`;
  const cached = await getSetting<{ token: string; expiresAt: number }>(env, cacheKey);
  if (cached && cached.value.expiresAt - Date.now() > 5 * 60_000) return cached.value.token;

  const sa = serviceAccount(env);
  if (!sa) throw new Error('The GOOGLE_SERVICE_ACCOUNT secret is missing or is not a service account key. See docs/google-setup.md.');
  const key = await importPKCS8(sa.private_key, 'RS256');
  const jwt = new SignJWT({ scope }).setProtectedHeader({ alg: 'RS256', typ: 'JWT' }).setIssuer(sa.client_email);
  if (subject) jwt.setSubject(subject);
  const assertion = await jwt.setAudience('https://oauth2.googleapis.com/token').setIssuedAt().setExpirationTime('1h').sign(key);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  if (!res.ok) {
    const text = (await res.text()).slice(0, 200);
    if (subject && /unauthorized_client|access_denied/i.test(text)) {
      throw new Error(`Google refused to act as ${subject}: allow the robot account's client ID the scope ${scope} under Workspace admin → Security → API controls → Domain-wide delegation.`);
    }
    throw new Error(`Google sign-in failed (${res.status}): ${text}`);
  }
  const data = (await res.json()) as { access_token: string; expires_in: number };
  await putSetting(env, cacheKey, { token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 });
  return data.access_token;
}

const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';

async function sheets<T>(env: Env, path: string): Promise<T> {
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${env.CATALOG_SHEET_ID}${path}`, {
    headers: { Authorization: `Bearer ${await googleToken(env, SHEETS_SCOPE)}` },
  });
  if (res.ok) return (await res.json()) as T;
  const text = await res.text();
  if (res.status === 403 && /has not been used|is disabled/i.test(text)) throw new Error('The Google Sheets API is turned off for the Cloud project. See docs/google-setup.md.');
  if (res.status === 403 || res.status === 404) {
    throw new Error(`Google refused access (${res.status}). Share the catalog workbook with ${serviceAccount(env)?.client_email ?? 'the robot account'} as Viewer, and check CATALOG_SHEET_ID.`);
  }
  throw new Error(`Google Sheets error (${res.status}): ${text.slice(0, 200)}`);
}

/** Tab titles in workbook order. */
export async function listTabs(env: Env): Promise<string[]> {
  const meta = await sheets<{ sheets?: { properties: { title: string } }[] }>(env, '?fields=sheets.properties.title');
  return (meta.sheets ?? []).map((s) => s.properties.title);
}

const rangeOf = (tab: string, cols: string) => encodeURIComponent(`'${tab.replace(/'/g, "''")}'!${cols}`);

/** Displayed values of many tabs in one request. */
export async function readTabs(env: Env, tabs: string[], cols = 'A:AE'): Promise<Map<string, string[][]>> {
  const out = new Map<string, string[][]>();
  if (!tabs.length) return out;
  const q = tabs.map((t) => `ranges=${rangeOf(t, cols)}`).join('&');
  const data = await sheets<{ valueRanges?: { values?: string[][] }[] }>(env, `/values:batchGet?${q}&valueRenderOption=FORMATTED_VALUE&majorDimension=ROWS`);
  (data.valueRanges ?? []).forEach((vr, i) => out.set(tabs[i]!, vr.values ?? []));
  return out;
}

type LinkCell = { hyperlink?: string; textFormatRuns?: { format?: { link?: { uri?: string } } }[]; userEnteredValue?: { formulaValue?: string } };

/** The link behind each cell of column A, by 0-based row (Pop Mart tabs link product names there). */
export async function columnALinks(env: Env, tab: string): Promise<Record<number, string>> {
  const fields = 'sheets(data(startRow,rowData(values(hyperlink,textFormatRuns(format(link(uri))),userEnteredValue(formulaValue)))))';
  const data = await sheets<{ sheets?: { data?: { startRow?: number; rowData?: { values?: LinkCell[] }[] }[] }[] }>(
    env, `?ranges=${rangeOf(tab, 'A:A')}&fields=${encodeURIComponent(fields)}`);
  const block = data.sheets?.[0]?.data?.[0];
  const links: Record<number, string> = {};
  (block?.rowData ?? []).forEach((row, i) => {
    const c = row.values?.[0];
    const uri = c?.hyperlink
      ?? c?.textFormatRuns?.find((r) => r.format?.link?.uri)?.format?.link?.uri
      ?? c?.userEnteredValue?.formulaValue?.match(/=HYPERLINK\s*\(\s*"([^"]+)"/i)?.[1];
    if (uri) links[(block?.startRow ?? 0) + i] = uri;
  });
  return links;
}
