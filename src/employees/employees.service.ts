import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";

import { CreateEmployeeDto } from "./create-employee.dto";
import { Employee, EmployeeDocument } from "./employee.schema";
import { UpdateEmployeeDto } from "./update-employee.dto";

type EmployeeRecord = Employee & { _id: Types.ObjectId };
type ManagerRecord = { _id: Types.ObjectId; managerId?: Types.ObjectId | null };

export type PublicEmployee = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: string;
  department: string;
  managerId: string | null;
  status: "active" | "inactive";
  children: PublicEmployee[];
};

@Injectable()
export class EmployeesService {
  constructor(@InjectModel(Employee.name) private readonly employeeModel: Model<Employee>) {}

  async findAll() {
    const employees = await this.employeeModel.find().sort({ department: 1, name: 1 }).lean<EmployeeRecord[]>();
    return { data: employees.map((employee) => this.toPublicEmployee(employee)), meta: { count: employees.length } };
  }

  async findTree() {
    const employees = await this.employeeModel.find().sort({ department: 1, name: 1 }).lean<EmployeeRecord[]>();
    const nodes = employees.map((employee) => this.toPublicEmployee(employee));
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const roots: PublicEmployee[] = [];

    for (const node of nodes) {
      const manager = node.managerId ? byId.get(node.managerId) : undefined;
      if (manager) manager.children.push(node);
      else roots.push(node);
    }

    return { data: roots, meta: { count: nodes.length } };
  }

  async create(input: CreateEmployeeDto) {
    const managerId = await this.resolveManager(input.managerId);
    const employee = await this.employeeModel.create({
      name: input.name.trim(),
      email: this.normaliseOptional(input.email)?.toLowerCase(),
      phone: this.normaliseOptional(input.phone),
      role: input.role.trim(),
      department: input.department.trim(),
      managerId,
      status: input.status ?? "active",
    });

    return { data: this.toPublicEmployee(employee), message: "Employee created." };
  }

  async update(id: string, input: UpdateEmployeeDto) {
    this.assertValidId(id);
    const existing = await this.employeeModel.findById(id).lean<EmployeeRecord>();
    if (!existing) throw new NotFoundException("Employee not found");

    const updates: Partial<Employee> = {};
    if (input.name !== undefined) updates.name = input.name.trim();
    if (input.email !== undefined) updates.email = input.email.trim().toLowerCase();
    if (input.phone !== undefined) updates.phone = this.normaliseOptional(input.phone);
    if (input.role !== undefined) updates.role = input.role.trim();
    if (input.department !== undefined) updates.department = input.department.trim();
    if (input.status !== undefined) updates.status = input.status;
    if (input.managerId !== undefined) updates.managerId = await this.resolveManager(input.managerId, id);

    const updated = await this.employeeModel.findByIdAndUpdate(id, { $set: updates }, { new: true, runValidators: true }).lean<EmployeeRecord>();
    if (!updated) throw new NotFoundException("Employee not found");

    return { data: this.toPublicEmployee(updated), message: "Employee updated." };
  }

  async remove(id: string) {
    this.assertValidId(id);
    const employeeId = new Types.ObjectId(id);
    const employee = await this.employeeModel.findById(employeeId).select("_id").lean<EmployeeRecord>();
    if (!employee) throw new NotFoundException("Employee not found");

    const directReport = await this.employeeModel.exists({ managerId: employeeId });
    if (directReport) {
      throw new ConflictException("Reassign this employee's direct reports before deleting them.");
    }

    await this.employeeModel.deleteOne({ _id: employeeId });
    return { id, message: "Employee deleted." };
  }

  private async resolveManager(managerId?: string | null, employeeId?: string): Promise<Types.ObjectId | null> {
    if (!managerId) return null;
    this.assertValidId(managerId);

    const managerObjectId = new Types.ObjectId(managerId);
    if (employeeId && managerObjectId.toString() === employeeId) {
      throw new BadRequestException("An employee cannot report to themselves.");
    }

    let cursorId: Types.ObjectId | null = managerObjectId;
    const visited = new Set<string>();

    while (cursorId) {
      const cursorKey = cursorId.toString();
      if (employeeId && cursorKey === employeeId) {
        throw new BadRequestException("This manager assignment would create a reporting cycle.");
      }
      if (visited.has(cursorKey)) {
        throw new BadRequestException("The existing reporting tree contains a cycle.");
      }
      visited.add(cursorKey);

      const manager: ManagerRecord | null = await this.employeeModel.findById(cursorId).select("_id managerId").lean<ManagerRecord>();
      if (!manager) throw new NotFoundException("Manager not found");
      cursorId = manager.managerId ?? null;
    }

    return managerObjectId;
  }

  private toPublicEmployee(employee: EmployeeRecord | EmployeeDocument): PublicEmployee {
    const record = "toObject" in employee ? employee.toObject() : employee;
    return {
      id: record._id.toString(),
      name: record.name,
      email: record.email ?? null,
      phone: record.phone ?? null,
      role: record.role,
      department: record.department,
      managerId: record.managerId?.toString() ?? null,
      status: record.status,
      children: [],
    };
  }

  private normaliseOptional(value?: string): string | undefined {
    const normalised = value?.trim();
    return normalised || undefined;
  }

  private assertValidId(id: string): void {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException("Invalid employee id.");
  }
}
