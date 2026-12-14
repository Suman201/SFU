import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/** Deterministic account/event key uses MongoDB's existing unique _id index. */
@Schema({ collection: 'notification_inbox_reads' })
export class InboxReadDocument {
  @Prop({ type: String }) _id!: string;
  @Prop({ type: Date, required: true }) readAt!: Date;
}
export const InboxReadSchema = SchemaFactory.createForClass(InboxReadDocument);
