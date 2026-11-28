import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { NextRequest } from 'next/server.js';
import test from 'node:test';

const dependencyStubs = new Map([
  [
    '@/lib/documents/internal-source',
    'export const resolveLegacyDocumentStoragePath = (path) => path;',
  ],
  [
    '@/lib/crypto/document-encryption',
    'export const readDocumentStorageObject = (...args) => globalThis.__viewerResponseFixture.read(...args);',
  ],
  [
    '@/lib/crypto/document-encryption/errors',
    'export const DocumentEncryptionError = globalThis.__viewerResponseFixture.EncryptionError;',
  ],
  [
    '@/lib/certification/providers',
    'export const createCertificationProviderSet = () => globalThis.__viewerResponseFixture.providers;',
  ],
  [
    '@/lib/security/document-content-access',
    'export const requireDocumentContentAccess = (...args) => globalThis.__viewerResponseFixture.access(...args);',
  ],
  [
    '@/lib/security/document-access',
    'export const DocumentAccessError = globalThis.__viewerResponseFixture.AccessError;',
  ],
  [
    '@/lib/nom151/final-deliverable',
    'export const finalDeliverableReady = async () => true; export const finalDeliverablePendingResponse = () => new Response(null, { status: 409 });',
  ],
]);

class TestDocumentError extends Error {
  constructor(code, message, status) {
    super(message);
    Object.assign(this, { code, status });
  }
}
class EncryptionError extends TestDocumentError {}
class AccessError extends TestDocumentError {}

async function loadRoute() {
  const { outputFiles } = await build({
    entryPoints: ['src/app/api/documentos/[documentId]/viewer-file/route.ts'],
    write: false,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['next/server'],
    plugins: [
      {
        name: 'viewer-response-fixture',
        setup(plugin) {
          plugin.onResolve({ filter: /^@\// }, (args) =>
            dependencyStubs.has(args.path) ? { path: args.path, namespace: 'fixture' } : undefined
          );
          plugin.onLoad({ namespace: 'fixture', filter: /.*/ }, (args) => ({
            contents: dependencyStubs.get(args.path),
          }));
        },
      },
    ],
  });
  const bundled = { exports: {} };
  new Function('require', 'module', 'exports', outputFiles[0].text)(
    createRequire(import.meta.url),
    bundled,
    bundled.exports
  );
  return bundled.exports.GET;
}

const digest = 'a'.repeat(64);
const documentId = '11111111-1111-4111-8111-111111111111';
const verified = {
  valid: true,
  profile: 'PAdES-B-T',
  byteRangeValid: true,
  cmsValid: true,
  certificateValid: true,
  certificateKeyMatches: true,
  timestamp: {
    valid: true,
    messageImprintValid: true,
    cmsValid: true,
    certificateValid: true,
    chainValid: true,
  },
};

function fixture(bytes, { rejectAccess = false, rejectPades = false, finalOnly = false } = {}) {
  const calls = [];
  const verification =
    (name, result) =>
    async ({ pdfBytes }) => {
      calls.push(name);
      assert.equal(pdfBytes, bytes);
      return result;
    };
  const service = {
    from() {
      const builder = {
        select: () => builder,
        eq: () => builder,
        order: () => builder,
        limit: () => builder,
        maybeSingle: async () => ({
          data: {
            certified_pdf_sha256: digest,
            pades_certificate_fingerprint_sha256: digest,
            provider_metadata: {
              product_integration: { pades_bt: { final_pdf_path: 'private/final.pdf' } },
            },
          },
        }),
      };
      return builder;
    },
  };
  globalThis.__viewerResponseFixture = {
    EncryptionError,
    AccessError,
    access: async (_request, id, action) => {
      assert.equal(id, documentId);
      calls.push(action);
      if (rejectAccess) throw new AccessError('DOCUMENT_ACCESS_DENIED', 'Forbidden', 403);
      return {
        service,
        user: { id: 'owner' },
        additionalAccessLevel: finalOnly ? 'read_only' : null,
        document: {
          id,
          storage_path: 'private/original.pdf',
          file_name: 'fixture.pdf',
          file_hash_sha256: digest,
          sealed_pdf_path: 'private/final.pdf',
          sealed_pdf_hash: digest,
        },
      };
    },
    read: async ({ accessEvent }) => {
      calls.push(accessEvent);
      return { plaintext: bytes, mimeType: 'application/pdf', fileName: 'fixture.pdf' };
    },
    providers: {
      pdfSignature: { verifyPdf: verification('primary', verified) },
      independentVerification: {
        verifyPdf: verification('independent', { ...verified, valid: !rejectPades }),
      },
    },
  };
  return calls;
}

const get = (route, suffix = '', range) =>
  route(
    new NextRequest(`https://fixture.invalid/api/documentos/${documentId}/viewer-file${suffix}`, {
      headers: range ? { Range: range } : undefined,
    }),
    { params: Promise.resolve({ documentId }) }
  );

test('viewer preserves complete bytes, exact ranges, private headers and audit intent', async () => {
  const bytes = Buffer.from('%PDF-1.7\nsynthetic content', 'utf8');
  const calls = fixture(bytes);
  const route = await loadRoute();
  const full = await get(route, '?download=1');
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('content-length'), String(bytes.byteLength));
  assert.equal(full.headers.get('cache-control'), 'private, no-store, max-age=0');
  assert.equal(full.headers.get('content-disposition'), 'attachment; filename="fixture.pdf"');
  assert.equal(full.headers.get('vary'), 'Authorization, Cookie');
  assert.equal(full.headers.get('etag'), `"sha256-${digest}"`);
  assert.deepEqual(Buffer.from(await full.arrayBuffer()), bytes);
  const partial = await get(route, '', 'bytes=-5');
  assert.equal(partial.status, 206);
  assert.equal(
    partial.headers.get('content-range'),
    `bytes ${bytes.length - 5}-${bytes.length - 1}/${bytes.length}`
  );
  assert.equal(partial.headers.get('content-length'), '5');
  assert.deepEqual(Buffer.from(await partial.arrayBuffer()), bytes.subarray(-5));
  assert.equal((await get(route, '', 'bytes=99-100')).status, 416);
  assert.deepEqual(calls.slice(0, 4), [
    'download',
    'DOCUMENT_DOWNLOADED',
    'view',
    'DOCUMENT_VIEWED',
  ]);
});

test('viewer keeps the authorization and both final PDF checks before exposing any bytes', async () => {
  const bytes = Buffer.from('%PDF-1.7 synthetic final');
  let calls = fixture(bytes, { rejectAccess: true });
  const route = await loadRoute();
  const denied = await get(route);
  assert.equal(denied.status, 403);
  assert.deepEqual(calls, ['view']);

  calls = fixture(bytes, { finalOnly: true });
  assert.equal((await get(route)).status, 403);
  assert.deepEqual(calls, ['view']);
  const delivered = await get(route, '?variant=pades-bt');
  assert.equal(delivered.status, 200);
  assert.deepEqual(calls.slice(-3), ['DOCUMENT_VIEWED', 'primary', 'independent']);
  assert.deepEqual(Buffer.from(await delivered.arrayBuffer()), bytes);

  calls = fixture(bytes, { rejectPades: true });
  const failed = await get(route, '?variant=pades-bt');
  assert.equal(failed.status, 422);
  assert.equal((await failed.json()).code, 'PADES_BT_FINAL_ARTIFACT_VERIFICATION_FAILED');
  assert.ok(bytes.every((byte) => byte === 0));
  assert.deepEqual(calls.slice(-2), ['primary', 'independent']);
});
