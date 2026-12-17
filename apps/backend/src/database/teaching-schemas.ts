import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { LessonQuestion, WhiteboardMemorySnapshot } from '@native-sfu/contracts';

@Schema({ collection: 'class_session_practice_boards', timestamps: true })
export class PracticeBoardDocument {
  @Prop({ type: String }) _id!: string;
  @Prop({ required: true }) sessionId!: string;
  @Prop({ required: true }) batchId!: string;
  @Prop({ required: true }) studentId!: string;
  @Prop({ required: true }) name!: string;
  @Prop({ required: true }) revision!: number;
  @Prop({ required: true }) elements!: number;
  @Prop({ type: Object, required: true }) snapshot!: WhiteboardMemorySnapshot;
  updatedAt!: Date;
}

export const PracticeBoardSchema = SchemaFactory.createForClass(PracticeBoardDocument);
PracticeBoardSchema.index({ sessionId: 1, batchId: 1 });

@Schema({ collection: 'teacher_board_resources', timestamps: true })
export class TeachingResourceDocument {
  @Prop({ type: String }) _id!: string;
  @Prop({ required: true }) owner!: string;
  @Prop({ required: true }) title!: string;
  @Prop({ required: true }) pages!: number;
  @Prop({ type: Object, required: true }) snapshot!: WhiteboardMemorySnapshot;
  updatedAt!: Date;
}
export const TeachingResourceSchema = SchemaFactory.createForClass(TeachingResourceDocument);
TeachingResourceSchema.index({ owner: 1, updatedAt: -1 });

type Response = { user: string; name: string; answers: string[] };

@Schema({ collection: 'class_session_board_quizzes', timestamps: true })
export class BoardQuizDocument {
  @Prop({ type: String }) _id!: string;
  @Prop({ required: true }) session!: string;
  @Prop({ required: true }) open!: boolean;
  @Prop({ type: [Object], required: true }) items!: LessonQuestion[];
  @Prop({ type: [Object], default: [] }) responses!: Response[];
}
export const BoardQuizSchema = SchemaFactory.createForClass(BoardQuizDocument);
BoardQuizSchema.index({ session: 1, createdAt: -1 });
BoardQuizSchema.index({ session: 1 }, { unique: true, partialFilterExpression: { open: true } });

interface Group {
  id: string;
  name: string;
  members: string[];
  revision: number;
  snapshot: WhiteboardMemorySnapshot;
  writes: string[];
}

@Schema({ collection: 'class_session_board_groups', timestamps: true })
export class GroupRoundDocument {
  @Prop({ type: String }) _id!: string;
  @Prop({ required: true }) session!: string;
  @Prop({ required: true }) active!: boolean;
  @Prop({ type: [Object], required: true }) groups!: Group[];
}
export const GroupRoundSchema = SchemaFactory.createForClass(GroupRoundDocument);
GroupRoundSchema.index({ session: 1 }, { unique: true, partialFilterExpression: { active: true } });
