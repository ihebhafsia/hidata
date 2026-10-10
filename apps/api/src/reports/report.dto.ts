import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
} from 'class-validator';

export class CreateReportDto {
  @IsUUID() public datasetId!: string;
  @IsUUID() public datasetVersionId!: string;
  @IsString() @Length(2, 200) public title!: string;
  @IsOptional() @IsString() @Length(0, 2000) public context?: string;
  @IsArray() @ArrayMinSize(1) @IsIn(['PDF', 'CSV', 'XLSX'], { each: true }) public formats!: Array<
    'PDF' | 'CSV' | 'XLSX'
  >;
  @IsOptional() @IsBoolean() public includeAiExplanations?: boolean;
}
