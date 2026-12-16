import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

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
}

export const EnquirySchema = SchemaFactory.createForClass(Enquiry);
