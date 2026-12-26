/** Generates only FairMailer record-triggered flows. Never accepts user-supplied metadata or endpoints. */
public with sharing class FairMailerFlow {
    public class Recipe {
        public String slug, name, recipient, sender, timing, field, value, dateField, entity, caseReplyTo;
        public Integer days; public Boolean cadence,tracking;
    }
    private static void require(Boolean valid,String reason) {
        if (valid!=true) {
            AuraHandledException error=new AuraHandledException(reason);
            error.setMessage(reason);
            throw error;
        }
    }
    private static Boolean apiName(String s) {
        return s!=null && Pattern.matches('[A-Za-z][a-zA-Z0-9_]*',s);
    }
    private static Map<String,Object> parameter(String key,String type,String val) {
        return new Map<String,Object>{'name'=>key,'value'=>new Map<String,Object>{type=>val}};
    }
    private static Map<String,Object> target(String name) {
        return new Map<String,Object>{'targetReference'=>name};
    }
    private static Map<String,Object> filter(String field,String type,Object val) {
        return new Map<String,Object>{'field'=>field,'operator'=>'EqualTo','value'=>new Map<String,Object>{type=>val}};
    }
    private static Map<String,Object> condition(String expression,String op) {
        return new Map<String,Object>{'leftValueReference'=>expression,'operator'=>op,
            'rightValue'=>new Map<String,Object>{'booleanValue'=>false}};
    }
    private static Map<String,Object> formula(String name,String expression) {
        return new Map<String,Object>{'name'=>name,'dataType'=>'String','expression'=>expression};
    }
    private static String hash(String input) {
        return EncodingUtil.convertToHex(Crypto.generateDigest('SHA-256',Blob.valueOf(input)));
    }
    public static Map<String,Object> definition(Recipe r) {
        require(r!=null && r.slug!=null && Pattern.matches('[a-z0-9][a-z0-9_-]{0,63}',r.slug)
            && String.isNotBlank(r.name) && r.name.length()<=80 && !r.name.contains('{!'),'Review template name and slug.');
        require(apiName(r.entity) && r.recipient!=null && Pattern.matches('[A-Za-z]\\w*(\\.\\w+){0,2}',r.recipient)
            && new Set<String>{'create','update','match','scheduled'}.contains(r.timing),'Check the trigger and recipient.');
        require(r.sender!=null && Pattern.matches('[^\\s@<>{}]+@[^\\s@<>{}]+\\.[^\\s@<>{}]+',r.sender),'Check sender address.');
        Boolean scheduled=r.timing=='scheduled';
        Boolean primary=r.entity=='Opportunity' && r.recipient=='PrimaryContact.Email';
        Boolean eventContact=r.entity=='Event' && r.recipient=='Who.Email';
        Boolean fallback=r.entity=='Case' && r.recipient=='Contact.Email';
        String address=eventContact?'FindContact.Email':primary?'FindPrimary.Contact.Email':fallback?'CaseAddress':'$Record.'+r.recipient;
        Map<String,Object> path=new Map<String,Object>{'connector'=>target(eventContact?'FindContact':primary?'FindPrimary':'Eligible')};
        String expression='{!$Record.Id} & "-'+r.slug+'"';
        if (scheduled) {
            require(apiName(r.dateField) && r.days!=null && r.days>=1 && r.days<=365,'Check schedule.');
            path.putAll(new Map<String,Object>{'name'=>'BeforeDue','label'=>'Before due date','offsetNumber'=>-r.days,
                'offsetUnit'=>'Days','recordField'=>r.dateField,'timeSource'=>'RecordField'});
            expression+=' & "-" & TEXT({!$Record.'+r.dateField+'})';
        } else path.put('pathType','AsyncAfterCommit');
        Map<String,Object> start=new Map<String,Object>{'locationX'=>50,'locationY'=>0,'filterLogic'=>'and',
            'object'=>r.entity,'recordTriggerType'=>(scheduled || r.timing=='match')?'CreateAndUpdate':r.timing=='create'?'Create':'Update',
            'scheduledPaths'=>new List<Object>{path},'triggerType'=>'RecordAfterSave'};
        if (r.timing!='create') {
            require(apiName(r.field) && String.isNotBlank(r.value) && !r.value.contains('{!'),'Check the trigger condition.');
            Boolean flag=r.value=='true'||r.value=='false';
            start.put('doesRequireRecordChangedToMeetCriteria',true);
            start.put('filters',new List<Object>{flag?filter(r.field,'booleanValue',r.value=='true'):filter(r.field,'stringValue',r.value)});
        }
        List<Object> conditions=new List<Object>{condition(address,'IsNull')};
        if (eventContact) conditions.add(condition('FindContact.HasOptedOutOfEmail','EqualTo'));
        else if (r.entity=='ServiceAppointment' && r.recipient=='Contact.Email') conditions.add(condition('$Record.Contact.HasOptedOutOfEmail','EqualTo'));
        else if (r.entity=='Order' && r.recipient=='BillToContact.Email') conditions.add(condition('$Record.BillToContact.HasOptedOutOfEmail','EqualTo'));
        else if (r.entity=='Contract' && r.recipient=='CustomerSigned.Email') conditions.add(condition('$Record.CustomerSigned.HasOptedOutOfEmail','EqualTo'));
        else if (r.entity=='npe01__OppPayment__c' && r.recipient=='npe01__Opportunity__r.npsp__Primary_Contact__r.Email')
            conditions.add(condition('$Record.npe01__Opportunity__r.npsp__Primary_Contact__r.HasOptedOutOfEmail','EqualTo'));
        else if (r.entity=='Placement__c' && r.recipient=='Candidate__r.Email')
            conditions.add(condition('$Record.Candidate__r.HasOptedOutOfEmail','EqualTo'));
        else if (r.entity=='GiftTransaction' && r.recipient=='Donor.PersonEmail')
            conditions.add(condition('$Record.Donor.PersonHasOptedOutOfEmail','EqualTo'));
        else if (primary) conditions.add(condition('FindPrimary.Contact.HasOptedOutOfEmail','EqualTo'));
        else if ((r.entity=='Lead'||r.entity=='Contact') && r.recipient=='Email')
            conditions.add(condition('$Record.HasOptedOutOfEmail','EqualTo'));
        List<Object> formulas=new List<Object>();
        if (r.entity=='Case' && r.field=='IsClosed' && r.timing=='update' && r.value=='true')
            expression+=' & "-" & TEXT({!$Record.ClosedDate})';
        if (fallback) formulas.add(formula('CaseAddress','BLANKVALUE({!$Record.Contact.Email}, {!$Record.SuppliedEmail})'));
        formulas.add(formula('EventKey',expression));
        List<Object> parameters=new List<Object>{
            parameter('sender','stringValue',r.sender),parameter('recipient','elementReference',address),
            parameter('templateSlug','stringValue',r.slug),parameter('recordId','elementReference','$Record.Id'),
            parameter('idempotencyKey','elementReference','EventKey'),parameter('retryPath','stringValue',r.recipient)};
        if(r.tracking==true) parameters.add(new Map<String,Object>{'name'=>'tracking','value'=>new Map<String,Object>{'booleanValue'=>true}});
        if (String.isNotBlank(r.caseReplyTo)) {
            require(r.entity=='Case' && Pattern.matches('[^\\s@<>,;{}]+@[^\\s@<>,;{}]+\\.[^\\s@<>,;{}]+',r.caseReplyTo),'Check the Email-to-Case address.');
            parameters.add(parameter('caseReplyTo','stringValue',r.caseReplyTo));
        }
        Map<String,Object> metadata=new Map<String,Object>{
            'apiVersion'=>62.0,'label'=>r.name,'interviewLabel'=>r.name+' {!$Flow.CurrentDateTime}',
            'processType'=>'AutoLaunchedFlow','status'=>'Draft','start'=>start,'formulas'=>formulas,
            'decisions'=>new List<Object>{new Map<String,Object>{'name'=>'Eligible','label'=>'Check recipient',
                'locationX'=>176,'locationY'=>190,'defaultConnectorLabel'=>'Skip','rules'=>new List<Object>{
                    new Map<String,Object>{'name'=>'CanSend','label'=>'Send','conditionLogic'=>'and',
                        'conditions'=>conditions,'connector'=>target('SendFairMailer')}}}},
            'actionCalls'=>new List<Object>{new Map<String,Object>{'name'=>'SendFairMailer','label'=>'Send FairMailer email',
                'locationX'=>176,'locationY'=>290,'actionName'=>'FairMailerSendEmail','actionType'=>'apex',
                'flowTransactionModel'=>'Automatic','storeOutputAutomatically'=>true,'inputParameters'=>parameters}}
        };
        if (eventContact) metadata.put('recordLookups',new List<Object>{new Map<String,Object>{
            'name'=>'FindContact','label'=>'Find event contact','locationX'=>176,'locationY'=>110,
            'assignNullValuesIfNoRecordsFound'=>true,'connector'=>target('Eligible'),'filterLogic'=>'and',
            'filters'=>new List<Object>{filter('Id','elementReference','$Record.WhoId')},
            'getFirstRecordOnly'=>true,'object'=>'Contact','storeOutputAutomatically'=>true}});
        if (primary) metadata.put('recordLookups',new List<Object>{new Map<String,Object>{
            'name'=>'FindPrimary','label'=>'Find primary contact role','locationX'=>176,'locationY'=>110,
            'assignNullValuesIfNoRecordsFound'=>true,'connector'=>target('Eligible'),'filterLogic'=>'and',
            'filters'=>new List<Object>{filter('OpportunityId','elementReference','$Record.Id'),filter('IsPrimary','booleanValue',true)},
            'getFirstRecordOnly'=>true,'object'=>'OpportunityContactRole','storeOutputAutomatically'=>true}});
        if (r.cadence==true) {
            require(scheduled && r.entity=='Contract','Use the renewal series on Contract.');
            List<Object> paths=new List<Object>();
            for(String section:new List<String>{'actionCalls','decisions','formulas'}) {
                Map<String,Object> original=(Map<String,Object>)((List<Object>)metadata.get(section))[0];
                List<Object> copies=new List<Object>();
                for(Integer days:new List<Integer>{60,30,7}) {
                    Map<String,Object> node=(Map<String,Object>)JSON.deserializeUntyped(JSON.serialize(original));
                    node.put('name',String.valueOf(original.get('name'))+days);
                    if(section=='formulas') {
                        node.put('expression',expression+' & "-'+days+'"');
                        Map<String,Object> branch=path.clone();
                        branch.put('name','BeforeDue'+days);
                        branch.put('label',days+' days before renewal');
                        branch.put('offsetNumber',-days);
                        branch.put('connector',target('Eligible'+days));
                        paths.add(branch);
                    } else {
                        node.put('locationX',176+300*copies.size());
                        if(section=='decisions') {
                            Map<String,Object> rule=(Map<String,Object>)((List<Object>)node.get('rules'))[0];
                            rule.put('name','CanSend'+days);
                            rule.put('connector',target('SendFairMailer'+days));
                        } else {
                            for(Object item:(List<Object>)node.get('inputParameters')) {
                                Map<String,Object> p=(Map<String,Object>)item;
                                if(p.get('name')=='idempotencyKey') p.put('value',new Map<String,Object>{'elementReference'=>'EventKey'+days});
                            }
                        }
                    }
                    copies.add(node);
                }
                metadata.put(section,copies);
            }
            start.put('scheduledPaths',paths);
        }
        metadata.put('description','FairMailer '+r.slug+' '+hash(JSON.serialize(metadata)));
        return new Map<String,Object>{'FullName'=>'FM_'+r.slug.replaceAll('[-_]+','_').left(50)+'X'+hash(r.slug).left(8),
            'Metadata'=>metadata};
    }
    private static final String API='/services/data/v62.0/tooling/';
    private static Map<String,Object> call(String method,String path,Map<String,Object> data) {
        HttpRequest req=new HttpRequest();
        req.setEndpoint('callout:FairMailer_Salesforce'+path);
        req.setMethod(method);
        req.setTimeout(12000);
        if (data!=null) {
            req.setHeader('Content-Type','application/json');
            req.setBody(JSON.serialize(data));
        }
        HttpResponse res;
        try { res=new Http().send(req); }
        catch (CalloutException e) {
            require(false,'Check your FairMailer_Salesforce per-user connection. Refresh Flow status before retrying.');
        }
        require(res.getStatusCode()>=200 && res.getStatusCode()<300,
            'Salesforce refused the Flow operation ('+res.getStatusCode()+'). Check API access, Manage Flow, fields and Flow Builder.');
        return res.getStatusCode()==204?new Map<String,Object>():(Map<String,Object>)JSON.deserializeUntyped(res.getBody());
    }
    private static Map<String,Object> current(String developerName) {
        String query='SELECT Id,DefinitionId,VersionNumber,Status,Description,LastModifiedDate,Definition.ActiveVersionId '+
            'FROM Flow WHERE Definition.DeveloperName=\''+String.escapeSingleQuotes(developerName)+'\' ORDER BY VersionNumber DESC LIMIT 1';
        Map<String,Object> result=call('GET',API+'query?q='+EncodingUtil.urlEncode(query,'UTF-8'),null);
        List<Object> rows=(List<Object>)result.get('records');
        return rows.isEmpty()?null:(Map<String,Object>)rows[0];
    }
    private static void verifySender(Recipe r,String expectedKind) {
        List<FairMailer_Template__c> templates=[SELECT Id FROM FairMailer_Template__c
            WHERE Slug__c=:r.slug AND Target_Object__c=:r.entity AND Sync_Status__c='Synced' WITH USER_MODE LIMIT 1];
        require(!templates.isEmpty(),'Save and sync a matching template before activation.');
        Map<String,Object> connection=FairMailerTemplateController.checkConnection();
        require(connection.get('connected')==true && connection.get('needsManageScope')==false,'Check FairMailer access.');
        require(new Set<String>{'live','test'}.contains(expectedKind) && connection.get('keyKind')==expectedKind,
            'The sending key changed. Refresh and confirm again.');
        for (Map<String,Object> domain:(List<Map<String,Object>>)connection.get('domains')) {
            if (domain.get('status')=='verified' && r.sender.substringAfter('@')==(String)domain.get('domain')) return;
        }
        require(false,'Verify the sender domain before activation.');
    }

    @AuraEnabled
    public static Map<String,Object> manage(String payload) {
        require(payload!=null && payload.length()<10000,'Invalid request.');
        Map<String,Object> input=(Map<String,Object>)JSON.deserializeUntyped(payload);
        String op=(String)input.get('operation');
        require(new Set<String>{'inspect','create','activate','deactivate'}.contains(op),'Unknown operation.');
        Recipe r=(Recipe)JSON.deserialize(JSON.serialize(input.get('recipe')),Recipe.class);
        Map<String,Object> model=definition(r);
        String name=(String)model.get('FullName');
        Map<String,Object> identity=call('GET','/services/oauth2/userinfo',null);
        require((Id)identity.get('organization_id')==UserInfo.getOrganizationId() &&
            (Id)identity.get('user_id')==UserInfo.getUserId(),'Authenticate as the current user in this org.');
        Map<String,Object> row=current(name);
        if (row==null && op=='create') {
            Map<String,Object> created=call('POST',API+'sobjects/Flow',model);
            row=current(name);
            require(row!=null && row.get('Id')==created.get('id'),'Check the created draft in Flow Builder.');
        }
        if (row==null) {
            require(op=='inspect','Flow not found. Refresh before trying again.');
            return new Map<String,Object>{'status'=>'Missing','name'=>name};
        }
        require(row.get('Description')==((Map<String,Object>)model.get('Metadata')).get('description'),
            'This Flow has a different configuration. Review it in Setup or choose a new slug.');
        Object active=((Map<String,Object>)row.get('Definition')).get('ActiveVersionId');
        require(active==null || active==row.get('Id'),'Another version is active. Review it in Flow Builder.');
        if (op=='activate'||op=='deactivate') {
            Boolean enable=op=='activate';
            require(input.get('confirmed')==true && input.get('versionId')==row.get('Id') &&
                input.get('modified')==row.get('LastModifiedDate') && (active==null)==enable,
                'Review the latest Flow version and confirm the change.');
            if (enable) verifySender(r,(String)input.get('keyKind'));
            Id definitionId=(Id)row.get('DefinitionId');
            Object version=enable?row.get('VersionNumber'):0;
            call('PATCH',API+'sobjects/FlowDefinition/'+definitionId,
                new Map<String,Object>{'Metadata'=>new Map<String,Object>{'activeVersionNumber'=>version}});
            Object priorId=row.get('Id');
            row=current(name);
            require(row!=null && row.get('Id')==priorId &&
                ((Map<String,Object>)row.get('Definition')).get('ActiveVersionId')==(enable?priorId:null),
                'Change not confirmed. Check Flow Builder before retrying.');
        }
        return new Map<String,Object>{'status'=>row.get('Status'),'versionId'=>row.get('Id'),
            'version'=>row.get('VersionNumber'),'modified'=>row.get('LastModifiedDate'),'name'=>name};
    }
}
