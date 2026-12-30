/**
 * AuraEnabled controller backing the FairMailer Template Studio LWC shell.
 * Always executes FairMailer HTTP callouts BEFORE Salesforce DML to avoid uncommitted-work errors.
 */
public with sharing class FairMailerTemplateController {
    private static final List<String> SAMPLE_OBJECTS = new List<String>{ 'Contact', 'Lead', 'Order', 'Case' };
    private static final Map<String, List<String>> SAMPLE_FIELDS = new Map<String, List<String>>{
        'Contact' => new List<String>{
            'Contact.FirstName', 'Contact.LastName', 'Contact.Name', 'Contact.Email',
            'Contact.Title', 'Contact.Account.Name', 'Contact.Owner.Name'
        },
        'Lead' => new List<String>{
            'Lead.FirstName', 'Lead.LastName', 'Lead.Name', 'Lead.Email',
            'Lead.Company', 'Lead.Status', 'Lead.Title'
        },
        'Order' => new List<String>{
            'Order.OrderNumber', 'Order.Status', 'Order.TotalAmount', 'Order.EffectiveDate',
            'Order.Account.Name', 'Order.BillToContact.FirstName', 'Order.BillToContact.Email'
        },
        'Case' => new List<String>{
            'Case.CaseNumber', 'Case.Subject', 'Case.Status', 'Case.Priority',
            'Case.Contact.FirstName', 'Case.Contact.Email', 'Case.Account.Name'
        }
    };

    private static final Map<String, List<String>> SAMPLE_NEEDS = new Map<String, List<String>>{
        'Contact' => new List<String>{ 'Contact.FirstName' },
        'Lead' => new List<String>{ 'Lead.FirstName' },
        'Order' => new List<String>{
            'Order.OrderNumber', 'Order.TotalAmount', 'Order.EffectiveDate', 'Order.Account.Name', 'Order.BillToContact.FirstName'
        },
        'Case' => new List<String>{
            'Case.CaseNumber', 'Case.Subject', 'Case.Status', 'Case.Priority', 'Case.Contact.FirstName'
        }
    };

    // Copies follow the access checks and sharing of their template, which every caller below passes first.
    private static final String DRAFT = 'Draft';
    private static final String VERSION = 'Version';
    private static final Integer KEEP_VERSIONS = 20;
    /** Subject__c is required, so a draft without one yet holds this. */
    private static final String NO_SUBJECT = '(no subject)';

    @AuraEnabled(cacheable=false)
    public static Map<String, Object> getBootstrapData() {
        checkReadable();
        String vfHost = DomainCreator.getVisualforceHostname(null);
        String vfOrigin = 'https://' + vfHost;
        String vfPageUrl = vfOrigin + '/apex/FairMailerTemplateBuilder';
        String lexOrigin = 'https://' + DomainCreator.getLightningHostname();
        Map<String, String> org = FairMailerDesign.orgInfo();

        return new Map<String, Object>{
            'vfOrigin' => vfOrigin,
            'vfPageUrl' => vfPageUrl,
            'lexOrigin' => lexOrigin,
            'objects' => FairMailerSchemaService.getQueryableObjects(),
            'orgProfile' => FairMailerSchemaService.detectOrgProfile(),
            'templates' => listTemplates(),
            'currentUserEmail' => UserInfo.getUserEmail(),
            'userId' => UserInfo.getUserId(),
            'orgName' => org.get('orgName'),
            'orgAddress' => org.get('orgAddress'),
            'sampleRecord' => loadSampleRecord(),
            'activitySummary' => FairMailerActivity.summary7d()
        };
    }

    /** The newest record that fills every field its starter email shows. A half-empty one would expose raw merge tags. */
    private static Map<String, Object> loadSampleRecord() {
        for (String objApi : SAMPLE_OBJECTS) {
            try {
                List<Map<String, Object>> recs = FairMailerSchemaService.searchRecentRecords(objApi, '');
                if (recs == null || recs.isEmpty()) continue;
                Set<Id> ids = new Set<Id>();
                for (Map<String, Object> rec : recs) ids.add(Id.valueOf((String) rec.get('id')));
                Map<Id, Map<String, Object>> resolved = FairMailerSchemaService.resolveRecordVariablesBulk(ids, SAMPLE_FIELDS.get(objApi));
                for (Map<String, Object> rec : recs) {
                    Map<String, Object> found = resolved.get(Id.valueOf((String) rec.get('id')));
                    if (found == null) continue;
                    Map<String, String> values = new Map<String, String>();
                    for (String k : found.keySet()) {
                        if (found.get(k) != null && String.isNotBlank(String.valueOf(found.get(k)))) values.put(k, String.valueOf(found.get(k)));
                    }
                    if (!values.keySet().containsAll(SAMPLE_NEEDS.get(objApi))) continue;
                    return new Map<String, Object>{
                        'objectApiName' => objApi,
                        'id' => rec.get('id'),
                        'label' => rec.get('label'),
                        'values' => values
                    };
                }
            } catch (Exception ignored) {
                // Skip inaccessible or unqueryable object and try the next candidate.
            }
        }
        return null;
    }

    @AuraEnabled(cacheable=false)
    public static List<Map<String, Object>> listTemplates() {
        checkReadable();
        List<FairMailer_Template__c> records = [
            SELECT
                Id,
                Name,
                Slug__c,
                Subject__c,
                Preheader__c,
                Target_Object__c,
                Design_JSON__c,
                HTML_Body__c,
                Text_Body__c,
                Variables_JSON__c,
                Fields_JSON__c,
                Sync_Status__c,
                Last_Synced_At__c,
                Last_Sync_Error__c,
                LastModifiedDate
            FROM FairMailer_Template__c
            ORDER BY LastModifiedDate DESC
            LIMIT 200
        ];
        // Drafts can be large, so the list only says which templates have one.
        Set<Id> changed = new Set<Id>();
        for (FairMailer_Template_Version__c copy : [
            SELECT Template__c FROM FairMailer_Template_Version__c
            WHERE Kind__c = :DRAFT AND Template__c IN :records
        ]) changed.add(copy.Template__c);
        List<Map<String, Object>> out = new List<Map<String, Object>>();
        for (FairMailer_Template__c rec : records) {
            out.add(toClientMap(rec, changed.contains(rec.Id)));
        }
        return out;
    }

    @AuraEnabled(cacheable=false)
    public static List<FairMailerSchemaService.ObjectOption> searchObjects(String searchTerm) {
        return FairMailerSchemaService.searchQueryableObjects(searchTerm);
    }

    @AuraEnabled(cacheable=false)
    public static List<Map<String, Object>> getObjectFields(String objectApiName) {
        return FairMailerSchemaService.getMergeFields(objectApiName);
    }

    @AuraEnabled(cacheable=false)
    public static List<Map<String, Object>> searchRecentRecords(String objectApiName, String searchTerm) {
        return FairMailerSchemaService.searchRecentRecords(objectApiName, searchTerm);
    }

    @AuraEnabled(cacheable=false)
    public static Map<String, Object> previewRecordVariables(String recordId, List<String> variableNames) {
        if (String.isBlank(recordId)) {
            return new Map<String, Object>();
        }
        try {
            Id recId = Id.valueOf(recordId.trim());
            return FairMailerSchemaService.resolveRecordVariables(recId, variableNames);
        } catch (Exception e) {
            throw new AuraHandledException('Invalid Salesforce Record ID.');
        }
    }

    @AuraEnabled(cacheable=false)
    public static Map<String, Object> saveTemplate(String payloadJson) {
        if (String.isBlank(payloadJson)) {
            throw new AuraHandledException('Template payload is required.');
        }
        Map<String, Object> input = (Map<String, Object>) JSON.deserializeUntyped(payloadJson);
        String recordId = (String) input.get('id');
        String name = ((String) input.get('name')) != null ? ((String) input.get('name')).trim() : '';
        String slug = ((String) input.get('slug')) != null ? ((String) input.get('slug')).trim().toLowerCase() : '';
        String subject = ((String) input.get('subject')) != null ? ((String) input.get('subject')).trim() : '';
        String preheader = (String) input.get('preheader');
        String targetObject = (String) input.get('targetObject');
        String designJson = (String) input.get('designJson');
        String htmlBody = (String) input.get('html');
        String textBody = (String) input.get('text');
        Boolean syncToFairMailer = input.get('syncToFairMailer') == true;
        Boolean draftOnly = input.get('draft') == true;
        Object fields = input.get('fields');
        List<Object> varsRaw = (List<Object>) input.get('variables');

        if (draftOnly && String.isBlank(subject)) subject = NO_SUBJECT;
        if (String.isBlank(name) || String.isBlank(slug) || String.isBlank(subject)) {
            throw new AuraHandledException('Template name, slug, and subject are required.');
        }

        // Check existing record (SOQL only — safe before callout)
        FairMailer_Template__c existing = findExisting(recordId, slug);
        if (existing == null && !Schema.sObjectType.FairMailer_Template__c.isCreateable()) {
            throw new AuraHandledException('You do not have permission to create FairMailer Templates.');
        }
        if (existing != null && !Schema.sObjectType.FairMailer_Template__c.isUpdateable()) {
            throw new AuraHandledException('You do not have permission to update FairMailer Templates.');
        }
        if (existing != null && String.isBlank(recordId)) {
            throw new AuraHandledException('Another template already uses the ID ' + slug + '.');
        }

        // Emails in use change only when someone publishes. Everything before that is kept beside them.
        if (isReleased(existing) && (draftOnly || (existing.Sync_Status__c == 'Synced' && !syncToFairMailer))) {
            keepDraft(existing.Id, input);
            return toClientMap(reload(existing.Id), true);
        }

        // Execute FairMailer HTTP callout FIRST before any Salesforce DML
        String nextSyncStatus = 'Local';
        Datetime nextSyncedAt = existing != null ? existing.Last_Synced_At__c : null;
        String nextSyncError = null;

        if (syncToFairMailer) {
            Map<String, Object> remotePayload = new Map<String, Object>{
                'id' => slug,
                'name' => name,
                'subject' => subject,
                'html' => htmlBody != null ? htmlBody : '',
                'text' => textBody != null ? textBody : ''
            };
            Boolean preferPatch = existing != null && existing.Sync_Status__c == 'Synced';
            FairMailerClient.ApiResponse syncRes = FairMailerClient.upsertTemplate(
                slug,
                remotePayload,
                preferPatch
            );
            if (syncRes.ok) {
                nextSyncStatus = 'Synced';
                nextSyncedAt = Datetime.now();
                nextSyncError = null;
            } else {
                nextSyncStatus = 'Error';
                String msg = String.isNotBlank(syncRes.errorMessage)
                    ? syncRes.errorMessage
                    : syncRes.errorCode;
                if (syncRes.statusCode == 403 && !new Set<String>{ 'wrong_app', 'app_plan_required' }.contains(syncRes.errorCode)) {
                    msg = 'Forbidden: syncing templates requires a FairMailer API key with manage scope.';
                }
                nextSyncError = msg != null && msg.length() > 250 ? msg.substring(0, 250) : msg;
            }
        }

        // The version people already receive stays as it is. The new one waits as a draft.
        if (nextSyncStatus == 'Error' && isReleased(existing)) {
            keepDraft(existing.Id, input);
            Map<String, Object> kept = toClientMap(reload(existing.Id), true);
            kept.put('publishError', nextSyncError);
            return kept;
        }
        Boolean released = !draftOnly && nextSyncStatus != 'Error';

        Id before = existing != null ? existing.Id : null;
        if (released && isReleased(existing)) keepFirstVersion(existing);
        FairMailer_Template__c rec = existing != null ? new FairMailer_Template__c(Id = before) : new FairMailer_Template__c();
        rec.Name = name.length() > 80 ? name.substring(0, 80) : name;
        rec.Slug__c = slug;
        rec.Subject__c = subject.length() > 255 ? subject.substring(0, 255) : subject;
        rec.Preheader__c = String.isNotBlank(preheader) && preheader.length() > 255
            ? preheader.substring(0, 255)
            : preheader;
        rec.Target_Object__c = targetObject;
        rec.Design_JSON__c = designJson;
        rec.HTML_Body__c = htmlBody;
        // Plain text is what every sending path needs, so a draft without it cannot go out.
        rec.Text_Body__c = released ? textBody : null;
        rec.Fields_JSON__c = fields instanceof Map<String, Object> ? JSON.serialize(fields) : null;
        rec.Variables_JSON__c = JSON.serialize(varsRaw != null ? varsRaw : new List<Object>());
        rec.Sync_Status__c = nextSyncStatus;
        rec.Last_Synced_At__c = nextSyncedAt;
        rec.Last_Sync_Error__c = nextSyncError;

        upsert rec;

        if (released) {
            dropDraft(rec.Id);
            insert copyOf(rec.Id, VERSION, input);
            trimVersions(rec.Id);
        }
        return toClientMap(reload(rec.Id), false);
    }

    /** The unpublished changes, if any, and the list of earlier versions without their designs. */
    @AuraEnabled(cacheable=false)
    public static Map<String, Object> templateHistory(String recordId) {
        checkReadable();
        List<Object> versions = new List<Object>();
        for (FairMailer_Template_Version__c copy : [
            SELECT Id, CreatedDate, CreatedBy.Name FROM FairMailer_Template_Version__c
            WHERE Template__c = :recordId AND Kind__c = :VERSION
            ORDER BY Name DESC LIMIT :KEEP_VERSIONS
        ]) {
            versions.add(new Map<String, Object>{
                'id' => copy.Id,
                'savedAt' => copy.CreatedDate.formatGmt('yyyy-MM-dd\'T\'HH:mm:ss\'Z\''),
                'savedBy' => copy.CreatedBy.Name
            });
        }
        List<FairMailer_Template_Version__c> drafts = [
            SELECT Design_JSON__c, Details_JSON__c FROM FairMailer_Template_Version__c
            WHERE Template__c = :recordId AND Kind__c = :DRAFT LIMIT 1
        ];
        return new Map<String, Object>{
            'draft' => drafts.isEmpty() ? null : contentOf(drafts[0]),
            'versions' => versions
        };
    }

    @AuraEnabled(cacheable=false)
    public static Map<String, Object> readTemplateVersion(String versionId) {
        checkReadable();
        List<FairMailer_Template_Version__c> found = [
            SELECT Design_JSON__c, Details_JSON__c FROM FairMailer_Template_Version__c
            WHERE Id = :versionId AND Kind__c = :VERSION LIMIT 1
        ];
        if (found.isEmpty()) throw new AuraHandledException('This version is no longer available.');
        return contentOf(found[0]);
    }

    @AuraEnabled(cacheable=false)
    public static Map<String, Object> discardTemplateDraft(String recordId) {
        checkReadable();
        if (!Schema.sObjectType.FairMailer_Template__c.isUpdateable()) {
            throw new AuraHandledException('You do not have permission to update FairMailer Templates.');
        }
        dropDraft(Id.valueOf(recordId));
        return toClientMap(reload(Id.valueOf(recordId)), false);
    }

    /** Released templates may be in a running Flow, sequence or campaign. */
    private static Boolean isReleased(FairMailer_Template__c rec) {
        return rec != null && (rec.Sync_Status__c == 'Synced' || String.isNotBlank(rec.Text_Body__c));
    }

    private static FairMailer_Template_Version__c copyOf(Id templateId, String kind, Map<String, Object> input) {
        Map<String, Object> details = new Map<String, Object>();
        for (String key : new List<String>{ 'name', 'subject', 'preheader', 'targetObject' }) {
            details.put(key, input.get(key) != null ? String.valueOf(input.get(key)) : '');
        }
        return new FairMailer_Template_Version__c(
            Template__c = templateId,
            Kind__c = kind,
            Design_JSON__c = (String) input.get('designJson'),
            Details_JSON__c = JSON.serialize(details)
        );
    }

    private static Map<String, Object> contentOf(FairMailer_Template_Version__c copy) {
        Map<String, Object> out = (Map<String, Object>) JSON.deserializeUntyped(copy.Details_JSON__c);
        out.put('designJson', copy.Design_JSON__c);
        return out;
    }

    private static void keepDraft(Id templateId, Map<String, Object> input) {
        List<FairMailer_Template_Version__c> drafts = [
            SELECT Id FROM FairMailer_Template_Version__c
            WHERE Template__c = :templateId AND Kind__c = :DRAFT LIMIT 1
        ];
        FairMailer_Template_Version__c next = copyOf(templateId, DRAFT, input);
        if (drafts.isEmpty()) {
            insert next;
            return;
        }
        drafts[0].Design_JSON__c = next.Design_JSON__c;
        drafts[0].Details_JSON__c = next.Details_JSON__c;
        update drafts;
    }

    private static void dropDraft(Id templateId) {
        delete [
            SELECT Id FROM FairMailer_Template_Version__c
            WHERE Template__c = :templateId AND Kind__c = :DRAFT
        ];
    }

    /** Templates published before versions existed keep the copy that is about to be replaced. */
    private static void keepFirstVersion(FairMailer_Template__c current) {
        if (String.isBlank(current.Design_JSON__c) || [
            SELECT COUNT() FROM FairMailer_Template_Version__c
            WHERE Template__c = :current.Id AND Kind__c = :VERSION
        ] > 0) return;
        insert copyOf(current.Id, VERSION, new Map<String, Object>{
            'name' => current.Name,
            'subject' => current.Subject__c,
            'preheader' => current.Preheader__c,
            'targetObject' => current.Target_Object__c,
            'designJson' => current.Design_JSON__c
        });
    }

    private static void trimVersions(Id templateId) {
        List<FairMailer_Template_Version__c> all = [
            SELECT Id FROM FairMailer_Template_Version__c
            WHERE Template__c = :templateId AND Kind__c = :VERSION ORDER BY Name DESC
        ];
        List<FairMailer_Template_Version__c> old = new List<FairMailer_Template_Version__c>();
        for (Integer i = KEEP_VERSIONS; i < all.size(); i++) old.add(all[i]);
        delete old;
    }

    private static FairMailer_Template__c reload(Id templateId) {
        return [
            SELECT
                Id,
                Name,
                Slug__c,
                Subject__c,
                Preheader__c,
                Target_Object__c,
                Design_JSON__c,
                HTML_Body__c,
                Text_Body__c,
                Variables_JSON__c,
                Fields_JSON__c,
                Sync_Status__c,
                Last_Synced_At__c,
                Last_Sync_Error__c,
                LastModifiedDate
            FROM FairMailer_Template__c
            WHERE Id = :templateId
            LIMIT 1
        ];
    }

    @AuraEnabled(cacheable=false)
    public static Map<String, Object> deleteTemplate(String recordId, String slug, Boolean deleteRemote) {
        if (!Schema.sObjectType.FairMailer_Template__c.isDeletable()) {
            throw new AuraHandledException('You do not have permission to delete FairMailer Templates.');
        }

        // Callout BEFORE DML
        if (deleteRemote == true && String.isNotBlank(slug)) {
            FairMailerClient.deleteTemplate(slug.trim().toLowerCase());
        }

        FairMailer_Template__c rec = findExisting(recordId, slug);
        if (rec != null) {
            delete rec;
        }
        return new Map<String, Object>{ 'deleted' => true };
    }

    @AuraEnabled(cacheable=false)
    public static Map<String, Object> importRemoteTemplates() {
        checkReadable();
        if (!Schema.sObjectType.FairMailer_Template__c.isCreateable()) {
            throw new AuraHandledException('You do not have permission to create FairMailer Templates.');
        }

        // Callout BEFORE DML
        FairMailerClient.ApiResponse res = FairMailerClient.listTemplates();
        if (!res.ok) {
            String err = res.statusCode == 403
                ? 'Importing templates requires a FairMailer API key with manage or read scope.'
                : (String.isNotBlank(res.errorMessage) ? res.errorMessage : 'Failed to fetch templates from FairMailer.');
            return new Map<String, Object>{
                'importedCount' => 0,
                'totalRemote' => 0,
                'templates' => listTemplates(),
                'error' => err
            };
        }

        List<Object> remoteItems = res.body != null && res.body.get('data') instanceof List<Object>
            ? (List<Object>) res.body.get('data')
            : new List<Object>();

        Set<String> existingSlugs = new Set<String>();
        for (FairMailer_Template__c t : [SELECT Slug__c FROM FairMailer_Template__c LIMIT 500]) {
            if (String.isNotBlank(t.Slug__c)) {
                existingSlugs.add(t.Slug__c.toLowerCase());
            }
        }

        List<FairMailer_Template__c> toInsert = new List<FairMailer_Template__c>();
        for (Object rawItem : remoteItems) {
            if (!(rawItem instanceof Map<String, Object>)) continue;
            Map<String, Object> item = (Map<String, Object>) rawItem;
            String slug = (String) item.get('id');
            if (String.isBlank(slug) || existingSlugs.contains(slug.toLowerCase())) continue;

            String tName = (String) item.get('name');
            String tSubj = (String) item.get('subject');
            String tHtml = (String) item.get('html');
            String tText = (String) item.get('text');
            List<Object> tVars = (List<Object>) item.get('variables');

            FairMailer_Template__c rec = new FairMailer_Template__c();
            rec.Name = String.isNotBlank(tName) ? (tName.length() > 80 ? tName.substring(0, 80) : tName) : slug;
            rec.Slug__c = slug.toLowerCase();
            rec.Subject__c = String.isNotBlank(tSubj) ? tSubj : slug;
            rec.HTML_Body__c = tHtml;
            rec.Text_Body__c = tText;
            rec.Variables_JSON__c = JSON.serialize(tVars != null ? tVars : new List<Object>());
            rec.Sync_Status__c = 'Synced';
            rec.Last_Synced_At__c = Datetime.now();
            toInsert.add(rec);
        }

        if (!toInsert.isEmpty()) {
            insert toInsert;
        }

        return new Map<String, Object>{
            'importedCount' => toInsert.size(),
            'totalRemote' => remoteItems.size(),
            'templates' => listTemplates()
        };
    }

    @AuraEnabled(cacheable=false)
    public static Map<String, Object> sendTestEmail(String payloadJson) {
        if (String.isBlank(payloadJson)) {
            throw new AuraHandledException('Test email payload is required.');
        }
        Map<String, Object> input = (Map<String, Object>) JSON.deserializeUntyped(payloadJson);
        String delivery = (String) input.get('delivery');
        Boolean confirmed = input.get('confirmed') == true;
        Boolean simulate = delivery == 'test';
        Boolean onboarding = delivery == 'onboarding';

        // Only a deliberate confirmed live/onboarding send may use the real delivery endpoint.
        if (!simulate && ((!onboarding && delivery != 'live') || !confirmed)) {
            return new Map<String, Object>{ 'accepted' => false, 'errorCode' => 'confirmation_required' };
        }

        String fromEmail;
        String toEmail;
        if (onboarding) {
            // Strictly hardcode onboarding sender and current user's inbox; never trust client addresses.
            fromEmail = 'onboarding@fairmailer.com';
            toEmail = UserInfo.getUserEmail();
        } else {
            fromEmail = (String) input.get('fromEmail');
            toEmail = (String) input.get('toEmail');
        }

        String subject = (String) input.get('subject');
        String htmlBody = (String) input.get('html');
        String textBody = (String) input.get('text');

        if (String.isBlank(fromEmail) || String.isBlank(toEmail)) {
            return new Map<String, Object>{
                'accepted' => false,
                'errorCode' => 'invalid_request',
                'errorMessage' => 'From and To email addresses are required.'
            };
        }

        Map<String, Object> message = new Map<String, Object>{
            'from' => fromEmail.trim(),
            'to' => toEmail.trim(),
            'subject' => String.isNotBlank(subject) ? subject : 'FairMailer test email'
        };
        if (String.isNotBlank(htmlBody)) message.put('html', htmlBody);
        if (String.isNotBlank(textBody)) message.put('text', textBody);

        String idemKey = (onboarding ? 'sf-onboarding-' : 'sf-test-') + String.valueOf(Datetime.now().getTime());
        FairMailerClient.ApiResponse res = simulate
            ? FairMailerClient.request('POST', '/v1/emails/test', message,
                new Map<String, String>{ 'Idempotency-Key' => idemKey }, new Set<Integer>{ 202 })
            : FairMailerClient.sendEmail(message, idemKey);
        if (res.ok) {
            return new Map<String, Object>{
                'accepted' => true,
                'emailId' => res.body != null ? (String) res.body.get('id') : null
            };
        }
        return new Map<String, Object>{
            'accepted' => false,
            'errorCode' => res.errorCode,
            'errorMessage' => res.errorMessage
        };
    }

    @AuraEnabled(cacheable=false)
    public static Map<String, Object> checkConnection() {
        FairMailerClient.ApiResponse usageRes = FairMailerClient.getUsage();
        if (!usageRes.ok || usageRes.body == null) {
            Boolean otherApp = usageRes.errorCode == 'wrong_app';
            Boolean noPlan = usageRes.errorCode == 'app_plan_required';
            Boolean credentialIssue = usageRes.errorMessage != null && usageRes.errorMessage.toLowerCase().contains('credential');
            return new Map<String, Object>{
                'connected' => false,
                'domains' => new List<Object>(),
                'needsManageScope' => usageRes.statusCode == 403 && !otherApp && !noPlan,
                'issue' => otherApp ? 'wrong_app' : noPlan ? 'plan' : usageRes.statusCode == 401 ? 'invalid' :
                    usageRes.statusCode == 403 ? 'access' :
                    credentialIssue ? 'credential' : 'unavailable',
                'statusCode' => usageRes.statusCode,
                'accessUrl' => credentialIssue ? accessUrl() : null
            };
        }

        List<Map<String, Object>> domains = new List<Map<String, Object>>();
        FairMailerClient.ApiResponse domRes = FairMailerClient.listDomains();
        if (domRes.ok && domRes.body != null && domRes.body.get('data') instanceof List<Object>) {
            for (Object dObj : (List<Object>) domRes.body.get('data')) {
                if (dObj instanceof Map<String, Object>) {
                    Map<String, Object> dm = (Map<String, Object>) dObj;
                    Object domainName = dm.get('domain') != null ? dm.get('domain') :
                        dm.get('name') != null ? dm.get('name') : dm.get('id');
                    if (domainName == null || dm.get('disabled') == true) continue;
                    if (usageRes.body.get('key_domain') != null && usageRes.body.get('key_domain') != '' &&
                        usageRes.body.get('key_domain') != domainName) continue;
                    domains.add(new Map<String, Object>{
                        'domain' => domainName,
                        'status' => dm.get('verified') == true ? 'verified' : dm.get('status')
                    });
                }
            }
        }

        return new Map<String, Object>{
            'connected' => true,
            'keyKind' => usageRes.body.get('key_kind'),
            'keyScope' => usageRes.body.get('key_scope'),
            'needsManageScope' => usageRes.body.get('key_scope') == 'read',
            'domainsChecked' => domRes.ok && domRes.body != null && domRes.body.get('data') instanceof List<Object>,
            'plan' => usageRes.body != null ? usageRes.body.get('plan') : null,
            'remaining' => usageRes.body != null ? usageRes.body.get('remaining') : null,
            'limit' => usageRes.body != null ? usageRes.body.get('limit') : null,
            'domains' => domains
        };
    }

    /** Setup page that assigns FairMailer Admin Full. Null once this user can already use the credential. */
    @TestVisible
    private static String accessUrl() {
        Id actor = UserInfo.getUserId();
        if ([SELECT COUNT() FROM PermissionSetAssignment WHERE AssigneeId = :actor AND
            (PermissionSet.Name = 'FairMailer_Connect' OR PermissionSetGroup.DeveloperName = 'FairMailer_Admin_Full')] > 0) return null;
        List<PermissionSetGroup> found = [SELECT Id FROM PermissionSetGroup WHERE DeveloperName = 'FairMailer_Admin_Full' LIMIT 1];
        return found.isEmpty() ? null :
            'https://' + DomainCreator.getLightningHostname() + '/lightning/setup/PermSetGroups/page?address=%2F' + found[0].Id;
    }

    private static void checkReadable() {
        if (!Schema.sObjectType.FairMailer_Template__c.isAccessible()) {
            throw new AuraHandledException(
                'Missing access to FairMailer Templates. Assign the FairMailer Admin permission set.'
            );
        }
    }

    private static FairMailer_Template__c findExisting(String recordId, String slug) {
        if (String.isNotBlank(recordId)) {
            List<FairMailer_Template__c> byId = [
                SELECT Id, Name, Slug__c, Subject__c, Preheader__c, Target_Object__c, Design_JSON__c, Text_Body__c,
                    Sync_Status__c, Last_Synced_At__c
                FROM FairMailer_Template__c
                WHERE Id = :recordId
                LIMIT 1
            ];
            if (!byId.isEmpty()) return byId[0];
        }
        if (String.isNotBlank(slug)) {
            List<FairMailer_Template__c> bySlug = [
                SELECT Id, Name, Slug__c, Subject__c, Preheader__c, Target_Object__c, Design_JSON__c, Text_Body__c,
                    Sync_Status__c, Last_Synced_At__c
                FROM FairMailer_Template__c
                WHERE Slug__c = :slug
                LIMIT 1
            ];
            if (!bySlug.isEmpty()) return bySlug[0];
        }
        return null;
    }

    private static Map<String, Object> toClientMap(FairMailer_Template__c rec, Boolean hasDraft) {
        List<Object> vars = new List<Object>();
        if (String.isNotBlank(rec.Variables_JSON__c)) {
            try {
                Object parsed = JSON.deserializeUntyped(rec.Variables_JSON__c);
                if (parsed instanceof List<Object>) {
                    vars = (List<Object>) parsed;
                }
            } catch (Exception e) {
                vars = new List<Object>();
            }
        }
        return new Map<String, Object>{
            'id' => rec.Id,
            'name' => rec.Name,
            'slug' => rec.Slug__c,
            'subject' => rec.Subject__c == NO_SUBJECT ? '' : rec.Subject__c,
            'released' => isReleased(rec),
            'hasDraft' => hasDraft,
            'preheader' => rec.Preheader__c != null ? rec.Preheader__c : '',
            'targetObject' => rec.Target_Object__c != null ? rec.Target_Object__c : '',
            'designJson' => rec.Design_JSON__c != null ? rec.Design_JSON__c : '',
            'html' => rec.HTML_Body__c != null ? rec.HTML_Body__c : '',
            'text' => rec.Text_Body__c != null ? rec.Text_Body__c : '',
            'variables' => vars,
            'syncStatus' => String.isNotBlank(rec.Sync_Status__c) ? rec.Sync_Status__c : 'Local',
            'lastSyncedAt' => rec.Last_Synced_At__c != null ? rec.Last_Synced_At__c.formatGmt('yyyy-MM-dd\'T\'HH:mm:ss\'Z\'') : null,
            'lastSyncError' => rec.Last_Sync_Error__c,
            'lastModifiedDate' => rec.LastModifiedDate != null ? rec.LastModifiedDate.formatGmt('yyyy-MM-dd\'T\'HH:mm:ss\'Z\'') : null
        };
    }
}
