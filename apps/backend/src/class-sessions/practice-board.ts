import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header,
  Param, Put, Query, UseGuards } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { PracticeBoardState, PracticeBoardSummary, WhiteboardMemorySnapshot } from '@native-sfu/contracts';
import type { Model } from 'mongoose';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthenticatedUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { StudentEnrollmentDocument, PracticeBoardDocument as PracticeBoard } from '../database/schemas';
import { ClassSessionsService } from './class-sessions.service';

function summary(row: PracticeBoard): PracticeBoardSummary {
  return { studentId: row.studentId, name: row.name, revision: row.revision,
    updatedAt: row.updatedAt.toISOString(), elements: row.elements };
}

function validPoint(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const point = value as { x: number; y: number };
  return Number.isFinite(point.x) && Number.isFinite(point.y) && Math.abs(point.x) < 1e6 && Math.abs(point.y) < 1e6;
}

export function validatePractice(snapshot: WhiteboardMemorySnapshot): void {
  const page = snapshot.pages[0];
  if (!page || snapshot.pages.length !== 1 || page.background) {
    throw new BadRequestException('Practice uses one blank worksheet without attachments.');
  }
  const ids = new Set<string>();
  for (const item of page.elements) {
    const id = String(item.id);
    const valid = item.type === 'stroke' ? Array.isArray(item.points) && item.points.length && item.points.every(validPoint)
      : item.type === 'shape' ? typeof item.shape === 'string' && validPoint(item.from) && validPoint(item.to)
      : item.type === 'text' ? typeof item.text === 'string' && validPoint(item.position)
      : item.type === 'equation' ? typeof item.raw === 'string' && validPoint(item.position)
      : false;
    if (!valid || ids.has(id)) throw new BadRequestException('Use pen, text or shapes on your practice board.');
    ids.add(id);
  }
}

@ApiTags('class sessions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('class-sessions/:sessionId/whiteboard/practice')
export class PracticeBoardController {
  constructor(
    private readonly sessions: ClassSessionsService,
    @InjectModel(PracticeBoard.name) private readonly boards: Model<PracticeBoard>,
    @InjectModel(StudentEnrollmentDocument.name) private readonly enrollments: Model<StudentEnrollmentDocument>
  ) {}

  private async access(session: string, batch: string, user: AuthenticatedUser, instructor: boolean) {
    const { scope, role, status } = await this.sessions.boardScope(session, batch, user, instructor);
    if (role !== (instructor ? 'teacher' : 'student') || status !== 'live') {
      throw new ForbiddenException('Practice boards are available during the live class.');
    }
    return scope;
  }

  @Get('roster')
  @Roles('TEACHER')
  @Header('Cache-Control', 'private, no-store')
  async roster(@Param('sessionId') session: string, @Query('batchId') batch: string, @CurrentUser() user: AuthenticatedUser) {
    const scope = await this.access(session, batch, user, true);
    const [rows, enrolled] = await Promise.all([
      this.boards.find(scope, { snapshot: 0 }).lean().exec(),
      this.enrollments.find({ batchId: scope.batchId, status: 'active' }, { studentId: 1, studentName: 1 }).lean().exec()
    ]);
    const answers = new Map(rows.map(row => [row.studentId, summary(row)]));
    return enrolled.map(student => ({
      studentId: student.studentId, revision: 0, updatedAt: '', elements: 0,
      ...answers.get(student.studentId), name: student.studentName || 'Student'
    }));
  }

  @Get()
  @Roles('STUDENT', 'TEACHER')
  @Header('Cache-Control', 'private, no-store')
  async read(@Param('sessionId') session: string, @Query('batchId') batch: string,
    @Query('studentId') studentId: string | undefined, @CurrentUser() user: AuthenticatedUser): Promise<PracticeBoardState | null> {
    const scope = await this.access(session, batch, user, studentId !== undefined);
    if (studentId !== undefined && (typeof studentId !== 'string' || !studentId)) throw new BadRequestException('Choose a student.');
    const row = await this.boards.findOne({ ...scope, studentId: studentId ?? user.sub }).lean().exec();
    return row ? { ...summary(row), snapshot: row.snapshot } : null;
  }

  @Put()
  @Roles('STUDENT')
  @Header('Cache-Control', 'private, no-store')
  async save(@Param('sessionId') session: string, @Query('batchId') batch: string, @CurrentUser() user: AuthenticatedUser,
    @Body() input: { revision: number; snapshot: WhiteboardMemorySnapshot }): Promise<PracticeBoardSummary> {
    const scope = await this.access(session, batch, user, false);
    if (!Number.isSafeInteger(input?.revision) || input.revision < 0) throw new BadRequestException('Missing board revision.');
    const snapshot = this.sessions.normalizeWhiteboardSnapshot(input.snapshot);
    validatePractice(snapshot);
    // Deterministic primary key protects simultaneous first saves even when autoIndex is disabled.
    const key = JSON.stringify([scope.batchId, scope.sessionId, user.sub]);
    const conflict = new ConflictException('Another tab saved a newer answer. Reload it before editing again.');
    try {
      const row = await this.boards.findOneAndUpdate({ _id: key, revision: input.revision }, {
        $set: { ...scope, studentId: user.sub, name: user.email.split('@')[0] || 'Student',
          snapshot, elements: snapshot.pages[0]!.elements.length }, $inc: { revision: 1 }
      }, { new: true, upsert: input.revision === 0, runValidators: true }).lean().exec();
      if (!row) throw conflict;
      return summary(row);
    } catch (error) {
      if ((error as { code?: number }).code === 11000) throw conflict;
      throw error;
    }
  }
}
