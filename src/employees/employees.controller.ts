import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from "@nestjs/common";

import { AccessTokenGuard } from "../auth/access-token.guard";
import { Roles } from "../auth/auth.decorators";
import { RolesGuard } from "../auth/roles.guard";
import { CreateEmployeeDto } from "./create-employee.dto";
import { EmployeesService } from "./employees.service";
import { UpdateEmployeeDto } from "./update-employee.dto";

@Controller("employees")
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles("admin")
export class EmployeesController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Get("tree")
  findTree() {
    return this.employeesService.findTree();
  }

  @Get()
  findAll() {
    return this.employeesService.findAll();
  }

  @Post()
  create(@Body() input: CreateEmployeeDto) {
    return this.employeesService.create(input);
  }

  @Patch(":id")
  update(@Param("id") id: string, @Body() input: UpdateEmployeeDto) {
    return this.employeesService.update(id, input);
  }

  @Delete(":id")
  remove(@Param("id") id: string) {
    return this.employeesService.remove(id);
  }
}
