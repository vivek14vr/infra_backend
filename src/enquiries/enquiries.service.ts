import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";

import { CreateEnquiryDto } from "./create-enquiry.dto";
import { Enquiry } from "./enquiry.schema";

@Injectable()
export class EnquiriesService {
  constructor(@InjectModel(Enquiry.name) private readonly enquiryModel: Model<Enquiry>) {}

  async create(input: CreateEnquiryDto) {
    const enquiry = await this.enquiryModel.create({
      ...input,
      email: input.email.trim().toLowerCase(),
      source: input.source?.trim() || "website",
    });

    return {
      id: enquiry._id.toString(),
      message: "Thanks — your enquiry has been received.",
    };
  }
}
