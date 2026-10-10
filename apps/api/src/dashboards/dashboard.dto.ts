import {
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';

const WIDGET_TYPES = [
  'KPI',
  'TABLE',
  'LINE',
  'BAR',
  'AREA',
  'PIE',
  'DONUT',
  'SCATTER',
  'HISTOGRAM',
  'HEATMAP',
];

export class CreateDashboardDto {
  @IsString()
  @Length(1, 160)
  public name!: string;

  @IsOptional()
  @IsString()
  @Length(0, 1000)
  public description?: string;
}

export class UpdateDashboardDto {
  @IsOptional()
  @IsString()
  @Length(1, 160)
  public name?: string;

  @IsOptional()
  @IsString()
  @Length(0, 1000)
  public description?: string;

  @IsOptional()
  @IsArray()
  @IsObject({ each: true })
  public filters?: Record<string, unknown>[];
}

export class CreateWidgetDto {
  @IsString()
  public datasetId!: string;

  @IsString()
  public datasetVersionId!: string;

  @IsString()
  @IsIn(WIDGET_TYPES)
  public type!: string;

  @IsString()
  @Length(1, 160)
  public title!: string;

  @IsObject()
  public configuration!: Record<string, unknown>;
}

export class UpdateWidgetDto {
  @IsOptional()
  @IsString()
  @IsIn(WIDGET_TYPES)
  public type?: string;

  @IsOptional()
  @IsString()
  @Length(1, 160)
  public title?: string;

  @IsOptional()
  @IsObject()
  public configuration?: Record<string, unknown>;

  @IsOptional() @IsInt() @Min(0) public position?: number;
  @IsOptional() @IsInt() @Min(0) @Max(11) public x?: number;
  @IsOptional() @IsInt() @Min(0) public y?: number;
  @IsOptional() @IsInt() @Min(1) @Max(12) public width?: number;
  @IsOptional() @IsInt() @Min(2) @Max(12) public height?: number;
}

export class DashboardLayoutDto {
  @IsArray()
  @IsObject({ each: true })
  public widgets!: Array<Record<string, unknown>>;
}
