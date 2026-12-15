export function jsonResponse(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  })
}

export function noContentResponse(): Response {
  return new Response(null, { status: 204 })
}

export function errorResponse(
  status: number,
  message: string,
  code?: string,
  details?: Record<string, unknown>,
): Response {
  return jsonResponse(
    {
      statusCode: status,
      message,
      ...(code ? { code } : {}),
      ...(details ? { details } : {}),
    },
    status,
  )
}

export function blobResponse(
  content: BlobPart,
  contentType: string,
  filename?: string,
): Response {
  const blob = new Blob([content], { type: contentType })
  const headers: Record<string, string> = {
    'Content-Type': contentType,
  }
  if (filename) {
    headers['Content-Disposition'] = `attachment; filename="${filename}"`
  }
  return new Response(blob, { status: 200, headers })
}

export function createMockPdfBlob(title: string, lines: string[]): string {
  const safeText = [title, ...lines]
    .join(' - ')
    .replace(/[()\\]/g, '')
    .slice(0, 180)
  return `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj
4 0 obj << /Length ${safeText.length + 44} >> stream
BT /F1 14 Tf 50 720 Td (${safeText}) Tj ET
endstream endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
xref
0 6
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000241 00000 n 
0000000380 00000 n 
trailer << /Size 6 /Root 1 0 R >>
startxref
450
%%EOF`
}

export async function parseJsonBody<T = Record<string, unknown>>(init?: RequestInit): Promise<T> {
  if (!init?.body) return {} as T
  if (typeof init.body === 'string') {
    try {
      return JSON.parse(init.body) as T
    } catch {
      return {} as T
    }
  }
  return {} as T
}
