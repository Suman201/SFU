import { Injectable, type NestMiddleware, type NestModule, type MiddlewareConsumer } from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { withReleaseViewer } from './release-viewer';
import type { NextFunction, Request, Response } from 'express';
import { Body, Controller, Get, Global, Header, Module, Post, UseGuards } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsMongoId, IsString, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { RELEASE_AUDIENCES, RELEASE_KEYS, type ReleaseAudience, type ReleaseDecision, type ReleaseFeature } from '@native-sfu/contracts';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser, type AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { ReleaseControls } from './release-controls.service';
import { ReleaseGuard } from './release-required';

@Injectable()
class ViewerMiddleware implements NestMiddleware {
  constructor(private readonly auth: AuthService) {}
  use(request: Request, _response: Response, next: NextFunction) {
    withReleaseViewer(request, this.auth, next);
  }
}

class AccountLookup {
  @IsEmail() @MaxLength(254) email!: string;
}

class Decision implements ReleaseDecision {
  @IsInt() @Min(0) expectedRevision!: number;
  @IsIn(RELEASE_KEYS) feature!: ReleaseFeature;
  @IsBoolean() enabled!: boolean;
  @ValidateIf((_, v) => v !== undefined) @IsIn(Object.keys(RELEASE_AUDIENCES)) audience?: ReleaseAudience;
  @ValidateIf((_, v) => v !== undefined) @IsInt() @Min(1) @Max(100) percentage?: number;
  @ValidateIf((_, v) => v !== undefined) @IsArray() @ArrayMaxSize(100) @ArrayUnique() @IsMongoId({ each: true }) betaIds?: string[];
  @ValidateIf((_, v) => v !== undefined) @IsArray() @ArrayMaxSize(RELEASE_KEYS.length) @ArrayUnique()
  @IsIn(RELEASE_KEYS, { each: true }) dependencies?: ReleaseFeature[];
  @ValidateIf((_, v) => v !== undefined) @IsString() @MaxLength(24) startsAt?: string;
  @ValidateIf((_, v) => v !== undefined) @IsString() @MaxLength(24) endsAt?: string;
  @ValidateIf((_, v) => v !== undefined) @IsBoolean() cancelSchedule?: boolean;
  @IsString() @MaxLength(400) reason!: string;
  @ValidateIf((_, value) => value !== undefined) @IsInt() @Min(1) undoOf?: number;
}

@Controller({ path: 'releases', version: '1' })
class PublicReleasesController {
  constructor(private readonly releases: ReleaseControls) {}
  @Get() @Header('Cache-Control', 'private, no-store') @Header('Vary', 'Authorization')
  status() { return this.releases.snapshot(); }
}

@Controller({ path: 'admin/releases', version: '1' })
@UseGuards(JwtAuthGuard)
class AdminReleasesController {
  constructor(private readonly releases: ReleaseControls) {}
  @Get() @Header('Cache-Control', 'private, no-store')
  list(@CurrentUser() user: AuthenticatedUser) { return this.releases.dashboard(user); }
  @Post('account') @Header('Cache-Control', 'private, no-store')
  account(@CurrentUser() user: AuthenticatedUser, @Body() input: AccountLookup) { return this.releases.account(user, input.email); }
  @Post() @Header('Cache-Control', 'private, no-store')
  decide(@CurrentUser() user: AuthenticatedUser, @Body() input: Decision) { return this.releases.change(user, input); }
}

@Global()
@Module({
  imports: [AuthModule, AuditLogsModule],
  controllers: [AdminReleasesController, PublicReleasesController],
  providers: [ReleaseControls, { provide: APP_GUARD, useClass: ReleaseGuard }],
  exports: [ReleaseControls],
})
export class ReleaseControlsModule implements NestModule {
  configure(consumer: MiddlewareConsumer) { consumer.apply(ViewerMiddleware).forRoutes('*'); }
}
