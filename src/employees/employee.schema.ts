import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument, Schema as MongooseSchema, Types } from "mongoose";

export type EmployeeDocument = HydratedDocument<Employee>;

@Schema({ collection: "employees", timestamps: true })
export class Employee {
  @Prop({ required: true, trim: true, maxlength: 120 })
  name: string;

  @Prop({ trim: true, lowercase: true, sparse: true, unique: true, index: true })
  email?: string;

  @Prop({ trim: true })
  phone?: string;

  @Prop({ required: true, trim: true, maxlength: 120 })
  role: string;

  @Prop({ required: true, trim: true, maxlength: 120, index: true })
  department: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: Employee.name, default: null, index: true })
  managerId: Types.ObjectId | null;

  @Prop({ enum: ["active", "inactive"], default: "active", index: true })
  status: "active" | "inactive";
}

export const EmployeeSchema = SchemaFactory.createForClass(Employee);
EmployeeSchema.index({ department: 1, managerId: 1 });
