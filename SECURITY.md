# Security Policy

## Supported Versions

| Version | Supported |
|---|---|
| `0.1.0` | Yes |

## Reporting a Vulnerability

**Do not open a public GitHub issue for security vulnerabilities.**

<!-- TODO: add security contact email / private advisory URL -->

Please report suspected vulnerabilities privately using the repository's private security advisory channel (once configured) or by contacting the maintainer directly. Include:

- A clear description of the issue and potential impact.
- Step-by-step reproduction instructions or a minimal proof of concept.
- Affected endpoints, files, or configuration options.

We aim to acknowledge reports promptly, investigate root causes, and coordinate a fix before public disclosure.

## Implemented Security Controls

Contexta enforces the following controls across the API (`apps/api`) and frontend (`apps/web`):

- **Authentication & Sessions**: Managed via Better Auth (`apps/api/src/auth/auth.ts`) using `scrypt` password hashing, disposable email domain blocking (`disposableEmails.ts`), `HttpOnly` session cookies (`SameSite=None; Secure` in production, proxied same-origin via `/api/auth/[...path]`), and email verification enforcement (`requireVerified`) on protected workflows.
- **Authorization & Data Isolation**: Every chat, message, document, bookmark, and key query is scoped to the authenticated `req.userId`.
- **BYOK Encryption at Rest**: User-supplied LLM, Tavily, and AssemblyAI keys are encrypted at rest with **AES-256-GCM** using `KEY_ENCRYPTION_SECRET`, never returned in full to the browser (only masked `keyLast4`), and never written to logs.
- **SSRF Protection for Custom Endpoints**: OpenAI-compatible BYOK base URLs are checked by `apps/api/src/services/llm/ssrf.ts`—enforcing HTTPS (unless explicitly opted in via `ALLOW_LOCAL_LLM_URLS` in development), refusing credentials/queries/fragments, blocking private/loopback/link-local/cloud-metadata IPs across DNS records, disallowing redirects, and pinning outbound connections to the validated IP.
- **File Upload Validation**: Uploads (`apps/api/src/services/ingestion/validation.ts`) enforce size limits (`10 MB` upload cap), extension/MIME and magic-byte content checks for PDF, DOCX, and TXT, and DOCX ZIP decompression limits (`50 MB`) to prevent zip bombs; files are stored in object storage under random UUID keys rather than client filenames.
- **CSRF & CORS Protection**: Strict CORS allowlisting (`origin === WEB_ORIGIN`, `credentials: true`), Helmet security headers, `Origin`/`Referer` verification on mutating `/api/*` requests, and sliding/fixed-window rate limiting on auth, chat, document, usage, and settings endpoints.
- **Prompt Injection Hardening**: Document text is treated as untrusted data—wrapped in `<document>` tags with tag-escaping (`escapeDocumentTags`) and explicit system instructions to ignore directives embedded inside documents.
- **Redacted Structured Logging**: `apps/api/src/lib/logger.ts` recursively masks sensitive keys (`password`, `secret`, `token`, `apiKey`, `authorization`, `cookie`, `credential`, `privateKey`) and truncates long strings before emitting JSON logs.
