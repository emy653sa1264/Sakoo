import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';

export type FileKind = 'photo' | 'document' | 'video';

@Schema({ timestamps: true })
export class StoredFile {
  @Prop({ type: Types.ObjectId, required: true, index: true }) ownerId: Types.ObjectId;
  @Prop({ required: true, type: String }) kind: FileKind;
  @Prop({ required: true }) mime: string;
  @Prop({ required: true }) size: number;
  @Prop({ required: true }) originalName: string;
  @Prop({ required: true }) key: string;
  /** Viewable by any signed-in user (e.g. an approved coach's profile photo shown in coach search). */
  @Prop({ default: false }) public: boolean;
  createdAt: Date;
}
export type StoredFileDocument = HydratedDocument<StoredFile>;
export const StoredFileSchema = SchemaFactory.createForClass(StoredFile);

export interface FileDto {
  id: string;
  kind: FileKind;
  mime: string;
  size: number;
  originalName: string;
}
export const toFileDto = (f: StoredFileDocument): FileDto => ({
  id: f.id,
  kind: f.kind,
  mime: f.mime,
  size: f.size,
  originalName: f.originalName,
});
