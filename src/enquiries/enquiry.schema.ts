import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument, Schema as MongooseSchema, Types } from "mongoose";

export type EnquiryDocument = HydratedDocument<Enquiry>;

@Schema({ collection: "enquiries", timestamps: true })
export class Enquiry {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, lowercase: true, trim: true, index: true })
  email: string;

  @Prop({ required: true, trim: true })
  phone: string;

  @Prop({ trim: true })
  message?: string;

  @Prop({ trim: true })
  projectSlug?: string;

  @Prop({ required: true, trim: true, default: "website" })
  source: string;

  @Prop({ enum: ["new", "contacted", "qualified", "closed"], default: "new", index: true })
  status: "new" | "contacted" | "qualified" | "closed";

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: "Employee", default: null, index: true })
  assignedEmployeeId: Types.ObjectId | null;

  @Prop({ type: Date, default: null })
  assignedAt?: Date | null;
}

export const EnquirySchema = SchemaFactory.createForClass(Enquiry);
