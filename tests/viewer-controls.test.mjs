import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL(
    '../src/app/api/documentos/[documentId]/viewer-controls/route.ts', import.meta.url
  ))],
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  plugins: [{
    name: 'viewer-controls-fixture',
    setup(builder) {
      const fixtures = {
        'server-only': '',
        'next/server': 'export class NextRequest extends Request {}',
        '@/lib/security/document-access': `export const bearerToken = request =>
          request.headers.get('authorization')?.match(/^Bearer (.*)$/)?.[1] ?? '';`,
        '@/lib/supabase/server': `export const createAnonClient = () => ({
          auth: { getUser: globalThis.__viewerControlsVerify }
        });`,
        '../legal-hold/route': 'legal-hold',
        '../permissions/route': 'permissions',
        '../view-access/route': 'view-access',
      };
      builder.onResolve({ filter: /.*/ }, ({ path }) =>
        Object.hasOwn(fixtures, path) ? { path, namespace: 'fixture' } : undefined
      );
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => {
        if (!path.endsWith('/route')) return { contents: fixtures[path] };
        const part = fixtures[path];
        return { contents: `
          import { verifyDocumentBearer } from '@/lib/documents/bootstrap-auth.server';
          export async function GET(request, {params}) {
            const token = request.headers.get('authorization').slice(7);
            const auth = await verifyDocumentBearer(token, () => {
              throw new Error('Read did not use the request verification');
            });
            if (!auth.data.user) return Response.json({error:'Sin sesión'}, {status:401});
            if ('${part}' === 'permissions') return Response.json({error:'Sin acceso'}, {status:403});
            if ('${part}' === 'legal-hold') await globalThis.__viewerControlsHold;
            return Response.json({path:new URL(request.url).pathname,
              search:new URL(request.url).search, documentId:(await params).documentId});
          }
        `, resolveDir: fileURLToPath(new URL('..', import.meta.url)) };
      });
    },
  }],
});
const loaded = { exports: {} };
new Function('require', 'module', 'exports', outputFiles[0].text)(require, loaded, loaded.exports);

test('viewer controls stream independently, share Auth once and check again next request', async () => {
  let calls = 0;
  let allowed = true;
  globalThis.__viewerControlsVerify = async () => {
    calls++;
    return { data: { user: allowed ? { id: 'owner' } : null } };
  };
  const hold = Promise.withResolvers();
  globalThis.__viewerControlsHold = hold.promise;
  const id = 'test-document';
  const request = () => loaded.exports.GET(new Request(
    `http://localhost/api/documentos/${id}/viewer-controls?q=ignored`,
    { headers: { authorization: 'Bearer fixture-token' } }
  ), { params: Promise.resolve({ documentId: id }) });

  try {
    const result = await request();
    assert.equal(result.headers.get('Cache-Control'), 'private, no-store');
    const reader = result.body.getReader();
    const decoder = new TextDecoder();
    const early = JSON.parse(decoder.decode((await reader.read()).value));
    assert.notEqual(early.part, 'legal-hold');
    hold.resolve();
    const parts = { [early.part]: early };
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const item = JSON.parse(decoder.decode(value));
      parts[item.part] = item;
    }
    assert.deepEqual(parts.permissions, { part: 'permissions', status: 403, body: { error: 'Sin acceso' } });
    for (const part of ['legal-hold', 'view-access']) {
      assert.deepEqual(parts[part].body, { path: `/api/documentos/${id}/${part}`, search: '', documentId: id });
    }
    assert.equal(calls, 1);

    allowed = false;
    const denied = (await (await request()).text()).trim().split('\n').map(JSON.parse);
    assert.deepEqual(denied.map(({ status }) => status), [401, 401, 401]);
    assert.equal(calls, 2);
  } finally {
    hold.resolve();
    delete globalThis.__viewerControlsVerify;
    delete globalThis.__viewerControlsHold;
  }
});
