# Pending tasks — Worker Registration API
## Endpoint  `POST /api/v1/workers`
Current status: Core implementation completed and tested. Integration and security requirements are pending.

### 1. Pending implementation

| ID | Task | Description | Dependency |
| --- | --- | --- | --- |
| WR-P01 | Authentication | Verify the identity and account status of the requesting user. | Auth module |
| WR-P02 | Role-based authorization | Ensure only authorized cooperative administrators can register workers. | Auth module |
| WR-P03 | Cooperative-scoped authorization | Ensure administrators can register workers only within their authorized cooperative. | Auth / Cooperative module |
| WR-P04 | Cooperative existence | Verify that the supplied cooperative exists. | Cooperative module |
| WR-P05 | Cooperative status | Ensure the cooperative is active and eligible to register workers. | Cooperative module |
| WR-P06 | Service existence | Verify that the supplied service exists. | Service module |
| WR-P07 | Service status | Ensure the selected service is active. | Service module |
| WR-P08 | Cooperative service eligibility | Verify that the cooperative is permitted to provide the selected service, if applicable. | Cooperative / Service module |
| WR-P09 | Worker identity integration | Associate the worker profile with the centralized authentication account. | Auth module |
| WR-P10 | Phone normalization | Align worker phone number storage and validation with the authentication module. | Auth module |
| WR-P11 | Foreign key constraints | Establish actual database relations for cooperativeId and serviceId. | Integrated database schema |
| WR-P12 | Audit logging | Record who registered the worker and when. | Audit module |
| WR-P13 | Transaction management | Ensure registration and associated account creation remain consistent if either operation fails. | Auth module |

### 2. Pending design decisions

| ID | Decision | Current implementation |
| --- | --- | --- |
| WR-D01 | Source of cooperative ID | Accepted from request body |
| WR-D02 | Initial profile status | `APPROVED` |
| WR-D03 | Initial account status | `INACTIVE` |
| WR-D04 | Initial availability | `false` |
| WR-D05 | Worker account activation and onboarding | Not implemented |
| WR-D06 | Qualification submission and verification during registration | Not implemented |
| WR-D07 | Re-registration of inactive workers | Rejected as duplicate |
| WR-D08 | Worker transfer between cooperatives | Not implemented |
| WR-D09 | Legacy review-related schema fields | Retained despite direct registration workflow |