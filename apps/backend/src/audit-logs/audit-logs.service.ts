import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { AdminAuditLogDetail, AdminAuditLogListItem, AdminAuditLogListResponse, AdminAuditLogQuery } from '@native-sfu/contracts';
import { ClientSession, FilterQuery, Model, Types } from 'mongoose';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { AuditLogDocument, AuditLogMongoDocument } from '../database/schemas';

export interface AuditLogInput {
  actor?: AuthenticatedUser;
  actorId?: string;
  actorEmail?: string;
  actorName?: string;
  actorRoles?: string[];
  action: string;
  status?: 'success' | 'failure';
  resourceType?: string;
  resourceId?: string;
  resourceLabel?: string;
  targetUserId?: string;
  targetType?: string;
  targetId?: string;
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}

const SENSITIVE_KEY_PATTERN =
  /(password|passcode|token|secret|authorization|cookie|credential|content|message|body|file|hash|privatekey|api[-_]?key|storage|storagekey|path|url|uri|attachment|payload|raw)/i;
const SENSITIVE_VALUE_PATTERN =
  /(bearer\s+[a-z0-9._-]+|mongodb(?:\+srv)?:\/\/\S+|redis:\/\/\S+|(?:\/Volumes\/|\/var\/folders\/|\/private\/|[A-Za-z]:\\)\S+|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/i;
const MAX_REDACTION_DEPTH = 6;

@Injectable()
export class AuditLogsService {
  private readonly logger = new Logger(AuditLogsService.name);

  constructor(@InjectModel(AuditLogDocument.name) private readonly auditLogs: Model<AuditLogMongoDocument>) {}

  private timer?: ReturnType<typeof setInterval>;
  private draining?: Promise<void>;
  private lastAlert = 0;

  private get pending() {
    return this.auditLogs.db.db!.collection<{
      _id: Types.ObjectId;
      payload: Record<string, unknown>;
      createdAt: Date;
      dueAt: Date;
      attempts: number;
    }>('audit_outbox');
  }

  onModuleInit(): void {
    this.timer = setInterval(() => void this.flushPending(), 5000);
    this.timer.unref();
    void this.flushPending();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Only database writes belong inside this retryable transaction. */
  async transaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
    const value = await this.auditLogs.db.transaction(work, {
      readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' },
    });
    await this.flushPending();
    return value;
  }

  async record(input: AuditLogInput, session?: ClientSession): Promise<void> {
    const actor = input.actor;
    const payload = {
      actorId: input.actorId ?? actor?.sub,
      actorEmail: input.actorEmail ?? actor?.email,
      actorName: input.actorName,
      actorRoles: input.actorRoles ?? actor?.roles ?? [],
      action: input.action,
      status: input.status ?? 'success',
      resourceType: input.resourceType ?? input.targetType,
      resourceId: input.resourceId ?? input.targetId,
      resourceLabel: input.resourceLabel,
      targetUserId: input.targetUserId,
      targetType: input.targetType ?? input.resourceType,
      targetId: input.targetId ?? input.resourceId,
      requestId: input.requestId,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
      metadata: this.redactRecord(input.metadata),
      before: this.redactRecord(input.before),
      after: this.redactRecord(input.after)
    };
    const now = new Date();
    const entry = { _id: new Types.ObjectId(), payload, createdAt: now, dueAt: now, attempts: 0 };
    if (session) {
      // A failed enqueue aborts the associated change. No network calls are retried here.
      await this.pending.insertOne(entry, { session });
      return;
    }
    try {
      await this.auditLogs.create({ ...payload, _id: entry._id });
    } catch {
      try {
        await this.pending.insertOne(entry);
        this.logger.warn('Audit storage unavailable. Event queued for retry.');
      } catch {
        this.logger.error('Failed to write audit log or queue a retry.');
      }
    }
  }

  /** The outbox ID is also the final log ID, including after an acknowledgement loss. */
  async flushPending(): Promise<void> {
    // A batch already being read may predate the committing transaction.
    // Coalesce concurrent callers into a single follow-up read.
    if (this.draining) await this.draining;
    this.draining ??= this.deliverBatch().finally(() => { this.draining = undefined; });
    await this.draining;
  }

  private async deliverBatch(): Promise<void> {
    try {
      const now = Date.now();
      if (now - this.lastAlert >= 60_000 && await this.pending.findOne(
        { createdAt: { $lte: new Date(now - 60_000) } }, { projection: { _id: 1 } },
      )) {
        this.lastAlert = now;
        this.logger.error('Audit delivery delayed by more than one minute. Check audit_outbox and audit_logs.');
      }
      const rows = await this.pending.find({ dueAt: { $lte: new Date(now) } })
        .sort({ dueAt: 1, _id: 1 }).limit(100).toArray();
      for (const row of rows) {
        try {
          await this.auditLogs.updateOne({ _id: row._id }, {
            $setOnInsert: { ...row.payload, createdAt: row.createdAt, updatedAt: row.createdAt },
          }, { upsert: true, timestamps: false }).exec();
          await this.pending.deleteOne({ _id: row._id });
        } catch {
          const delay = Math.min(300_000, 5000 * 2 ** Math.min(row.attempts, 6));
          await this.pending.updateOne({ _id: row._id, attempts: row.attempts }, {
            $inc: { attempts: 1 }, $set: { dueAt: new Date(Date.now() + delay) },
          });
          this.logger.warn('Audit delivery failed. Retry scheduled.');
        }
      }
    } catch {
      this.logger.error('Audit delivery worker unavailable. Check the pending audit queue.');
    }
  }

  async listAdminAuditLogs(query: AdminAuditLogQuery, actor: AuthenticatedUser): Promise<AdminAuditLogListResponse> {
    this.assertAdmin(actor);
    const page = this.clampNumber(query.page, 1, 10_000, 1);
    const limit = this.clampNumber(query.limit, 1, 100, 25);
    const filter = this.toFilter(query);
    const [items, total] = await Promise.all([
      this.auditLogs
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      this.auditLogs.countDocuments(filter).exec()
    ]);
    return {
      items: items.map((item) => this.toListItem(item)),
      page,
      limit,
      total
    };
  }

  async getAdminAuditLog(auditLogId: string, actor: AuthenticatedUser): Promise<AdminAuditLogDetail> {
    this.assertAdmin(actor);
    const doc = await this.auditLogs.findById(auditLogId).exec();
    if (!doc) {
      throw new NotFoundException('Audit log not found.');
    }
    return {
      ...this.toListItem(doc),
      ...(doc.metadata ? { metadata: this.redactRecord(doc.metadata) } : {}),
      ...(doc.before ? { before: this.redactRecord(doc.before) } : {}),
      ...(doc.after ? { after: this.redactRecord(doc.after) } : {})
    };
  }

  private toFilter(query: AdminAuditLogQuery): FilterQuery<AuditLogMongoDocument> {
    const filter: FilterQuery<AuditLogMongoDocument> = {};
    if (query.actorId) filter.actorId = query.actorId;
    if (query.actorRole) filter.actorRoles = query.actorRole.toUpperCase();
    if (query.action) filter.action = query.action;
    if (query.resourceType) filter.resourceType = query.resourceType;
    if (query.resourceId) filter.resourceId = query.resourceId;
    if (query.status && query.status !== 'all') filter.status = query.status;
    const dateFilter: Record<string, Date> = {};
    if (query.dateFrom) dateFilter.$gte = this.parseDate(query.dateFrom, 'dateFrom');
    if (query.dateTo) dateFilter.$lte = this.parseDate(query.dateTo, 'dateTo');
    if (Object.keys(dateFilter).length) {
      filter.createdAt = dateFilter;
    }
    const search = query.search?.trim();
    if (search) {
      const expression = new RegExp(this.escapeRegex(search), 'i');
      filter.$or = [
        { action: expression },
        { resourceType: expression },
        { resourceId: expression },
        { resourceLabel: expression },
        { actorEmail: expression },
        { actorName: expression },
        { requestId: expression }
      ];
    }
    return filter;
  }

  private toListItem(doc: AuditLogMongoDocument): AdminAuditLogListItem {
    const timestamps = doc as AuditLogMongoDocument & { createdAt?: Date };
    const resourceType = doc.resourceType ?? doc.targetType;
    const resourceId = doc.resourceId ?? doc.targetId;
    return {
      id: doc.id,
      createdAt: (timestamps.createdAt ?? new Date()).toISOString(),
      ...(doc.actorId ? { actorId: doc.actorId } : {}),
      ...(doc.actorEmail ? { actorEmail: doc.actorEmail } : {}),
      ...(doc.actorName ? { actorName: doc.actorName } : {}),
      actorRoles: doc.actorRoles ?? [],
      action: doc.action,
      ...(resourceType ? { resourceType } : {}),
      ...(resourceId ? { resourceId } : {}),
      ...(doc.resourceLabel ? { resourceLabel: doc.resourceLabel } : {}),
      ...(doc.targetType ? { targetType: doc.targetType } : {}),
      ...(doc.targetId ? { targetId: doc.targetId } : {}),
      ...(doc.targetUserId ? { targetUserId: doc.targetUserId } : {}),
      status: doc.status ?? 'success',
      ...(doc.ipAddress ? { ipAddress: doc.ipAddress } : {}),
      ...(doc.userAgent ? { userAgent: doc.userAgent } : {}),
      ...(doc.requestId ? { requestId: doc.requestId } : {}),
      summary: this.summaryFor(doc, resourceType, resourceId)
    };
  }

  private summaryFor(doc: AuditLogMongoDocument, resourceType?: string, resourceId?: string): string {
    const summary = doc.metadata?.summary;
    if (typeof summary === 'string' && summary.trim()) {
      return summary;
    }
    if (doc.resourceLabel) {
      return doc.resourceLabel;
    }
    return [resourceType, resourceId].filter(Boolean).join(' · ') || doc.action;
  }

  private redactRecord(record: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
    if (!record) {
      return undefined;
    }
    return this.redactValue(record, 0) as Record<string, unknown>;
  }

  private redactValue(value: unknown, depth: number): unknown {
    if (value === null || value === undefined) {
      return value;
    }
    if (depth > MAX_REDACTION_DEPTH) {
      return '[redacted-depth]';
    }
    if (value instanceof Date) {
      return value.toISOString();
    }
    if (Array.isArray(value)) {
      return value.map((entry) => this.redactValue(entry, depth + 1));
    }
    if (typeof value === 'object') {
      const output: Record<string, unknown> = {};
      for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
        output[key] = SENSITIVE_KEY_PATTERN.test(key) ? '[redacted]' : this.redactValue(entry, depth + 1);
      }
      return output;
    }
    if (typeof value === 'string' && SENSITIVE_VALUE_PATTERN.test(value)) {
      return '[redacted]';
    }
    return value;
  }

  private parseDate(value: string, field: string): Date {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(`${field} must be a valid date.`);
    }
    return parsed;
  }

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  private clampNumber(value: number | undefined, min: number, max: number, fallback: number): number {
    if (!Number.isFinite(value)) return fallback;
    return Math.min(max, Math.max(min, Math.trunc(value as number)));
  }

  private assertAdmin(user: AuthenticatedUser): void {
    if (!user.roles.includes('ADMIN') && !user.roles.includes('SUPER_ADMIN')) {
      throw new ForbiddenException('Admin access required.');
    }
  }
}
