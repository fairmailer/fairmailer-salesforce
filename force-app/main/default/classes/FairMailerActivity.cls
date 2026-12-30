public with sharing class FairMailerActivity {
    /** The FairMailer API accepts 1.5 MB in up to 5 files. Larger mail needs the memory of a background job. */
    private static final Integer MAX_ATTACHMENT_BYTES = 1572864;
    private static final Integer FOREGROUND_BYTES = 700000;
    private static final Integer MAX_FILES = 5;
    private static final String EMAIL_PATTERN = '[^\\s@<>,;]+@[^\\s@<>,;]+\\.[^\\s@<>,;]+';
    public class HeavyException extends Exception {}
    // Contact to show next to the logged record on the timeline, by event key.
    private static Map<String,Id> contactByKey=new Map<String,Id>();

    private static List<Map<String,String>> people(Id source,String entity) {
        List<Map<String,String>> out=new List<Map<String,String>>();
        Set<String> seen=new Set<String>();
        try {
            if (entity=='Opportunity') {
                for (OpportunityContactRole r:[SELECT Role,Contact.Name,Contact.Email FROM OpportunityContactRole WHERE OpportunityId=:source
                    AND Contact.Email!=null AND Contact.HasOptedOutOfEmail=false WITH USER_MODE ORDER BY IsPrimary DESC, CreatedDate LIMIT 20])
                    if (seen.add(r.Contact.Email.toLowerCase())) out.add(new Map<String,String>{'name'=>r.Contact.Name,'email'=>r.Contact.Email,'role'=>r.Role});
            } else if (entity=='Account') {
                for (Contact c:[SELECT Name,Email,Title FROM Contact WHERE AccountId=:source AND Email!=null AND HasOptedOutOfEmail=false
                    WITH USER_MODE ORDER BY LastActivityDate DESC NULLS LAST, Name LIMIT 20])
                    if (seen.add(c.Email.toLowerCase())) out.add(new Map<String,String>{'name'=>c.Name,'email'=>c.Email,'role'=>c.Title});
            }
        } catch(Exception ignored) { /* Suggestions are optional. */ }
        return out;
    }
    private static void checkRecord(Id source) {
        if (source == null) throw new AuraHandledException('Open a Salesforce record first.');
        String entity = source.getSObjectType().getDescribe().getName();
        List<SObject> rows = Database.query('SELECT Id FROM '+entity+' WHERE Id = :source WITH USER_MODE');
        if (rows.isEmpty()) throw new AuraHandledException('Record unavailable.');
    }

    @AuraEnabled
    public static Map<String,Object> load(Id source) {
        checkRecord(source);
        String entity = source.getSObjectType().getDescribe().getName();
        String ref = String.valueOf(source);
        String recipient = '';
        String guessedField = FairMailerSchemaService.guessRecipientFieldPath(entity);
        if (String.isNotBlank(guessedField)) {
            recipient = (String)FairMailerSchemaService.resolveRecordVariables(source, new List<String>{entity+'.'+guessedField}).get(entity+'.'+guessedField);
        }
        if (entity=='Case') {
            if (String.isBlank(recipient))
                recipient=(String)FairMailerSchemaService.resolveRecordVariables(source,new List<String>{'SuppliedEmail'}).get('SuppliedEmail');
            // Persist the Case Lightning threading token before any future callout transaction.
            warmCaseThread(ref);
        }
        if (entity=='Opportunity' && String.isBlank(recipient)) recipient=primaryContact(source);
        List<SObject> templates = [SELECT Id, Name, Slug__c, Sync_Status__c
            FROM FairMailer_Template__c WHERE Target_Object__c = :entity OR Target_Object__c = null
            WITH USER_MODE ORDER BY LastModifiedDate DESC LIMIT 100];
        List<ContentDocumentLink> files = [SELECT ContentDocument.Title,ContentDocument.FileExtension,ContentDocument.ContentSize,ContentDocument.LatestPublishedVersionId
            FROM ContentDocumentLink WHERE LinkedEntityId = :source WITH USER_MODE ORDER BY ContentDocument.LastModifiedDate DESC LIMIT 50];
        String defaultSender = '';
        try {
            if (Schema.sObjectType.FairMailer_Brand__c.isAccessible() &&
                Schema.sObjectType.FairMailer_Brand__c.fields.Default_Sender__c.isAccessible()) {
                List<FairMailer_Brand__c> brands = [SELECT Default_Sender__c FROM FairMailer_Brand__c
                    WHERE Key__c = 'default' WITH USER_MODE LIMIT 1];
                if (!brands.isEmpty() && String.isNotBlank(brands[0].Default_Sender__c)) {
                    defaultSender = brands[0].Default_Sender__c;
                }
            }
        } catch (Exception ignored) {
            // Optional default sender; never block record activity load.
        }
        return new Map<String,Object>{
            'recipient'=>recipient, 'defaultSender'=>defaultSender, 'templates'=>templates, 'files'=>files, 'entity'=>entity,
            'people'=>people(source,entity), 'signature'=>FairMailerHtml.signature(),
            'history'=>[SELECT Id, Recipient__c, Subject__c, Body__c, EmailId__c, Status__c, Template__c, CreatedDate, Scheduled__c
                FROM FairMailer_Activity__c WHERE RecordId__c = :ref WITH USER_MODE ORDER BY CreatedDate DESC LIMIT 30]
        };
    }

    @AuraEnabled
    public static String refreshStatus(Id source, Id activityId) {
        checkRecord(source);
        String ref = String.valueOf(source);
        FairMailer_Activity__c entry = [SELECT Id, EmailId__c FROM FairMailer_Activity__c
            WHERE Id = :activityId AND RecordId__c = :ref WITH USER_MODE];
        if (String.isBlank(entry.EmailId__c) || !Pattern.matches('em_[a-zA-Z0-9_-]+',entry.EmailId__c))
            throw new AuraHandledException('No provider ID to check.');
        FairMailerClient.ApiResponse res = FairMailerClient.request('GET','/v1/emails/'+entry.EmailId__c,null,null,new Set<Integer>{200});
        if (!res.ok || res.body == null || res.body.get('status') == null)
            throw new AuraHandledException('Status unavailable. Check read access and log retention.');
        String status = (String)res.body.get('status');
        if (res.body.get('sandbox') == true) status = 'Test · '+status;
        FairMailer_Activity__c changed = new FairMailer_Activity__c(Id=entry.Id,Status__c=status);
        update as user changed;
        return status;
    }

    public static FairMailer_Activity__c logEntry(FairMailerSendEmail.Request req, FairMailerSendEmail.Result result) {
        if ((String.isBlank(req.recordId) && String.isBlank(req.logRecordId)) || String.isBlank(req.idempotencyKey)) return null;
        Id source,shown;
        try {
            source=Id.valueOf(String.isBlank(req.recordId)?req.logRecordId:req.recordId);
            shown=String.isBlank(req.logRecordId)?source:Id.valueOf(req.logRecordId.trim());
        } catch(Exception ignored) { return null; }
        String digest = EncodingUtil.convertToHex(Crypto.generateDigest('SHA-256',
            Blob.valueOf(UserInfo.getUserId()+'|'+source+'|'+req.idempotencyKey)));
        String retryInfo;
        if (result.retryable && String.isNotBlank(result.requestHash) && String.isNotBlank(req.templateSlug) &&
            req.idempotencyKey.startsWith(req.recordId+'-'+req.templateSlug) &&
            Pattern.matches('[A-Za-z0-9_-]+(?:-[0-9: .Z/-]+)?',req.idempotencyKey) &&
            req.retryPath!=null && Pattern.matches('[A-Za-z]\\w*(\\.\\w+){0,2}',req.retryPath)) {
            retryInfo=JSON.serialize(new Map<String,String>{'path'=>req.retryPath,'sender'=>req.sender,
                'tracking'=>String.valueOf(req.tracking==true),'caseReplyTo'=>req.caseReplyTo,'key'=>req.idempotencyKey,'digest'=>result.requestHash,'record'=>String.valueOf(source)});
            if (retryInfo.length()>1500) retryInfo=null;
        }
        FairMailer_Activity__c entry=new FairMailer_Activity__c(RetryInfo__c=retryInfo,
            ErrorCode__c=result.errorCode!=null && Pattern.matches('[a-zA-Z0-9_-]{1,100}',result.errorCode)?result.errorCode:null,
            RecordId__c=String.valueOf(shown), EventKey__c=digest,
            Template__c=req.templateSlug, EmailId__c=result.emailId, Scheduled__c=req.scheduledAt,
            Status__c=result.accepted ? (String.isBlank(req.scheduledAt)?'queued':'scheduled') :
                (result.retryable?'retryable':'failed'));
        if(req.tracking==true && result.accepted) {
            entry.TrackingHash__c=req.trackingHash;
            entry.ClickHash__c=req.clickHash;
            entry.LinkMap__c=req.linkMap;
        }
        if(result.accepted && req.keptBody!=null) {
            entry.Subject__c=req.keptSubject;
            entry.Body__c=req.keptBody;
            entry.Recipient__c=(req.recipient+(String.isBlank(req.cc)?'':', '+req.cc)).left(255);
        }
        if(shown!=source && source.getSObjectType()==Contact.SObjectType) contactByKey.put(digest,source);
        return entry;
    }
    public static void logAll(List<FairMailer_Activity__c> items) {
        Map<String,FairMailer_Activity__c> uniqueRows = new Map<String,FairMailer_Activity__c>();
        for (FairMailer_Activity__c row : items) {
            if (row == null) continue;
            FairMailer_Activity__c previous = uniqueRows.get(row.EventKey__c);
            if (previous == null || String.isBlank(previous.EmailId__c)) uniqueRows.put(row.EventKey__c,row);
        }
        if (uniqueRows.isEmpty()) return;
        // A log failure must not turn an already accepted email into another send.
        try {
            // Replaying a request must preserve the provider ID and any refreshed delivery status.
            if (Limits.getQueries() >= Limits.getLimitQueries()) return;
            Set<String> keys = uniqueRows.keySet();
            for (FairMailer_Activity__c saved : [SELECT EventKey__c, EmailId__c FROM FairMailer_Activity__c
                WHERE EventKey__c IN :keys WITH USER_MODE]) {
                if (String.isNotBlank(saved.EmailId__c)) uniqueRows.remove(saved.EventKey__c);
            }
            if (uniqueRows.isEmpty()) return;
            List<FairMailer_Activity__c> changes=uniqueRows.values();
            Database.UpsertResult[] savedRows=Database.upsert(changes,FairMailer_Activity__c.EventKey__c,false,AccessLevel.USER_MODE);
            if (!Schema.sObjectType.Task.isCreateable() || Limits.getDmlStatements()>=Limits.getLimitDmlStatements()) return;
            List<Task> timeline=new List<Task>();
            for (Integer i=0;i<changes.size();i++) {
                FairMailer_Activity__c item=changes[i];
                if (!savedRows[i].isSuccess() || String.isBlank(item.EmailId__c)) continue;
                Id source=Id.valueOf(item.RecordId__c);
                Schema.SObjectType kind=source.getSObjectType();
                Task note=new Task(Status='Completed',ActivityDate=Date.today(),
                    Subject='FairMailer email '+item.Status__c);
                if (kind==Contact.SObjectType || kind==Lead.SObjectType) note.WhoId=source;
                else if (Task.WhatId.getDescribe().getReferenceTo().contains(kind)) {
                    note.WhatId=source;
                    note.WhoId=contactByKey.get(item.EventKey__c);
                }
                else continue;
                timeline.add(note);
            }
            if (!timeline.isEmpty() && Limits.getDmlRows()+timeline.size()<=Limits.getLimitDmlRows())
                Database.insert(timeline,false,AccessLevel.USER_MODE);
        } catch(Exception ignored) { System.debug(LoggingLevel.WARN,'FairMailer activity unavailable'); }
    }

    @AuraEnabled
    public static List<Map<String,Object>> dashboard() {
        List<FairMailer_Activity__c> rows = [SELECT Id,RecordId__c,Template__c,CreatedDate,CreatedById,
            EmailId__c,Status__c,ErrorCode__c,RetryInfo__c FROM FairMailer_Activity__c
            WITH USER_MODE ORDER BY CreatedDate DESC LIMIT 100];
        return hydrateRows(rows);
    }

    @AuraEnabled
    public static List<Map<String,Object>> exportIssues() {
        Datetime cutoff = System.now().addDays(-30);
        Set<String> issueStates = new Set<String>{
            'bounced', 'complained', 'rejected', 'suppressed', 'failed', 'retryable',
            'Test · bounced', 'Test · complained', 'Test · rejected', 'Test · suppressed', 'Test · failed'
        };
        List<FairMailer_Activity__c> rows = [SELECT Id,RecordId__c,Template__c,CreatedDate,CreatedById,
            EmailId__c,Status__c,ErrorCode__c,RetryInfo__c FROM FairMailer_Activity__c
            WHERE CreatedDate >= :cutoff AND (ErrorCode__c != null OR Status__c IN :issueStates)
            WITH USER_MODE ORDER BY CreatedDate DESC LIMIT 2000];
        return hydrateRows(rows);
    }

    private static List<Map<String,Object>> hydrateRows(List<FairMailer_Activity__c> rows) {
        Map<Schema.SObjectType, Set<Id>> idsByType = new Map<Schema.SObjectType, Set<Id>>();
        Map<String, Id> parsedIds = new Map<String, Id>();
        for (FairMailer_Activity__c row : rows) {
            if (String.isBlank(row.RecordId__c)) continue;
            try {
                Id recId = Id.valueOf(row.RecordId__c.trim());
                parsedIds.put(row.RecordId__c, recId);
                Schema.SObjectType sType = recId.getSObjectType();
                if (!idsByType.containsKey(sType)) idsByType.put(sType, new Set<Id>());
                idsByType.get(sType).add(recId);
            } catch (Exception ignored) {
                // Non-ID reference falls back to raw RecordId__c.
            }
        }

        Map<Schema.SObjectType, String> typeLabels = new Map<Schema.SObjectType, String>();
        Map<Id, String> recordLabels = new Map<Id, String>();
        Integer queriedTypes = 0;
        for (Schema.SObjectType sType : idsByType.keySet()) {
            Schema.DescribeSObjectResult d = sType.getDescribe();
            typeLabels.put(sType, d.getLabel());
            if (queriedTypes >= 5 || !d.isAccessible() || !d.isQueryable()) continue;
            String labelField = resolveLabelField(d);
            if (String.isBlank(labelField)) continue;
            Boolean includeCaseSubject = d.getName() == 'Case' && labelField == 'CaseNumber' &&
                d.fields.getMap().containsKey('subject') &&
                d.fields.getMap().get('subject').getDescribe().isAccessible();
            String selectFields = includeCaseSubject ? labelField + ', Subject' : labelField;
            Set<Id> batchIds = idsByType.get(sType);
            queriedTypes++;
            try {
                String soql = 'SELECT Id, ' + selectFields + ' FROM ' + d.getName() +
                    ' WHERE Id IN :batchIds WITH USER_MODE';
                for (SObject rec : Database.query(soql)) {
                    Object raw = rec.get(labelField);
                    String label = raw != null ? String.valueOf(raw).trim() : '';
                    if (includeCaseSubject) {
                        Object subj = rec.get('Subject');
                        String s = subj != null ? String.valueOf(subj).trim() : '';
                        if (String.isNotBlank(s)) {
                            label = String.isNotBlank(label) ? label + ' · ' + s.left(60) : s.left(60);
                        }
                    }
                    if (String.isNotBlank(label)) recordLabels.put(rec.Id, label);
                }
            } catch (Exception ignored) {
                // Fall back to RecordId__c when records or fields cannot be queried.
            }
        }

        List<Map<String,Object>> result = new List<Map<String,Object>>();
        for (FairMailer_Activity__c row : rows) {
            Id recId = parsedIds.get(row.RecordId__c);
            String objectLabel = recId != null && typeLabels.containsKey(recId.getSObjectType())
                ? typeLabels.get(recId.getSObjectType()) : '';
            String recordLabel = recId != null && recordLabels.containsKey(recId)
                ? recordLabels.get(recId) : (row.RecordId__c != null ? row.RecordId__c : '');
            result.add(new Map<String,Object>{
                'id'=>row.Id,
                'recordId'=>row.RecordId__c,
                'emailId'=>row.EmailId__c,
                'objectLabel'=>objectLabel,
                'recordLabel'=>recordLabel,
                'slug'=>row.Template__c,
                'at'=>row.CreatedDate,
                'status'=>row.Status__c,
                'error'=>row.ErrorCode__c,
                'refreshable'=>String.isNotBlank(row.EmailId__c),
                'retryable'=>canRetry(row)
            });
        }
        return result;
    }

    private static String resolveLabelField(Schema.DescribeSObjectResult d) {
        Map<String, Schema.SObjectField> fieldMap = d.fields.getMap();
        for (String fk : fieldMap.keySet()) {
            Schema.DescribeFieldResult fd = fieldMap.get(fk).getDescribe();
            if (fd.isNameField() && fd.isAccessible()) return fd.getName();
        }
        for (String candidate : new List<String>{ 'name', 'casenumber', 'ordernumber', 'subject' }) {
            if (fieldMap.containsKey(candidate)) {
                Schema.DescribeFieldResult fd = fieldMap.get(candidate).getDescribe();
                if (fd.isAccessible()) return fd.getName();
            }
        }
        return null;
    }

    public static Map<String, Integer> summary7d() {
        Integer total7d = 0;
        Integer issues7d = 0;
        Integer queued7d = 0;
        Integer delivered7d = 0;
        try {
            if (Schema.sObjectType.FairMailer_Activity__c.isAccessible()) {
                Datetime cutoff = System.now().addDays(-7);
                for (AggregateResult ar : [
                    SELECT Status__c status, COUNT(Id) cnt
                    FROM FairMailer_Activity__c
                    WHERE CreatedDate >= :cutoff
                    WITH USER_MODE
                    GROUP BY Status__c
                ]) {
                    Integer c = (Integer) ar.get('cnt');
                    String raw = (String) ar.get('status');
                    String s = raw == null ? '' : raw.trim().toLowerCase();
                    if (s.startsWith('test · ')) s = s.substring(7).trim();
                    total7d += c;
                    if (s == 'delivered' || s == 'sent') {
                        delivered7d += c;
                    } else if (s == 'queued' || s == 'scheduled' || s == 'sending' || s == 'pending') {
                        queued7d += c;
                    } else if (
                        s == 'failed' || s == 'retryable' || s == 'bounced' ||
                        s == 'complained' || s == 'rejected' || s == 'suppressed' || s == 'error'
                    ) {
                        issues7d += c;
                    }
                }
            }
        } catch (Exception ignored) {
            // Optional summary; never block Studio bootstrap if user lacks activity read access.
        }
        return new Map<String, Integer>{
            'total7d' => total7d,
            'issues7d' => issues7d,
            'queued7d' => queued7d,
            'delivered7d' => delivered7d
        };
    }
    private static Boolean canRetry(FairMailer_Activity__c row) {
        return row.Status__c=='retryable' && row.CreatedById==UserInfo.getUserId() &&
            row.CreatedDate>System.now().addHours(-23) && String.isNotBlank(row.RetryInfo__c) && String.isBlank(row.EmailId__c);
    }
    @AuraEnabled
    public static String retryAutomation(Id activityId,Boolean confirmed) {
        FairMailer_Activity__c row=[SELECT Id,RecordId__c,Template__c,CreatedDate,CreatedById,EventKey__c,
            EmailId__c,Status__c,RetryInfo__c FROM FairMailer_Activity__c WHERE Id=:activityId WITH USER_MODE];
        if (confirmed!=true || !canRetry(row)) throw new AuraHandledException('Review the activity before retrying.');
        Map<String,String> info=(Map<String,String>)JSON.deserialize(row.RetryInfo__c,Map<String,String>.class);
        Id source=Id.valueOf(String.isBlank(info.get('record'))?row.RecordId__c:info.get('record'));
        String entity=source.getSObjectType().getDescribe().getName();
        List<SObject> records=Database.query('SELECT Id,LastModifiedDate FROM '+entity+' WHERE Id=:source WITH USER_MODE');
        if (records.isEmpty() || (Datetime)records[0].get('LastModifiedDate')>row.CreatedDate ||
            [SELECT COUNT() FROM FairMailer_Template__c WHERE Slug__c=:row.Template__c AND Sync_Status__c='Synced'
                AND LastModifiedDate<=:row.CreatedDate WITH USER_MODE]!=1)
            throw new AuraHandledException('Record or template changed. Review the automation.');
        FairMailerSendEmail.Request req=new FairMailerSendEmail.Request();
        req.recordId=String.valueOf(source); req.templateSlug=row.Template__c;
        if (String.valueOf(source)!=row.RecordId__c) req.logRecordId=row.RecordId__c;
        req.idempotencyKey=info.get('key'); req.sender=info.get('sender'); req.retryPath=info.get('path');
        req.tracking=info.get('tracking')=='true'; req.caseReplyTo=info.get('caseReplyTo'); req.expectedHash=info.get('digest');
        if (String.isBlank(req.expectedHash) || logEntry(req,new FairMailerSendEmail.Result()).EventKey__c!=row.EventKey__c)
            throw new AuraHandledException('Event unavailable.');
        if ((entity=='Event' && req.retryPath=='Who.Email') || (entity=='ServiceAppointment' && req.retryPath=='Contact.Email')) {
            String field=entity=='Event'?'WhoId':'ContactId';
            List<SObject> meetings=Database.query('SELECT '+field+' FROM '+entity+' WHERE Id=:source WITH USER_MODE');
            Id who=(Id)meetings[0].get(field);
            List<Contact> contacts=[SELECT Email FROM Contact WHERE Id=:who AND HasOptedOutOfEmail=false WITH USER_MODE];
            if(!contacts.isEmpty()) req.recipient=contacts[0].Email;
        } else if (entity=='Opportunity' && req.retryPath=='PrimaryContact.Email') {
            List<OpportunityContactRole> roles=[SELECT Contact.Email FROM OpportunityContactRole
                WHERE OpportunityId=:source AND IsPrimary=true AND Contact.HasOptedOutOfEmail=false WITH USER_MODE LIMIT 1];
            if (!roles.isEmpty()) req.recipient=roles[0].Contact.Email;
        } else {
            List<String> fields=new List<String>{req.retryPath};
            if (entity=='Case' && req.retryPath=='Contact.Email') fields.add('SuppliedEmail');
            if (entity=='Lead' || entity=='Contact') fields.add('HasOptedOutOfEmail');
            Map<String,Object> values=FairMailerSchemaService.resolveRecordVariables(source,fields);
            if (fields.contains('HasOptedOutOfEmail') && (String)values.get('HasOptedOutOfEmail')!='false')
                throw new AuraHandledException('Check recipient consent and permissions.');
            req.recipient=(String)values.get(req.retryPath);
            if (String.isBlank(req.recipient)) req.recipient=(String)values.get('SuppliedEmail');
        }
        if (String.isBlank(req.recipient)) throw new AuraHandledException('No eligible recipient.');
        FairMailerSendEmail.Result outcome=FairMailerSendEmail.send(new List<FairMailerSendEmail.Request>{req})[0];
        return outcome.accepted?'Queued':outcome.deferred?'Deferred':outcome.errorCode;
    }

    public static String primaryContact(Id source) {
        List<OpportunityContactRole> roles=[SELECT Contact.Email FROM OpportunityContactRole
            WHERE OpportunityId=:source AND IsPrimary=true WITH USER_MODE LIMIT 1];
        return roles.isEmpty()?null:roles[0].Contact.Email;
    }

    public static void warmCaseThread(String recordId) {
        if (String.isBlank(recordId)) return;
        try {
            Id source = Id.valueOf(recordId.trim());
            if (source.getSObjectType() == Case.SObjectType) {
                EmailMessages.getFormattedThreadingToken(source);
            }
        } catch (Exception ignored) {
            // threadCase enforces Case access and threading settings before send.
        }
    }

    public static void threadCase(FairMailerSendEmail.Request req, Map<String,Object> message) {
        Id source=Id.valueOf(req.recordId);
        if (source.getSObjectType()!=Case.SObjectType || !Pattern.matches('[^\\s@<>,;]+@[^\\s@<>,;]+\\.[^\\s@<>,;]+',req.caseReplyTo))
            throw new AuraHandledException('Provide an Email-to-Case address and a Case.');
        checkRecord(source);
        String title=req.subject;
        if (String.isBlank(title)) {
            String slug=String.isBlank(req.templateSlug)?'':req.templateSlug.trim();
            FairMailer_Template__c tpl=[SELECT Subject__c FROM FairMailer_Template__c WHERE Slug__c=:slug
                AND Sync_Status__c='Synced' AND Target_Object__c='Case' WITH USER_MODE LIMIT 1];
            title=mergeText(tpl.Subject__c,(Map<String,Object>)message.get('variables'));
        }
        String token=EmailMessages.getFormattedThreadingToken(source);
        if (String.isBlank(token) || String.isBlank(title) || title.contains('\n') || title.contains('\r'))
            throw new AuraHandledException('Review Case subject and threading.');
        message.put('subject',title.left(254-token.length())+' '+token);
        message.put('reply_to',req.caseReplyTo);
    }

    public static String mergeText(String input, Map<String,Object> vars) {
        if (input==null) return '';
        input=input.replace(FairMailerDesign.ITEMS_MARK,'');
        Matcher tokens=Pattern.compile('[{]{2,3}\\s*([a-zA-Z0-9_.-]+)\\s*[}]{2,3}').matcher(input);
        Integer pos=0;
        List<String> parts=new List<String>();
        while (tokens.find()) {
            Object value=vars==null?null:vars.get(tokens.group(1));
            parts.add(input.substring(pos,tokens.start()));
            if (value!=null) parts.add(String.valueOf(value));
            pos=tokens.end();
        }
        parts.add(input.substring(pos));
        return String.join(parts,'');
    }

    public static String lineItems(Id source) {
        return lineItems(source,new List<Object>());
    }

    private static String lineItems(Id source,List<Object> products) {
        String kind = source.getSObjectType().getDescribe().getName();
        Map<String,String> tables = new Map<String,String>{'Order'=>'OrderItem','Quote'=>'QuoteLineItem','Opportunity'=>'OpportunityLineItem'};
        if (!tables.containsKey(kind)) throw new AuraHandledException('Line items require an Order, Quote or Opportunity.');
        List<SObject> rows = Database.query('SELECT PricebookEntry.Product2.Name, Quantity, TotalPrice FROM '+
            tables.get(kind)+' WHERE '+kind+'Id = :source WITH USER_MODE ORDER BY Id LIMIT 51');
        if (rows.isEmpty() || rows.size()>50) throw new AuraHandledException('Select a record with 1 to 50 accessible line items.');
        String html='<table style="width:100%;text-align:left"><tr><th>Item</th><th>Qty</th><th>Total</th></tr>';
        for (SObject row : rows) {
            SObject pbe = row.getSObject('PricebookEntry');
            SObject prod = pbe == null ? null : pbe.getSObject('Product2');
            String product = prod == null || prod.get('Name') == null ? '' : String.valueOf(prod.get('Name'));
            products.add(new Map<String,Object>{'name'=>product,'quantity'=>row.get('Quantity'),'total'=>row.get('TotalPrice')});
            html+='<tr><td>'+product.escapeHtml4()+'</td><td>'+row.get('Quantity')+'</td><td>'+row.get('TotalPrice')+'</td></tr>';
        }
        return html+'</table>';
    }

    public static void enrich(FairMailerSendEmail.Request req, Map<String,Object> message) {
        Boolean withLines=req.includeItems==true;
        if (req.latestQuotePdf==true) {
            Id quote=Id.valueOf(req.recordId);
            if (quote.getSObjectType().getDescribe().getName()!='Quote' || String.isNotBlank(req.fileVersionId))
                throw new AuraHandledException('Select one quote attachment source.');
            checkRecord(quote);
            List<ContentDocumentLink> linked=[SELECT ContentDocument.LatestPublishedVersionId
                FROM ContentDocumentLink WHERE LinkedEntityId=:quote AND ContentDocument.FileType='PDF'
                WITH USER_MODE ORDER BY ContentDocument.LastModifiedDate DESC,ContentDocumentId DESC LIMIT 1];
            if (linked.isEmpty()) throw new AuraHandledException('Link a quote PDF first.');
            req.fileVersionId=linked[0].ContentDocument.LatestPublishedVersionId;
            req.latestQuotePdf=false;
        }
        if (!withLines && String.isBlank(req.fileVersionId) && req.attachPdf!=true) return;
        Id source=Id.valueOf(req.recordId);
        checkRecord(source);
        Boolean hosted=String.isNotBlank(req.templateSlug);
        List<Object> products=new List<Object>();
        String table = withLines ? lineItems(source,products) : '';
        String title=req.subject;
        String text=String.isBlank(req.textBody)?'':req.textBody.escapeHtml4();
        if (hosted && req.attachPdf==true) {
            String slug=req.templateSlug.trim();
            FairMailer_Template__c tpl=[SELECT Subject__c,Text_Body__c FROM FairMailer_Template__c
                WHERE Slug__c=:slug AND Sync_Status__c='Synced' WITH USER_MODE LIMIT 1];
            Map<String,Object> vars=(Map<String,Object>)message.get('variables');
            title=String.isBlank(title)?mergeText(tpl.Subject__c,vars).escapeHtml4():title.escapeHtml4();
            if (String.isBlank(text)) text=mergeText(tpl.Text_Body__c,vars).escapeHtml4();
            if (String.isBlank(text) && !withLines) throw new AuraHandledException('Sync a plain text version for PDF summaries.');
        } else if (title!=null) title=title.escapeHtml4();
        text=text.replace('\n','<br/>');
        if (withLines && hosted) message.put('line_items',products);
        else if (withLines) message.put('html',(String.isBlank(req.htmlBody)?text:req.htmlBody)+table);
        List<Object> attachments=new List<Object>();
        Integer total=0;
        if (req.attachPdf==true) {
            Blob pdf=Blob.toPdf('<h1>'+title+'</h1><p>'+text+'</p>'+table);
            total+=pdf.size();
            attachments.add(new Map<String,Object>{'filename'=>'Summary.pdf','content'=>EncodingUtil.base64Encode(pdf)});
        }
        if (String.isNotBlank(req.fileVersionId)) {
            Set<Id> versions=new Set<Id>();
            for (String value:req.fileVersionId.split('[,;]')) if (String.isNotBlank(value)) versions.add(Id.valueOf(value.trim()));
            Map<Id,ContentVersion> files=new Map<Id,ContentVersion>([SELECT ContentDocumentId,ContentSize,Title,FileExtension FROM ContentVersion
                WHERE Id IN :versions AND IsLatest=true WITH USER_MODE]);
            Set<Id> documents=new Set<Id>();
            for (ContentVersion file:files.values()) { documents.add(file.ContentDocumentId); total+=file.ContentSize; }
            Integer linked=[SELECT COUNT() FROM ContentDocumentLink WHERE LinkedEntityId=:source
                AND ContentDocumentId IN :documents WITH USER_MODE];
            if (versions.isEmpty() || files.size()!=versions.size() || linked!=documents.size() ||
                files.size()+attachments.size()>MAX_FILES || total>MAX_ATTACHMENT_BYTES)
                throw new AuraHandledException('Check file links, count and size.');
            if (total>FOREGROUND_BYTES && !System.isQueueable()) throw new HeavyException();
            for (Id versionId:versions) {
                ContentVersion file=files.get(versionId);
                Blob contents=[SELECT VersionData FROM ContentVersion WHERE Id=:versionId WITH USER_MODE].VersionData;
                attachments.add(new Map<String,Object>{'filename'=>safeFilename(file.Title,file.FileExtension),
                    'content'=>EncodingUtil.base64Encode(contents)});
            }
        }
        if (total>MAX_ATTACHMENT_BYTES) throw new AuraHandledException('PDF too large.');
        if (!attachments.isEmpty()) message.put('attachments',attachments);
    }

    @TestVisible
    private static String safeFilename(String title, String ext) {
        String base = String.isBlank(title) ? 'attachment' : title.replaceAll('[\\x00-\\x1F/\\\\]+', '-').trim();
        while (base.contains('..')) base = base.replace('..', '.');
        while (base.startsWith('.')) base = base.substring(1);
        if (String.isBlank(base)) base = 'attachment';
        String cleanExt = String.isBlank(ext) ? '' : ext.replaceAll('[^a-zA-Z0-9]', '').trim();
        String suffix = String.isBlank(cleanExt) || base.toLowerCase().endsWith('.' + cleanExt.toLowerCase()) ? '' : '.' + cleanExt;
        Integer maxBase = 128 - suffix.length();
        return (base.length() > maxBase ? base.substring(0, maxBase) : base) + suffix;
    }

    /** Shared by plain and tracked messages from the record composer. */
    public static void prepare(Id source,FairMailerSendEmail.Request req) {
        req.recordId=String.valueOf(source);
        if (String.isNotBlank(req.logRecordId)) checkRecord(Id.valueOf(req.logRecordId)); else req.logRecordId=null;
        List<String> copies=new List<String>();
        for (String address:(req.cc==null?'':req.cc).split('[,;\\s]+')) if (String.isNotBlank(address)) copies.add(address);
        for (String address:copies) if (!Pattern.matches(EMAIL_PATTERN,address)) {
            AuraHandledException error=new AuraHandledException('Check the Cc address '+address);
            error.setMessage('Check the Cc address '+address);
            throw error;
        }
        if (copies.size()>10) {
            AuraHandledException error=new AuraHandledException('Use up to 10 Cc addresses.');
            error.setMessage('Use up to 10 Cc addresses.');
            throw error;
        }
        req.cc=copies.isEmpty()?null:String.join(copies,',');
        FairMailerHtml.apply(req);
    }

    @AuraEnabled
    public static Map<String,Object> compose(Id source, String payload) {
        checkRecord(source);
        FairMailerSendEmail.Request req=(FairMailerSendEmail.Request)JSON.deserialize(payload,FairMailerSendEmail.Request.class);
        prepare(source,req);
        if (String.isNotBlank(req.bcc) || String.isBlank(req.sender) || String.isBlank(req.recipient) || String.isBlank(req.idempotencyKey) ||
            req.sender.toLowerCase().contains('onboarding@fairmailer.com'))
            throw new AuraHandledException('Choose a verified sender and a recipient.');
        req.idempotencyKey='sf-record-'+source+'-'+req.idempotencyKey;
        FairMailerSendEmail.Result r = FairMailerSendEmail.send(new List<FairMailerSendEmail.Request>{req})[0];
        return new Map<String,Object>{'accepted'=>r.accepted,'emailId'=>r.emailId,'retryable'=>r.retryable,'code'=>r.errorCode,'deferred'=>r.deferred};
    }
}
