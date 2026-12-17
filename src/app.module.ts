import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { MongooseModule } from "@nestjs/mongoose";

import { RedisCacheModule } from "./common/cache/redis-cache.module";
import { AuthModule } from "./auth/auth.module";
import { EnquiriesModule } from "./enquiries/enquiries.module";
import { EmployeesModule } from "./employees/employees.module";
import { HealthModule } from "./health/health.module";
import { ProjectsModule } from "./projects/projects.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.getOrThrow<string>("MONGODB_URI"),
        serverSelectionTimeoutMS: 5_000,
        connectTimeoutMS: 5_000,
        retryAttempts: 2,
        retryDelay: 1_000,
      }),
    }),
    RedisCacheModule,
    AuthModule,
    HealthModule,
    ProjectsModule,
    EnquiriesModule,
    EmployeesModule,
  ],
})
export class AppModule {}
