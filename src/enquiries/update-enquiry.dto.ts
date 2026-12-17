import { IsIn, IsMongoId, IsOptional } from "class-validator";

export class UpdateEnquiryDto {
  @IsOptional()
  @IsMongoId()
  assignedEmployeeId?: string | null;

  @IsOptional()
  @IsIn(["new", "contacted", "qualified", "closed"])
  status?: "new" | "contacted" | "qualified" | "closed";
}
