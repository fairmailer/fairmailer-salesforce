public with sharing class FairMailerActivity {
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
        Map<String,String> paths = new Map<String,String>{
            'Lead'=>'Email','Contact'=>'Email','Case'=>'Contact.Email','Order'=>'BillToContact.Email'
        };
        if (paths.containsKey(entity)) {
            String field = paths.get(entity);
            recipient = (String)FairMailerSchemaService.resolveRecordVariables(source, new List<String>{entity+'.'+field}).get(entity+'.'+field);
        }
        List<SObject> templates = [SELECT Id, Name, Slug__c, Sync_Status__c
            FROM FairMailer_Template__c WHERE Target_Object__c = :entity OR Target_Object__c = null
            WITH USER_MODE ORDER BY LastModifiedDate DESC LIMIT 100];
        List<ContentDocumentLink> files = [SELECT ContentDocument.Title,ContentDocument.LatestPublishedVersionId
            FROM ContentDocumentLink WHERE LinkedEntityId = :source WITH USER_MODE LIMIT 50];
        return new Map<String,Object>{
            'recipient'=>recipient, 'templates'=>templates, 'files'=>files, 'entity'=>entity,
            'history'=>[SELECT Id, EmailId__c, Status__c, Template__c, CreatedDate, Scheduled__c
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
        if (String.isBlank(req.recordId) || String.isBlank(req.idempotencyKey)) return null;
        Id source;
        try { source = Id.valueOf(req.recordId); } catch(Exception ignored) { return null; }
        String digest = EncodingUtil.convertToHex(Crypto.generateDigest('SHA-256',
            Blob.valueOf(UserInfo.getUserId()+'|'+source+'|'+req.idempotencyKey)));
        return new FairMailer_Activity__c(RecordId__c=String.valueOf(source), EventKey__c=digest,
            Template__c=req.templateSlug, EmailId__c=result.emailId, Scheduled__c=req.scheduledAt,
            Status__c=result.accepted ? (String.isBlank(req.scheduledAt)?'queued':'scheduled') :
                (result.retryable?'retryable':'failed'));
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
            Database.upsert(uniqueRows.values(),FairMailer_Activity__c.EventKey__c,false,AccessLevel.USER_MODE);
        } catch(Exception ignored) { System.debug(LoggingLevel.WARN,'FairMailer activity unavailable'); }
    }

    public static String lineItems(Id source) {
        String kind = source.getSObjectType().getDescribe().getName();
        Map<String,String> tables = new Map<String,String>{'Order'=>'OrderItem','Quote'=>'QuoteLineItem','Opportunity'=>'OpportunityLineItem'};
        if (!tables.containsKey(kind)) throw new AuraHandledException('Line items require an Order, Quote or Opportunity.');
        List<SObject> rows = Database.query('SELECT PricebookEntry.Product2.Name, Quantity, TotalPrice FROM '+
            tables.get(kind)+' WHERE '+kind+'Id = :source WITH USER_MODE ORDER BY Id LIMIT 51');
        if (rows.isEmpty() || rows.size()>50) throw new AuraHandledException('Select a record with 1 to 50 accessible line items.');
        String html='<table style="width:100%;text-align:left"><tr><th>Item</th><th>Qty</th><th>Total</th></tr>';
        for (SObject row : rows) {
            String product = (String)row.getSObject('PricebookEntry').getSObject('Product2').get('Name');
            html+='<tr><td>'+product.escapeHtml4()+'</td><td>'+row.get('Quantity')+'</td><td>'+row.get('TotalPrice')+'</td></tr>';
        }
        return html+'</table>';
    }

    public static void enrich(FairMailerSendEmail.Request req, Map<String,Object> message) {
        Boolean withLines=req.includeItems==true;
        if (!withLines && String.isBlank(req.fileVersionId) && req.attachPdf!=true) return;
        Id source=Id.valueOf(req.recordId);
        checkRecord(source);
        if ((withLines || req.attachPdf==true) && String.isNotBlank(req.templateSlug)) throw new AuraHandledException('Use an inline message for line items or a PDF summary.');
        String table = withLines ? lineItems(source) : '';
        String text=String.isBlank(req.textBody)?'':req.textBody.escapeHtml4().replace('\n','<br/>');
        if (withLines) message.put('html',(String.isBlank(req.htmlBody)?text:req.htmlBody)+table);
        List<Object> attachments=new List<Object>();
        Integer total=0;
        if (req.attachPdf==true) {
            Blob pdf=Blob.toPdf('<h1>'+req.subject.escapeHtml4()+'</h1><p>'+text+'</p>'+table);
            total+=pdf.size();
            attachments.add(new Map<String,Object>{'filename'=>'Summary.pdf','content'=>EncodingUtil.base64Encode(pdf)});
        }
        if (String.isNotBlank(req.fileVersionId)) {
            Id versionId=Id.valueOf(req.fileVersionId);
            ContentVersion meta=[SELECT ContentDocumentId,ContentSize,Title,FileExtension FROM ContentVersion
                WHERE Id=:versionId AND IsLatest=true WITH USER_MODE];
            List<ContentDocumentLink> links=[SELECT Id FROM ContentDocumentLink WHERE LinkedEntityId=:source
                AND ContentDocumentId=:meta.ContentDocumentId WITH USER_MODE];
            if (links.isEmpty() || meta.ContentSize+total>500000) throw new AuraHandledException('Check file link and size.');
            Blob contents=[SELECT VersionData FROM ContentVersion WHERE Id=:versionId WITH USER_MODE].VersionData;
            attachments.add(new Map<String,Object>{'filename'=>meta.Title+(String.isBlank(meta.FileExtension)?'':'.'+meta.FileExtension),
                'content'=>EncodingUtil.base64Encode(contents)});
        }
        if (total>500000) throw new AuraHandledException('PDF too large.');
        if (!attachments.isEmpty()) message.put('attachments',attachments);
    }

    @AuraEnabled
    public static Map<String,Object> compose(Id source, String payload) {
        checkRecord(source);
        FairMailerSendEmail.Request req=(FairMailerSendEmail.Request)JSON.deserialize(payload,FairMailerSendEmail.Request.class);
        req.recordId=String.valueOf(source);
        if (String.isNotBlank(req.cc) || String.isNotBlank(req.bcc) || String.isNotBlank(req.htmlBody) ||
            String.isBlank(req.sender) || String.isBlank(req.recipient) || String.isBlank(req.idempotencyKey) ||
            req.sender.toLowerCase().contains('onboarding@fairmailer.com'))
            throw new AuraHandledException('Choose a verified sender and one recipient.');
        req.idempotencyKey='sf-record-'+source+'-'+req.idempotencyKey;
        FairMailerSendEmail.Result r = FairMailerSendEmail.send(new List<FairMailerSendEmail.Request>{req})[0];
        return new Map<String,Object>{'accepted'=>r.accepted,'emailId'=>r.emailId,'retryable'=>r.retryable,'code'=>r.errorCode,'deferred'=>r.deferred};
    }
}
