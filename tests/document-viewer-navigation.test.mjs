import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(
  new URL('../src/app/visor-documento/[id]/page.tsx', import.meta.url),
  'utf8'
);
const adjustmentSource = await readFile(
  new URL('../src/app/crear-documento/components/StepAjustes.tsx', import.meta.url),
  'utf8'
);
const signingSource = await readFile(
  new URL('../src/app/firmar-documento/[id]/page.tsx', import.meta.url),
  'utf8'
);

test('the document viewer accepts a direct page number only for longer documents', () => {
  assert.match(source, /const canJumpToPage = totalPages > 5;/);
  assert.match(source, /aria-label="Ir a página"/);
  assert.match(source, /Página 1 de 1/);
  assert.match(source, /onKeyDown=\{handlePageInputKeyDown\}/);
  assert.match(source, /Página \{currentPage\} de \{totalPages\}/);
});

test('fullscreen pagination stays outside the scrollable document canvas', () => {
  assert.match(source, /modal \? 'relative z-20'/);
  assert.match(
    source,
    /className="document-preview-scroll flex min-h-0 flex-1 items-start justify-center overflow-auto p-6"/
  );
  assert.match(
    source,
    /className="flex h-16 flex-shrink-0 items-center justify-center border-t border-slate-200 bg-white px-4">\s*\{renderPaginationBar\(true\)\}/
  );
});

test('the viewer offers a reset to 100 percent only while zoom differs from 100', () => {
  assert.match(
    source,
    /\{zoom !== 100 && \(\s*<button\s+type="button"\s+onClick=\{\(\) => setZoom\(100\)\}/
  );
  assert.match(source, /aria-label="Restablecer zoom al 100 %"/);
});

test('the signing preview offers a reset after changing zoom in either viewport', () => {
  assert.match(
    signingSource,
    /\{zoomChanged && zoom !== 100 && \(\s*<button\s+type="button"\s+onClick=\{\(\) => setZoom\(100\)\}/
  );
  assert.match(
    signingSource,
    /\{docModalZoomChanged && docModalZoom !== 100 && \(\s*<button\s+type="button"\s+onClick=\{\(\) => setDocModalZoom\(100\)\}/
  );
  assert.match(
    signingSource,
    /if \(data\.source_form_response_id\) \{\s*setZoom\(120\);\s*setZoomChanged\(false\);\s*setDocModalZoom\(120\);\s*setDocModalZoomChanged\(false\);/
  );
});

test('field placement preview uses the same page-navigation behavior', () => {
  assert.match(adjustmentSource, /const canJumpToPage = totalPages > 5;/);
  assert.match(adjustmentSource, /aria-label="Ir a página"/);
  assert.match(adjustmentSource, /Página 1 de 1/);
  assert.match(adjustmentSource, /const commitPageInput = \(\) =>/);
  assert.match(adjustmentSource, /Página \{currentPage\} de \{totalPages\}/);
});

test('viewer loading is keyed by stable user identity instead of auth object refreshes', () => {
  assert.match(source, /const userId = user\?\.id \?\? '';/);
  assert.match(
    source,
    /\[authLoading, docId, embedded, loadAdditionalMetadata, userDisplayName, userEmail, userId\]/
  );
  assert.doesNotMatch(source, /\}, \[docId, user, authLoading, loadAdditionalMetadata\]\);/);
});

test('viewer section rail contains long tab labels without invading the detail panel', async () => {
  assert.match(source, /w-\[72px\] min-w-\[72px\]/);
  const styles = await readFile(new URL('../src/styles/tailwind.css', import.meta.url), 'utf8');
  assert.match(styles, /\.document-viewer-tabs > button \{[^}]*max-width: 56px;/);
  assert.match(source, /document-viewer-tab-label block w-full truncate/);
  assert.match(source, /right-\[72px\]/);
  assert.match(source, /max-w-\[calc\(100%-72px\)\]/);
});

test('viewer resolves secondary metadata concurrently without changing its loading state', () => {
  const bootstrap = source.slice(
    source.indexOf('const loadDocument = async () =>'),
    source.indexOf('const loadActivity = async () =>')
  );

  assert.match(bootstrap, /await Promise\.all\(\[/);
  assert.match(bootstrap, /const loadedDocument: DocumentData = \{[\s\S]*file_url: viewerFileUrl/);
  assert.match(bootstrap, /setDocument\(loadedDocument\)/);
  assert.match(bootstrap, /loadVisibleProfileCards\(\[data\.owner_id\]\)/);
  assert.match(bootstrap, /from\('carpetas'\)/);
  assert.match(bootstrap, /includeDetails=1/);
  assert.match(bootstrap, /from\('document_metadata'\)/);
});

test('document details separate lifecycle, location and stored configuration', () => {
  const details = source.slice(
    source.indexOf("activeTab === 'details' ? ("),
    source.indexOf("activeTab === 'permisos' ? (")
  );

  assert.match(details, /Información del documento/);
  assert.match(details, /Ciclo de vida/);
  assert.match(details, /Ubicación y organización/);
  assert.match(details, /Configuración del documento/);
  assert.match(details, /document\.version_number/);
  assert.match(details, /document\.descripcion\?\.trim\(\)/);
  assert.match(details, /document\.participation_order/);
  assert.match(details, /document\.recordatorio_frecuencia/);
  assert.doesNotMatch(details, /MODIFICADO POR|Firmantes \(|Seguridad y NOM-151/);
});

test('viewer renders protected PDF bytes before showing fields or signature stamps', () => {
  assert.match(source, /headers: await apiAuthHeaders\(\)/);
  assert.match(source, /credentials: 'same-origin'/);
  assert.match(source, /data: bytes/);
  assert.match(source, /El archivo entregado no es un PDF válido/);
  assert.match(source, /\{rendered && !rendering \? children : null\}/);
  assert.match(source, /participante_id: string \| null/);
  assert.match(source, /if \(!assignedParticipantId\) return null/);
  assert.match(source, /configuredParticipantId\.toLowerCase\(\) === 'current-user'/);
  assert.match(source, /values\.length === 1 \? values\[0\] : ''/);
  assert.doesNotMatch(source, /use first available firma/);
  assert.doesNotMatch(
    source,
    /campo\.participantName && r\.participante_nombre === campo\.participantName/
  );
});

test('viewer renders PDF pages at the physical display density', () => {
  assert.match(source, /window\.devicePixelRatio \|\| 1/);
  assert.match(source, /canvas\.width = Math\.ceil\(viewport\.width \* outputScale\)/);
  assert.match(source, /canvas\.style\.width = `\$\{viewport\.width\}px`/);
  assert.match(source, /imageSmoothingQuality = 'high'/);
  assert.match(
    source,
    /transform: outputScale === 1 \? undefined : \[outputScale, 0, 0, outputScale, 0, 0\]/
  );
});
