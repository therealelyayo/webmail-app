/**
 * End-to-End Encryption (AES-256-GCM via Web Crypto API)
 * Works natively in both browser and Node 22+ runtimes.
 */

const ENCODER = new TextEncoder();
const DECODER = new TextDecoder();

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function deriveWorkspaceKey(passphrase: string, saltInput = 'webmailclient.ai:e2ee:v1'): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    ENCODER.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: ENCODER.encode(saltInput),
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
}

export async function computeKeyFingerprint(passphrase: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', ENCODER.encode(`pubkey:${passphrase}`));
  const hex = Array.from(new Uint8Array(digest))
    .slice(0, 10)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join('');
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}`;
}

export interface EncryptedEnvelope {
  ciphertext: string;
  iv: string;
  keyFingerprint: string;
  algorithm: 'AES-256-GCM';
}

export async function encryptMessageBody(plaintext: string, passphrase: string): Promise<EncryptedEnvelope> {
  const key = await deriveWorkspaceKey(passphrase);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    ENCODER.encode(plaintext)
  );
  const keyFingerprint = await computeKeyFingerprint(passphrase);

  return {
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuffer)),
    iv: bytesToBase64(iv),
    keyFingerprint,
    algorithm: 'AES-256-GCM',
  };
}

export async function decryptMessageBody(
  ciphertext: string,
  ivBase64: string,
  passphrase: string
): Promise<string> {
  const key = await deriveWorkspaceKey(passphrase);
  const iv = base64ToBytes(ivBase64);
  const data = base64ToBytes(ciphertext);
  const decryptedBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    data as BufferSource
  );
  return DECODER.decode(decryptedBuffer);
}
