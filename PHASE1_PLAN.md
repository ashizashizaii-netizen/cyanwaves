# Dream Show Studio — Phase 1

Dream Show Studio is an English-only, mobile-responsive YouTube management application. The initial pilot is limited to the first five successfully registered users, each connecting and managing only their own YouTube channel.

## Current implementation status
- Static English login screen exists.
- Email/password form is a demo and does not authenticate.
- Google Identity Services returns an ID credential to the browser, but the credential is **not verified by a backend**. No authenticated session exists.
- YouTube OAuth authorization, YouTube account connection, database, and deployment verification are **not implemented**.

## Phase 1 acceptance criteria
1. Google sign-in verifies ID tokens server-side, including issuer, audience, signature, and expiry.
2. Server creates a secure HttpOnly, Secure, SameSite session; it never trusts a browser-supplied user ID.
3. Registration is transactional: only five unique accounts can be admitted, even with simultaneous sign-ups. All later attempts show an English waitlist/full message.
4. Every user can authorize their own YouTube channel using OAuth 2.0 with state, PKCE where supported, minimum necessary scopes, and secure token storage.
5. Channel identity is fetched and displayed only for the authenticated owner. Users cannot read or modify other users' credentials or channel records.
6. Account disconnect and sign-out revoke or delete relevant credentials and sessions.
7. No passwords, Google client secrets, refresh tokens, or API keys are committed to GitHub or exposed to the browser.
8. UI, buttons, errors, and notices remain in English.

## Planned stack
- GitHub repository: cyanwaves
- Cloudflare Worker for protected backend endpoints and static assets
- Cloudflare D1 for user records, registration limit, OAuth state and channel metadata
- Cloudflare Secrets for server-only credentials

## Later phases
- Read YouTube Analytics
- Change video titles and descriptions after user confirmation
- Upload videos within YouTube API restrictions
- AI assistant with per-user usage limits and approval before write actions

## External setup needed
- Cloudflare Worker deployment and D1 binding
- Google Cloud OAuth consent configuration and authorized redirect URI
- Google OAuth credentials for web application
- YouTube Data API and YouTube Analytics API enablement
- Google test-user access / verification and YouTube API audit as applicable

**Important:** Google sign-in is separate from authorization to access or modify YouTube data. An OAuth test-mode app may have restrictions, including short-lived refresh tokens. The five-user website cap does not automatically enroll those users as Google OAuth test users.
