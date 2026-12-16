import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";

import { AdminApiKeyGuard } from "../common/guards/admin-api-key.guard";
import { CreateEnquiryDto } from "./create-enquiry.dto";
import { EnquiriesService } from "./enquiries.service";
import { UpdateEnquiryDto } from "./update-enquiry.dto";

@Controller("enquiries")
export class EnquiriesController {
  constructor(private readonly enquiriesService: EnquiriesService) {}

  @Post()
  create(@Body() input: CreateEnquiryDto) {
    return this.enquiriesService.create(input);
  }

  @Get()
  @UseGuards(AdminApiKeyGuard)
  findAll(@Query("status") status?: string, @Query("assignedEmployeeId") assignedEmployeeId?: string, @Query("q") query?: string) {
    return this.enquiriesService.findAll({ status, assignedEmployeeId, query });
  }

  @Patch(":id")
  @UseGuards(AdminApiKeyGuard)
  update(@Param("id") id: string, @Body() input: UpdateEnquiryDto) {
    return this.enquiriesService.update(id, input);
  }
}
