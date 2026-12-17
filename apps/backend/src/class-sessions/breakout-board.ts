import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header, NotFoundException,
  Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { BoardGroups, GroupSheet, WhiteboardMemorySnapshot } from '@native-sfu/contracts';
import { randomUUID } from 'node:crypto';
import type { Model } from 'mongoose';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthenticatedUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { StudentEnrollmentDocument, GroupRoundDocument as GroupRound } from '../database/schemas';
import { ClassSessionsService } from './class-sessions.service';
import { validatePractice } from './practice-board';

export function validateGroups(groups: { name: string; members: string[] }[], allowed: Set<string>) {
  if (!Array.isArray(groups) || groups.length < 1 || groups.length > 8) throw new BadRequestException('Create up to eight groups.');
  const names = new Set<string>();
  const assigned = new Set<string>();
  return groups.map(group => {
    const name = typeof group?.name === 'string' ? group.name.trim() : '';
    if (!name || name.length > 48 || names.has(name.toLowerCase()) || !Array.isArray(group.members) || !group.members.length)
      throw new BadRequestException('Each group needs a unique name and at least one student.');
    names.add(name.toLowerCase());
    for (const member of group.members) {
      if (!allowed.has(member) || assigned.has(member)) throw new BadRequestException('Assign each enrolled student only once.');
      assigned.add(member);
    }
    const snapshot: WhiteboardMemorySnapshot = { schemaVersion: 1, activePageId: 'sheet',
      pages: [{ id: 'sheet', title: name, order: 0, tags: [], elements: [] }] };
    return { id: randomUUID(), name, members: group.members, revision: 0, snapshot, writes: [] };
  });
}

function visible(row: GroupRound, member?: string): BoardGroups {
  return { round: row._id, groups: row.groups.filter(g => !member || g.members.includes(member))
    .map(g => ({ id: g.id, name: g.name, size: g.members.length })) };
}

@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
@ApiTags('class sessions')
@Controller('class-sessions/:sessionId/whiteboard/studio/groups')
export class BreakoutController {
  constructor(
    private readonly sessions: ClassSessionsService,
    @InjectModel(GroupRound.name) private readonly rounds: Model<GroupRound>,
    @InjectModel(StudentEnrollmentDocument.name) private readonly enrolled: Model<StudentEnrollmentDocument>
  ) {}

  private async scope(id: string, batch: string, user: AuthenticatedUser, manage = false) {
    const { scope, role, status } = await this.sessions.boardScope(id,batch,user,manage);
    if (status !== 'live' || role === 'admin' || (manage && role !== 'teacher')) throw new ForbiddenException('Join a live class first.');
    return { session: JSON.stringify([scope.batchId, scope.sessionId]), batchId: scope.batchId, teacher: role === 'teacher' };
  }

  @Get()
  @Roles('TEACHER','STUDENT')
  @Header('Cache-Control', 'private, no-store')
  async list(@Param('sessionId') id: string, @Query('batchId') batch: string, @CurrentUser() user: AuthenticatedUser) {
    const { session, teacher } = await this.scope(id,batch,user);
    const row = await this.rounds.findOne({ session, active: true }, { 'groups.snapshot': 0, 'groups.writes': 0 }).lean().exec();
    if (!row) return null;
    const data = visible(row,teacher ? undefined : user.sub);
    return data.groups.length ? data : null;
  }

  @Post()
  @Roles('TEACHER')
  async start(@Param('sessionId') id: string, @Query('batchId') batch: string, @CurrentUser() user: AuthenticatedUser,
    @Body() input: { groups: Array<{name: string; members: string[]}> }) {
    const { session, batchId } = await this.scope(id,batch,user,true);
    const students = await this.enrolled.find({ batchId, status: 'active' },{ studentId: 1 }).lean().exec();
    const groups = validateGroups(input?.groups, new Set(students.map(student => student.studentId)));
    if (await this.rounds.exists({ session, active: true })) throw new ConflictException('A breakout is already running.');
    try {
      return visible(await this.rounds.create({ _id: randomUUID(), session, active: true, groups }));
    } catch (error) {
      if ((error as { code?: number }).code === 11000) throw new ConflictException('A breakout is already running.');
      throw error;
    }
  }

  @Post(':round/close')
  @Roles('TEACHER')
  async close(@Param('sessionId') id: string, @Query('batchId') batch: string, @CurrentUser() user: AuthenticatedUser, @Param('round') round: string) {
    const { session } = await this.scope(id,batch,user,true);
    const result = await this.rounds.updateOne({ _id: round, session, active: true }, { $set: { active: false } });
    if (!result.modifiedCount) throw new ConflictException('The activity has already ended.');
    return { ended: true };
  }

  private async group(id: string, batch: string, user: AuthenticatedUser, round: string, group: string) {
    const { session, teacher } = await this.scope(id,batch,user);
    const match = { id: group, ...(teacher ? {} : { members: user.sub }) };
    const filter = { _id: round, session, active: true };
    const row = await this.rounds.findOne({ ...filter, groups: { $elemMatch: match } },
      { 'groups.id': 1, 'groups.revision': 1, 'groups.writes': 1 }).lean().exec();
    const index = row?.groups.findIndex(g => g.id === group) ?? -1;
    if (!row || index < 0) throw new NotFoundException('This group is unavailable or has ended.');
    return { filter, index, current: row.groups[index]! };
  }

  @Get(':round/:group')
  @Roles('TEACHER','STUDENT')
  @Header('Cache-Control', 'private, no-store')
  async read(@Param('sessionId') id: string, @Query('batchId') batch: string, @CurrentUser() user: AuthenticatedUser,
    @Param('round') round: string, @Param('group') group: string, @Query('since') since?: string): Promise<GroupSheet> {
    const { filter, current, index } = await this.group(id,batch,user,round,group);
    if (since === String(current.revision)) return { revision: current.revision };
    const row = await this.rounds.findOne(filter, { groups: { $slice: [index, 1] } }).lean().exec();
    const result = row?.groups[0];
    if (!result || result.id !== group) throw new NotFoundException('This breakout has ended.');
    return { revision: result.revision, snapshot: result.snapshot };
  }

  @Put(':round/:group')
  @Roles('TEACHER','STUDENT')
  async write(@Param('sessionId') id: string, @Query('batchId') batch: string, @CurrentUser() user: AuthenticatedUser,
    @Param('round') round: string, @Param('group') group: string,
    @Body() input: { revision: number; writeId: string; snapshot: WhiteboardMemorySnapshot }) {
    const { filter, current, index } = await this.group(id,batch,user,round,group);
    if (!Number.isSafeInteger(input?.revision) || typeof input.writeId !== 'string' || !/^[a-z0-9-]{12,70}$/i.test(input.writeId))
      throw new BadRequestException('Missing revision or edit ID.');
    const key = user.sub + '/' + input.writeId;
    if (current.writes.includes(key)) return { revision: input.revision + 1 };
    const stale = new ConflictException('New work has arrived. Merge it before saving again.');
    if (current.revision !== input.revision) throw stale;
    const snapshot = this.sessions.normalizeWhiteboardSnapshot(input.snapshot);
    validatePractice(snapshot);
    if (snapshot.pages[0]!.id !== 'sheet' || Buffer.byteLength(JSON.stringify(snapshot)) > 750000)
      throw new BadRequestException('Keep the group worksheet below 750 KB.');
    // The activity is immutable except for its active flag and independently versioned worksheets.
    const path = 'groups.' + index;
    const result = await this.rounds.updateOne({ ...filter, [path + '.revision']: input.revision, [path + '.id']: group }, {
      $set: { [path + '.snapshot']: snapshot, [path + '.revision']: input.revision + 1,
        [path + '.writes']: [...current.writes.slice(-31), key] }
    });
    if (!result.modifiedCount) throw stale;
    return { revision: input.revision + 1 };
  }
}
