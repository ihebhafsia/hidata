# ADR 0007: Own Phase 02 email and password authentication

- Status: Accepted
- Date: 2026-09-29

## Context

Phase 02 requires registration, credential verification, recovery-token architecture, auditable
session state, and deterministic local operation. No hosted identity provider is part of the
approved scope.

## Decision

NestJS owns email/password authentication. Passwords use Argon2id with explicit cost parameters.
Account verification and password recovery use random, expiring, hash-only, single-use records
behind an email-delivery port. The port is disabled until a provider is deliberately configured.

## Consequences

HiData controls its credential and migration lifecycle and can run locally without a third party. It
also owns abuse prevention, mail reputation, MFA/SSO evolution, secret rotation, recovery support,
and identity-security monitoring. These responsibilities must be addressed before broad production
availability.
