import { NextRequest } from 'next/server';
import { withDocumentBootstrapAuth } from '@/lib/documents/bootstrap-auth.server';
import { bearerToken } from '@/lib/security/document-access';
import { createAnonClient } from '@/lib/supabase/server';
import { GET as readLegalHold } from '../legal-hold/route';
import { GET as readPermissions } from '../permissions/route';
import { GET as readViewAccess } from '../view-access/route';

export const runtime = 'nodejs';

const reads = {
  'legal-hold': readLegalHold,
  permissions: readPermissions,
  'view-access': readViewAccess,
};

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ documentId: string }> }
) {
  const { documentId } = await context.params;
  const token = bearerToken(request);
  const encoder = new TextEncoder();
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      await withDocumentBootstrapAuth(
        token,
        async () => createAnonClient().auth.getUser(token),
        () => Promise.all(Object.entries(reads).map(async ([part, handler]) => {
          let status: number;
          let body: unknown;
          try {
            // Each fixed GET applies its existing document authorization independently.
            const url = new URL(
              `/api/documentos/${encodeURIComponent(documentId)}/${part}`,
              request.url
            );
            const partRequest = new NextRequest(url, { headers: request.headers });
            const result = await handler(partRequest, context);
            if (!result) throw new Error('Missing document control response');
            status = result.status;
            body = await result.json();
          } catch {
            status = 500;
            body = { error: 'No fue posible consultar la configuración del documento.' };
          }
          if (!cancelled) {
            controller.enqueue(encoder.encode(`${JSON.stringify({ part, status, body })}\n`));
          }
        }))
      );
      if (!cancelled) controller.close();
    },
    cancel() {
      cancelled = true;
    },
  });
  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
