import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { FilterQuery, Model, Types } from "mongoose";

import { Employee } from "../employees/employee.schema";
import { AuthenticatedUser } from "../auth/auth.types";
import { CreateEnquiryDto } from "./create-enquiry.dto";
import { Enquiry, EnquiryDocument } from "./enquiry.schema";
import { UpdateEnquiryDto } from "./update-enquiry.dto";

type EnquiryRecord = Enquiry & { _id: Types.ObjectId; createdAt?: Date; updatedAt?: Date };
type AssignedEmployeeRecord = { _id: Types.ObjectId; name: string; role: string; department: string; status: "active" | "inactive" };
type LeadRecord = Omit<EnquiryRecord, "assignedEmployeeId"> & { assignedEmployeeId: Types.ObjectId | AssignedEmployeeRecord | null };
type EnquiryStatus = "new" | "contacted" | "qualified" | "closed";

export type LeadFilters = {
  status?: string;
  assignedEmployeeId?: string;
  query?: string;
};

@Injectable()
export class EnquiriesService {
  constructor(
    @InjectModel(Enquiry.name) private readonly enquiryModel: Model<Enquiry>,
    @InjectModel(Employee.name) private readonly employeeModel: Model<Employee>,
  ) {}

  async create(input: CreateEnquiryDto) {
    const enquiry = await this.enquiryModel.create({
      ...input,
      email: input.email.trim().toLowerCase(),
      source: input.source?.trim() || "website",
      status: "new",
      assignedEmployeeId: null,
      assignedAt: null,
    });

    return {
      id: enquiry._id.toString(),
      message: "Thanks — your enquiry has been received.",
    };
  }

  async findAll(filters: LeadFilters = {}, user: AuthenticatedUser) {
    const query: FilterQuery<Enquiry> = {};
    if (user.role === "employee") {
      if (!user.employeeId) throw new ForbiddenException("Your account is not linked to an employee record.");
      query.assignedEmployeeId = new Types.ObjectId(user.employeeId);
    }
    if (filters.status && ["new", "contacted", "qualified", "closed"].includes(filters.status)) {
      query.status = filters.status as EnquiryStatus;
    }
    if (user.role === "admin" && filters.assignedEmployeeId === "unassigned") query.assignedEmployeeId = null;
    else if (user.role === "admin" && filters.assignedEmployeeId) {
      this.assertValidId(filters.assignedEmployeeId, "employee");
      query.assignedEmployeeId = new Types.ObjectId(filters.assignedEmployeeId);
    }
    if (filters.query?.trim()) {
      const expression = { $regex: this.escapeRegex(filters.query.trim()), $options: "i" };
      query.$or = [{ name: expression }, { email: expression }, { phone: expression }, { message: expression }];
    }

    const [leads, total] = await Promise.all([
      this.enquiryModel.find(query).sort({ createdAt: -1 }).populate("assignedEmployeeId", "name role department status").lean<LeadRecord[]>(),
      this.enquiryModel.countDocuments(query),
    ]);

    return { data: leads.map((lead) => this.toPublicLead(lead)), meta: { count: leads.length, total } };
  }

  async update(id: string, input: UpdateEnquiryDto, user: AuthenticatedUser) {
    this.assertValidId(id, "lead");
    const existing = await this.enquiryModel.findById(id).lean<EnquiryRecord>();
    if (!existing) throw new NotFoundException("Lead not found");

    if (user.role === "employee") {
      if (!user.employeeId || existing.assignedEmployeeId?.toString() !== user.employeeId) {
        throw new ForbiddenException("You can only update leads assigned to you.");
      }
      if (input.assignedEmployeeId !== undefined) {
        throw new ForbiddenException("Only an admin can assign lead ownership.");
      }
    }

    const updates: Record<string, unknown> = {};
    if (input.status !== undefined) updates.status = input.status;
    if (user.role === "admin" && input.assignedEmployeeId !== undefined) {
      const employeeId = await this.resolveAssignee(input.assignedEmployeeId);
      updates.assignedEmployeeId = employeeId;
      updates.assignedAt = employeeId ? new Date() : null;
    }

    const updated = await this.enquiryModel.findByIdAndUpdate(id, { $set: updates }, { new: true, runValidators: true }).populate("assignedEmployeeId", "name role department status").lean<LeadRecord>();
    if (!updated) throw new NotFoundException("Lead not found");

    return { data: this.toPublicLead(updated), message: "Lead updated." };
  }

  private async resolveAssignee(employeeId?: string | null): Promise<Types.ObjectId | null> {
    if (!employeeId) return null;
    this.assertValidId(employeeId, "employee");
    const employee = await this.employeeModel.findById(employeeId).select("_id status").lean<Employee & { _id: Types.ObjectId }>();
    if (!employee) throw new NotFoundException("Employee not found");
    if (employee.status !== "active") throw new BadRequestException("Leads can only be assigned to active employees.");
    return new Types.ObjectId(employeeId);
  }

  private toPublicLead(lead: LeadRecord | EnquiryDocument): Record<string, unknown> {
    const record = "toObject" in lead ? lead.toObject() as LeadRecord : lead;
    const assignedEmployee = record.assignedEmployeeId && typeof record.assignedEmployeeId === "object" && "name" in record.assignedEmployeeId
      ? record.assignedEmployeeId as AssignedEmployeeRecord
      : null;

    return {
      id: record._id.toString(),
      name: record.name,
      email: record.email,
      phone: record.phone,
      message: record.message ?? null,
      projectSlug: record.projectSlug ?? null,
      source: record.source,
      status: record.status,
      assignedEmployeeId: assignedEmployee?._id.toString() ?? (record.assignedEmployeeId && !("name" in record.assignedEmployeeId) ? record.assignedEmployeeId.toString() : null),
      assignedEmployee: assignedEmployee ? { id: assignedEmployee._id.toString(), name: assignedEmployee.name, role: assignedEmployee.role, department: assignedEmployee.department, status: assignedEmployee.status } : null,
      assignedAt: record.assignedAt ?? null,
      createdAt: record.createdAt ?? null,
      updatedAt: record.updatedAt ?? null,
    };
  }

  private assertValidId(id: string, label: string): void {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException(`Invalid ${label} id.`);
  }

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
}
