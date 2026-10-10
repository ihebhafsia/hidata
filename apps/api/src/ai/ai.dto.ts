import { IsArray, IsOptional, IsString, IsUUID, Length } from 'class-validator';

export class AskAiDto {
  @IsUUID() public datasetVersionId!: string;
  @IsString() @Length(2, 4000) public question!: string;
  @IsOptional() @IsUUID() public conversationId?: string;
}

export class AddAiChartDto {
  @IsUUID() public dashboardId!: string;
}

export class RuntimeAiFiltersDto {
  @IsOptional() @IsArray() public filters?: unknown[];
}
