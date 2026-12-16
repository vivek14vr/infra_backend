import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from "class-validator";

export class CreateEnquiryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  @IsEmail()
  @MaxLength(160)
  email: string;

  @IsString()
  @MinLength(7)
  @MaxLength(30)
  phone: string;

  @IsOptional()
  @IsString()
  @MaxLength(600)
  message?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  projectSlug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  source?: string;
}
