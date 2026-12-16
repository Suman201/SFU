import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { RoomStore } from '../../../core/services/room.store';
import { SocketService } from '../../../core/services/socket.service';
import { ClassSessionService } from '../class-session.service';
import { SessionChat } from './session-chat';

describe('SessionChat delivery state', () => {
  let fixture: ComponentFixture<SessionChat>;
  let store: RoomStore;
  let classSessions: jasmine.SpyObj<{
    getChatHistory: ClassSessionService['getChatHistory'];
    getChatSummary: ClassSessionService['getChatSummary'];
    uploadChatAttachments: ClassSessionService['uploadChatAttachments'];
    downloadChatAttachment: ClassSessionService['downloadChatAttachment'];
  }> & { errorMessage: () => string };
  let socketService: {
    connect: () => { connected: boolean; on: jasmine.Spy; off: jasmine.Spy };
    on: jasmine.Spy;
    off: jasmine.Spy;
    emitAck: jasmine.Spy;
  };

  beforeEach(async () => {
    const realtimeSocket = {
      connected: true,
      on: jasmine.createSpy('on'),
      off: jasmine.createSpy('off')
    };
    classSessions = {
      getChatHistory: jasmine.createSpy('getChatHistory').and.returnValue(of({ messages: [] })),
      getChatSummary: jasmine.createSpy('getChatSummary').and.returnValue(of({ sessionId: 'session-1', roomId: 'room-1', threads: [] })),
      uploadChatAttachments: jasmine.createSpy('uploadChatAttachments').and.returnValue(of([])),
      downloadChatAttachment: jasmine.createSpy('downloadChatAttachment').and.returnValue(of(new Blob(['attachment']))),
      errorMessage: () => 'Unable to load chat.'
    };
    socketService = {
      connect: () => realtimeSocket,
      on: jasmine.createSpy('on'),
      off: jasmine.createSpy('off'),
      emitAck: jasmine.createSpy('emitAck').and.returnValue(Promise.resolve({}))
    };

    await TestBed.configureTestingModule({
      imports: [SessionChat],
      providers: [
        RoomStore,
        { provide: AuthService, useValue: { user: signal({ id: 'teacher-user', name: 'Teacher One' }) } },
        { provide: ClassSessionService, useValue: classSessions },
        { provide: SocketService, useValue: socketService }
      ]
    }).compileComponents();

    store = TestBed.inject(RoomStore);
    store.setLocalParticipant('teacher-participant');
    fixture = TestBed.createComponent(SessionChat);
    fixture.componentRef.setInput('currentRole', 'Teacher');
    fixture.componentRef.setInput('currentUser', 'Teacher One');
    fixture.componentRef.setInput('sessionId', 'session-1');
    fixture.componentRef.setInput('roomId', 'room-1');
    fixture.componentRef.setInput('threadParticipants', [{ id: 'student-participant', name: 'Student One', initials: 'SO', role: 'Student' }]);
    fixture.detectChanges();
  });

  it('keeps private drafts and attachments with their recipient across student and broadcast switches', async () => {
    fixture.componentRef.setInput('live', true);
    fixture.componentRef.setInput('joined', true);
    fixture.componentRef.setInput('threadParticipants', [
      { id: 'student-participant', name: 'Student One' }, { id: 'student-2', name: 'Student Two' }
    ]);
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const click = (selector: string) => {
      root.querySelector<HTMLElement>(selector)!.click();
      fixture.detectChanges();
    };
    const composer = root.querySelector<HTMLInputElement>('.composer-fields input[type=text]')!;
    const fill = (input: HTMLInputElement, value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
    };
    fill(composer, 'Private lesson feedback');
    click('.link-button');
    fill(root.querySelector<HTMLInputElement>('.link-dialog input')!, 'https://example.test/student-one');
    click('.link-dialog [type=submit]');
    expect(root.querySelector('.pending-attachment')).not.toBeNull();
    click('.mode-button.broadcast');
    expect(composer.value).toBe('');
    expect(root.querySelector('.pending-attachment')).toBeNull();
    fill(composer, 'For the class');
    click('.mode-button:not(.broadcast)');
    expect(composer.value).toBe('Private lesson feedback');
    click('summary');
    click('.thread-button:last-child');
    expect(composer.value).toBe('');
    expect(root.querySelector('.pending-attachment')).toBeNull();
    click('summary');
    click('.thread-button:first-child');
    expect(composer.value).toBe('Private lesson feedback');
    expect(root.querySelector('.pending-attachment')?.textContent).toContain('example.test');
    click('.mode-button.broadcast');
    expect(composer.value).toBe('For the class');
    expect(root.querySelector('.pending-attachment')).toBeNull();
  });

  it('filters the class roster without changing the recipient until a student is selected', () => {
    fixture.componentRef.setInput('threadParticipants', Array.from({ length: 12 }, (_, i) => ({
      id: 'learner-' + i, name: 'Learner ' + i
    })));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const picker = root.querySelector('details')!;
    picker.open = true;
    const filter = picker.querySelector('input')!;
    filter.value = 'learner 11';
    filter.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(picker.querySelectorAll('.thread-button').length).toBe(1);
    expect(picker.querySelector('summary')?.textContent).toContain('Learner 0');
    picker.querySelector('button')!.click();
    fixture.detectChanges();
    expect(picker.open).toBeFalse();
    expect(picker.querySelector('summary')?.textContent).toContain('Learner 11');
  });

  it('disables a paused student composer without hiding the readable conversation', async () => {
    fixture.componentRef.setInput('currentRole', 'Student');
    fixture.componentRef.setInput('sessionId', 'session-1'); fixture.componentRef.setInput('roomId', 'room-1');
    fixture.componentRef.setInput('live', true); fixture.componentRef.setInput('joined', true);
    store.setLocalParticipant('student-1');
    store.room.set({ id: 'room-1', participants: [{ id: 'student-1', permissions: { canChat: false } }], producers: [], consumers: [] } as never);
    fixture.detectChanges(); await fixture.whenStable();
    expect((fixture.componentInstance as any).canSend()).toBeFalse();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Your teacher has paused your chat');
    store.patchParticipant('student-1', { permissions: { canChat: true } } as never);
    fixture.detectChanges(); await fixture.whenStable();
    expect((fixture.componentInstance as any).canSend()).toBeTrue();
  });

  it('settles terminal cleanup without repeatedly rewriting unchanged message and attachment state', () => {
    const component = fixture.componentInstance as any;
    const messages = component.messages(); const attachments = component.pendingAttachments();
    fixture.detectChanges(); fixture.detectChanges();
    expect(component.messages()).toBe(messages);
    expect(component.pendingAttachments()).toBe(attachments);
    fixture.componentRef.setInput('live', true); fixture.detectChanges();
    component.messages.set([{ id: 'pending', deliveryState: 'sending', createdAt: '2026-10-27T00:00:00.000Z', message: 'Draft', scope: 'private' }]);
    fixture.componentRef.setInput('live', false); fixture.detectChanges();
    expect(component.messages()[0].deliveryState).toBe('failed');
    const finished = component.messages(); fixture.detectChanges();
    expect(component.messages()).toBe(finished);
  });

  it('renders Delivered and Read labels for authored private messages', () => {
    const component = fixture.componentInstance as unknown as {
      messages: { set(value: unknown[]): void };
      selectedThreadParticipantId: { set(value: string): void };
    };
    component.selectedThreadParticipantId.set('student-participant');
    component.messages.set([
      {
        id: 'message-1',
        sessionId: 'session-1',
        roomId: 'room-1',
        senderId: 'teacher-participant',
        senderName: 'Teacher One',
        senderRole: 'teacher',
        recipientId: 'student-participant',
        scope: 'private',
        threadKey: 'session-1:teacher:teacher-user:student:student-1',
        message: 'Please check problem 4',
        shadowMuted: false,
        deliveryState: 'delivered',
        createdAt: '2026-06-22T10:05:00.000Z'
      }
    ]);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.message-status span')?.textContent?.trim()).toBe('Delivered');

    component.messages.set([
      {
        id: 'message-1',
        sessionId: 'session-1',
        roomId: 'room-1',
        senderId: 'teacher-participant',
        senderName: 'Teacher One',
        senderRole: 'teacher',
        recipientId: 'student-participant',
        scope: 'private',
        threadKey: 'session-1:teacher:teacher-user:student:student-1',
        message: 'Please check problem 4',
        shadowMuted: false,
        deliveryState: 'read',
        createdAt: '2026-06-22T10:05:00.000Z'
      }
    ]);
    fixture.detectChanges();

    expect(root.querySelector('.message-status span')?.textContent?.trim()).toBe('Read');
  });

  it('upgrades an authored private message to Read from a targeted read receipt', () => {
    const component = fixture.componentInstance as unknown as {
      messages: { set(value: unknown[]): void; (): Array<{ deliveryState?: string; readAt?: string }> };
      selectedThreadParticipantId: { set(value: string): void };
      applyReadReceipt(receipt: unknown): void;
    };
    component.selectedThreadParticipantId.set('student-participant');
    component.messages.set([
      {
        id: 'message-1',
        sessionId: 'session-1',
        roomId: 'room-1',
        senderId: 'teacher-participant',
        senderName: 'Teacher One',
        senderRole: 'teacher',
        recipientId: 'student-participant',
        scope: 'private',
        threadKey: 'session-1:teacher:teacher-user:student:student-1',
        message: 'Please check problem 4',
        shadowMuted: false,
        deliveryState: 'delivered',
        createdAt: '2026-06-22T10:05:00.000Z'
      }
    ]);

    component.applyReadReceipt({
      sessionId: 'session-1',
      roomId: 'room-1',
      scope: 'private',
      threadKey: 'session-1:teacher:teacher-user:student:student-1',
      participantId: 'student-participant',
      userId: 'student-user',
      lastReadAt: '2026-06-22T10:06:00.000Z'
    });

    expect(component.messages()[0]?.deliveryState).toBe('read');
    expect(component.messages()[0]?.readAt).toBe('2026-06-22T10:06:00.000Z');
  });

  it('renders chat attachments as compact attachment tiles', () => {
    const component = fixture.componentInstance as unknown as {
      messages: { set(value: unknown[]): void };
      selectedThreadParticipantId: { set(value: string): void };
    };
    component.selectedThreadParticipantId.set('student-participant');
    component.messages.set([
      {
        id: 'message-with-attachments',
        sessionId: 'session-1',
        roomId: 'room-1',
        senderId: 'teacher-participant',
        senderName: 'Teacher One',
        senderRole: 'teacher',
        recipientId: 'student-participant',
        scope: 'private',
        threadKey: 'session-1:teacher:teacher-user:student:student-1',
        message: 'Review these',
        attachments: [
          {
            id: 'image-1',
            attachmentId: 'image-1',
            type: 'image',
            fileName: 'diagram.png',
            mimeType: 'image/png',
            size: 1200,
            storageProvider: 'local',
            downloadUrl: '/api/v1/class-sessions/session-1/chat/attachments/image-1'
          },
          {
            id: 'link-1',
            type: 'link',
            title: 'Reference',
            url: 'https://example.test/reference'
          }
        ],
        shadowMuted: false,
        deliveryState: 'delivered',
        createdAt: '2026-06-22T10:05:00.000Z'
      }
    ]);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const attachments = root.querySelectorAll('.message-attachment');
    expect(attachments.length).toBe(2);
    expect(attachments[0]?.textContent).toContain('diagram.png');
    expect(attachments[1]?.textContent).toContain('Reference');
  });

  it('uses an app-native link dialog instead of a browser prompt', () => {
    const promptSpy = spyOn(globalThis, 'prompt').and.returnValue('https://example.test/reference');
    const component = fixture.componentInstance as unknown as {
      addLinkAttachment(): void;
      confirmLinkAttachment(event?: Event): void;
      pendingAttachments: () => Array<{ type: string; title?: string; url?: string }>;
    };

    component.addLinkAttachment();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const input = root.querySelector('.link-dialog input') as HTMLInputElement | null;
    expect(promptSpy).not.toHaveBeenCalled();
    expect(root.querySelector('dialog.chat-link-dialog[open]')).not.toBeNull();
    expect(input).not.toBeNull();

    input!.value = 'https://example.test/reference';
    input!.dispatchEvent(new Event('input'));
    component.confirmLinkAttachment(new Event('submit'));
    fixture.detectChanges();

    expect(component.pendingAttachments()[0]).toEqual(
      jasmine.objectContaining({
        type: 'link',
        title: 'example.test',
        url: 'https://example.test/reference'
      })
    );
    expect(root.querySelector('dialog.chat-link-dialog[open]')).toBeNull();
  });

  it('uploads file attachments before sending chat with attachment ids only', async () => {
    classSessions.uploadChatAttachments.and.returnValue(
      of([
        {
          id: 'attachment-1',
          attachmentId: 'attachment-1',
          type: 'pdf',
          fileName: 'lesson.pdf',
          title: 'lesson.pdf',
          mimeType: 'application/pdf',
          size: 5,
          sizeBytes: 5,
          storageProvider: 'local'
        }
      ])
    );
    socketService.emitAck.and.returnValue(
      Promise.resolve({
        id: 'message-1',
        sessionId: 'session-1',
        roomId: 'room-1',
        senderId: 'teacher-participant',
        senderName: 'Teacher One',
        senderRole: 'teacher',
        recipientId: 'student-participant',
        scope: 'private',
        message: '',
        attachments: [
          {
            id: 'attachment-1',
            attachmentId: 'attachment-1',
            type: 'pdf',
            fileName: 'lesson.pdf',
            mimeType: 'application/pdf',
            size: 5,
            sizeBytes: 5,
            storageProvider: 'local'
          }
        ],
        shadowMuted: false,
        deliveryState: 'sent',
        createdAt: '2026-06-22T10:05:00.000Z'
      })
    );
    fixture.componentRef.setInput('batchId', 'batch-1');
    fixture.componentRef.setInput('live', true);
    fixture.componentRef.setInput('joined', true);
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      addFileAttachment(file: File): Promise<void>;
      sendMessage(event?: Event): void;
    };
    const file = new File(['hello'], 'lesson.pdf', { type: 'application/pdf' });
    await component.addFileAttachment(file);
    component.sendMessage(new Event('submit'));

    const sendCall = socketService.emitAck.calls.allArgs().find(([event]) => event === 'chat:send');
    const request = sendCall?.[1] as { attachments?: Array<{ attachmentId?: string; dataUrl?: string; fileName?: string; type?: string }> };
    expect(classSessions.uploadChatAttachments).toHaveBeenCalledWith('session-1', [file], { batchId: 'batch-1' });
    expect(request.attachments?.[0]).toEqual(
      jasmine.objectContaining({
        attachmentId: 'attachment-1',
        fileName: 'lesson.pdf',
        sizeBytes: 5,
        type: 'pdf'
      })
    );
    expect(request.attachments?.[0]?.dataUrl).toBeUndefined();
  });

  it('rejects unsupported GIF chat uploads before calling the backend', async () => {
    fixture.componentRef.setInput('batchId', 'batch-1');
    fixture.componentRef.setInput('live', true);
    fixture.componentRef.setInput('joined', true);
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as {
      addFileAttachment(file: File): Promise<void>;
      chatError(): string;
    };
    await component.addFileAttachment(new File(['gif'], 'animation.gif', { type: 'image/gif' }));

    expect(classSessions.uploadChatAttachments).not.toHaveBeenCalled();
    expect(component.chatError()).toBe('Only PDF, JPEG, PNG, and WebP attachments are allowed.');
  });
});
