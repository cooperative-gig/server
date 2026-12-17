# API architecture

This guide explains the shared API behavior. Feature rules belong in their
feature module; these shared helpers make HTTP responses predictable for every
backend and frontend teammate.

## What happens to a request

`src/app.js` runs middleware in this order:

1. **Helmet and CORS** set browser security headers and allowed origins.
2. **Morgan** logs the request, including requests with invalid JSON.
3. **Express body parsers** read JSON and URL-encoded request bodies.
4. **API routes** handle known paths.
5. **Not-found middleware** handles paths that matched no route.
6. **Error middleware** turns errors from any earlier step into JSON.

Middleware is a function Express runs while processing a request. The last two
items are not duplicate handlers:

- `not-found.middleware.js` runs only when no route handled the URL. It creates
  a 404 error and passes it onward; it does not format the response itself.
- `error.middleware.js` is Express's central error handler. Its four arguments
  (`error, req, res, next`) tell Express to route errors there. It formats
  validation errors, `AppError`s, known Prisma errors, and unexpected errors
  with the same error envelope.

Express 5 forwards rejected async route handlers to the error middleware
automatically. Controllers do not need `try/catch` just to call `next(error)`.

## Success responses

Use `sendSuccess` in controllers instead of creating slightly different JSON
shapes. Pass an options object so each value is named. Success responses have
`success`, `code`, and `message`, with optional `data` and `meta`:

```json
{
  "success": true,
  "code": "GIG_CREATED",
  "message": "Gig created",
  "data": { "id": "gig-id" }
}
```

`code` defaults to `SUCCESS`; set a specific code for each route. `data` and
`meta` are omitted unless provided. `statusCode` defaults to `200` and only
sets the HTTP status; it is not included in the JSON body.

| Property | Purpose |
|---|---|
| `success` | Indicates that the request succeeded. |
| `code` | Stable identifier for client logic. |
| `message` | Short message for a person. |
| `data` | Optional response payload. |
| `meta` | Optional pagination or extra response information. |

```js
import { sendSuccess } from '../../shared/utils/response.js';

export function create(req, res) {
  const gig = { id: 'gig-id', ...req.validated.body };
  return sendSuccess(res, {
    code: 'GIG_CREATED',
    message: 'Gig created',
    data: gig,
    statusCode: 201,
  });
}
```

## Validate inputs in the route

Each feature owns its Zod schemas; shared `validate` middleware applies those
schemas to request body, route params, or query. Use `req.validated` in the
controller to get the parsed values (including transformations like trimming).

```js
// gigs.validation.js
import { z } from 'zod';

export const createGigSchema = z.object({
  title: z.string().trim().min(1),
});
```

```js
// gigs.routes.js
import { Router } from 'express';
import { validate } from '../../middlewares/validate.middleware.js';
import { createGigSchema } from './gigs.validation.js';
import * as controller from './gigs.controller.js';

const router = Router();
router.post('/', validate({ body: createGigSchema }), controller.create);
```

For route parameters or query strings, use `validate({ params: schema })` or
`validate({ query: schema })`. Invalid input returns status `400`,
`code: "VALIDATION_ERROR"`, and field paths such as `body.title` in `details`.

## Expected errors from services

When a normal business condition prevents an operation, throw `AppError` in
the service. For example, a missing gig is expected and should return 404:

```js
import { AppError } from '../../shared/errors/app-error.js';

if (!gig) {
  throw new AppError('Gig not found.', {
    statusCode: 404,
    code: 'GIG_NOT_FOUND',
  });
}
```

Do not use `AppError` to hide programming errors or unexpected infrastructure
failures. Those should remain ordinary errors and become a generic 500 response.
For a known upstream failure that needs a safe API code, use `AppError` with a
sanitized message and explicit `expose: true`; never include provider response
bodies, credentials, or phone numbers in that message.

## Errors and development vs production

Error responses have one shape:

```json
{
  "success": false,
  "code": "GIG_NOT_FOUND",
  "message": "Gig not found."
}
```

When useful, include `details`, such as field errors from request validation.
Success responses never use the error envelope, and errors never nest their
code/message under an `error` property.

`NODE_ENV` controls diagnostic details, not the API contract:

- In **development** (the default in `src/config/env.js`), safe diagnostic
  details may be included.
- In **production** (`NODE_ENV=production`), unexpected details are hidden.
  Expected `AppError` messages and validation field errors remain safe and
  useful to clients. Stack traces are never returned. A 5xx
  `AppError` hides its message by default; set `expose: true` only for a
  deliberately safe upstream message, such as an SMS timeout.

Unexpected server errors are logged by the API process for debugging; their
stack traces are not returned to the client.

Known Prisma request errors are mapped selectively: `P2002` (unique value
conflict), `P2003` and `P2014` (relation conflict) return 409; `P2025` (record
not found) returns 404. Other Prisma errors remain 500 rather than being
misreported as client mistakes.

This project uses Prisma 7 with a PostgreSQL driver adapter. These mappings
apply when Prisma reports a known request error with one of the codes above.
Connection failures, driver errors, and other adapter-specific failures are
not safe to map to 4xx responses; they remain generic 500 errors. Check the
actual error type/code before adding another mapping.

The database URL is configured in `prisma7.config.js`, not in
`schema.prisma`. When running Prisma CLI commands, specify that config file,
for example `pnpm exec prisma generate --config prisma7.config.js`. The API
runtime separately reads `DATABASE_URL` and passes a PostgreSQL adapter to
`PrismaClient`.

## Test the API foundations

Run `pnpm test` after adding or updating project tests. Response format changes
should cover success codes, optional data/meta, and flat error responses.
