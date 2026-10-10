import 'reflect-metadata';

import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

import { AppModule } from './app.module';
import { configureHttpApplication } from './common/http-application';
import type { ApiEnvironment } from './config/environment';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { abortOnError: true });
  const config = app.get(ConfigService<ApiEnvironment, true>);

  configureHttpApplication(app);

  const openApiConfig = new DocumentBuilder()
    .setTitle('HiData Application API')
    .setDescription('Business rules and orchestration API for HiData')
    .setVersion(config.get('API_VERSION', { infer: true }))
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, openApiConfig);
  SwaggerModule.setup('api/docs', app, document, {
    jsonDocumentUrl: 'api/openapi.json',
  });

  const host = config.get('API_HOST', { infer: true });
  const port = config.get('API_PORT', { infer: true });
  await app.listen(port, host);
  Logger.log(`HiData API listening on http://${host}:${port}/api`, 'Bootstrap');
}

void bootstrap();
