import type { Request } from "express";

export type AuthRole = "admin" | "employee";

export type AuthenticatedUser = {
  id: string;
  email: string;
  name: string;
  role: AuthRole;
  employeeId: string | null;
};

export type AuthenticatedRequest = Request & { user: AuthenticatedUser };
