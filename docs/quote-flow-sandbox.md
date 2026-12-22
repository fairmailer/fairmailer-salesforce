# Salesforce Flow lab · Catch stale quote attachments before delivery

A rep approves revision 2 on Monday. Another rep uploads revision 3 before the asynchronous Flow resumes. If the Flow looks up only the latest version, a customer could receive an unapproved offer. This exercise tests the decision before any email action runs.

[Download the test cases](quote-flow-sandbox.csv) and keep the actual result and evidence columns for your sandbox run. The identifiers below are fixture labels. Replace them with IDs from your own sandbox.

## Prepare two test quotes

1. Use synthetic records Q1 and Q2, unrelated to customers. Keep email delivery disabled. End the debug path at an Assignment that records a decision. Disconnect email actions, callouts and scheduled work.
2. Link a harmless PDF D1 to Q1. Upload a second version V2 and store its ContentVersion ID as the approved version. Also save the expected Quote and ContentDocument IDs. Link a different file D2 to Q2.
3. Pause before the decision. On a second run, upload V3 to D1 while keeping V2 as the approved version. The correct outcome changes from READY to REVIEW. Run cases on separate fixtures or reset between cases.
4. Use the running user’s permissions. If a record is inaccessible, stop and follow the fault path. Never fall back to the newest visible file.

## Flow decisions in order

| Decision | Inspect | If the check fails |
| --- | --- | --- |
| Is the quote still approved? | Current approval state and saved version ID | REVIEW |
| Does the file belong here? | ContentDocumentLink filtered by LinkedEntityId and the approved ContentDocumentId | BLOCK |
| Is this the approved file? | Get ContentVersion by saved ID and match ContentDocumentId and FileType PDF | BLOCK |
| Is approval current? | IsLatest on that specific version | REVIEW |
| Was the same revision already processed? | Durable event record keyed by Quote ID and approved version ID | SKIP if accepted, RECONCILE if uncertain |
| Is the payload within the chosen action’s limit? | Sum attachment bytes and compare with the configured cap | RESIZE |

Mark READY only after all checks pass. READY means the dry run reached its final Assignment. It does not prove delivery. A lookup alone cannot prevent concurrent duplicates. Require a unique key or an atomic claim in the real integration and reconcile uncertain attempts before retrying.

## Expected evidence

Record the decision label, the simulated action count and an anonymized test run reference. A blocked row should never reach the simulated action. For production design, recheck approval as close as possible to the send and attach only the saved version.

The [quote PDF walkthrough](https://fairmailer.com/integrations/salesforce/send-quote-pdf#which-salesforce-file-id-goes-into-the-flow) includes a read-only SOQL check and a FairMailer-specific attachment size example. This lab works with a mocked action and requires no provider account. The CSV’s 500,000-byte setting is a test policy, not a universal Salesforce limit.
