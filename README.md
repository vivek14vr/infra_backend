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
- `GET /api/enquiries` (admin)
- `PATCH /api/enquiries/:id` (admin)
- `GET /api/employees/tree`
- `GET /api/employees`
- `POST /api/employees`
- `PATCH /api/employees/:id`
- `DELETE /api/employees/:id`

MongoDB is the source of truth. Redis only caches public project reads and can be unavailable without making read requests fail. Cache entries expire automatically and are refreshed from MongoDB.

Employee endpoints support the admin team tree. Each employee can have a department, role, status and `managerId`; the API rejects self-reporting and circular reporting chains, and prevents deleting an employee with direct reports. Local development permits these endpoints without a key. Production requires `ADMIN_API_KEY` and the `x-admin-api-key` header until the full authentication and role system is added.

Enquiry admin endpoints power the lead inbox. Leads can be searched and filtered by status or owner, assigned to active employees, unassigned, and moved through the `new`, `contacted`, `qualified` and `closed` workflow. They use the same admin key guard as employee management.

## Docker services

When Docker is available, the complete local stack can be started from this folder:

```bash
cp .env.example .env
docker compose up --build
```

This starts MongoDB, Redis and the API with service-to-service URLs. The named volumes preserve local data across ordinary `docker compose down` / `up` cycles. The API remains available at `http://localhost:3101` and health is reported at `http://localhost:3101/health`.
# infra_backend
