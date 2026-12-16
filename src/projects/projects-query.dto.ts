import { IsOptional, IsString, MaxLength } from "class-validator";

export class ProjectsQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  q?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  location?: string;

  @IsOptional()
  @IsString()
  limit?: string;
}
