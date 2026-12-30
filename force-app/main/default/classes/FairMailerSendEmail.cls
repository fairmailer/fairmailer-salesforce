/**
 * Flow action "Send Transactional Email". The API key lives in the FairMailer
 * External Credential, so it never appears in Apex, Flow or debug logs.
 *
 * Supports both inline subject/body emails and FairMailer Hosted Templates
 * (templateSlug) with bulkified Salesforce record merge resolution (up to 3-level lookups),
 * 50:1 HTTP callout batching via POST /v1/emails/batch, and automatic Queueable overflow.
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
        @InvocableVariable(label='Email-to-Case routing address' description='Add the Salesforce threading token and route replies to this support address.')
        public String caseReplyTo;
        @InvocableVariable(label='Recipient field path for automation retries')
        public String retryPath;
        @InvocableVariable(label='Track opens and HTTPS links' description='Opt in only with recipient permission. Requires a Salesforce record and a configured tracking site.')
        public Boolean tracking;
        public String trackingHash,clickHash,linkMap;
        public String keptSubject,keptBody;
        @InvocableVariable(label='Log on record ID' description='Optional. Show this email on another record, such as the Account or Opportunity, instead of the record that fills the template.')
        public String logRecordId;
        public String expectedHash;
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
        @InvocableVariable(label='Attach latest linked Quote PDF' description='Only use on Quotes where all linked PDFs are approved for customer delivery.')
        public Boolean latestQuotePdf;
        @InvocableVariable(label='Linked Salesforce File version ID' description='Up to 5 version IDs, separated by commas. All attachments together can be 1.5 MB.')
        public String fileVersionId;
        @InvocableVariable(label='Include product rows')
        public Boolean includeItems;
        @InvocableVariable(label='Attach PDF summary from synced template or inline text')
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
        public String requestHash;
    }

    private static final String NEEDS_BACKGROUND = 'needs_background';
    // Salesforce allows 120 seconds of callouts in one transaction.
    private static final Long TIME_BUDGET_MS = 90000;
    // Dispatch up to 50 messages per POST /v1/emails/batch callout (safely under 2 MiB body cap).
    @TestVisible
    private static final Integer BATCH_CHUNK_SIZE = 50;
    @TestVisible
    private static final Integer BATCH_MAX_BYTES = 1400000;

    @InvocableMethod(
        label='Send Transactional Email'
        description='Queues one email per record through FairMailer (inline or via Hosted Template)'
        category='FairMailer'
        callout=true
    )
    public static List<Result> send(List<Request> requests) {
        Long started = System.currentTimeMillis();
        if (requests == null || requests.isEmpty()) {
            return new List<Result>();
        }
        TemplateIndex templates = loadTemplateVariableLists(requests);
        Map<Id, Map<String, Object>> preResolved = preloadRecordVariables(requests, templates);

        List<FairMailer_Activity__c> logs = new List<FairMailer_Activity__c>();
        List<Result> results = new List<Result>(new Result[requests.size()]);
        List<Request> later = new List<Request>();
        Boolean calloutBlocked = false;

        List<Integer> batchableIndices = new List<Integer>();
        List<Integer> singleIndices = new List<Integer>();
        for (Integer idx : orderedIndices(requests)) {
            Request req = requests[idx];
            if (isBatchEligible(req)) {
                batchableIndices.add(idx);
            } else {
                singleIndices.add(idx);
            }
        }

        // Use single-email endpoint when there is only 1 batchable request (preserves exact Idempotency-Key semantics).
        if (batchableIndices.size() == 1) {
            if (singleIndices.isEmpty()) {
                singleIndices.add(batchableIndices[0]);
            } else {
                singleIndices.add(0, batchableIndices[0]);
            }
            batchableIndices.clear();
        }

        if (!batchableIndices.isEmpty()) {
            processBatchable(batchableIndices, requests, templates, preResolved, started, results, logs, later);
        }

        for (Integer idx : singleIndices) {
            Request request = requests[idx];
            if (calloutBlocked || outOfRoom(started)) {
                if (calloutBlocked && String.isNotBlank(request.caseReplyTo)) {
                    FairMailerActivity.warmCaseThread(request.recordId);
                }
                later.add(request);
                results[idx] = deferredResult();
            } else {
                Result sent = submitSingle(request, templates, preResolved);
                if (isCaseThreadUncommittedWork(request, sent)) {
                    calloutBlocked = true;
                    later.add(request);
                    results[idx] = deferredResult();
                } else if (sent.errorCode == NEEDS_BACKGROUND) {
                    later.add(request);
                    results[idx] = deferredResult();
                } else {
                    results[idx] = sent;
                    logs.add(FairMailerActivity.logEntry(request, sent));
                }
            }
        }
        FairMailerActivity.logAll(logs);
        List<Request> lost = new List<Request>();
        String reason;
        for (Integer i = 0; i < results.size(); i++) {
            Result r = results[i];
            if (r == null || r.accepted || r.deferred) continue;
            // A background run tries these again before anyone needs to know.
            if (r.retryable && System.isBatch()) continue;
            lost.add(requests[i]);
            reason = r.errorCode;
        }
        if (!lost.isEmpty()) FairMailerAlerts.failures(lost, reason);
        if (!later.isEmpty()) {
            System.enqueueJob(new Background(later, 1, calloutBlocked));
        }
        return results;
    }

    private static Boolean isBatchEligible(Request req) {
        // Case threading can hit uncommitted work pending and needs sequential warming.
        return req != null && String.isBlank(req.caseReplyTo);
    }

    /** A design with a product list always gets the record's products. */
    private static void addItems(Request req, TemplateIndex templates) {
        if (req == null || String.isBlank(req.templateSlug) || String.isBlank(req.recordId)) return;
        if (FairMailerDesign.listsItems(templates.fields.get(req.templateSlug.trim().toLowerCase()))) req.includeItems = true;
    }

    private static Boolean needsEnrichment(Request req) {
        return req != null && (
            req.latestQuotePdf == true
            || String.isNotBlank(req.fileVersionId)
            || req.includeItems == true
            || req.attachPdf == true
        );
    }

    private static Boolean canCallout(Long started) {
        return Limits.getCallouts() < Limits.getLimitCallouts()
            && System.currentTimeMillis() - started <= TIME_BUDGET_MS;
    }

    private static void processBatchable(
        List<Integer> indices,
        List<Request> requests,
        TemplateIndex templates,
        Map<Id, Map<String, Object>> preResolved,
        Long started,
        List<Result> results,
        List<FairMailer_Activity__c> logs,
        List<Request> later
    ) {
        // Expand only a bounded slice of personalized HTML at a time.
        Boolean tracked=false;
        for(Integer i:indices) if(requests[i].tracking==true) tracked=true;
        if(tracked && indices.size()>10) {
            List<Integer> slice=new List<Integer>();
            for(Integer i:indices) {
                if(outOfRoom(started) || Limits.getCpuTime()>Limits.getLimitCpuTime()*0.72) {
                    later.add(requests[i]);results[i]=deferredResult();continue;
                }
                slice.add(i);
                if(slice.size()==10) {
                    processBatchable(slice,requests,templates,preResolved,started,results,logs,later);
                    slice.clear();
                }
            }
            if(!slice.isEmpty()) processBatchable(slice,requests,templates,preResolved,started,results,logs,later);
            return;
        }

        List<Integer> chunkIndices = new List<Integer>();
        List<Map<String, Object>> chunk = new List<Map<String, Object>>();
        List<String> chunkHashes = new List<String>();
        List<String> chunkKeys = new List<String>();
        Integer chunkBytes = 0;

        for (Integer pos = 0; pos < indices.size(); pos++) {
            Integer idx = indices[pos];
            Request req = requests[idx];
            addItems(req, templates);
            Boolean enrich = needsEnrichment(req);
            if (!canCallout(started)) {
                deferPending(chunkIndices, requests, results, later);
                chunk.clear(); chunkHashes.clear(); chunkKeys.clear(); chunkBytes = 0;
                deferRange(indices, pos, requests, results, later);
                return;
            }
            if (enrich && (
                Limits.getQueries() + 11 >= Limits.getLimitQueries()
                || Limits.getCpuTime() > Limits.getLimitCpuTime() * 0.72
                || Limits.getHeapSize() > Limits.getLimitHeapSize() * 0.65
            )) {
                if (!chunk.isEmpty()) {
                    flushChunk(chunkIndices, chunk, chunkHashes, chunkKeys, requests, results, logs);
                    chunkBytes = 0;
                }
                deferRange(indices, pos, requests, results, later);
                return;
            }

            PreparedMessage prepared = prepareMessage(req, templates, preResolved, enrich);
            if (prepared.errorResult != null) {
                if (prepared.errorResult.errorCode == NEEDS_BACKGROUND) {
                    later.add(req);
                    results[idx] = deferredResult();
                } else {
                    results[idx] = prepared.errorResult;
                    logs.add(FairMailerActivity.logEntry(req, prepared.errorResult));
                }
                continue;
            }

            Integer itemBytes = Blob.valueOf(JSON.serialize(prepared.payload)).size();
            if (!chunk.isEmpty() && (chunk.size() >= BATCH_CHUNK_SIZE || chunkBytes + itemBytes > BATCH_MAX_BYTES)) {
                flushChunk(chunkIndices, chunk, chunkHashes, chunkKeys, requests, results, logs);
                chunkBytes = 0;
                if (!canCallout(started)) {
                    deferRange(indices, pos, requests, results, later);
                    return;
                }
            }

            chunkIndices.add(idx);
            chunk.add(prepared.payload);
            chunkHashes.add(prepared.requestHash);
            chunkKeys.add(req.idempotencyKey);
            chunkBytes += itemBytes;

            if (chunk.size() >= BATCH_CHUNK_SIZE || itemBytes >= BATCH_MAX_BYTES) {
                flushChunk(chunkIndices, chunk, chunkHashes, chunkKeys, requests, results, logs);
                chunkBytes = 0;
            }
        }

        if (!chunk.isEmpty()) {
            if (!canCallout(started)) {
                deferPending(chunkIndices, requests, results, later);
            } else {
                flushChunk(chunkIndices, chunk, chunkHashes, chunkKeys, requests, results, logs);
            }
        }
    }

    private static void deferPending(
        List<Integer> chunkIndices,
        List<Request> requests,
        List<Result> results,
        List<Request> later
    ) {
        for (Integer idx : chunkIndices) {
            later.add(requests[idx]);
            results[idx] = deferredResult();
        }
        chunkIndices.clear();
    }

    private static void deferRange(
        List<Integer> indices,
        Integer startPos,
        List<Request> requests,
        List<Result> results,
        List<Request> later
    ) {
        for (Integer pos = startPos; pos < indices.size(); pos++) {
            Integer idx = indices[pos];
            later.add(requests[idx]);
            results[idx] = deferredResult();
        }
    }

    private static void flushChunk(
        List<Integer> chunkIndices,
        List<Map<String, Object>> chunk,
        List<String> chunkHashes,
        List<String> chunkKeys,
        List<Request> requests,
        List<Result> results,
        List<FairMailer_Activity__c> logs
    ) {
        if (chunk.isEmpty()) return;
        FairMailerClient.ApiResponse res;
        if (chunk.size() == 1) {
            res = FairMailerClient.sendEmail(chunk[0], chunkKeys[0]);
        } else {
            String batchKey = 'batch-' + EncodingUtil.convertToHex(
                Crypto.generateDigest('SHA-256', Blob.valueOf(String.join(chunkKeys, '|')))
            ).left(48);
            res = FairMailerClient.sendBatch(chunk, batchKey);
        }
        List<Object> dataList = (res.ok && res.body != null && res.body.get('data') instanceof List<Object>)
            ? (List<Object>) res.body.get('data')
            : null;

        for (Integer offset = 0; offset < chunkIndices.size(); offset++) {
            Integer idx = chunkIndices[offset];
            Result r = new Result();
            r.requestHash = chunkHashes[offset];
            if (res.ok) {
                r.accepted = true;
                if (dataList != null && offset < dataList.size() && dataList[offset] instanceof Map<String, Object>) {
                    r.emailId = (String) ((Map<String, Object>) dataList[offset]).get('id');
                } else if (res.body != null && res.body.get('id') != null) {
                    r.emailId = String.valueOf(res.body.get('id'));
                }
            } else {
                failed(r, res.errorCode, res.errorMessage, res.retryable);
            }
            results[idx] = r;
            logs.add(FairMailerActivity.logEntry(requests[idx], r));
        }
        chunkIndices.clear();
        chunk.clear();
        chunkHashes.clear();
        chunkKeys.clear();
    }

    private static Result deferredResult() {
        Result waiting = new Result();
        waiting.deferred = true;
        return waiting;
    }

    private static List<Integer> orderedIndices(List<Request> requests) {
        List<Integer> plain = new List<Integer>();
        List<Integer> threaded = new List<Integer>();
        for (Integer i = 0; i < requests.size(); i++) {
            if (requests[i] != null && String.isNotBlank(requests[i].caseReplyTo)) {
                threaded.add(i);
            } else {
                plain.add(i);
            }
        }
        plain.addAll(threaded);
        return plain;
    }

    private static Boolean isCaseThreadUncommittedWork(Request request, Result result) {
        return request != null
            && String.isNotBlank(request.caseReplyTo)
            && result != null
            && result.errorCode == 'network_error'
            && result.errorMessage != null
            && result.errorMessage.toLowerCase().contains('uncommitted work pending');
    }

    private static Boolean outOfRoom(Long started) {
        return Limits.getQueries() + 11 >= Limits.getLimitQueries() || Limits.getCallouts() >= Limits.getLimitCallouts()
            || System.currentTimeMillis() - started > TIME_BUDGET_MS;
    }

    private class TemplateIndex {
        Map<String,FairMailer_Template__c> designs=new Map<String,FairMailer_Template__c>();
        Map<String, List<String>> variables = new Map<String, List<String>>();
        Map<String, String> syncedObjects = new Map<String, String>();
        Map<String, String> fields = new Map<String, String>();
        String orgEin;
    }

    private class PreparedMessage {
        Map<String, Object> payload;
        String requestHash;
        Result errorResult;
    }

    private static TemplateIndex loadTemplateVariableLists(List<Request> requests) {
        TemplateIndex result = new TemplateIndex();
        if (!Schema.sObjectType.FairMailer_Template__c.isAccessible()) {
            return result;
        }
        Set<String> slugs = new Set<String>();
        for (Request req : requests) {
            if (req != null && String.isNotBlank(req.templateSlug)) {
                slugs.add(req.templateSlug.trim().toLowerCase());
            }
        }
        if (slugs.isEmpty()) return result;

        Set<String> tracked=new Set<String>();
        for(Request req:requests) if(req!=null && req.tracking==true && String.isNotBlank(req.templateSlug))
            tracked.add(req.templateSlug.trim().toLowerCase());
        // Text for the kept copy comes from the same synced design.
        if(FairMailerAlerts.keepsContent()) tracked.addAll(slugs);
        if(!tracked.isEmpty()) for(FairMailer_Template__c tpl:[SELECT Slug__c,Subject__c,Text_Body__c,HTML_Body__c
            FROM FairMailer_Template__c WHERE Slug__c IN :tracked AND Sync_Status__c='Synced' WITH USER_MODE])
            result.designs.put(tpl.Slug__c.toLowerCase(),tpl);
        Boolean needsOrgEin = false;
        for (FairMailer_Template__c tpl : [
            SELECT Slug__c, Variables_JSON__c, Fields_JSON__c, Sync_Status__c, Target_Object__c
            FROM FairMailer_Template__c
            WHERE Slug__c IN :slugs
        ]) {
            if (tpl.Sync_Status__c == 'Synced')
                result.syncedObjects.put(tpl.Slug__c.toLowerCase(), tpl.Target_Object__c);
            result.fields.put(tpl.Slug__c.toLowerCase(), tpl.Fields_JSON__c);
            if (String.isBlank(tpl.Variables_JSON__c)) continue;
            try {
                Object parsed = JSON.deserializeUntyped(tpl.Variables_JSON__c);
                if (parsed instanceof List<Object>) {
                    List<String> names = new List<String>();
                    for (Object item : (List<Object>) parsed) {
                        if (item != null) {
                            String vName = String.valueOf(item);
                            names.add(vName);
                            if (vName == 'org_ein') needsOrgEin = true;
                        }
                    }
                    result.variables.put(tpl.Slug__c.toLowerCase(), names);
                }
            } catch (Exception e) {
                // ignore malformed stored variable metadata
            }
        }
        if (needsOrgEin && Schema.sObjectType.FairMailer_Brand__c.isAccessible()) {
            try {
                List<FairMailer_Brand__c> brands = [
                    SELECT Tax_Id__c
                    FROM FairMailer_Brand__c
                    WHERE Key__c = 'default'
                    LIMIT 1
                ];
                if (!brands.isEmpty() && String.isNotBlank(brands[0].Tax_Id__c)) {
                    result.orgEin = brands[0].Tax_Id__c.trim();
                }
            } catch (Exception ignored) {
                // Optional EIN fallback when Brand Kit is unavailable.
            }
        }
        return result;
    }

    /**
     * Bulk-resolves template merge variables across all recordIds in 1 SOQL query per SObjectType.
     */
    private static Map<Id, Map<String, Object>> preloadRecordVariables(
        List<Request> requests,
        TemplateIndex templates
    ) {
        Set<Id> allRecordIds = new Set<Id>();
        Set<String> allVarNames = new Set<String>();
        for (Request req : requests) {
            if (req == null || String.isBlank(req.templateSlug) || String.isBlank(req.recordId)) continue;
            String slug = req.templateSlug.trim().toLowerCase();
            List<String> needed = templates.variables.get(slug);
            if (needed == null || needed.isEmpty()) continue;
            try {
                allRecordIds.add(Id.valueOf(req.recordId.trim()));
                allVarNames.addAll(needed);
            } catch (Exception ignored) {
                // Invalid Record ID is reported per-request during prepareMessage.
            }
        }
        if (allRecordIds.isEmpty() || allVarNames.isEmpty()) {
            return new Map<Id, Map<String, Object>>();
        }
        return FairMailerSchemaService.resolveRecordVariablesBulk(
            allRecordIds,
            new List<String>(allVarNames)
        );
    }

    private static PreparedMessage prepareMessage(
        Request request,
        TemplateIndex templates,
        Map<Id, Map<String, Object>> preResolved,
        Boolean runEnrichment
    ) {
        PreparedMessage out = new PreparedMessage();
        Result result = new Result();
        if (request == null || String.isBlank(request.idempotencyKey) || request.idempotencyKey.length() > 256) {
            out.errorResult = failed(result, 'invalid_request', 'An idempotency key of up to 256 characters is required', false);
            return out;
        }
        if (String.isBlank(request.recipient) || String.isBlank(request.sender)) {
            out.errorResult = failed(result, 'invalid_request', 'Sender and recipient are required.', false);
            return out;
        }
        Boolean hasTemplate = String.isNotBlank(request.templateSlug);
        if (!hasTemplate) {
            if (String.isBlank(request.subject)) {
                out.errorResult = failed(result, 'invalid_request', 'A subject is required when not using a template', false);
                return out;
            }
            if (String.isBlank(request.textBody) && String.isBlank(request.htmlBody)) {
                out.errorResult = failed(result, 'invalid_request', 'A plain text or HTML body is required', false);
                return out;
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
                    out.errorResult = failed(result, 'invalid_request', 'Tags JSON must be a JSON object', false);
                    return out;
                }
                message.put('tags', parsedTags);
            } catch (Exception e) {
                out.errorResult = failed(result, 'invalid_request', 'Invalid Tags JSON: ' + e.getMessage(), false);
                return out;
            }
        }

        if (hasTemplate) {
            String slug = request.templateSlug.trim().toLowerCase();
            if (String.isNotBlank(request.retryPath)) {
                String entity;
                try {
                    entity = Id.valueOf(request.recordId).getSObjectType().getDescribe().getName();
                } catch (Exception e) {
                    out.errorResult = failed(result, 'invalid_request', 'Automation requires a valid record ID.', false);
                    return out;
                }
                if (templates.syncedObjects.get(slug) != entity) {
                    out.errorResult = failed(result, 'template_not_synced', 'Sync the template for this record type first.', false);
                    return out;
                }
            }
            message.put('template_id', slug);

            Map<String, Object> mergedVars = new Map<String, Object>();
            List<String> slugVars = templates.variables.get(slug);
            if (String.isNotBlank(templates.orgEin) && slugVars != null && slugVars.contains('org_ein')) {
                mergedVars.put('org_ein', templates.orgEin);
            }
            if (String.isNotBlank(request.recordId)) {
                List<String> neededVars = templates.variables.get(slug);
                if (neededVars != null && !neededVars.isEmpty()) {
                    try {
                        Id recId = Id.valueOf(request.recordId.trim());
                        Map<String, Object> cached = preResolved != null ? preResolved.get(recId) : null;
                        if (cached != null) {
                            for (String token : neededVars) {
                                if (cached.containsKey(token)) {
                                    mergedVars.put(token, cached.get(token));
                                }
                            }
                        } else {
                            mergedVars.putAll(FairMailerSchemaService.resolveRecordVariables(recId, neededVars));
                        }
                    } catch (Exception e) {
                        out.errorResult = failed(result, 'invalid_request', 'Invalid Record ID for template merge resolution', false);
                        return out;
                    }
                }
            }

            if (String.isNotBlank(request.variablesJson)) {
                try {
                    Object parsedVars = JSON.deserializeUntyped(request.variablesJson);
                    if (!(parsedVars instanceof Map<String, Object>)) {
                        out.errorResult = failed(result, 'invalid_request', 'Template Variables JSON must be a JSON object', false);
                        return out;
                    }
                    mergedVars.putAll((Map<String, Object>) parsedVars);
                } catch (Exception e) {
                    out.errorResult = failed(result, 'invalid_request', 'Invalid Template Variables JSON: ' + e.getMessage(), false);
                    return out;
                }
            }

            String empty = FairMailerDesign.fillEmpty(mergedVars, templates.fields.get(slug));
            if (empty != null) {
                out.errorResult = failed(result, 'missing_variable', 'This email needs ' + empty + ', which is empty.', false);
                return out;
            }
            if (!mergedVars.isEmpty()) {
                message.put('variables', mergedVars);
            }
        }

        if (runEnrichment) {
            try {
                if (String.isNotBlank(request.caseReplyTo)) FairMailerActivity.threadCase(request, message);
            } catch (Exception e) {
                out.errorResult = failed(result, 'invalid_case', 'Check Case access, routing address, threading settings and synced subject.', false);
                return out;
            }
            try {
                FairMailerActivity.enrich(request, message);
            } catch (FairMailerActivity.HeavyException e) {
                out.errorResult = failed(result, NEEDS_BACKGROUND, 'Large attachments are sent in the background.', true);
                return out;
            } catch (Exception e) {
                out.errorResult = failed(result, 'invalid_attachment', 'Check record, file size, permissions, product rows and synced plain text.', false);
                return out;
            }
        }

        if (FairMailerAlerts.keepsContent()) keepCopy(request, message, templates);
        if(request.tracking==true) {
            try {
                if(String.isBlank(request.recordId)||!ccList.isEmpty()||!bccList.isEmpty()||message.containsKey('line_items'))
                    throw new FairMailerTracking.TrackingException('Use one recipient and a record ID without dynamic product rows.');
                Id source=Id.valueOf(request.recordId);
                String html=(String)message.get('html');
                if(hasTemplate) {
                    String slug=request.templateSlug.trim().toLowerCase();
                    FairMailer_Template__c design=templates.designs.get(slug);
                    if(design==null) throw new FairMailerTracking.TrackingException('Sync a local template first.');
                    Map<String,Object> data=(Map<String,Object>)message.remove('variables');
                    if(data==null) data=new Map<String,Object>();
                    message.remove('template_id');
                    if(!message.containsKey('subject')) message.put('subject',FairMailerSequence.mergeFields(design.Subject__c,data,false));
                    if(!message.containsKey('text') && String.isNotBlank(design.Text_Body__c))
                        message.put('text',FairMailerSequence.mergeFields(design.Text_Body__c,data,false));
                    if(String.isBlank(html)) html=FairMailerSequence.mergeFields(design.HTML_Body__c,data,true);
                }
                if(String.isBlank(html)) html=FairMailerTracking.fromText((String)message.get('text'));
                String token=FairMailerTracking.token('transaction|'+source+'|'+request.idempotencyKey+'|'+request.recipient);
                FairMailerTracking t=new FairMailerTracking(token,html);
                message.put('html',t.body);
                request.trackingHash=t.hash;request.clickHash=t.click;request.linkMap=t.linkMap;
            } catch(Exception error) {
                out.errorResult=failed(result,'tracking_unavailable','Check tracking setup, record, template and merge fields.',false);
                return out;
            }
        }
        if (String.isNotBlank(request.retryPath) || String.isNotBlank(request.expectedHash)) {
            out.requestHash = EncodingUtil.convertToHex(Crypto.generateDigest('SHA-256', Blob.valueOf(JSON.serialize(message))));
            if (String.isNotBlank(request.expectedHash) && request.expectedHash != out.requestHash) {
                out.errorResult = failed(result, 'changed_request', 'The original request has changed.', false);
                return out;
            }
        }
        out.payload = message;
        return out;
    }

    /** Plain text only, taken before tracking links are added. Skipped when a large run is short on memory. */
    private static void keepCopy(Request request, Map<String, Object> message, TemplateIndex templates) {
        if (Limits.getHeapSize() > Limits.getLimitHeapSize() * 0.6) return;
        Map<String, Object> data = (Map<String, Object>) message.get('variables');
        FairMailer_Template__c design = String.isBlank(request.templateSlug) ? null
            : templates.designs.get(request.templateSlug.trim().toLowerCase());
        String subject = (String) message.get('subject');
        if (String.isBlank(subject) && design != null) subject = FairMailerActivity.mergeText(design.Subject__c, data);
        String body = request.textBody;
        if (String.isBlank(body)) body = design != null ? FairMailerActivity.mergeText(design.Text_Body__c, data)
            : FairMailerHtml.plain(request.htmlBody);
        request.keptSubject = String.isBlank(subject) ? null : subject.left(255);
        request.keptBody = body == null ? '' : body.left(32000);
    }

    private static Result submitSingle(
        Request request,
        TemplateIndex templates,
        Map<Id, Map<String, Object>> preResolved
    ) {
        addItems(request, templates);
        PreparedMessage prepared = prepareMessage(request, templates, preResolved, true);
        if (prepared.errorResult != null) {
            return prepared.errorResult;
        }
        Result result = new Result();
        result.requestHash = prepared.requestHash;
        FairMailerClient.ApiResponse res = FairMailerClient.sendEmail(prepared.payload, request.idempotencyKey);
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
        private final Boolean warmed;

        public Background(List<Request> requests, Integer attempt) {
            this(requests, attempt, false);
        }

        public Background(List<Request> requests, Integer attempt, Boolean warmed) {
            this.requests = requests;
            this.attempt = attempt;
            this.warmed = warmed == true;
        }

        public void execute(QueueableContext context) {
            Long started = System.currentTimeMillis();
            TemplateIndex templateVars = loadTemplateVariableLists(requests);
            Map<Id, Map<String, Object>> preResolved = preloadRecordVariables(requests, templateVars);
            List<FairMailer_Activity__c> logs = new List<FairMailer_Activity__c>();
            List<Result> results = new List<Result>(new Result[requests.size()]);
            List<Request> remaining = new List<Request>();
            List<Request> again = new List<Request>();
            List<Request> lost = new List<Request>();
            String reason;
            Boolean calloutBlocked = false;
            Boolean nextWarmed = warmed;

            List<Integer> batchableIndices = new List<Integer>();
            List<Integer> singleIndices = new List<Integer>();
            for (Integer idx : orderedIndices(requests)) {
                if (isBatchEligible(requests[idx])) {
                    batchableIndices.add(idx);
                } else {
                    singleIndices.add(idx);
                }
            }
            if (batchableIndices.size() == 1) {
                if (singleIndices.isEmpty()) {
                    singleIndices.add(batchableIndices[0]);
                } else {
                    singleIndices.add(0, batchableIndices[0]);
                }
                batchableIndices.clear();
            }

            if (!batchableIndices.isEmpty()) {
                processBatchable(batchableIndices, requests, templateVars, preResolved, started, results, logs, remaining);
                for (Integer idx : batchableIndices) {
                    Result r = results[idx];
                    if (r != null && !r.accepted && !r.deferred) {
                        if (r.retryable && attempt < 3) {
                            again.add(requests[idx]);
                        } else {
                            lost.add(requests[idx]);
                            reason = r.errorCode;
                        }
                    }
                }
            }

            for (Integer idx : singleIndices) {
                Request request = requests[idx];
                if (calloutBlocked || outOfRoom(started)) {
                    if (calloutBlocked && String.isNotBlank(request.caseReplyTo)) {
                        FairMailerActivity.warmCaseThread(request.recordId);
                    }
                    remaining.add(request);
                    continue;
                }
                Result result = submitSingle(request, templateVars, preResolved);
                if (!warmed && isCaseThreadUncommittedWork(request, result)) {
                    calloutBlocked = true;
                    nextWarmed = true;
                    remaining.add(request);
                    continue;
                }
                logs.add(FairMailerActivity.logEntry(request, result));
                if (result.accepted) continue;
                if (result.retryable && attempt < 3) {
                    again.add(request);
                } else {
                    lost.add(request);
                    reason = result.errorCode;
                }
            }
            FairMailerActivity.logAll(logs);
            if (!lost.isEmpty()) FairMailerAlerts.failures(lost, reason);
            Boolean retrying = remaining.isEmpty() && !again.isEmpty();
            remaining.addAll(again);
            if (!remaining.isEmpty() && !Test.isRunningTest()) {
                System.enqueueJob(new Background(remaining, retrying ? attempt + 1 : attempt, nextWarmed), retrying ? attempt * 2 : 0);
            }
        }
    }
}
