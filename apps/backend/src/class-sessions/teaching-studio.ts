import { RequireRelease } from '../release-controls/release-required';
import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, Header,
  NotFoundException, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { ClassQuiz, LessonQuestion, LessonResource, WhiteboardMemorySnapshot } from '@native-sfu/contracts';
import { randomUUID } from 'node:crypto';
import type { Model } from 'mongoose';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthenticatedUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { StudentEnrollmentDocument, TeachingResourceDocument as TeachingResource, BoardQuizDocument as BoardQuiz } from '../database/schemas';
import { ClassSessionsService } from './class-sessions.service';
import { lessonDraft } from './lesson-assistant';

function summary(item: TeachingResource): LessonResource {
  return { id: item._id, title: item.title, pages: item.pages, updatedAt: item.updatedAt.toISOString() };
}

function field(value: unknown, size: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > size) throw new BadRequestException('Check the text and its length.');
  return value.trim();
}

export function quizView(row: BoardQuiz, teacher: boolean, user: string): ClassQuiz {
  return { id: row._id, open: row.open, questions: row.items.map(q => q.question),
    ...(teacher || !row.open ? { key: row.items.map(q => q.answer) } : {}),
    ...(teacher ? { responses: row.responses.map(({ name, answers }) => ({ name, answers })) } :
      { submitted: row.responses.find(item => item.user === user)?.answers }) };
}

@ApiTags('class sessions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('class-sessions/:sessionId/whiteboard/studio')
export class StudioController {
  constructor(
    private readonly sessions: ClassSessionsService,
    @InjectModel(TeachingResource.name) private readonly resources: Model<TeachingResource>,
    @InjectModel(BoardQuiz.name) private readonly quizzes: Model<BoardQuiz>,
    @InjectModel(StudentEnrollmentDocument.name) private readonly enrolled: Model<StudentEnrollmentDocument>
  ) {}

  private async access(id: string, batch: string, user: AuthenticatedUser, manage = true, live = false) {
    const { scope, role, status } = await this.sessions.boardScope(id, batch, user, manage);
    if ((manage && role !== 'teacher') || (live && status !== 'live') || role === 'admin') {
      throw new ForbiddenException('This tool is unavailable for this class.');
    }
    return { session: JSON.stringify([scope.batchId, scope.sessionId]), teacher: role === 'teacher', batchId: scope.batchId };
  }

  @RequireRelease('whiteboard', 'whiteboardAI')
  @Post('draft')
  @Roles('TEACHER')
  @Header('Cache-Control', 'private, no-store')
  async draft(@Param('sessionId') id: string, @Query('batchId') batch: string, @CurrentUser() user: AuthenticatedUser,
    @Body() input: Parameters<typeof lessonDraft>[1]) {
    await this.access(id,batch,user);
    return lessonDraft(user.sub,input);
  }

  @Get('library')
  @Roles('TEACHER')
  @Header('Cache-Control', 'private, no-store')
  async list(@Param('sessionId') id: string, @Query('batchId') batch: string, @CurrentUser() user: AuthenticatedUser) {
    await this.access(id,batch,user);
    return (await this.resources.find({ owner: user.sub }, { snapshot: 0 }).sort({ updatedAt: -1 }).lean().exec()).map(summary);
  }

  @RequireRelease('whiteboard')
  @Post('library')
  @Roles('TEACHER')
  async create(@Param('sessionId') id: string, @Query('batchId') batch: string, @CurrentUser() user: AuthenticatedUser,
    @Body() input: { title: string; snapshot: WhiteboardMemorySnapshot }) {
    await this.access(id,batch,user);
    const title = field(input?.title,100);
    const snapshot = this.sessions.normalizeWhiteboardSnapshot(input.snapshot);
    if (!snapshot.pages.some(page => page.elements.length || page.background || (page.template && page.template !== 'blank'))) {
      throw new BadRequestException('Add content before saving a lesson.');
    }
    return summary(await this.resources.create({ _id: randomUUID(), owner: user.sub, title, pages: snapshot.pages.length, snapshot }));
  }

  @Get('library/:key')
  @Roles('TEACHER')
  @Header('Cache-Control', 'private, no-store')
  async read(@Param('sessionId') id: string, @Query('batchId') batch: string, @CurrentUser() user: AuthenticatedUser, @Param('key') key: string) {
    await this.access(id,batch,user);
    const item = await this.resources.findOne({ _id: key, owner: user.sub }).lean().exec();
    if (!item) throw new NotFoundException('This lesson is unavailable.');
    return item.snapshot;
  }

  @RequireRelease('whiteboard')
  @Patch('library/:key')
  @Roles('TEACHER')
  async rename(@Param('sessionId') id: string, @Query('batchId') batch: string, @CurrentUser() user: AuthenticatedUser,
    @Param('key') key: string, @Body() input: { title: string }) {
    await this.access(id,batch,user);
    const item = await this.resources.findOneAndUpdate({ _id: key, owner: user.sub }, { $set: { title: field(input?.title,100) } },
      { new: true }).lean().exec();
    if (!item) throw new NotFoundException('This lesson is unavailable.');
    return summary(item);
  }

  @Delete('library/:key')
  @Roles('TEACHER')
  async remove(@Param('sessionId') id: string, @Query('batchId') batch: string, @CurrentUser() user: AuthenticatedUser, @Param('key') key: string) {
    await this.access(id,batch,user);
    const result = await this.resources.deleteOne({ _id: key, owner: user.sub });
    if (!result.deletedCount) throw new NotFoundException('This lesson is unavailable.');
    return { removed: true };
  }

  @Get('quiz')
  @Roles('TEACHER', 'STUDENT')
  @Header('Cache-Control', 'private, no-store')
  async quiz(@Param('sessionId') id: string, @Query('batchId') batch: string, @CurrentUser() user: AuthenticatedUser) {
    const { session, teacher } = await this.access(id,batch,user,false,true);
    const row = await this.quizzes.findOne({ session }).sort({ createdAt: -1 }).lean().exec();
    return row ? quizView(row,teacher,user.sub) : null;
  }

  @RequireRelease('whiteboard')
  @Post('quiz')
  @Roles('TEACHER')
  async publish(@Param('sessionId') id: string, @Query('batchId') batch: string, @CurrentUser() user: AuthenticatedUser,
    @Body() input: { questions: LessonQuestion[] }) {
    const { session } = await this.access(id,batch,user,true,true);
    if (!Array.isArray(input?.questions) || !input.questions.length || input.questions.length > 5) throw new BadRequestException('Use 1 to 5 questions.');
    const items = input.questions.map(q => ({ question: field(q?.question,400), answer: field(q?.answer,500) }));
    if (await this.quizzes.exists({ session, open: true })) throw new ConflictException('Close the current quiz first.');
    try {
      const row = await this.quizzes.create({ _id: randomUUID(), session, open: true, items });
      return quizView(row,true,user.sub);
    } catch (error) {
      if ((error as { code?: number }).code === 11000) throw new ConflictException('Close the current quiz first.');
      throw error;
    }
  }

  @RequireRelease('whiteboard')
  @Put('quiz/:key')
  @Roles('STUDENT')
  async answer(@Param('sessionId') id: string, @Query('batchId') batch: string, @CurrentUser() user: AuthenticatedUser,
    @Param('key') key: string, @Body() input: { answers: string[] }) {
    const { session, batchId } = await this.access(id,batch,user,false,true);
    const member = await this.enrolled.findOne({ batchId, studentId: user.sub, status: 'active' }).lean().exec();
    if (!member) throw new ForbiddenException('Join this class first.');
    if (!Array.isArray(input?.answers) || !input.answers.length || input.answers.length > 5) throw new BadRequestException('Check your answers.');
    const answers = input.answers.map(value => field(value,500));
    const row = await this.quizzes.findOneAndUpdate({ _id: key, session, open: true, items: { $size: answers.length },
      'responses.user': { $ne: user.sub } }, { $push: { responses: { user: user.sub, name: member.studentName || 'Student', answers } } },
      { new: true }).lean().exec();
    if (!row) throw new ConflictException('This quiz has closed or you have already submitted.');
    return quizView(row,false,user.sub);
  }

  @Post('quiz/:key/close')
  @Roles('TEACHER')
  async close(@Param('sessionId') id: string, @Query('batchId') batch: string, @CurrentUser() user: AuthenticatedUser, @Param('key') key: string) {
    const { session } = await this.access(id,batch,user,true,true);
    const row = await this.quizzes.findOneAndUpdate({ _id: key, session, open: true }, { $set: { open: false } }, { new: true }).lean().exec();
    if (!row) throw new ConflictException('This quiz has closed.');
    return quizView(row,true,user.sub);
  }
}
