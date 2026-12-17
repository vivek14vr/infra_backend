# Chainpuria Infra backend

NestJS REST API for the public discovery slice of the Chainpuria Infra platform.

## Local setup

1. Copy `.env.example` to `.env` and provide MongoDB and Redis URLs.
2. Install dependencies with `npm install`.
3. Seed the optional demo project records with `npm run seed:demo`.
4. Start the API with `npm run start:dev`.

The API listens on `http://localhost:3101` by default.

## Routes

- `GET /health`
- `GET /api/projects?q=&location=&limit=`
- `GET /api/projects/:slug`
- `POST /api/enquiries`
- `POST /api/auth/login`
- `POST /api/auth/refresh`
- `POST /api/auth/logout`
- `GET /api/auth/me` (access token)
- `GET /api/enquiries` (admin sees all; employees see assigned leads)
- `PATCH /api/enquiries/:id` (admin; employees can update status on assigned leads)
- `GET /api/employees/tree` (admin)
- `GET /api/employees` (admin)
- `POST /api/employees` (admin)
- `PATCH /api/employees/:id` (admin)
- `DELETE /api/employees/:id` (admin)
- `POST /api/auth/employee-accounts` (admin)

MongoDB is the source of truth. Redis only caches public project reads and can be unavailable without making read requests fail. Cache entries expire automatically and are refreshed from MongoDB.

Employee endpoints support the admin team tree. Each employee can have a department, role, status and `managerId`; the API rejects self-reporting and circular reporting chains, and prevents deleting an employee with direct reports. Admins can set an employee login password from the team editor; the password is hashed and never returned by the API.

Enquiry admin endpoints power the lead inbox. Leads can be searched and filtered by status or owner, assigned to active employees, unassigned, and moved through the `new`, `contacted`, `qualified` and `closed` workflow. Admins can assign leads; employees only receive their assigned leads and can update their status.

Authentication uses a short-lived signed access JWT in the `Authorization` header and a rotated, hashed refresh session in an HttpOnly cookie. Refresh-token reuse revokes its token family. Copy `.env.example` to `.env`, set a random `JWT_ACCESS_SECRET` of at least 32 bytes, then create the first admin with `npm run seed:admin` using `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `ADMIN_NAME`.

## Docker services

When Docker is available, the complete local stack can be started from this folder:

```bash
cp .env.example .env
docker compose up --build
```

This starts MongoDB, Redis and the API with service-to-service URLs. The named volumes preserve local data across ordinary `docker compose down` / `up` cycles. The API remains available at `http://localhost:3101` and health is reported at `http://localhost:3101/health`.
# infra_backend
