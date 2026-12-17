import { HttpErrorResponse } from '@angular/common/http';
import { defer, firstValueFrom, of, throwError } from 'rxjs';
import { QUIET_ERROR } from '@sapiovian/error-ui';
import { ClassSessionService } from './class-session.service';

describe('ClassSessionService whiteboard response envelopes', () => {
  it('returns null for an unsaved board so the teacher initializes authoritative page metadata', async () => {
    const service = Object.create(ClassSessionService.prototype) as ClassSessionService;
    Object.assign(service, { http: { get: jasmine.createSpy('get').and.returnValue(of({ success: true, data: null })) } });
    expect(await firstValueFrom(service.getWhiteboardMemory('session', { batchId: 'batch' }))).toBeNull();
  });

  it('returns the saved whiteboard from a populated response envelope', async () => {
    const service = Object.create(ClassSessionService.prototype) as ClassSessionService;
    const memory = { snapshotVersion: 1, lastOperationSeq: 2, snapshot: { schemaVersion: 1, pages: [] } };
    Object.assign(service, { http: { get: jasmine.createSpy('get').and.returnValue(of({ success: true, data: memory })) } });
    expect(await firstValueFrom(service.getWhiteboardMemory('session'))).toEqual(memory as any);
  });
  it('retries transient live snapshot failures twice and suppresses intermediate global errors', async () => {
    const service = Object.create(ClassSessionService.prototype) as ClassSessionService;
    let attempts = 0;
    const get = jasmine.createSpy('get').and.returnValue(defer(() => {
      attempts++;
      return attempts < 3 ? throwError(() => new HttpErrorResponse({ status: 503 })) : of({ success: true, data: null });
    }));
    Object.assign(service, { http: { get } });
    expect(await firstValueFrom(service.getWhiteboardMemory('session', { live: true }))).toBeNull();
    expect(attempts).toBe(3);
    expect(get.calls.mostRecent().args[1].context.get(QUIET_ERROR)).toBeTrue();
  });

  it('does not retry access errors, throttling or non-live snapshot requests', async () => {
    for (const [status, live] of [[403, true], [429, true], [503, false]] as const) {
      const service = Object.create(ClassSessionService.prototype) as ClassSessionService;
      const error = new HttpErrorResponse({ status });
      let attempts = 0;
      Object.assign(service, { http: { get: () => defer(() => { attempts++; return throwError(() => error); }) } });
      await expectAsync(firstValueFrom(service.getWhiteboardMemory('session', { live }))).toBeRejectedWith(error);
      expect(attempts).toBe(1);
    }
  });

  it('keeps background save errors in local feedback while foreground saves retain global reporting', async () => {
    const service = Object.create(ClassSessionService.prototype) as ClassSessionService;
    const put = jasmine.createSpy('put').and.returnValue(of({}));
    Object.assign(service, { http: { put } });
    for (const reason of ['autosave', 'manual-save'] as const) {
      await firstValueFrom(service.saveWhiteboardMemory('session', { reason, snapshot: {} } as any));
      expect(put.calls.mostRecent().args[2].context.get(QUIET_ERROR)).toBe(reason === 'autosave');
    }
  });

});
