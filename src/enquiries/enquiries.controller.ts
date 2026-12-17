import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";

import { AccessTokenGuard } from "../auth/access-token.guard";
import { AuthenticatedRequest } from "../auth/auth.types";
import { Roles } from "../auth/auth.decorators";
import { RolesGuard } from "../auth/roles.guard";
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
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles("admin", "employee")
  findAll(@Req() request: AuthenticatedRequest, @Query("status") status?: string, @Query("assignedEmployeeId") assignedEmployeeId?: string, @Query("q") query?: string) {
    return this.enquiriesService.findAll({ status, assignedEmployeeId, query }, request.user);
  }

  @Patch(":id")
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles("admin", "employee")
  update(@Param("id") id: string, @Body() input: UpdateEnquiryDto, @Req() request: AuthenticatedRequest) {
    return this.enquiriesService.update(id, input, request.user);
  }
}
