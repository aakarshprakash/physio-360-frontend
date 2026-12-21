import { spaShell } from '../../_spa';

const shell = spaShell('/my/');

// Clinics embed the booking page in their own website. Pages takes the headers of the file it serves (/my/),
// not of /my/book/*, so the exception in pages/_headers is applied again here.
export async function onRequest(context: Parameters<typeof shell>[0]): Promise<Response> {
  const response = await shell(context);
  const headers = new Headers(response.headers);
  headers.delete('X-Frame-Options');
  headers.set('Content-Security-Policy', (headers.get('Content-Security-Policy') ?? '').replace("frame-ancestors 'none'", 'frame-ancestors https:'));
  return new Response(response.body, { status: response.status, headers });
}
