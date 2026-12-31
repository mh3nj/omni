# Security Policy

## Supported versions

| Version | Supported |
| --- | --- |
| 3.1.x | Yes |
| 3.0.x | No |
| < 3.0 | No |

## Reporting a vulnerability

Do not open a public issue for a security problem. Use the private vulnerability reporting form in the repository Security tab, or contact the maintainers directly through GitHub.

Include these details when possible:

- A description of the issue and its impact
- The affected file, version, or commit
- Steps to reproduce the issue
- A proof of concept or sample input
- Any configuration needed to trigger it

You can expect an acknowledgment within 48 hours, an assessment after that, and a coordinated disclosure once a fix is ready.

## Security model

- Health data is stored in browser `localStorage`. There is no Omni account or backend.
- AI provider keys are stored in local settings and are sent only to the provider the user selects.
- `.omnivault` export files are encrypted with AES-GCM-256 and a user passphrase.
- The app makes no network requests unless the user opens an AI chat or loads an external resource.

## Deployment guidance

- Serve the production build over HTTPS.
- Set a Content Security Policy at the host when AI providers are not needed.
- Keep dependencies current with `npm audit`.
