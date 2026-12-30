import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class GenerateDescriptionDto {
  @IsOptional()
  @IsString()
  @MaxLength(30)
  tone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  language?: string;
}

export class SuggestCategoryDto {
  @IsString()
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;
}
