import { IsEmail, IsIn, IsMongoId, IsOptional, IsString, MaxLength, MinLength } from "class-validator";

export class UpdateEnquiryDto {
  @IsOptional()
  @IsMongoId()
  assignedEmployeeId?: string | null;

  @IsOptional()
  @IsIn(["new", "contacted", "qualified", "closed"])
  status?: "new" | "contacted" | "qualified" | "closed";

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  email?: string;

  @IsOptional()
  @IsString()
  @MinLength(7)
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(600)
  message?: string;
}
