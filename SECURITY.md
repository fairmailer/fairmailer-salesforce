# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in **FairMailer for Salesforce** or any FairMailer integration, please report it responsibly to:

- **Email:** [contact@fairmailer.com](mailto:contact@fairmailer.com)
- **RFC 9116 `security.txt`:** https://fairmailer.com/.well-known/security.txt
- **Policies & Abuse:** https://fairmailer.com/policies · https://fairmailer.com/abuse

Please include clear reproduction steps, affected component/Apex class/LWC, and impact assessment. Do not open public GitHub issues for undisclosed security vulnerabilities. We acknowledge reports within 1 business day.

## Security Architecture Notes

- API keys are stored encrypted in Salesforce **External Credentials** (`FairMailer`), never in Apex, Flow variables, or Custom Objects.
- Visual Email Template Studio communicates with its Visualforce `<iframe>` using strict origin-checked and session-token-verified `postMessage`.
- FairMailer is designed strictly for transactional email delivery and does not currently hold HIPAA BAA, PCI DSS, FINRA 4511 WORM, or SOC 2 Type II certifications. **HECVAT 4.1.6 available on request** (contact@fairmailer.com).
