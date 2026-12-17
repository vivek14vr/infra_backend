import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { MongooseModule } from "@nestjs/mongoose";

import { RedisCacheModule } from "../common/cache/redis-cache.module";
import { Employee, EmployeeSchema } from "../employees/employee.schema";
import { AccessTokenGuard } from "./access-token.guard";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { AuthUser, AuthUserSchema } from "./auth-user.schema";
import { RefreshSession, RefreshSessionSchema } from "./refresh-session.schema";
import { RolesGuard } from "./roles.guard";

@Module({
  imports: [ConfigModule, RedisCacheModule, MongooseModule.forFeature([{ name: AuthUser.name, schema: AuthUserSchema }, { name: RefreshSession.name, schema: RefreshSessionSchema }, { name: Employee.name, schema: EmployeeSchema }])],
  controllers: [AuthController],
  providers: [AuthService, AccessTokenGuard, RolesGuard],
  exports: [AuthService, AccessTokenGuard, RolesGuard],
})
export class AuthModule {}
