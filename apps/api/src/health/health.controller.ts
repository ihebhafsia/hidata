import { Controller, Get, HttpCode, Inject, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { HealthResponse, ReadinessResponse } from '@hidata/types';

import type { ApiEnvironment } from '../config/environment';
import { HealthService } from './health.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  public constructor(
    @Inject(HealthService) private readonly healthService: HealthService,
    @Inject(ConfigService) private readonly config: ConfigService<ApiEnvironment, true>,
  ) {}

  @Get()
  @HttpCode(200)
  @ApiOperation({ summary: 'Process liveness' })
  @ApiResponse({ status: 200, description: 'The API process can respond.' })
  public liveness(): HealthResponse {
    return {
      status: 'healthy',
      service: 'hidata-api',
      version: this.config.get('API_VERSION', { infer: true }),
    };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Dependency readiness' })
  @ApiResponse({ status: 200, description: 'All required dependencies are available.' })
  @ApiResponse({ status: 503, description: 'At least one required dependency is unavailable.' })
  public async readiness(
    @Res({ passthrough: true }) response: Response,
  ): Promise<ReadinessResponse> {
    const result = await this.healthService.readiness();
    if (result.status === 'not_ready') {
      response.status(503);
    }
    return result;
  }
}
