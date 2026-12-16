import { BadRequestException, ConflictException } from '@nestjs/common';
import type { WhiteboardCommand, WhiteboardCommandEvent, WhiteboardMemorySnapshot } from '@native-sfu/contracts';
import type { Model } from 'mongoose';
import { createHash, randomUUID } from 'node:crypto';
import { assertWhiteboardSnapshotWithinLimits } from '../common/whiteboard-limits';
import type {
  ClassSessionMongoDocument, ClassSessionWhiteboardOperationMongoDocument,
  ClassSessionWhiteboardStateMongoDocument, ParticipantMongoDocument
} from '../database/schemas';

interface PersistedWhiteboardOperationResult {
  recoveredEvents?: WhiteboardCommandEvent[];
  operationId: string;
  operationSeq: number;
  createdAt: Date;
  idempotentReplay?: boolean;
  snapshotVersion?: number;
}

// The room service authorizes and normalizes commands before they reach this queue.
export class WhiteboardPersistence {
  constructor(
    private readonly whiteboardOperations?: Model<ClassSessionWhiteboardOperationMongoDocument>,
    private readonly whiteboardStates?: Model<ClassSessionWhiteboardStateMongoDocument>
  ) {}

  private normalizeWhiteboardOperationId(operationId?: string): string {
    if (operationId === undefined || operationId === null || operationId === '') {
      return randomUUID();
    }
    if (typeof operationId !== 'string') {
      throw new BadRequestException('Whiteboard operation id is invalid.');
    }
    const normalized = operationId.trim();
    if (!normalized || normalized.length > 128) {
      throw new BadRequestException('Whiteboard operation id is invalid.');
    }
    return normalized;
  }

  private normalizeWhiteboardBaseSnapshotVersion(baseSnapshotVersion?: number): number | undefined {
    if (baseSnapshotVersion === undefined || baseSnapshotVersion === null) {
      return undefined;
    }
    const normalized = Math.floor(Number(baseSnapshotVersion));
    if (!Number.isFinite(normalized) || normalized < 0) {
      throw new BadRequestException('Whiteboard base snapshot version is invalid.');
    }
    return normalized;
  }

  private whiteboardCommandHash(command: WhiteboardCommand): string {
    return createHash('sha256').update(JSON.stringify(command)).digest('hex');
  }

  private defaultWhiteboardSnapshot(pageId?: string): WhiteboardMemorySnapshot {
    const id = pageId || 'page-1';
    return {
      schemaVersion: 1,
      activePageId: id,
      pages: [
        {
          id,
          title: 'Board 1',
          tags: [],
          order: 0,
          elements: []
        }
      ]
    };
  }

  private cloneWhiteboardSnapshot(snapshot: Record<string, unknown> | WhiteboardMemorySnapshot | undefined, pageId?: string): WhiteboardMemorySnapshot {
    if (!snapshot || typeof snapshot !== 'object' || (snapshot as WhiteboardMemorySnapshot).schemaVersion !== 1 || !Array.isArray((snapshot as WhiteboardMemorySnapshot).pages)) {
      return this.defaultWhiteboardSnapshot(pageId);
    }
    return JSON.parse(JSON.stringify(snapshot)) as WhiteboardMemorySnapshot;
  }

  private findOrCreateWhiteboardPage(snapshot: WhiteboardMemorySnapshot, pageId?: string): WhiteboardMemorySnapshot['pages'][number] {
    const id = pageId || snapshot.activePageId || snapshot.pages[0]?.id || 'page-1';
    let page = snapshot.pages.find((candidate) => candidate.id === id);
    if (!page) {
      page = {
        id,
        title: `Board ${snapshot.pages.length + 1}`,
        tags: [],
        order: snapshot.pages.length,
        elements: []
      };
      snapshot.pages.push(page);
    }
    snapshot.activePageId = id;
    return page;
  }

  private applyWhiteboardCommandToSnapshot(snapshot: WhiteboardMemorySnapshot, command: WhiteboardCommand): WhiteboardMemorySnapshot {
    if (command.type === 'page-upsert') {
      const existing = snapshot.pages.find((page) => page.id === command.page.id);
      const page = { ...JSON.parse(JSON.stringify(command.page)), elements: existing?.elements ?? [] };
      snapshot.pages = snapshot.pages.filter((candidate) => candidate.id !== page.id);
      snapshot.pages.splice(Math.min(page.order, snapshot.pages.length), 0, page);
      snapshot.pages.forEach((item, index) => { item.order = index; });
      if (!snapshot.activePageId) snapshot.activePageId = page.id;
      return snapshot;
    }
    if (command.type === 'page-delete') {
      snapshot.pages = snapshot.pages.filter((page) => page.id !== command.pageId);
      snapshot.pages.forEach((page, index) => { page.order = index; });
      if (snapshot.activePageId === command.pageId) snapshot.activePageId = snapshot.pages[0]?.id;
      return snapshot;
    }
    if (command.type === 'page-select') {
      if (snapshot.pages.some((page) => page.id === command.pageId)) snapshot.activePageId = command.pageId;
      return snapshot;
    }
    if (command.type === 'clear') {
      if (command.pageId) {
        const page = snapshot.pages.find((candidate) => candidate.id === command.pageId);
        if (page) page.elements = [];
        return snapshot;
      }
      const activePageId = snapshot.activePageId || snapshot.pages[0]?.id || 'page-1';
      snapshot.pages = snapshot.pages.length ? snapshot.pages.map((page) => ({ ...page, elements: [] })) : this.defaultWhiteboardSnapshot(activePageId).pages;
      snapshot.activePageId = activePageId;
      return snapshot;
    }
    if (command.type === 'delete') {
      const pages = command.pageId ? snapshot.pages.filter((page) => page.id === command.pageId) : snapshot.pages;
      for (const page of pages) {
        page.elements = page.elements.filter((element) => element.id !== command.elementId);
      }
      return snapshot;
    }
    const page = this.findOrCreateWhiteboardPage(snapshot, command.pageId);
    const nextElement = JSON.parse(JSON.stringify(command.element)) as Record<string, unknown>;
    const existingIndex = page.elements.findIndex((element) => element.id === command.element.id);
    if (command.elementIndex !== undefined) {
      if (existingIndex >= 0) page.elements.splice(existingIndex, 1);
      page.elements.splice(Math.min(command.elementIndex, page.elements.length), 0, nextElement);
    } else if (existingIndex >= 0) {
      page.elements[existingIndex] = nextElement;
    } else {
      page.elements.push(nextElement);
    }
    return snapshot;
  }

  private whiteboardSnapshotPageMeta(snapshot: WhiteboardMemorySnapshot): Array<{ pageId: string; title: string; tags: string[]; order: number; elementCount: number }> {
    return snapshot.pages.map((page, index) => ({
      pageId: page.id,
      title: page.title || `Board ${index + 1}`,
      tags: Array.isArray(page.tags) ? page.tags.filter((tag): tag is string => typeof tag === 'string') : [],
      order: Number.isFinite(page.order) ? page.order : index,
      elementCount: Array.isArray(page.elements) ? page.elements.length : 0
    }));
  }

  private readonly whiteboardOperationQueues = new Map<string, Promise<unknown>>();

  async persistWhiteboardOperation(
    classSession: ClassSessionMongoDocument, actor: ParticipantMongoDocument, command: WhiteboardCommand,
    rawOperationId?: string, rawBaseSnapshotVersion?: number
  ): Promise<PersistedWhiteboardOperationResult> {
    const previous = this.whiteboardOperationQueues.get(classSession.id) ?? Promise.resolve();
    const task = previous.catch(() => undefined).then(() => this.persistQueuedWhiteboardOperation(classSession, actor, command, rawOperationId, rawBaseSnapshotVersion));
    this.whiteboardOperationQueues.set(classSession.id, task);
    try { return await task; }
    finally { if (this.whiteboardOperationQueues.get(classSession.id) === task) this.whiteboardOperationQueues.delete(classSession.id); }
  }

  private async persistQueuedWhiteboardOperation(
    classSession: ClassSessionMongoDocument, actor: ParticipantMongoDocument, command: WhiteboardCommand,
    rawOperationId?: string, rawBaseSnapshotVersion?: number
  ): Promise<PersistedWhiteboardOperationResult> {
    const operationId = this.normalizeWhiteboardOperationId(rawOperationId);
    const baseSnapshotVersion = this.normalizeWhiteboardBaseSnapshotVersion(rawBaseSnapshotVersion);
    const commandHash = this.whiteboardCommandHash(command);
    if (!this.whiteboardOperations || !this.whiteboardStates) return { operationId, operationSeq: 0, createdAt: new Date() };
    let operation = await this.whiteboardOperations.findOne({ sessionId: classSession.id, operationId }).exec();
    if (operation && operation.commandHash !== commandHash) throw new ConflictException('Whiteboard operation id was already used for a different command.');
    const recoveredEvents: WhiteboardCommandEvent[] = [];
    if (!operation) {
      let previous = await this.whiteboardStates.findOne({ sessionId: classSession.id, batchId: classSession.batchId }).exec();
      const pending = await this.whiteboardOperations.findOne({ sessionId: classSession.id, operationSeq: (previous?.lastOperationSeq ?? 0) + 1 }).exec();
      if (pending && pending.operationId !== operationId) {
        const repaired = await this.persistQueuedWhiteboardOperation(classSession, {
          id: pending.actorParticipantId, userId: pending.actorUserId, role: pending.actorRole, displayName: pending.actorName
        } as ParticipantMongoDocument, pending.command as WhiteboardCommand, pending.operationId);
        if (!repaired.idempotentReplay) recoveredEvents.push({ roomId: classSession.roomId!, participantId: pending.actorParticipantId,
          displayName: pending.actorName, command: pending.command as WhiteboardCommand, operationId: repaired.operationId,
          operationSeq: repaired.operationSeq, snapshotVersion: repaired.snapshotVersion, createdAt: repaired.createdAt.toISOString() });
        previous = await this.whiteboardStates.findOne({ sessionId: classSession.id, batchId: classSession.batchId }).exec();
      }
      // Reject an unsavable board before reserving an operation sequence number.
      if (command.type === 'upsert' || command.type === 'page-upsert' || command.type === 'page-select') {
        assertWhiteboardSnapshotWithinLimits(this.applyWhiteboardCommandToSnapshot(
          this.cloneWhiteboardSnapshot(previous?.currentSnapshot, command.type === 'page-upsert' ? command.page.id : command.pageId), command
        ));
      }
      try {
        operation = await this.whiteboardOperations.create({
          operationId, sessionId: classSession.id, batchId: classSession.batchId, roomId: classSession.roomId,
          whiteboardChannelId: classSession.whiteboardChannelId, operationSeq: (previous?.lastOperationSeq ?? 0) + 1,
          ...(baseSnapshotVersion !== undefined ? { baseSnapshotVersion } : {}), actorParticipantId: actor.id,
          actorUserId: actor.userId, actorRole: actor.role, actorName: actor.displayName, command, commandHash
        });
      } catch (error) {
        if ((error as { code?: number })?.code !== 11000) throw error;
        operation = await this.whiteboardOperations.findOne({ sessionId: classSession.id, operationId }).exec();
        if (!operation || operation.commandHash !== commandHash) throw new ConflictException('Another board operation is pending. Please retry.');
      }
    }
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const state = await this.whiteboardStates.findOne({ sessionId: classSession.id, batchId: classSession.batchId }).exec();
      const lastSeq = state?.lastOperationSeq ?? 0;
      if (lastSeq >= operation.operationSeq) {
        // A replay must not claim a newer revision the client has not received.
        return { operationId, operationSeq: operation.operationSeq, createdAt: operation.createdAt, idempotentReplay: true };
      }
      if (lastSeq !== operation.operationSeq - 1) throw new ConflictException('An earlier board operation must be synchronized first.');
      const snapshot = this.applyWhiteboardCommandToSnapshot(this.cloneWhiteboardSnapshot(state?.currentSnapshot, command.type === 'page-upsert' ? command.page.id : command.pageId), command);
      if (command.type === 'upsert' || command.type === 'page-upsert' || command.type === 'page-select') {
        try {
          assertWhiteboardSnapshotWithinLimits(snapshot);
        } catch (error) {
          // A concurrent HTTP save can exhaust capacity after the preflight above.
          // This operation has not reached the snapshot; release its reserved sequence
          // so a rejected edit cannot block subsequent deletions or valid commands.
          await this.whiteboardOperations.deleteOne({ sessionId: classSession.id, operationId, operationSeq: operation.operationSeq });
          throw error;
        }
      }
      const pages = this.whiteboardSnapshotPageMeta(snapshot);
      const snapshotVersion = (state?.snapshotVersion ?? 0) + 1;
      const filter = {
        sessionId: classSession.id, batchId: classSession.batchId,
        ...(state ? { snapshotVersion: state.snapshotVersion, ...(lastSeq === 0 ? { $or: [{ lastOperationSeq: 0 }, { lastOperationSeq: { $exists: false } }] } : { lastOperationSeq: lastSeq }) } : { snapshotVersion: { $exists: false } })
      };
      let saved;
      try {
        saved = await this.whiteboardStates.findOneAndUpdate(filter, {
          $set: {
            sessionId: classSession.id, batchId: classSession.batchId, roomId: classSession.roomId,
            whiteboardChannelId: classSession.whiteboardChannelId, schemaVersion: 1, snapshotVersion,
            currentSnapshot: snapshot as unknown as Record<string, unknown>, pages, pageCount: pages.length,
            elementCount: pages.reduce((total, page) => total + page.elementCount, 0), lastOperationSeq: operation.operationSeq,
            lastOperationId: operationId, operationCount: operation.operationSeq, updatedByUserId: actor.userId
          }, $setOnInsert: { createdByUserId: actor.userId }
        }, { upsert: !state, new: true });
      } catch (error) {
        if ((error as { code?: number })?.code === 11000) continue;
        throw error;
      }
      if (!saved) continue;
      // A repaired replay was never acknowledged; fan it out exactly like a new operation.
      return { operationId, operationSeq: operation.operationSeq, snapshotVersion, createdAt: operation.createdAt, ...(recoveredEvents.length ? { recoveredEvents } : {}) };
    }
    throw new ConflictException('Whiteboard changed while applying this operation. Retry the same operation id.');
  }
}
