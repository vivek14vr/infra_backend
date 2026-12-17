import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { FilterQuery, Model, Types } from "mongoose";

import { AuthService } from "../auth/auth.service";
import { Enquiry } from "../enquiries/enquiry.schema";
import { CreateEmployeeDto } from "./create-employee.dto";
import { Employee, EmployeeDocument } from "./employee.schema";
import { UpdateEmployeeDto } from "./update-employee.dto";

type EmployeeRecord = Employee & { _id: Types.ObjectId };
type ManagerRecord = { _id: Types.ObjectId; managerId?: Types.ObjectId | null; status: "active" | "inactive" };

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
  constructor(
    @InjectModel(Employee.name) private readonly employeeModel: Model<Employee>,
    @InjectModel(Enquiry.name) private readonly enquiryModel: Model<Enquiry>,
    private readonly authService: AuthService,
  ) {}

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
    if (input.loginPassword && !input.email) {
      throw new BadRequestException("An email is required before enabling employee login.");
    }
    const managerId = await this.resolveManager(input.managerId);
    const employeeId = new Types.ObjectId();
    const employeeData = {
      _id: employeeId,
      name: input.name.trim(),
      email: this.normaliseOptional(input.email)?.toLowerCase(),
      phone: this.normaliseOptional(input.phone),
      role: input.role.trim(),
      department: input.department.trim(),
      managerId,
      status: input.status ?? "active",
    } as EmployeeRecord;

    await this.assertEmailAvailable(employeeData.email);
    await this.authService.assertEmployeeAccountAvailable(employeeData, input.loginPassword);

    let employee: EmployeeDocument;
    try {
      employee = await this.employeeModel.create(employeeData);
    } catch (error) {
      if (this.isDuplicateKey(error)) throw new ConflictException("An employee with this email already exists.");
      throw error;
    }

    try {
      await this.authService.syncEmployeeAccount(employee.toObject() as EmployeeRecord, input.loginPassword);
    } catch (error) {
      await this.employeeModel.deleteOne({ _id: employee._id });
      throw error;
    }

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

    const candidate = { ...existing, ...updates, _id: existing._id } as EmployeeRecord;
    await this.assertEmailAvailable(candidate.email, id);
    const authChanged = input.loginPassword !== undefined || input.email !== undefined || input.name !== undefined || input.status !== undefined;
    if (authChanged) await this.authService.assertEmployeeAccountAvailable(candidate, input.loginPassword);

    let updated: EmployeeRecord | null;
    try {
      updated = await this.employeeModel.findByIdAndUpdate(id, { $set: updates }, { new: true, runValidators: true }).lean<EmployeeRecord>();
    } catch (error) {
      if (this.isDuplicateKey(error)) throw new ConflictException("An employee with this email already exists.");
      throw error;
    }
    if (!updated) throw new NotFoundException("Employee not found");

    if (authChanged) {
      try {
        await this.authService.syncEmployeeAccount(updated, input.loginPassword);
      } catch (error) {
        await this.restoreEmployee(existing).catch(() => undefined);
        await this.authService.syncEmployeeAccount(existing, undefined).catch(() => undefined);
        throw error;
      }
    }

    return { data: this.toPublicEmployee(updated), message: "Employee updated." };
  }

  async remove(id: string) {
    this.assertValidId(id);
    const employeeId = new Types.ObjectId(id);
    const employee = await this.employeeModel.findById(employeeId).lean<EmployeeRecord>();
    if (!employee) throw new NotFoundException("Employee not found");

    const directReport = await this.employeeModel.exists({ managerId: employeeId });
    if (directReport) {
      throw new ConflictException("Reassign this employee's direct reports before deleting them.");
    }
    const assignedLead = await this.enquiryModel.exists({ assignedEmployeeId: employeeId });
    if (assignedLead) {
      throw new ConflictException("Reassign this employee's leads before deleting them.");
    }

    await this.authService.disableEmployeeAccount(id);
    try {
      const deleted = await this.employeeModel.deleteOne({ _id: employeeId });
      if (deleted.deletedCount !== 1) throw new NotFoundException("Employee not found");
    } catch (error) {
      await this.authService.syncEmployeeAccount(employee, undefined).catch(() => undefined);
      throw error;
    }
    return { id, message: "Employee deleted." };
  }

  private async assertEmailAvailable(email?: string, employeeId?: string): Promise<void> {
    if (!email) return;
    const query: FilterQuery<Employee> = { email };
    if (employeeId) query._id = { $ne: new Types.ObjectId(employeeId) };
    const existing = await this.employeeModel.findOne(query).select("_id").lean();
    if (existing) throw new ConflictException("An employee with this email already exists.");
  }

  private async restoreEmployee(employee: EmployeeRecord): Promise<void> {
    const set: Record<string, unknown> = {
      name: employee.name,
      role: employee.role,
      department: employee.department,
      managerId: employee.managerId ?? null,
      status: employee.status,
    };
    const unset: Record<string, 1> = {};
    if (employee.email) set.email = employee.email;
    else unset.email = 1;
    if (employee.phone) set.phone = employee.phone;
    else unset.phone = 1;

    const update: Record<string, unknown> = { $set: set };
    if (Object.keys(unset).length) update.$unset = unset;
    await this.employeeModel.updateOne({ _id: employee._id }, update);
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

      const manager: ManagerRecord | null = await this.employeeModel.findById(cursorId).select("_id managerId status").lean<ManagerRecord>();
      if (!manager) throw new NotFoundException("Manager not found");
      if (manager.status !== "active") throw new BadRequestException("An employee can only report to an active manager.");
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

  private isDuplicateKey(error: unknown): boolean {
    return Boolean(error && typeof error === "object" && "code" in error && (error as { code?: number }).code === 11000);
  }
}
