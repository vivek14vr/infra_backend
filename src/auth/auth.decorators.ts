import { SetMetadata } from "@nestjs/common";

import { AuthRole } from "./auth.types";

export const AUTH_ROLES_KEY = "auth_roles";
export const Roles = (...roles: AuthRole[]) => SetMetadata(AUTH_ROLES_KEY, roles);
