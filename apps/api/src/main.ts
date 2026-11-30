import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { json, urlencoded } from 'express';
import { AppModule } from './app.module';

async function bootstrap() {
  // Disable Nest's default bodyParser so our custom 50MB json() middleware runs first
  // and reliably populates req.rawBody for HMAC-SHA256 webhook signature verification.
  const app = await NestFactory.create(AppModule, { bodyParser: false });

  // Increase payload limit to 50MB and capture rawBody for HMAC webhook signature verification
  app.use(
    json({
      limit: '50mb',
      verify: (req: any, _res, buf) => {
        req.rawBody = buf;
      },
    }),
  );
  app.use(urlencoded({ extended: true, limit: '50mb' }));

  app.setGlobalPrefix('api');
  app.enableCors({
    origin: true,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  const port = process.env.PORT || 4000;
  await app.listen(port);
  console.log(`[Fulfillio API] Running on http://localhost:${port}/api`);
}

bootstrap();
