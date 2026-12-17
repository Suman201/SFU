import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { assertClassroomUploadSafe } from '../common/security/upload-scanner';
import type { ClassSessionMaterialUploadFile } from './class-sessions.service';

export async function convertPresentation(file: ClassSessionMaterialUploadFile | undefined, config: ConfigService): Promise<Buffer> {
  const ext = file?.originalname.toLowerCase().split('.').pop();
  const bytes = file?.buffer;
  if (!bytes?.length || bytes.length > 50 * 1024 ** 2 ||
    !(ext === 'ppt' && bytes.subarray(0, 8).equals(Buffer.from('d0cf11e0a1b11ae1', 'hex')) && bytes.includes(Buffer.from('PowerPoint Document', 'utf16le')) ||
      ext === 'pptx' && bytes.length >= 4 && bytes.readUInt32BE(0) === 0x504b0304 && bytes.includes('[Content_Types].xml') &&
        bytes.includes('ppt/presentation.xml') && !bytes.includes('vbaProject.bin'))) {
    throw new BadRequestException('Choose a PowerPoint file up to 50 MB without macros or password protection.');
  }
  const url = process.env.WHITEBOARD_CONVERTER_URL;
  const offline = new ServiceUnavailableException('Slide conversion is unavailable. Try again or import a PDF.');
  if (!url) throw offline;
  await assertClassroomUploadSafe(bytes, config);
  const response = await fetch(new URL('/' + ext, url), {
    method: 'POST', body: new Uint8Array(bytes), redirect: 'error', signal: AbortSignal.timeout(55000)
  }).catch(() => { throw offline; });
  if (response.status >= 500) throw offline;
  const size = Number(response.headers.get('content-length'));
  if (!response.ok || !Number.isSafeInteger(size) || size < 5 || size > 25 * 1024 ** 2) {
    await response.body?.cancel();
    throw new BadRequestException('Could not import these slides. Check the file or split it into smaller decks.');
  }
  const result = Buffer.from(await response.arrayBuffer().catch(() => { throw offline; }));
  if (result.length !== size || !result.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw offline;
  return result;
}
