# Auth API Routes

This guide is for backend and frontend teammates integrating the Auth module.
All routes are mounted under `/api/v1/auth`. The versioned router is mounted
under `/api/v1`.

## Common response format

Successful responses use `success`, `code`, and `message`, with optional
`data` and `meta`. Errors use `success: false`, `code`, and `message`, with
optional `details`. HTTP status is carried by the HTTP response, not repeated
in JSON.

## Routes

| Method and path | Auth required | Purpose |
| --- | --- | --- |
| `POST /otp/request` | No | Send an OTP to a phone number |
| `POST /otp/verify` | No | Verify an OTP and start a session |
| `GET /me` | Access cookie | Return the signed-in user's profile and roles |
| `POST /refresh` | Refresh cookie | Rotate tokens for the current session |
| `POST /logout` | Refresh cookie optional | Revoke the session and clear auth cookies |

### Request an OTP

`POST /api/v1/auth/otp/request`

```json
{ "phoneNumber": "+919876543210" }
```

The phone number must be an Indian mobile number in `+91` plus 10 digit format.
On success, the API returns HTTP `202` and a generic message so callers cannot
use the response to discover whether a number has an account. An OTP is short
lived, can only be requested again after the configured cooldown, and is sent
as `OTP: <six-digit-code>`.

Example success:

```json
{
  "success": true,
  "code": "OTP_SENT",
  "message": "If this number can receive messages, a verification code has been sent."
}
```

### Verify an OTP

`POST /api/v1/auth/otp/verify`

```json
{ "phoneNumber": "+919876543210", "otp": "123456" }
```

On success, the API sets `accessToken` and `refreshToken` as HTTP-only cookies.
The response data contains the user and their active role names. A user is
central to the platform and may have multiple roles; a portal choice in the
client does not grant a role. Protected backend routes must enforce the needed
role or permission.

Example success body:

```json
{
  "success": true,
  "code": "OTP_VERIFIED",
  "message": "Phone number verified successfully.",
  "data": {
    "user": { "id": "...", "phoneNumber": "+919876543210" },
    "roles": ["CUSTOMER"]
  }
}
```

The browser must allow credentials for cross-origin requests. In a browser
client, use `credentials: 'include'` (Fetch) or `withCredentials: true`
(Axios). Production cookies are `Secure`, `HttpOnly`, and `SameSite=None`; local
development uses `SameSite=Lax`.

### Get the current user

`GET /api/v1/auth/me`

Requires the `accessToken` cookie. The auth middleware verifies the token,
checks that its session is still active, then adds the user to `req.user`.

Example success body:

```json
{
  "success": true,
  "code": "USER_FETCHED",
  "message": "User details fetched successfully.",
  "data": { "user": { "id": "...", "phoneNumber": "+919876543210" } }
}
```

### Refresh the session

`POST /api/v1/auth/refresh`

No JSON body is required. The route reads the `refreshToken` cookie, verifies
and rotates the refresh token, and sets both updated cookies. If the refresh
token is missing, expired, revoked, or already rotated, the client should send
the user through OTP sign-in again.

### Log out

`POST /api/v1/auth/logout`

No JSON body is required. The server revokes the session associated with the
refresh cookie when present and clears both cookies. The endpoint returns a
success response even when the client has no refresh cookie.

## Common error codes

| HTTP status | Code | Meaning / client action |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Correct the phone number or OTP fields; see `details` |
| `400` | `INVALID_OR_EXPIRED_OTP` | Request a new OTP and try again |
| `401` | `UNAUTHORIZED` / `INVALID_ACCESS_TOKEN` | Sign in again |
| `401` | `REFRESH_TOKEN_MISSING` / `INVALID_REFRESH_TOKEN` / `INVALID_SESSION` | Sign in again |
| `403` | `ACCOUNT_UNAVAILABLE` | Account is not active; contact support/admin |
| `429` | `OTP_RESEND_TOO_SOON` | Wait the indicated `retryAfterSeconds` before retrying |
| `503` | `OTP_DELIVERY_FAILED` | SMS provider could not send the OTP; offer retry later |

## Session behavior

The module keeps one active session per user. Signing in on another device
replaces the existing session, so requests made with the older cookies are
rejected. Refresh tokens are rotated and only their hashes are stored in the
database. OTP values and raw tokens must not be logged.

## Route implementation map

- [`auth.routes.js`](../../src/modules/auth/auth.routes.js): route paths,
  validation, and `protect` middleware.
- [`auth.controller.js`](../../src/modules/auth/auth.controller.js): HTTP
  inputs, cookies, and response bodies.
- [`auth.service.js`](../../src/modules/auth/auth.service.js): OTP and session
  flow.
- [`auth.validation.js`](../../src/modules/auth/auth.validation.js): request
  body rules.
- [`auth.middleware.js`](../../src/middlewares/auth.middleware.js): access
  cookie and active-session check.
- [`auth.md`](./auth.md): Auth data model, roles, and provider setup.
