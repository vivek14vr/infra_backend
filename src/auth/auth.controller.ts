import { Body, Controller, Get, Post, Req, Res, UnauthorizedException, UseGuards } from "@nestjs/common";
import type { Request, Response } from "express";

import { AccessTokenGuard } from "./access-token.guard";
import { AuthService } from "./auth.service";
import { AuthenticatedRequest } from "./auth.types";
import { LoginDto } from "./login.dto";
import { ProvisionEmployeeAccountDto } from "./provision-employee-account.dto";
import { Roles } from "./auth.decorators";
import { RolesGuard } from "./roles.guard";

@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post("login")
  async login(@Body() input: LoginDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    response.setHeader("Cache-Control", "no-store");
    const session = await this.authService.login(input.email, input.password, request.ip);
    response.setHeader("Set-Cookie", this.authService.cookieHeader(session.refreshToken));
    return { accessToken: session.accessToken, user: session.user };
  }

  @Post("refresh")
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    response.setHeader("Cache-Control", "no-store");
    const refreshToken = this.readRefreshToken(request);
    if (!refreshToken) throw new UnauthorizedException("Refresh session is missing.");
    const session = await this.authService.refresh(refreshToken);
    response.setHeader("Set-Cookie", this.authService.cookieHeader(session.refreshToken));
    return { accessToken: session.accessToken, user: session.user };
  }

  @Post("logout")
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    response.setHeader("Cache-Control", "no-store");
    await this.authService.logout(this.readRefreshToken(request));
    response.setHeader("Set-Cookie", this.authService.clearCookieHeader());
    return { message: "Signed out." };
  }

  @Get("me")
  @UseGuards(AccessTokenGuard)
  me(@Req() request: AuthenticatedRequest, @Res({ passthrough: true }) response: Response) {
    response.setHeader("Cache-Control", "no-store");
    return { data: request.user };
  }

  @Post("employee-accounts")
  @UseGuards(AccessTokenGuard, RolesGuard)
  @Roles("admin")
  provisionEmployeeAccount(@Body() input: ProvisionEmployeeAccountDto) {
    return this.authService.provisionEmployeeAccount(input.employeeId, input.password);
  }

  private readRefreshToken(request: Request): string | undefined {
    const cookieHeader = request.headers.cookie;
    if (!cookieHeader) return undefined;
    const cookieName = this.authService.getRefreshCookieName();
    const cookie = cookieHeader.split(";").map((part) => part.trim()).find((part) => {
      const separator = part.indexOf("=");
      return separator > 0 && part.slice(0, separator).trim() === cookieName;
    });
    if (!cookie) return undefined;
    try {
      return decodeURIComponent(cookie.slice(cookie.indexOf("=") + 1));
    } catch {
      return undefined;
    }
  }
}
