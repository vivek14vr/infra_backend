import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";

import { Enquiry, EnquirySchema } from "./enquiry.schema";
import { EnquiriesController } from "./enquiries.controller";
import { EnquiriesService } from "./enquiries.service";

@Module({
  imports: [MongooseModule.forFeature([{ name: Enquiry.name, schema: EnquirySchema }])],
  controllers: [EnquiriesController],
  providers: [EnquiriesService],
})
export class EnquiriesModule {}
