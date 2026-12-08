import { Controller, Post, Body, UseGuards, Request, Get } from '@nestjs/common';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { requireScopedMerchant } from '../../common/utils/tenant-scope.util';
import { UserRole } from '@fulfillio/contracts';
import {
  GenerateApiKeyDto,
  LoginDto,
  LogoutDto,
  RefreshTokenDto,
  RegisterMerchantDto,
  WorkerPinLoginDto,
} from './dto/auth.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @RateLimit({ limit: 5, windowMs: 60_000, scope: 'auth:register' })
  async register(@Body() body: RegisterMerchantDto) {
    return this.authService.registerMerchant(body);
  }

  @Post('login')
  @RateLimit({ limit: 10, windowMs: 60_000, scope: 'auth:login' })
  async login(@Body() body: LoginDto) {
    return this.authService.login(body.email, body.password);
  }

  @Post('worker-pin-login')
  @RateLimit({ limit: 10, windowMs: 60_000, scope: 'auth:worker-pin' })
  async workerPinLogin(@Body() body: WorkerPinLoginDto) {
    return this.authService.loginWithWorkerPin(body.operatorCode, body.pin);
  }

  @Post('refresh')
  @RateLimit({ limit: 30, windowMs: 60_000, scope: 'auth:refresh' })
  async refresh(@Body() body: RefreshTokenDto) {
    return this.authService.refreshTokens(body.refreshToken);
  }

  @Post('logout')
  @RateLimit({ limit: 30, windowMs: 60_000, scope: 'auth:logout' })
  async logout(@Request() req: any, @Body() body?: LogoutDto) {
    const authHeader = req?.headers?.authorization;
    const accessToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : undefined;
    return this.authService.logout({
      accessToken,
      refreshToken: body?.refreshToken,
    });
  }

  @Post('api-keys')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.MERCHANT, UserRole.RESELLER, UserRole.SUPER_ADMIN)
  @RateLimit({ limit: 10, windowMs: 60_000, scope: 'auth:api-keys' })
  async generateApiKey(@Request() req: any, @Body() body?: GenerateApiKeyDto) {
    const scopedMerchant = requireScopedMerchant(req, body?.merchantId || body?.merchantCode);
    return this.authService.generateApiKey(scopedMerchant);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async getProfile(@Request() req: any) {
    return req.user;
  }
}
