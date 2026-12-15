/**
 * Flow action "Send Transactional Email". The API key lives in the FairMailer
 * External Credential, so it never appears in Apex, Flow or debug logs.
 *
 * Supports both inline subject/body emails and FairMailer Hosted Templates
 * (templateSlug) with optional automatic Salesforce record merge resolution (recordId).
 */
public with sharing class FairMailerSendEmail {
    public class Request {
        @InvocableVariable(required=true label='From' description='An address on a verified sender domain')
        public String sender;
        @InvocableVariable(required=true label='To' description='One recipient address')
        public String recipient;
        @InvocableVariable(label='Subject' description='Required unless Template ID (Slug) is provided')
        public String subject;
        @InvocableVariable(label='Plain text body')
        public String textBody;
        @InvocableVariable(label='HTML body')
        public String htmlBody;
        @InvocableVariable(label='Reply-To')
        public String replyTo;
        @InvocableVariable(required=true label='Idempotency key' description='The same for every run of one business event, such as the record ID plus the email type')
        public String idempotencyKey;
        @InvocableVariable(label='Template ID (Slug)' description='Optional FairMailer template slug created in Email Template Studio')
        public String templateSlug;
        @InvocableVariable(label='Record ID (for auto merge fields)' description='Optional Salesforce Record ID to automatically resolve {{Object.Field}} template variables')
        public String recordId;
        @InvocableVariable(label='Template Variables (JSON)' description='Optional JSON object of template variables (overrides auto-resolved record fields)')
        public String variablesJson;
        @InvocableVariable(label='CC (comma-separated)')
        public String cc;
        @InvocableVariable(label='BCC (comma-separated)')
        public String bcc;
        @InvocableVariable(label='Scheduled At (ISO 8601)' description='Optional future UTC timestamp up to 72 hours ahead')
        public String scheduledAt;
        @InvocableVariable(label='Tags (JSON object)' description='Optional JSON object of tags, e.g. {"flow":"order-confirmation"}')
        public String tagsJson;
        @InvocableVariable(label='Linked Salesforce File version ID')
        public String fileVersionId;
        @InvocableVariable(label='Append product rows to inline email')
        public Boolean includeItems;
        @InvocableVariable(label='Attach PDF from inline subject and plain text')
        public Boolean attachPdf;
    }

    public class Result {
        @InvocableVariable(label='Accepted' description='FairMailer queued the email. This is not delivery.')
        public Boolean accepted = false;
        @InvocableVariable(label='Email ID' description='Look up delivery with this ID')
        public String emailId;
        @InvocableVariable(label='Deferred' description='Will be sent by a background job')
        public Boolean deferred = false;
        @InvocableVariable(label='Safe to retry')
        public Boolean retryable = false;
        @InvocableVariable(label='Error code')
        public String errorCode;
        @InvocableVariable(label='Error message')
        public String errorMessage;
    }

    // Salesforce allows 120 seconds of callouts in one transaction.
    private static final Long TIME_BUDGET_MS = 90000;

    @InvocableMethod(
        label='Send Transactional Email'
        description='Queues one email per record through FairMailer (inline or via Hosted Template)'
        category='FairMailer'
        callout=true
    )
    public static List<Result> send(List<Request> requests) {
        Long started = System.currentTimeMillis();
        Map<String, List<String>> templateVariablesBySlug = loadTemplateVariableLists(requests);

        List<FairMailer_Activity__c> logs = new List<FairMailer_Activity__c>();
        List<Result> results = new List<Result>();
        List<Request> later = new List<Request>();
        for (Request request : requests) {
            if (outOfRoom(started)) {
                later.add(request);
                Result waiting = new Result();
                waiting.deferred = true;
                results.add(waiting);
            } else {
                Result sent = submit(request, templateVariablesBySlug);
                results.add(sent);
                logs.add(FairMailerActivity.logEntry(request,sent));
            }
        }
        FairMailerActivity.logAll(logs);
        if (!later.isEmpty()) {
            System.enqueueJob(new Background(later, 1));
        }
        return results;
    }

    private static Boolean outOfRoom(Long started) {
        return Limits.getQueries() + 8 >= Limits.getLimitQueries() || Limits.getCallouts() >= Limits.getLimitCallouts()
            || System.currentTimeMillis() - started > TIME_BUDGET_MS;
    }

    private static Map<String, List<String>> loadTemplateVariableLists(List<Request> requests) {
        Map<String, List<String>> result = new Map<String, List<String>>();
        if (!Schema.sObjectType.FairMailer_Template__c.isAccessible()) {
            return result;
        }
        Set<String> slugs = new Set<String>();
        for (Request req : requests) {
            if (String.isNotBlank(req.templateSlug) && String.isNotBlank(req.recordId)) {
                slugs.add(req.templateSlug.trim().toLowerCase());
            }
        }
        if (slugs.isEmpty()) return result;

        for (FairMailer_Template__c tpl : [
            SELECT Slug__c, Variables_JSON__c
            FROM FairMailer_Template__c
            WHERE Slug__c IN :slugs
        ]) {
            if (String.isBlank(tpl.Variables_JSON__c)) continue;
            try {
                Object parsed = JSON.deserializeUntyped(tpl.Variables_JSON__c);
                if (parsed instanceof List<Object>) {
                    List<String> names = new List<String>();
                    for (Object item : (List<Object>) parsed) {
                        if (item != null) names.add(String.valueOf(item));
                    }
                    result.put(tpl.Slug__c.toLowerCase(), names);
                }
            } catch (Exception e) {
                // ignore malformed stored variable metadata
            }
        }
        return result;
    }

    private static Result submit(Request request, Map<String, List<String>> templateVariablesBySlug) {
        Result result = new Result();
        if (String.isBlank(request.idempotencyKey) || request.idempotencyKey.length() > 256) {
            return failed(result, 'invalid_request', 'An idempotency key of up to 256 characters is required', false);
        }

        Boolean hasTemplate = String.isNotBlank(request.templateSlug);
        if (!hasTemplate) {
            if (String.isBlank(request.subject)) {
                return failed(result, 'invalid_request', 'A subject is required when not using a template', false);
            }
            if (String.isBlank(request.textBody) && String.isBlank(request.htmlBody)) {
                return failed(result, 'invalid_request', 'A plain text or HTML body is required', false);
            }
        }

        Map<String, Object> message = new Map<String, Object>{
            'from' => request.sender,
            'to' => request.recipient
        };
        if (String.isNotBlank(request.subject)) message.put('subject', request.subject);
        if (String.isNotBlank(request.textBody)) message.put('text', request.textBody);
        if (String.isNotBlank(request.htmlBody)) message.put('html', request.htmlBody);
        if (String.isNotBlank(request.replyTo)) message.put('reply_to', request.replyTo);
        if (String.isNotBlank(request.scheduledAt)) message.put('scheduled_at', request.scheduledAt.trim());

        List<String> ccList = parseAddressList(request.cc);
        if (!ccList.isEmpty()) message.put('cc', ccList);
        List<String> bccList = parseAddressList(request.bcc);
        if (!bccList.isEmpty()) message.put('bcc', bccList);

        if (String.isNotBlank(request.tagsJson)) {
            try {
                Object parsedTags = JSON.deserializeUntyped(request.tagsJson);
                if (!(parsedTags instanceof Map<String, Object>)) {
                    return failed(result, 'invalid_request', 'Tags JSON must be a JSON object', false);
                }
                message.put('tags', parsedTags);
            } catch (Exception e) {
                return failed(result, 'invalid_request', 'Invalid Tags JSON: ' + e.getMessage(), false);
            }
        }

        if (hasTemplate) {
            String slug = request.templateSlug.trim().toLowerCase();
            message.put('template_id', slug);

            Map<String, Object> mergedVars = new Map<String, Object>();
            if (String.isNotBlank(request.recordId)) {
                List<String> neededVars = templateVariablesBySlug.get(slug);
                if (neededVars != null && !neededVars.isEmpty()) {
                    try {
                        Id recId = Id.valueOf(request.recordId.trim());
                        mergedVars.putAll(FairMailerSchemaService.resolveRecordVariables(recId, neededVars));
                    } catch (Exception e) {
                        return failed(result, 'invalid_request', 'Invalid Record ID for template merge resolution', false);
                    }
                }
            }

            if (String.isNotBlank(request.variablesJson)) {
                try {
                    Object parsedVars = JSON.deserializeUntyped(request.variablesJson);
                    if (!(parsedVars instanceof Map<String, Object>)) {
                        return failed(result, 'invalid_request', 'Template Variables JSON must be a JSON object', false);
                    }
                    mergedVars.putAll((Map<String, Object>) parsedVars);
                } catch (Exception e) {
                    return failed(result, 'invalid_request', 'Invalid Template Variables JSON: ' + e.getMessage(), false);
                }
            }

            if (!mergedVars.isEmpty()) {
                message.put('variables', mergedVars);
            }
        }

        try {
            FairMailerActivity.enrich(request, message);
        } catch (Exception e) {
            return failed(result,'invalid_attachment','Check record, file size, permissions, product rows and inline message.',false);
        }
        FairMailerClient.ApiResponse res = FairMailerClient.sendEmail(message, request.idempotencyKey);
        if (res.ok) {
            result.accepted = true;
            result.emailId = res.body != null ? (String) res.body.get('id') : null;
            return result;
        }
        return failed(result, res.errorCode, res.errorMessage, res.retryable);
    }

    private static List<String> parseAddressList(String raw) {
        List<String> out = new List<String>();
        if (String.isBlank(raw)) return out;
        for (String part : raw.split('[,;]')) {
            String trimmed = part.trim();
            if (String.isNotBlank(trimmed)) out.add(trimmed);
        }
        return out;
    }

    private static Result failed(Result result, String code, String message, Boolean retryable) {
        result.errorCode = code;
        result.errorMessage = message;
        result.retryable = retryable;
        return result;
    }

    /** Sends what did not fit in the Flow transaction, then retries twice. */
    public class Background implements Queueable, Database.AllowsCallouts {
        private final List<Request> requests;
        private final Integer attempt;

        public Background(List<Request> requests, Integer attempt) {
            this.requests = requests;
            this.attempt = attempt;
        }

        public void execute(QueueableContext context) {
            Long started = System.currentTimeMillis();
            Map<String, List<String>> templateVars = loadTemplateVariableLists(requests);
            List<FairMailer_Activity__c> logs = new List<FairMailer_Activity__c>();
            List<Request> remaining = new List<Request>();
            List<Request> again = new List<Request>();
            for (Request request : requests) {
                if (outOfRoom(started)) {
                    remaining.add(request);
                    continue;
                }
                Result result = submit(request, templateVars);
                logs.add(FairMailerActivity.logEntry(request,result));
                if (result.accepted) continue;
                if (result.retryable && attempt < 3) {
                    again.add(request);
                } else {
                    // The code only: no recipient, content or key.
                    System.debug(LoggingLevel.ERROR, 'FairMailer send failed: ' + result.errorCode);
                }
            }
            FairMailerActivity.logAll(logs);
            Boolean retrying = remaining.isEmpty() && !again.isEmpty();
            remaining.addAll(again);
            // A queueable may start only one child job.
            if (!remaining.isEmpty() && !Test.isRunningTest()) {
                System.enqueueJob(new Background(remaining, retrying ? attempt + 1 : attempt), retrying ? attempt * 2 : 0);
            }
        }
    }
}
