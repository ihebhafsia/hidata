import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsObject,
  IsOptional,
  IsNumber,
  IsString,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class UploadDatasetDto {
  @IsOptional()
  @IsString()
  @Length(1, 160)
  @Matches(/\S/, { message: 'name must contain a visible character' })
  public name?: string;
}

export class CleaningPlanDto {
  @IsString()
  public sourceVersionId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsObject({ each: true })
  public operations!: Record<string, unknown>[];
}

export class BranchVersionDto {
  @IsString()
  public sourceVersionId!: string;
}

export class VisualQueryDto {
  @IsString()
  public datasetVersionId!: string;

  @IsObject()
  public visual!: Record<string, unknown>;
}

export class SqlQueryDto {
  @IsString()
  public datasetVersionId!: string;

  @IsString()
  @Length(1, 20000)
  public sql!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  public rowLimit?: number;
}

export class StatisticsDto {
  @IsString()
  public datasetVersionId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsString({ each: true })
  public columns!: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsNumber({}, { each: true })
  @Min(0, { each: true })
  @Max(100, { each: true })
  public percentiles?: number[];

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  public histogramBins?: number;
}

export class GenerateInsightsDto {
  @IsString()
  public datasetVersionId!: string;
}
