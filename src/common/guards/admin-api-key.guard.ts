import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Request } from "express";

@Injectable()
export class AdminApiKeyGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const environment = this.config.get<string>("NODE_ENV", "development");
    const configuredKey = this.config.get<string>("ADMIN_API_KEY")?.trim();

    if (!configuredKey && environment !== "production") return true;
    if (!configuredKey) throw new ForbiddenException("Employee management requires ADMIN_API_KEY in production.");

    const request = context.switchToHttp().getRequest<Request>();
    if (request.header("x-admin-api-key") !== configuredKey) {
      throw new ForbiddenException("A valid admin API key is required.");
    }

    return true;
  }
}
