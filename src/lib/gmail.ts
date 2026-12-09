import type { Env } from '../types';
import { googleToken } from './google';
import { list } from './util';

// Sends mail as ORDER_SENDER. Send-only scope: the app can never read the mailbox.
const SCOPE = 'https://www.googleapis.com/auth/gmail.send';

const encodeHeader = (v: string) => (/^[\x20-\x7e]*$/.test(v) ? v : `=?UTF-8?B?${b64(new TextEncoder().encode(v))}?=`);
function b64(bytes: Uint8Array) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const b64url = (bytes: Uint8Array) => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** Strips anything that could inject extra headers. */
const headerSafe = (v: string) => v.replace(/[\r\n]+/g, ' ').trim();

export async function sendMail(env: Env, msg: { to: string[]; cc?: string[]; replyTo?: string; subject: string; html: string; text: string }) {
  const boundary = `b${crypto.randomUUID().replace(/-/g, '')}`;
  const headers = [
    `From: ${headerSafe(env.ORDER_SENDER)}`,
    `To: ${msg.to.map(headerSafe).join(', ')}`,
    ...(msg.cc?.length ? [`Cc: ${msg.cc.map(headerSafe).join(', ')}`] : []),
    ...(msg.replyTo ? [`Reply-To: ${headerSafe(msg.replyTo)}`] : []),
    `Subject: ${encodeHeader(headerSafe(msg.subject))}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];
  const body = [
    `--${boundary}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64(new TextEncoder().encode(msg.text)),
    `--${boundary}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64(new TextEncoder().encode(msg.html)),
    `--${boundary}--`, '',
  ];
  const raw = b64url(new TextEncoder().encode([...headers, '', ...body].join('\r\n')));
  const token = await googleToken(env, SCOPE, env.ORDER_SENDER);
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw }),
  });
  if (!res.ok) {
    const text = await res.text();
    if (res.status === 403 && /has not been used|is disabled/i.test(text)) throw new Error('The Gmail API is turned off for the Cloud project. See docs/google-setup.md.');
    throw new Error(`Gmail error (${res.status}): ${text.slice(0, 200)}`);
  }
}

export const orderRecipients = (env: Env) => list(env.ORDER_RECIPIENTS);
