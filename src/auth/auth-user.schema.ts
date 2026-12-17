import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument, Schema as MongooseSchema, Types } from "mongoose";

export type AuthUserDocument = HydratedDocument<AuthUser>;

@Schema({ collection: "auth_users", timestamps: true })
export class AuthUser {
  @Prop({ required: true, lowercase: true, trim: true, unique: true, index: true })
  email: string;

  @Prop({ required: true, trim: true, maxlength: 120 })
  name: string;

  @Prop({ required: true })
  passwordHash: string;

  @Prop({ enum: ["admin", "employee"], required: true, index: true })
  role: "admin" | "employee";

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: "Employee", unique: true, sparse: true, index: true })
  employeeId?: Types.ObjectId;

  @Prop({ default: true, index: true })
  active: boolean;
}

export const AuthUserSchema = SchemaFactory.createForClass(AuthUser);
