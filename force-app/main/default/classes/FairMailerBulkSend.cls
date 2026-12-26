/**
 * Enables admins, recruiters, and nonprofit staff to preview and send operational
 * templated emails in bulk from ANY accessible Standard or Custom/Namespaced SObject
 * (e.g. npe01__OppPayment__c, GiftTransaction, Placement__c, TR1__Closing_Report__c, CampaignMember)
 * via FairMailerSendEmail (50:1 batch callouts + bulk SOQL + Activity Timeline logging).
 */
public with sharing class FairMailerBulkSend {
    private static final Integer MAX_DISPATCH_ROWS = 2000;
    /** Above MAX_DISPATCH_ROWS a run is split and sent in the background. */
    private static final Integer MAX_BACKGROUND_ROWS = 50000;
    private static final Integer PREVIEW_LIMIT = 25;
    private static final Map<String, String> ALLOWED_OPS = new Map<String, String>{
        '=' => '=',
        'eq' => '=',
        '!=' => '!=',
        'neq' => '!=',
        '>' => '>',
        'gt' => '>',
        '>=' => '>=',
        'gte' => '>=',
        '<' => '<',
        'lt' => '<',
        '<=' => '<=',
        'lte' => '<='
    };

    private static void require(Boolean ok, String message) {
        if (ok != true) {
            AuraHandledException ex = new AuraHandledException(message);
            ex.setMessage(message);
            throw ex;
        }
    }

    private static String normalizeOp(String rawOp) {
        if (String.isBlank(rawOp)) return '=';
        String mapped = ALLOWED_OPS.get(rawOp.trim().toLowerCase());
        require(String.isNotBlank(mapped), 'Unsupported filter operator. Use =, !=, >, >=, <, or <=.');
        return mapped;
    }

    private static String buildWhereClause(
        Schema.DescribeSObjectResult objDesc,
        String optOutPath,
        String filterField,
        String filterOp,
        String filterValue
    ) {
        List<String> clauses = new List<String>();
        if (String.isNotBlank(optOutPath)) {
            clauses.add(optOutPath + ' = false');
        }
        require(String.isBlank(filterField) == String.isBlank(filterValue), 'Complete both parts of the filter or clear it.');
        if (String.isNotBlank(filterField) && String.isNotBlank(filterValue)) {
            String validFilter = FairMailerSchemaService.validateFieldPath(objDesc, filterField);
            require(String.isNotBlank(validFilter), 'Filter field is inaccessible or invalid.');
            Schema.DescribeFieldResult fd = FairMailerSchemaService.resolveFieldDescribe(objDesc, validFilter);
            require(fd != null && fd.isFilterable(), 'Filter field cannot be filtered in SOQL.');

            String op = normalizeOp(filterOp);
            String trimmedVal = filterValue.trim();
            Schema.DisplayType dt = fd.getType();

            if (dt == Schema.DisplayType.BOOLEAN) {
                require(op == '=' || op == '!=', 'Boolean filters only support = or !=.');
                String lower = trimmedVal.toLowerCase();
                require(lower == 'true' || lower == 'false', 'Boolean filter value must be true or false.');
                clauses.add(validFilter + ' ' + op + ' ' + lower);
            } else if (
                dt == Schema.DisplayType.CURRENCY
                || dt == Schema.DisplayType.DOUBLE
                || dt == Schema.DisplayType.INTEGER
                || dt == Schema.DisplayType.LONG
                || dt == Schema.DisplayType.PERCENT
            ) {
                require(Pattern.matches('-?[0-9]+(\\.[0-9]+)?', trimmedVal), 'Enter a numeric value for ' + validFilter + '.');
                clauses.add(validFilter + ' ' + op + ' ' + trimmedVal);
            } else if (dt == Schema.DisplayType.DATE) {
                require(Pattern.matches('[0-9]{4}-[0-9]{2}-[0-9]{2}', trimmedVal), 'Use YYYY-MM-DD format for date filter ' + validFilter + '.');
                clauses.add(validFilter + ' ' + op + ' ' + trimmedVal);
            } else {
                clauses.add(validFilter + ' ' + op + ' \'' + String.escapeSingleQuotes(trimmedVal) + '\'');
            }
        }
        return clauses.isEmpty() ? '' : ' WHERE ' + String.join(clauses, ' AND ');
    }

    @AuraEnabled(cacheable=false)
    public static List<Map<String, Object>> searchCampaigns(String searchTerm) {
        List<Map<String, Object>> out = new List<Map<String, Object>>();
        Schema.SObjectType campType = Schema.getGlobalDescribe().get('Campaign');
        if (campType == null) return out;
        Schema.DescribeSObjectResult d = campType.getDescribe();
        if (!d.isAccessible() || !d.isQueryable()) return out;

        String soql = 'SELECT Id, Name, Status, NumberOfContacts, NumberOfLeads FROM Campaign';
        String pattern = null;
        if (String.isNotBlank(searchTerm)) {
            pattern = '%' + String.escapeSingleQuotes(searchTerm.trim()) + '%';
            soql += ' WHERE Name LIKE :pattern';
        }
        soql += ' WITH USER_MODE ORDER BY LastModifiedDate DESC LIMIT 20';

        List<SObject> reviewed = Database.query(soql);
        for (SObject rec : reviewed) {
            Integer contacts = rec.get('NumberOfContacts') != null ? Integer.valueOf(String.valueOf(rec.get('NumberOfContacts'))) : 0;
            Integer leads = rec.get('NumberOfLeads') != null ? Integer.valueOf(String.valueOf(rec.get('NumberOfLeads'))) : 0;
            out.add(new Map<String, Object>{
                'id' => String.valueOf(rec.get('Id')),
                'name' => String.valueOf(rec.get('Name')),
                'status' => rec.get('Status') != null ? String.valueOf(rec.get('Status')) : '',
                'members' => contacts + leads
            });
        }
        return out;
    }

    public class Rule {
        public String field, op, value;
    }
    public class Audience {
        public String consent, ledger, approvedField;
        public Id selection, job;
        public String jobSkill,jobLocation,candidateSkill,candidateLocation;
        public Integer statementYear;
        public List<Rule> rules;
        public List<Id> ids;
    }
    private static Id recordId(Object value,Schema.DescribeSObjectResult obj) {
        String text=value==null?'':String.valueOf(value);
        if(!Pattern.matches('[a-zA-Z0-9]{15}([a-zA-Z0-9]{3})?',text)) return null;
        try {
            Id found=Id.valueOf(text);
            return found.getSObjectType()==obj.getSObjectType()?found:null;
        } catch(Exception notAnId) { return null; }
    }
    private static List<Id> selectedRows(Id source,Schema.DescribeSObjectResult obj) {
        Set<Id> ids=new Set<Id>();
        if(String.valueOf(source).startsWith('00O')) {
            Reports.ReportResults report=Reports.ReportManager.runReport(String.valueOf(source),true);
            require(report.getAllData() && report.getFactMap().size()==1,'Choose a complete tabular report with up to 2,000 rows.');
            Reports.ReportFactWithDetails fact=(Reports.ReportFactWithDetails)report.getFactMap().get('T!T');
            require(fact!=null && !fact.getRows().isEmpty(),'This report has no rows, or it is grouped. Choose an ungrouped report.');
            // Name and lookup columns carry the record ID, so most reports work without an ID column.
            Integer column=-1;
            List<Reports.ReportDataCell> cells=fact.getRows()[0].getDataCells();
            for(Integer i=0;i<cells.size() && column<0;i++) if(recordId(cells[i].getValue(),obj)!=null) column=i;
            require(column>=0,'Add the '+obj.getLabel()+' name or ID to this report first.');
            for(Reports.ReportDetailRow row:fact.getRows()) {
                Id value=recordId(row.getDataCells()[column].getValue(),obj);
                if(value!=null) ids.add(value);
            }
        } else {
            require(String.valueOf(source).startsWith('00B'),'Choose a list view or report.');
            List<ListView> views=[SELECT Id,SobjectType FROM ListView WHERE Id=:source WITH USER_MODE];
            require(views.size()==1 && views[0].SobjectType==obj.getName(),'Select a list view for this object.');
            ApexPages.StandardSetController ctrl=new ApexPages.StandardSetController(Database.getQueryLocator('SELECT Id FROM '+obj.getName()));
            ctrl.setFilterId(source);
            require(ctrl.getFilterId()==source && ctrl.getCompleteResult(),'Choose a list view with up to 10,000 records.');
            ctrl.setPageSize(2000);
            for(SObject row:ctrl.getRecords()) ids.add(row.Id);
            while(ctrl.getHasNext()) {
                ctrl.next();
                for(SObject row:ctrl.getRecords()) ids.add(row.Id);
            }
        }
        return new List<Id>(ids);
    }
    private static void matchJob(Audience a) {
        Schema.DescribeSObjectResult obj=a.job.getSObjectType().getDescribe();
        String skill=FairMailerSchemaService.validateFieldPath(obj,a.jobSkill);
        String location=FairMailerSchemaService.validateFieldPath(obj,a.jobLocation);
        require(skill!=null && location!=null && skill!=location && String.isNotBlank(a.candidateSkill) &&
            String.isNotBlank(a.candidateLocation),'Map skill and location for both records.');
        Id jobId=a.job;
        List<SObject> jobs=Database.query('SELECT '+skill+','+location+' FROM '+obj.getName()+' WHERE Id=:jobId WITH USER_MODE');
        require(jobs.size()==1,'Job record unavailable.');
        if(a.rules==null) a.rules=new List<Rule>();
        for(String path:new List<String>{skill,location}) {
            Object term=FairMailerSchemaService.readFieldPath(jobs[0],path);
            require(term!=null,'Job skill and location cannot be blank.');
            Rule condition=new Rule();
            condition.field=path==skill?a.candidateSkill:a.candidateLocation;
            condition.op='=';
            condition.value=String.valueOf(term);
            a.rules.add(condition);
        }
    }
    /** Everything needed to read one audience, for a preview, a direct send or a background run. */
    private class Plan {
        Schema.DescribeSObjectResult obj;
        String emailPath,optOut,whereSql,orderSql;
        Map<String,Object> binds=new Map<String,Object>();
        String query(String fields,Integer cap) {
            return 'SELECT '+fields+' FROM '+obj.getName()+whereSql+orderSql+' LIMIT '+cap;
        }
        Integer amount(Boolean withEmail,Integer cap) {
            return Database.countQueryWithBinds('SELECT COUNT() FROM '+obj.getName()+whereSql+(withEmail?' AND '+emailPath+'!=null':'')+' LIMIT '+cap,
                binds,AccessLevel.USER_MODE);
        }
        List<SObject> read(String fields,Integer cap) {
            return Database.queryWithBinds(query(fields,cap),binds,AccessLevel.USER_MODE);
        }
        void reachableOnly() {
            Schema.DescribeFieldResult fd=FairMailerSchemaService.resolveFieldDescribe(obj,emailPath);
            require(fd!=null && fd.isFilterable(),'This email field supports runs of up to 2,000 records.');
            whereSql+=' AND '+emailPath+'!=null';
        }
    }
    /** `selected` limits the audience to records that an earlier step already selected. */
    private static Plan plan(String objectApiName,String emailFieldPath,String filterField,String filterOp,String filterValue,String options,List<Id> selected) {
        require(String.isNotBlank(objectApiName), 'Choose a Salesforce object first.');
        Schema.SObjectType sType = Schema.getGlobalDescribe().get(objectApiName.trim());
        require(sType != null, 'Object unavailable: ' + objectApiName);
        Plan p=new Plan();
        p.obj=sType.getDescribe();
        require(p.obj.isAccessible() && p.obj.isQueryable(), 'You do not have read access to ' + objectApiName);
        p.emailPath = String.isNotBlank(emailFieldPath)
            ? FairMailerSchemaService.validateFieldPath(p.obj, emailFieldPath)
            : FairMailerSchemaService.guessRecipientFieldPath(p.obj.getName());
        require(String.isNotBlank(p.emailPath), 'Choose an accessible email field path (e.g. Email, Candidate__r.Email, or Donor.PersonEmail).');
        p.optOut = FairMailerSchemaService.resolveOptOutPath(p.obj, p.emailPath);
        String whereSql = buildWhereClause(p.obj, p.optOut, filterField, filterOp, filterValue);
        Audience a = String.isBlank(options) ? new Audience() : (Audience)JSON.deserialize(options, Audience.class);
        if(selected!=null) {
            a.selection=null;
            a.ids=null;
            p.binds.put('pool',selected);
        }
        p.whereSql=narrow(p,whereSql,a);
        p.orderSql = p.obj.fields.getMap().containsKey('lastmodifieddate') ? ' ORDER BY LastModifiedDate DESC, Id' : ' ORDER BY Id';
        return p;
    }
    private static String narrow(Plan p, String whereSql, Audience a) {
        Schema.DescribeSObjectResult obj=p.obj;
        String optOut=p.optOut;
        require(a.selection==null || a.ids==null,'Choose a report, list view or pasted IDs separately.');
        if(a.selection!=null) p.binds.put('pool',selectedRows(a.selection,obj));
        if(a.job!=null) matchJob(a);
        List<String> parts = new List<String>();
        if (String.isNotBlank(whereSql)) parts.add(whereSql.substring(7));
        if (String.isNotBlank(a.consent)) {
            String path = FairMailerSchemaService.validateFieldPath(obj, a.consent);
            require(String.isNotBlank(path), 'Choose a readable consent checkbox.');
            Schema.DescribeFieldResult fd = FairMailerSchemaService.resolveFieldDescribe(obj,path);
            require(fd.isFilterable() && fd.getType()==Schema.DisplayType.BOOLEAN && path != optOut, 'Choose a positive consent checkbox.');
            parts.add(path + ' = true');
        } else require(String.isNotBlank(optOut), 'No accessible opt-out field. Map a consent checkbox before sending.');
        if (a.rules != null) {
            require(a.rules.size() <= 8, 'Use at most six additional filters.');
            for (Rule rule : a.rules) {
                require(String.isNotBlank(rule.field), 'Complete the additional filters.');
                parts.add(buildWhereClause(obj,null,rule.field,rule.op,rule.value).substring(7));
            }
        }
        if (a.ids != null) {
            require(!a.ids.isEmpty() && a.ids.size() <= MAX_DISPATCH_ROWS,'Select 1–2,000 IDs.');
            for (Id source : a.ids)
                require(source != null && source.getSObjectType()==obj.getSObjectType(), 'Check the selected record IDs and object.');
            p.binds.put('pool',a.ids);
        }
        if (p.binds.containsKey('pool')) {
            require(!((List<Id>)p.binds.get('pool')).isEmpty(),'This list view or report has no records.');
            parts.add('Id IN :pool');
        }
        return ' WHERE ' + String.join(parts,' AND ');
    }
    // Only include gifts explicitly approved by the nonprofit. Never infer deductibility from a won sale.
    public class Summary {
        public Decimal total=0;
        public List<String> lines=new List<String>();
        public Map<String,Object> variables(Integer yr) {
            return new Map<String,Object>{'tax_year'=>String.valueOf(yr),'total_gifts'=>String.valueOf(total.setScale(2)),
                'gift_lines'=>String.join(lines,' · ')};
        }
    }
    private static Map<Id,Summary> statements(List<SObject> rows,String options) {
        if (String.isBlank(options)) return null;
        Audience a=(Audience)JSON.deserialize(options,Audience.class);
        if (a.statementYear==null) return null;
        require(a.statementYear>=1900 && a.statementYear<=Date.today().year(), 'Choose a valid year.');
        require(!UserInfo.isMultiCurrencyOrganization(),'Use a single-currency org for annual summaries.');
        Boolean cloud=a.ledger=='GiftTransaction';
        require(cloud || a.ledger=='Opportunity','Choose a gift ledger.');
        Schema.SObjectType ledger=Schema.getGlobalDescribe().get(a.ledger);
        require(ledger!=null && ledger.getDescribe().isAccessible(),'Gift ledger unavailable.');
        require(String.isNotBlank(a.approvedField) && !a.approvedField.contains('.'),'Map an approved gift checkbox.');
        String approved=FairMailerSchemaService.validateFieldPath(ledger.getDescribe(),a.approvedField);
        require(String.isNotBlank(approved) && approved.endsWith('__c') &&
            FairMailerSchemaService.resolveFieldDescribe(ledger.getDescribe(),approved).getType()==Schema.DisplayType.Boolean,
            'Select a custom checkbox that marks reconciled gifts.');
        Set<Id> households=new Set<Id>();
        for(SObject row:rows) {
            require(row.Id.getSObjectType()==Account.SObjectType,'Select Account for annual statements.');
            households.add(row.Id);
        }
        String ownerField=cloud?'DonorId':'AccountId';
        String dateField=cloud?'TransactionDate':'CloseDate';
        String amountField=cloud?'CurrentAmount':'Amount';
        Date first=Date.newInstance(a.statementYear,1,1), untilDate=first.addYears(1);
        String query='SELECT '+ownerField+', '+dateField+', '+amountField+' FROM '+ledger.getDescribe().getName()+
            ' WHERE '+ownerField+' IN :households AND '+dateField+' >= :first AND '+dateField+' < :untilDate AND '+approved+
            ' = true AND '+(cloud?'Status = \'Paid\'':'IsWon = true')+' WITH USER_MODE ORDER BY '+dateField+', Id LIMIT 3001';
        List<SObject> gifts=Database.query(query);
        require(gifts.size()<=3000,'Over 3,000 gifts. Narrow the account selection.');
        Map<Id,Summary> result=new Map<Id,Summary>();
        for(SObject gift:gifts) {
            Id ownerId=(Id)gift.get(ownerField);
            Decimal amount=(Decimal)gift.get(amountField);
            require(amount!=null && amount>0,'Resolve missing amounts and adjustments before generating statements.');
            if(!result.containsKey(ownerId)) result.put(ownerId,new Summary());
            Summary s=result.get(ownerId);
            s.total+=amount;
            s.lines.add(String.valueOf((Date)gift.get(dateField))+' '+String.valueOf(amount.setScale(2)));
        }
        return result;
    }
    /** Large runs confirm the exact filters and size. Each group checks consent again right before it is sent. */
    private static String sizeReview(Plan p,Integer amount) {
        return EncodingUtil.convertToHex(Crypto.generateDigest('SHA-256',
            Blob.valueOf(p.obj.getName()+p.whereSql+JSON.serialize(p.binds)+amount)));
    }
    private static String fingerprint(List<SObject> rows, String path,Map<Id,Summary> totals) {
        List<String> items = new List<String>();
        for (SObject row : rows) items.add(JSON.serialize(new List<Object>{row.Id,FairMailerSchemaService.readFieldPath(row,path),totals==null?null:totals.get(row.Id)}));
        return EncodingUtil.convertToHex(Crypto.generateDigest('SHA-256',Blob.valueOf(String.join(items,'|'))));
    }
    @AuraEnabled(cacheable=false)
    public static Map<String, Object> preview(
        String objectApiName,
        String emailFieldPath,
        String filterField,
        String filterOp,
        String filterValue,
        Integer maxRows, String options
    ) {
        Plan p=plan(objectApiName,emailFieldPath,filterField,filterOp,filterValue,options,null);
        Schema.DescribeSObjectResult objDesc = p.obj;
        String resolvedEmailPath = p.emailPath;
        String optOutPath = p.optOut;

        String labelField = null;
        Map<String, Schema.SObjectField> fields = objDesc.fields.getMap();
        for (String fk : fields.keySet()) {
            Schema.DescribeFieldResult fd = fields.get(fk).getDescribe();
            if (fd.isNameField() && fd.isAccessible()) {
                labelField = fd.getName();
                break;
            }
        }
        // Contact roles and similar links have no name of their own, so show the person's.
        if (labelField == null && resolvedEmailPath.contains('.')) {
            String person = resolvedEmailPath.substringBeforeLast('.') + '.Name';
            if (FairMailerSchemaService.resolveFieldDescribe(objDesc, person) != null) labelField = person;
        }
        Set<String> selectSet = new Set<String>{ 'Id', resolvedEmailPath };
        if (String.isNotBlank(labelField)) selectSet.add(labelField);

        String columns = String.join(new List<String>(selectSet), ', ');
        Integer cap = (maxRows != null && maxRows > 0) ? Math.min(maxRows, MAX_BACKGROUND_ROWS) : 200;
        Integer matched = cap > MAX_DISPATCH_ROWS ? p.amount(false,cap) : 0;
        Boolean background = matched > MAX_DISPATCH_ROWS;
        if (background) p.reachableOnly();
        Integer reachable = background ? p.amount(false,cap) : 0;
        List<SObject> rows = p.read(columns, background ? PREVIEW_LIMIT : Math.min(cap, MAX_DISPATCH_ROWS));
        Map<Id,Summary> totals=statements(rows,options);
        Integer eligible = 0;
        Integer skippedBlank = 0;
        List<Map<String, String>> sample = new List<Map<String, String>>();

        for (SObject rec : rows) {
            if(totals!=null && !totals.containsKey(rec.Id)) continue;
            Object rawEmail = FairMailerSchemaService.readFieldPath(rec, resolvedEmailPath);
            String email = rawEmail != null ? String.valueOf(rawEmail).trim() : '';
            if (String.isBlank(email) || !email.contains('@')) {
                skippedBlank += 1;
                continue;
            }
            eligible += 1;
            if (sample.size() < PREVIEW_LIMIT) {
                Object rawLabel = String.isNotBlank(labelField) ? FairMailerSchemaService.readFieldPath(rec, labelField) : rec.Id;
                sample.add(new Map<String, String>{
                    'id' => String.valueOf(rec.Id),
                    'label' => rawLabel != null ? String.valueOf(rawLabel) : String.valueOf(rec.Id),
                    'statement' => totals==null?null:String.join(totals.get(rec.Id).lines,' · ')+' = '+totals.get(rec.Id).total.setScale(2), 'email' => email
                });
            }
        }

        return new Map<String, Object>{
            'objectApiName' => objDesc.getName(),
            'emailFieldPath' => resolvedEmailPath,
            'optOutField' => optOutPath,
            'review' => background ? sizeReview(p,reachable) : fingerprint(rows,resolvedEmailPath,totals),
            'background' => background,
            'scanned' => background ? matched : rows.size(),
            'eligible' => background ? reachable : eligible,
            'skippedBlank' => background ? Math.max(0,matched-reachable) : skippedBlank,
            'sample' => sample
        };
    }

    private static Map<String,Object> config(String payloadJson) {
        require(String.isNotBlank(payloadJson), 'Bulk send configuration is required.');
        Map<String, Object> cfg = (Map<String, Object>) JSON.deserializeUntyped(payloadJson);
        require(cfg.get('confirmed') == true, 'Confirm the recipient preview before sending.');
        String sender = text(cfg,'sender');
        String runName = text(cfg,'runName');
        String templateSlug = text(cfg,'templateSlug').toLowerCase();
        require(String.isNotBlank((String)cfg.get('objectApiName')) && String.isNotBlank(templateSlug), 'Object and synced template slug are required.');
        require(Pattern.matches('[^\\s@<>]+@[^\\s@<>]+\\.[^\\s@<>]+', sender), 'Enter a valid sender address on a verified domain.');
        require(Pattern.matches('[A-Za-z0-9_-]{2,48}', runName), 'Run name must be 2–48 letters, numbers, hyphens or underscores.');
        require(String.isNotBlank((String)cfg.get('emailFieldPath')), 'Email field path is invalid or inaccessible.');
        // Ensure template is synced before dispatching a bulk run.
        require([SELECT COUNT() FROM FairMailer_Template__c WHERE Slug__c = :templateSlug AND Sync_Status__c = 'Synced' WITH USER_MODE LIMIT 1] == 1,
            'Sync template "' + templateSlug + '" in FairMailer Studio before running a bulk send.');
        return cfg;
    }
    private static String text(Map<String,Object> cfg,String key) {
        return cfg.get(key) == null ? '' : String.valueOf(cfg.get(key)).trim();
    }
    private static Plan plan(Map<String,Object> cfg,List<Id> selected) {
        return plan((String)cfg.get('objectApiName'),(String)cfg.get('emailFieldPath'),(String)cfg.get('filterField'),
            (String)cfg.get('filterOp'),(String)cfg.get('filterValue'),(String)cfg.get('options'),selected);
    }

    @AuraEnabled(cacheable=false)
    public static Map<String, Object> dispatch(String payloadJson) {
        Map<String,Object> cfg=config(payloadJson);
        Plan p=plan(cfg,null);
        Integer maxRows = cfg.get('maxRows') != null ? Integer.valueOf(String.valueOf(cfg.get('maxRows'))) : 200;
        Integer cap = Math.max(1, Math.min(maxRows, MAX_BACKGROUND_ROWS));
        if (cap > MAX_DISPATCH_ROWS && p.amount(false,cap) > MAX_DISPATCH_ROWS) {
            p.reachableOnly();
            Integer amount=p.amount(false,cap);
            require(sizeReview(p,amount).equals((String)cfg.get('review')), 'Recipients changed. Preview and confirm again.');
            Id job=Database.executeBatch(new FairMailerBulkRun(payloadJson,(List<Id>)p.binds.get('pool')),cfg.get('attachPdf')==true?50:200);
            return new Map<String, Object>{'runName'=>text(cfg,'runName'),'jobId'=>job,'totalSubmitted'=>amount,
                'accepted'=>0,'deferred'=>amount,'failed'=>0,'skipped'=>0};
        }
        List<SObject> reviewed = p.read('Id, '+p.emailPath,Math.min(cap, MAX_DISPATCH_ROWS));
        Map<Id,Summary> totals=statements(reviewed,(String)cfg.get('options'));
        require(fingerprint(reviewed,p.emailPath,totals).equals((String)cfg.get('review')), 'Recipients changed. Preview and confirm again.');
        List<FairMailerSendEmail.Request> reqs=requests(cfg,p,reviewed,totals);
        require(!reqs.isEmpty(), 'No eligible records with a valid email address matched your filter.');
        Map<String,Object> out=tally(FairMailerSendEmail.send(reqs));
        out.put('runName',text(cfg,'runName'));
        out.put('totalSubmitted',reqs.size());
        out.put('skipped',reviewed.size()-reqs.size());
        return out;
    }

    public static Database.QueryLocator locator(String payloadJson,List<Id> pool) {
        Map<String,Object> cfg=config(payloadJson);
        Plan p=plan(cfg,pool);
        p.reachableOnly();
        return Database.getQueryLocatorWithBinds(p.query('Id',Math.min(Integer.valueOf(String.valueOf(cfg.get('maxRows'))),MAX_BACKGROUND_ROWS)),
            p.binds,AccessLevel.USER_MODE);
    }
    /** Reads the group again, so opt-outs and edits made since the run started are respected. */
    public static Map<String,Object> sendGroup(String payloadJson,List<Id> ids) {
        Map<String,Object> cfg=config(payloadJson);
        Plan p=plan(cfg,ids);
        List<SObject> rows=p.read('Id, '+p.emailPath,MAX_DISPATCH_ROWS);
        List<FairMailerSendEmail.Request> reqs=requests(cfg,p,rows,statements(rows,(String)cfg.get('options')));
        if(reqs.isEmpty()) return tally(new List<FairMailerSendEmail.Result>());
        List<FairMailerSendEmail.Result> results=FairMailerSendEmail.send(reqs);
        List<FairMailerSendEmail.Request> again=new List<FairMailerSendEmail.Request>();
        for(Integer i=0;i<results.size();i++) if(!results[i].accepted && !results[i].deferred && results[i].retryable) again.add(reqs[i]);
        // Request keys stay the same, so FairMailer never sends one of these twice.
        if(!again.isEmpty() && Limits.getQueueableJobs()<Limits.getLimitQueueableJobs() && !Test.isRunningTest()) {
            System.enqueueJob(new FairMailerSendEmail.Background(again,2),2);
            for(FairMailerSendEmail.Result r:results) if(!r.accepted && r.retryable) r.deferred=true;
        }
        return tally(results);
    }
    private static Map<String,Object> tally(List<FairMailerSendEmail.Result> results) {
        Integer accepted=0,deferred=0,failed=0;
        for (FairMailerSendEmail.Result r : results) {
            if (r.accepted) accepted++;
            else if (r.deferred) deferred++;
            else failed++;
        }
        return new Map<String,Object>{'accepted'=>accepted,'deferred'=>deferred,'failed'=>failed};
    }
    private static List<FairMailerSendEmail.Request> requests(Map<String,Object> cfg,Plan p,List<SObject> rows,Map<Id,Summary> totals) {
        String options=(String)cfg.get('options');
        String templateSlug=text(cfg,'templateSlug').toLowerCase();
        String runName=text(cfg,'runName');
        require((totals!=null)==(templateSlug=='annual-household-statement'),'Select the Annual household statement template and a year together.');
        Map<String, Object> shared = new Map<String, Object>();
        if (cfg.get('staticVariables') instanceof Map<String, Object>) {
            Map<String, Object> raw = (Map<String, Object>) cfg.get('staticVariables');
            for (String k : raw.keySet())
                if (String.isNotBlank(k) && raw.get(k) != null && String.isNotBlank(String.valueOf(raw.get(k))))
                    shared.put(k.trim(), String.valueOf(raw.get(k)).trim());
        }
        String tags=JSON.serialize(new Map<String, String>{ 'bulk_run' => runName, 'object' => p.obj.getName() });
        List<FairMailerSendEmail.Request> reqs = new List<FairMailerSendEmail.Request>();
        for (SObject rec : rows) {
            if(totals!=null && !totals.containsKey(rec.Id)) continue;
            Object rawEmail = FairMailerSchemaService.readFieldPath(rec, p.emailPath);
            String toAddr = rawEmail != null ? String.valueOf(rawEmail).trim() : '';
            if (!toAddr.contains('@')) continue;
            FairMailerSendEmail.Request r = new FairMailerSendEmail.Request();
            r.sender = text(cfg,'sender');
            r.recipient = toAddr;
            r.templateSlug = templateSlug;
            r.tracking = cfg.get('tracking')==true;
            r.recordId = String.valueOf(rec.Id);
            r.idempotencyKey = runName + '-' + String.valueOf(rec.Id);
            r.attachPdf = cfg.get('attachPdf')==true;
            Map<String,Object> values=shared.clone();
            if(totals!=null) values.putAll(totals.get(rec.Id).variables(((Audience)JSON.deserialize(options,Audience.class)).statementYear));
            if(!values.isEmpty()) r.variablesJson=JSON.serialize(values);
            r.tagsJson = tags;
            reqs.add(r);
        }
        return reqs;
    }
}
