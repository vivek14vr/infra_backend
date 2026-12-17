import { IsEmail, IsIn, IsMongoId, IsOptional, IsString, MaxLength, MinLength } from "class-validator";

export class UpdateEmployeeDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  role?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  department?: string;

  @IsOptional()
  @IsMongoId()
  managerId?: string | null;

  @IsOptional()
  @IsIn(["active", "inactive"])
  status?: "active" | "inactive";

  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  loginPassword?: string;
}
