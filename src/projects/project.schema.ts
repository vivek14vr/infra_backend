import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

export type ProjectDocument = HydratedDocument<Project>;

@Schema({ collection: "projects", timestamps: true })
export class Project {
  @Prop({ required: true, unique: true, trim: true, index: true })
  slug: string;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, trim: true })
  location: string;

  @Prop({ required: true, trim: true })
  price: string;

  @Prop({ required: true, trim: true })
  details: string;

  @Prop({ type: [String], default: [] })
  facts: string[];

  @Prop({ required: true, trim: true })
  tag: string;

  @Prop({ required: true, trim: true })
  image: string;

  @Prop({ enum: ["draft", "published", "archived"], default: "published", index: true })
  status: "draft" | "published" | "archived";

  @Prop({ default: 0, index: true })
  order: number;
}

export const ProjectSchema = SchemaFactory.createForClass(Project);
ProjectSchema.index({ status: 1, order: 1 });
