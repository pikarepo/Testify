import { describe, expect, spyOn, test } from 'bun:test';
import { Hono } from 'hono';
import { registerErrorHandler } from '../errors/error-handler';
import { CatalogAppService } from '../modules/catalog/application/catalog.app.service';
import { contentStorage } from '../modules/catalog/infrastructure/storage/local-content-storage';
import { CatalogController } from '../modules/catalog/presentation/catalog.controller';
import { createCatalogRoutes } from '../modules/catalog/presentation/catalog.routes';

const contentId = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

function pdfBytes(): ArrayBuffer {
  return new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x00, 0xff, 0x0a, 0x1a]).buffer;
}

describe('catalog content download (offline)', () => {
  test('the mounted download route rejects a guest without a class code', async () => {
    const app = new Hono();
    app.route('/api/catalog', createCatalogRoutes({} as never));
    registerErrorHandler(app);

    const response = await app.request(
      `http://localhost/api/catalog/content/${contentId}/download`,
    );

    // Student routes are public, so the failure is class access (not 401).
    expect(response.status).toBe(403);
    const body = (await response.json()) as { error?: { code?: string } };
    expect(body.error?.code).toBe('FORBIDDEN');
  });

  test('the controller returns raw bytes with download headers', async () => {
    const bytes = pdfBytes();
    const controller = new CatalogController({
      downloadContent: async () => ({
        title: 'Chapter "A/B"\nnotes.pdf',
        mimeType: 'application/pdf',
        bytes,
      }),
    } as never);
    const app = new Hono();
    app.get('/content/:id/download', controller.downloadContent);

    const response = await app.request(`http://localhost/content/${contentId}/download`);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/pdf');
    expect(response.headers.get('content-disposition')).toBe(
      `attachment; filename="Chapter A B notes.pdf"; filename*=UTF-8''Chapter%20A%20B%20notes.pdf`,
    );
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(Array.from(new Uint8Array(await response.arrayBuffer()))).toEqual([
      0x25, 0x50, 0x44, 0x46, 0x00, 0xff, 0x0a, 0x1a,
    ]);
  });

  test('upload endpoints strip repeated trailing extensions before persisting titles', async () => {
    const storedTitles: string[] = [];
    const controller = new CatalogController({
      createPdfContent: async (_chapterId: string, title: string) => {
        storedTitles.push(title);
        return { id: 'stub-pdf' };
      },
      createZipContent: async (_chapterId: string, title: string) => {
        storedTitles.push(title);
        return { id: 'stub-zip' };
      },
    } as never);
    const app = new Hono();
    app.post('/chapters/:id/content', controller.uploadContent);
    app.post('/chapters/:id/content/zip', controller.uploadZip);

    const pdfForm = new FormData();
    pdfForm.set('title', 'CLC_250_MCQ_Question_Bank.pdf.pdf');
    pdfForm.set('file', new File(['%PDF-1.4'], 'ignored.pdf', { type: 'application/pdf' }));
    const pdfResponse = await app.request(`http://localhost/chapters/${contentId}/content`, {
      method: 'POST',
      body: pdfForm,
    });
    expect(pdfResponse.status).toBe(201);

    const zipForm = new FormData();
    zipForm.set('title', 'Lecture archive.zip.ZIP');
    zipForm.set('file', new File(['PK'], 'ignored.zip', { type: 'application/zip' }));
    const zipResponse = await app.request(`http://localhost/chapters/${contentId}/content/zip`, {
      method: 'POST',
      body: zipForm,
    });
    expect(zipResponse.status).toBe(201);

    const fallbackForm = new FormData();
    fallbackForm.set('file', new File(['PK'], 'Bank.zip.zip', { type: 'application/zip' }));
    const fallbackResponse = await app.request(
      `http://localhost/chapters/${contentId}/content/zip`,
      { method: 'POST', body: fallbackForm },
    );
    expect(fallbackResponse.status).toBe(201);

    expect(storedTitles).toEqual(['CLC_250_MCQ_Question_Bank', 'Lecture archive', 'Bank']);
  });

  test('download filenames strip every repeated trailing PDF/ZIP extension', async () => {
    const cases = [
      {
        title: 'CLC_250_MCQ_Question_Bank.pdf.pdf',
        mimeType: 'application/pdf',
        expected: 'CLC_250_MCQ_Question_Bank.pdf',
      },
      {
        title: 'Lecture notes.PDF.zip.pdf',
        mimeType: 'application/pdf',
        expected: 'Lecture notes.pdf',
      },
      {
        title: 'archive.zip.ZIP',
        mimeType: 'application/zip',
        expected: 'archive.zip',
      },
    ];

    for (const item of cases) {
      const controller = new CatalogController({
        downloadContent: async () => ({
          title: item.title,
          mimeType: item.mimeType,
          bytes: pdfBytes(),
        }),
      } as never);
      const app = new Hono();
      app.get('/content/:id/download', controller.downloadContent);

      const response = await app.request(`http://localhost/content/${contentId}/download`);

      expect(response.headers.get('content-disposition')).toBe(
        `attachment; filename="${item.expected}"; filename*=UTF-8''${encodeURIComponent(item.expected)}`,
      );
    }
  });

  test('the service proxies PDF/ZIP bytes and rejects non-downloadable content', async () => {
    const bytes = pdfBytes();
    const downloadSpy = spyOn(contentStorage, 'download').mockResolvedValue(bytes);
    const service = new CatalogAppService(
      {
        findContent: async () => ({
          id: contentId,
          chapterId: 'chapter-id',
          title: 'Lecture archive',
          kind: 'zip',
          storagePath: 'chapter-id/archives/archive.zip',
          url: null,
          mimeType: null,
          sizeBytes: null,
          uploadedBy: null,
          createdAt: '',
        }),
      } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    try {
      const result = await service.downloadContent(contentId);
      expect(result.mimeType).toBe('application/zip');
      expect(result.bytes).toBe(bytes);
      expect(downloadSpy).toHaveBeenCalledWith('chapter-id/archives/archive.zip');

      downloadSpy.mockClear();
      const linkService = new CatalogAppService(
        {
          findContent: async () => ({
            id: contentId,
            chapterId: 'chapter-id',
            title: 'Reading link',
            kind: 'link',
            storagePath: 'chapter-id/links/reading.txt',
            url: 'https://example.com',
            mimeType: null,
            sizeBytes: null,
            uploadedBy: null,
            createdAt: '',
          }),
        } as never,
        {} as never,
        {} as never,
        {} as never,
        {} as never,
      );
      await expect(linkService.downloadContent(contentId)).rejects.toThrow(
        'Only PDF and ZIP content can be downloaded.',
      );
      expect(downloadSpy).not.toHaveBeenCalled();
    } finally {
      downloadSpy.mockRestore();
    }
  });
});
