import { openDB, type IDBPDatabase } from 'idb';

/**
 * Accounts live on this device. Every record is encrypted with AES-256-GCM under a random key,
 * and that key is itself encrypted with one derived from the passphrase. Nothing here can
 * recover data without the passphrase.
 */
export interface AccountRow { id: string; name: string; createdAt: number; salt: Bytes; iterations: number; wrapIv: Bytes; wrapped: Bytes }
interface Row { account: string; key: string; iv: Bytes; data: Bytes }
type Bytes = Uint8Array<ArrayBuffer>;
export interface Backup { format: 'doppel-backup'; version: 1; account: Record<string, unknown>; records: { key: string; iv: string; data: string }[] }

const ITERATIONS = 600_000;
const enc = new TextEncoder(), dec = new TextDecoder();
const random = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));
const b64 = (b: Bytes) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
const unb64 = (s: string): Bytes => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

let dbp: Promise<IDBPDatabase> | null = null;
const db = () => (dbp ??= openDB('doppel', 1, { upgrade(d) { d.createObjectStore('accounts', { keyPath: 'id' }); d.createObjectStore('records', { keyPath: ['account', 'key'] }).createIndex('account', 'account'); } }));

async function wrapKey(passphrase: string, salt: Bytes, iterations: number) {
  const base = await crypto.subtle.importKey('raw', enc.encode(passphrase.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export class WrongPassphrase extends Error { constructor() { super('That passphrase does not open this account.'); } }

export async function listAccounts(): Promise<AccountRow[]> { return (await (await db()).getAll('accounts')).sort((a, b) => b.createdAt - a.createdAt); }

export class Vault {
  private constructor(readonly account: AccountRow, private key: CryptoKey) {}

  static async create(name: string, passphrase: string) {
    const clean = name.trim();
    if (!clean) throw new Error('Enter a name for the account.');
    if (passphrase.length < 10) throw new Error('Use a passphrase of at least 10 characters.');
    if ((await listAccounts()).some((a) => a.name.toLowerCase() === clean.toLowerCase())) throw new Error('An account with that name already exists on this device.');
    const id = crypto.randomUUID(), raw = random(32), salt = random(16), wrapIv = random(12);
    const wrapped = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: wrapIv, additionalData: enc.encode(id) }, await wrapKey(passphrase, salt, ITERATIONS), raw));
    const row: AccountRow = { id, name: clean, createdAt: Date.now(), salt, iterations: ITERATIONS, wrapIv, wrapped };
    await (await db()).add('accounts', row);
    return new Vault(row, await dataKey(raw));
  }

  static async open(row: AccountRow, passphrase: string) { return new Vault(row, await dataKey(await unwrap(row, passphrase))); }

  async changePassphrase(current: string, next: string) {
    if (next.length < 10) throw new Error('Use a passphrase of at least 10 characters.');
    const raw = await unwrap(this.account, current), salt = random(16), wrapIv = random(12);
    const wrapped = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: wrapIv, additionalData: enc.encode(this.account.id) }, await wrapKey(next, salt, ITERATIONS), raw));
    Object.assign(this.account, { salt, wrapIv, wrapped, iterations: ITERATIONS });
    await (await db()).put('accounts', this.account);
  }

  /** The record's owner and name are authenticated, so records cannot be swapped between accounts or keys. */
  private aad(key: string) { return enc.encode(this.account.id + '|' + key); }

  async put(key: string, value: unknown) {
    const iv = random(12), data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: this.aad(key) }, this.key, enc.encode(JSON.stringify(value))));
    await (await db()).put('records', { account: this.account.id, key, iv, data } satisfies Row);
  }
  private async openRow<T>(r: Row): Promise<T> { return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: r.iv, additionalData: this.aad(r.key) }, this.key, r.data))) as T; }
  async get<T>(key: string): Promise<T | undefined> { const r = await (await db()).get('records', [this.account.id, key]) as Row | undefined; return r && this.openRow<T>(r); }
  async all<T>(prefix: string): Promise<T[]> {
    const rows = (await (await db()).getAllFromIndex('records', 'account', this.account.id)) as Row[];
    return Promise.all(rows.filter((r) => r.key.startsWith(prefix)).map((r) => this.openRow<T>(r)));
  }
  async remove(key: string) { await (await db()).delete('records', [this.account.id, key]); }

  async destroy() {
    const tx = (await db()).transaction(['accounts', 'records'], 'readwrite');
    let c = await tx.objectStore('records').index('account').openCursor(this.account.id);
    while (c) { await c.delete(); c = await c.continue(); }
    await tx.objectStore('accounts').delete(this.account.id); await tx.done;
  }

  /** The backup stays encrypted; it opens with the passphrase in use when it was made. */
  async backup(): Promise<Backup> {
    const a = this.account, rows = (await (await db()).getAllFromIndex('records', 'account', a.id)) as Row[];
    return { format: 'doppel-backup', version: 1, account: { id: a.id, name: a.name, createdAt: a.createdAt, iterations: a.iterations, salt: b64(a.salt), wrapIv: b64(a.wrapIv), wrapped: b64(a.wrapped) }, records: rows.map((r) => ({ key: r.key, iv: b64(r.iv), data: b64(r.data) })) };
  }
}

async function unwrap(row: AccountRow, passphrase: string): Promise<Bytes> {
  try { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: row.wrapIv, additionalData: enc.encode(row.id) }, await wrapKey(passphrase, row.salt, row.iterations), row.wrapped)); }
  catch { throw new WrongPassphrase(); }
}
const dataKey = (raw: Bytes) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function restore(text: string, passphrase: string) {
  let b: Backup; const bad = new Error('This file is not a Doppel backup.');
  try { b = JSON.parse(text); } catch { throw bad; }
  if (b?.format !== 'doppel-backup' || b.version !== 1 || !Array.isArray(b.records)) throw bad;
  const a = b.account as Record<string, string | number>; let row: AccountRow;
  try {
    row = { id: String(a.id), name: String(a.name).slice(0, 80), createdAt: Number(a.createdAt), iterations: Number(a.iterations), salt: unb64(String(a.salt)), wrapIv: unb64(String(a.wrapIv)), wrapped: unb64(String(a.wrapped)) };
  } catch { throw bad; }
  if (!(row.iterations >= 100_000 && row.iterations <= 5_000_000)) throw bad;
  const vault = await Vault.open(row, passphrase); // proves the passphrase before anything is written
  const d = await db();
  if (await d.get('accounts', row.id)) throw new Error('This account is already on this device. Delete it here first to restore the backup.');
  if ((await listAccounts()).some((x) => x.name.toLowerCase() === row.name.toLowerCase())) row.name += ' (restored)';
  const tx = d.transaction(['accounts', 'records'], 'readwrite');
  for (const r of b.records) await tx.objectStore('records').put({ account: row.id, key: String(r.key), iv: unb64(r.iv), data: unb64(r.data) });
  await tx.objectStore('accounts').put(row); await tx.done;
  return vault;
}
