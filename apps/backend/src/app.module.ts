import { ReleaseControlsModule } from './release-controls/release-controls.module';
import { PromotionsModule } from './promotions/promotions.module';
import { BillingModule } from './billing/billing.module';
import { AccountModule } from './account/account.module';
import { AdminWhiteboardsModule } from './admin-whiteboards/admin-whiteboards.module';
import { AdminStaffModule } from './admin-staff/admin-staff.module';
import { BookingsModule } from './bookings/bookings.module';
import { CurrenciesModule } from './currencies/currencies.module';
import { ErrorsModule } from './errors/errors.module';
import { errorPath, errorReference } from '@native-sfu/contracts';
import { SchedulingModule } from './scheduling/scheduling.module';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ProtocolVersionGuard } from './common/guards/protocol-version.guard';
import { APP_GUARD } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { getStorageToken, seconds, ThrottlerModule } from '@nestjs/throttler';
import { NestSfuModule, type TurnServerOptions } from '@native-sfu/nest-sfu';
import { LoggerModule } from 'nestjs-pino';
import { AdminDashboardModule } from './admin-dashboard/admin-dashboard.module';
import { AssignmentsModule } from './assignments/assignments.module';
import { AdminAuditLogsModule } from './audit-logs/admin-audit-logs.module';
import { AuthModule } from './auth/auth.module';
import { AuditLogsModule } from './audit-logs/audit-logs.module';
import { ClassLibraryModule } from './class-library/class-library.module';
import { ClassSessionsModule } from './class-sessions/class-sessions.module';
import { CmsModule } from './cms/cms.module';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { ProductionThrottlerGuard } from './common/guards/production-throttler.guard';
import { RedisThrottlerStorage } from './common/throttling/redis-throttler.storage';
import { appConfig } from './config/app.config';
import { validateConfig } from './config/env.validation';
import { ContactModule } from './contact/contact.module';
import { DatabaseModule } from './database/database.module';
import { DesktopModule } from './desktop/desktop.module';
import { EventsModule } from './events/events.module';
import { HealthModule } from './health/health.module';
import { MediaApiModule } from './media/media-api.module';
import { MetricsModule } from './metrics/metrics.module';
import { MetricsService } from './metrics/metrics.service';
import { NotificationsModule } from './notifications/notifications.module';
import { RedisModule } from './redis/redis.module';
import { RecordingsModule } from './recordings/recordings.module';
import { InvoicesModule } from './invoices/invoices.module';
import { PaymentsModule } from './payments/payments.module';
import { IngestModule } from './ingest/ingest.module';
import { RoomsModule } from './rooms/rooms.module';
import { ClusterModule } from './cluster/cluster.module';
import { PermissionsModule } from './permissions/permissions.module';
import { ProfilesModule } from './profiles/profiles.module';
import { RbacModule } from './rbac/rbac.module';
import { RolesModule } from './roles/roles.module';
import { SessionsModule } from './sessions/sessions.module';
import { StudentEnrollmentsModule } from './student-enrollments/student-enrollments.module';
import { SupportModule } from './support/support.module';
import { TeacherBatchesModule } from './teacher-batches/teacher-batches.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        `.env.${process.env.NODE_ENV ?? 'development'}.local`,
        `.env.${process.env.NODE_ENV ?? 'development'}`,
        '.env.local',
        '.env',
        `../../.env.${process.env.NODE_ENV ?? 'development'}`,
        '../../.env'
      ],
      load: [appConfig],
      validate: validateConfig
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        pinoHttp: {
          level: config.get<string>('logging.level', config.get<string>('app.nodeEnv') === 'production' ? 'info' : 'debug'),
          transport: config.get<string>('app.nodeEnv') === 'production' ? undefined : { target: 'pino-pretty', options: { singleLine: true } },
          genReqId: (request: IncomingMessage) => errorReference(request.headers['x-request-id']) ?? randomUUID(),
          customProps: (request: IncomingMessage) => ({ requestId: String((request as { id?: string | number }).id ?? '') }),
          serializers: { req: (request: { id?: string; method?: string; url?: string }) => ({ id: request.id, method: request.method, url: errorPath(request.url) }) },
          redact: {
            censor: '[REDACTED]',
            paths: [
              'req.headers.authorization',
              'req.headers.cookie',
              'req.headers["x-operations-token"]',
              'req.headers["x-api-key"]',
              'req.headers["x-forwarded-for"]',
              'req.headers["x-real-ip"]',
              'req.remoteAddress',
              'req.remotePort',
              'req.query.code',
              'req.query.state',
              'req.query.token',
              'req.query.accessToken',
              'req.body.password',
              'req.body.currentPassword',
              'req.body.newPassword',
              'req.body.refreshToken',
              'req.body.accessToken',
              'req.body.token',
              'req.body.secret',
              'req.body.credential',
              'req.body.code',
              'req.body.id_token',
              'req.body.state',
              'req.body.user',
              'req.body.ticket',
              'req.body.verifier',
              'res.headers["set-cookie"]'
            ]
          }
        }
      })
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          ttl: seconds(config.get<number>('security.rateLimitTtlSeconds', 60)),
          limit: config.get<number>('security.rateLimitMax', 120)
        }
      ]
    }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.getOrThrow<string>('database.uri'),
        autoIndex: config.get<string>('app.nodeEnv') !== 'production',
        serverSelectionTimeoutMS: 10_000
      })
    }),
    PromotionsModule,
    DatabaseModule,
    AdminStaffModule,
    ReleaseControlsModule,
    AdminWhiteboardsModule,
    CurrenciesModule,
    BookingsModule,
    ErrorsModule,
    DesktopModule,
    RedisModule,
    MetricsModule,
    EventsModule,
    NestSfuModule.forRootAsync({
      imports: [ConfigModule, MetricsModule],
      inject: [ConfigService, MetricsService],
      useFactory: (config: ConfigService, metrics: MetricsService) => ({
        turnSecret: config.getOrThrow<string>('turn.secret'),
        turnUris: config.get<string[]>('turn.uris') ?? [],
        stunServers: config.get<string[]>('media.ice.stunServers') ?? [],
        turnServers: config.get<TurnServerOptions[]>('media.ice.turnServers') ?? [],
        announcedAddress: config.get<string | undefined>('media.ice.announcedAddress'),
        mediaWorkerMode: config.get<'in-process' | 'worker'>('mediaWorker.mode', 'in-process'),
        mediaWorkerCount: config.get<number>('mediaWorker.count', 1),
        mediaWorkerRequestTimeoutMs: config.get<number>('mediaWorker.requestTimeoutMs', 5000),
        mediaWorkerStartupTimeoutMs: config.get<number>('mediaWorker.startupTimeoutMs', 10000),
        mediaWorkerHeartbeatIntervalMs: config.get<number>('mediaWorker.heartbeatIntervalMs', 2000),
        mediaWorkerHeartbeatTimeoutMs: config.get<number>('mediaWorker.heartbeatTimeoutMs', 6000),
        mediaWorkerRestartBackoffMs: config.get<number>('mediaWorker.restartBackoffMs', 1000),
        mediaWorkerDrainTimeoutMs: config.get<number>('mediaWorker.drainTimeoutMs', 30000),
        mediaWorkerMaxRoomsPerWorker: config.get<number>('mediaWorker.maxRoomsPerWorker', 100),
        mediaWorkerMaxTransportsPerWorker: config.get<number>('mediaWorker.maxTransportsPerWorker', 500),
        mediaWorkerMaxInFlightRequestsPerWorker: config.get<number>('mediaWorker.maxInFlightRequestsPerWorker', 1000),
        mediaWorkerSoftIpcLatencyMs: config.get<number>('mediaWorker.softIpcLatencyMs', 100),
        mediaWorkerHardIpcLatencyMs: config.get<number>('mediaWorker.hardIpcLatencyMs', 1000),
        mediaWorkerSoftMemoryLimitBytes: config.get<number | undefined>('mediaWorker.softMemoryLimitBytes'),
        mediaWorkerHardMemoryLimitBytes: config.get<number | undefined>('mediaWorker.hardMemoryLimitBytes'),
        mediaWorkerSoftRtpPacketRate: config.get<number>('mediaWorker.softRtpPacketRate', 50000),
        mediaWorkerSoftRtcpPacketRate: config.get<number>('mediaWorker.softRtcpPacketRate', 5000),
        maxInboundPacketQueuePackets: config.get<number>('mediaWorker.maxInboundPacketQueuePackets', 2048),
        maxInboundPacketQueueBytes: config.get<number>('mediaWorker.maxInboundPacketQueueBytes', 8 * 1024 * 1024),
        hostCandidatePortRange: config.get<{ min: number; max: number }>('mediaWorker.hostCandidatePortRange', { min: 40000, max: 40999 }),
        turnCredentialTtlSeconds: 3600,
        enablePipeTransport: config.get<boolean>('pipe.enabled', false),
        pipePortRange: config.get<{ min: number; max: number }>('pipe.portRange'),
        pipeAdvertiseIp: config.get<string>('pipe.advertiseIp'),
        metrics: {
          onForwardedRtpPacket: (kind) => metrics.forwardedRtpPackets.labels(kind).inc(),
          onDroppedRtpPacket: (reason) => metrics.droppedRtpPackets.labels(reason).inc(),
          onPipeRtpPacket: (direction, bytes) => {
            metrics.pipeRtpPackets.labels(direction).inc();
            metrics.pipeRtpBytes.labels(direction).inc(bytes);
          },
          onPipeRtcpPacket: (direction, bytes) => {
            metrics.pipeRtcpPackets.labels(direction).inc();
            metrics.pipeRtcpBytes.labels(direction).inc(bytes);
          },
          onPipeBackpressure: (transportId) => metrics.pipeBackpressureEvents.labels(transportId).inc(),
          onPipeDrop: (reason) => metrics.pipeErrors.labels(reason).inc(),
          onMediaWorkerIpcRequest: (operation, status, durationMs) => {
            metrics.mediaWorkerIpcRequests.labels(operation, status).inc();
            metrics.mediaWorkerIpcLatency.labels(operation).observe(durationMs);
          },
          onMediaWorkerCrash: (workerId, reason) => {
            metrics.mediaWorkerCrashes.labels(workerId, reason).inc();
          },
          onMediaWorkerRestart: (workerId, reason) => {
            metrics.mediaWorkerRestarts.labels(workerId, reason).inc();
          },
          onMediaWorkerDrain: (workerId, state) => {
            metrics.mediaWorkerDrains.labels(workerId, state).inc();
          },
          onReceiverReport: (roomId, participantId, report) => {
            metrics.observeReceiverReport(roomId, participantId, report.fractionLost, report.jitter);
          }
        }
      })
    }),
    ClusterModule,
    AuditLogsModule,
    AdminAuditLogsModule,
    RbacModule,
    AuthModule,
    UsersModule,
    RolesModule,
    PermissionsModule,
    AdminDashboardModule,
    AssignmentsModule,
    StudentEnrollmentsModule,
    SupportModule,
    IngestModule,
    TeacherBatchesModule,
    ClassLibraryModule,
    CmsModule,
    ContactModule,
    ClassSessionsModule,
    SessionsModule,
    AccountModule,
    BillingModule,
    RecordingsModule,
    ProfilesModule,
    NotificationsModule,
    InvoicesModule,
    PaymentsModule,
    SchedulingModule,
    RoomsModule,
    MediaApiModule,
    HealthModule
  ],
  providers: [
    { provide: APP_GUARD, useClass: ProtocolVersionGuard },
    {
      provide: getStorageToken(),
      useClass: RedisThrottlerStorage
    },
    {
      provide: APP_GUARD,
      useClass: ProductionThrottlerGuard
    }
  ]
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}
