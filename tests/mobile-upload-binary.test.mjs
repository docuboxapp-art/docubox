import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { NextRequest } from 'next/server.js';
import test from 'node:test';

test('mobile file delivery preserves the legacy contract and gates binary bytes on the same owner', async () => {
  const bytes = Buffer.from('%PDF-1.7\narchivo sintético');
  const calls = [];
  let row = {
    file_data: 'uploads/fixture/file.pdf',
    file_name: 'Acta México #1.pdf',
    file_type: 'application/pdf',
    file_size: bytes.length,
  };
  globalThis.__mobileBinaryFixture = {
    auth: { getUser: async (bearer) => ({ data: { user: bearer ? { id: bearer } : null } }) },
    from(table) {
      assert.equal(table, 'mobile_upload_sessions');
      const where = {};
      const builder = {
        select: () => builder,
        eq(key, value) {
          where[key] = value;
          return builder;
        },
        single: async () => {
          calls.push(where);
          const matches =
            where.token_hash === 'hash:fixture' &&
            where.user_id === 'owner' &&
            where.status === 'completed';
          return matches ? { data: row } : { error: 'not found' };
        },
      };
      return builder;
    },
    storage: {
      from(bucket) {
        assert.equal(bucket, 'mobile-uploads');
        return {
          download: async (path) => {
            assert.equal(path, row.file_data);
            calls.push('download');
            return { data: new Blob([bytes]) };
          },
        };
      },
    },
  };
  try {
    const { outputFiles } = await build({
      entryPoints: ['src/app/api/mobile-upload/get-file/route.ts'],
      write: false,
      bundle: true,
      platform: 'node',
      format: 'cjs',
      external: ['next/server'],
      plugins: [
        {
          name: 'mobile-upload-fixture',
          setup(plugin) {
            plugin.onResolve(
              { filter: /^@\/lib\/(supabase\/server|security\/capability-token)$/ },
              ({ path }) => ({ path, namespace: 'fixture' })
            );
            plugin.onLoad({ namespace: 'fixture', filter: /.*/ }, ({ path }) => ({
              contents: path.endsWith('capability-token')
                ? "export const hashCapabilityToken = (token) => 'hash:' + token;"
                : 'export const createAnonClient = () => globalThis.__mobileBinaryFixture; export const createServiceClient = createAnonClient;',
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
    const request = (suffix = '', identity = 'owner', token = 'fixture') =>
      bundled.exports.GET(
        new NextRequest(
          `https://fixture.invalid/api/mobile-upload/get-file?token=${token}${suffix}`,
          { headers: identity ? { Authorization: `Bearer ${identity}` } : undefined }
        )
      );

    assert.equal((await request('&format=binary', '')).status, 401);
    assert.equal((await request('&format=binary', 'other')).status, 404);
    assert.equal((await request('&format=binary', 'owner', 'other-token')).status, 404);
    assert.equal(calls.includes('download'), false);

    const expected = {
      fileData: bytes.toString('base64'),
      fileName: row.file_name,
      fileType: row.file_type,
      fileSize: bytes.length,
    };
    assert.deepEqual(await (await request()).json(), expected);
    const binary = await request('&format=binary');
    assert.equal(binary.status, 200);
    assert.equal(binary.headers.get('content-type'), 'application/octet-stream');
    assert.equal(binary.headers.get('cache-control'), 'private, no-store');
    assert.equal(binary.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(binary.headers.get('content-length'), String(bytes.length));
    const file = new File(
      [await binary.blob()],
      decodeURIComponent(binary.headers.get('x-docubox-file-name')),
      { type: decodeURIComponent(binary.headers.get('x-docubox-file-type')) }
    );
    assert.equal(file.name, expected.fileName);
    assert.equal(file.type, expected.fileType);
    assert.deepEqual(Buffer.from(await file.arrayBuffer()), bytes);

    row = { ...row, file_data: expected.fileData };
    assert.deepEqual(await (await request('&format=binary')).json(), expected);
    assert.equal(calls.filter((item) => item === 'download').length, 2);
  } finally {
    delete globalThis.__mobileBinaryFixture;
  }
});
