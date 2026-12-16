import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";

import { Enquiry, EnquirySchema } from "./enquiry.schema";
import { EnquiriesController } from "./enquiries.controller";
import { EnquiriesService } from "./enquiries.service";
import { Employee, EmployeeSchema } from "../employees/employee.schema";

@Module({
  imports: [MongooseModule.forFeature([{ name: Enquiry.name, schema: EnquirySchema }, { name: Employee.name, schema: EmployeeSchema }])],
  controllers: [EnquiriesController],
  providers: [EnquiriesService],
})
export class EnquiriesModule {}
