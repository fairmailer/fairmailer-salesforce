/**
 * Synchronizes recent FairMailer delivery and bounce statuses back into
 * FairMailer_Activity__c automatically (hourly via Schedulable or on demand from Studio)
 * across up to 2,000 pending sends without clicking Refresh Status one record at a time.
 */
public with sharing class FairMailerStatusSync implements Schedulable, Callable {
    public static final String JOB_NAME = 'FairMailer Hourly Delivery Sync';
    private static final Integer MAX_PENDING_ROWS = 2000;
    private static final Integer MAX_LIST_PAGES = 20;
    private static final Set<String> TERMINAL_STATES = new Set<String>{
        'delivered', 'bounced', 'complained', 'rejected', 'suppressed', 'failed', 'Test · delivered','Test · bounced','Test · failed','Test · suppressed','Test · rejected','Test · complained'
    };

    public class Worker implements Queueable, Database.AllowsCallouts {
        private Id cursor;
        public Worker() {}
        public Worker(Id afterId) { cursor=afterId; }
        public void execute(QueueableContext qc) {
            syncBatchInternal(cursor);
        }
    }

    public void execute(SchedulableContext sc) {
        System.enqueueJob(new Worker());
    }
    public Object call(String action, Map<String, Object> args) {
        if (action == 'hourly') System.enqueueJob(new Worker());
        return null;
    }

    @AuraEnabled(cacheable=false)
    public static Map<String, Object> syncNow() {
        return syncBatchInternal(null);
    }

    @AuraEnabled(cacheable=false)
    public static Map<String, Object> scheduleStatus() {
        List<CronTrigger> jobs = [
            SELECT Id, State, NextFireTime
            FROM CronTrigger
            WHERE CronJobDetail.Name = :JOB_NAME
            LIMIT 1
        ];
        return new Map<String, Object>{
            'scheduled' => !jobs.isEmpty(),
            'nextFireTime' => !jobs.isEmpty() && jobs[0].NextFireTime != null
                ? String.valueOf(jobs[0].NextFireTime)
                : null
        };
    }

    @AuraEnabled(cacheable=false)
    public static Map<String, Object> scheduleHourly() {
        List<CronTrigger> existing = [
            SELECT Id FROM CronTrigger WHERE CronJobDetail.Name = :JOB_NAME LIMIT 1
        ];
        if (existing.isEmpty()) {
            System.schedule(JOB_NAME, '0 15 * * * ?', new FairMailerClock('FairMailerStatusSync', 'hourly'));
        }
        return scheduleStatus();
    }

    @AuraEnabled(cacheable=false)
    public static Map<String, Object> stopHourly() {
        for (CronTrigger ct : [SELECT Id FROM CronTrigger WHERE CronJobDetail.Name = :JOB_NAME]) {
            System.abortJob(ct.Id);
        }
        return scheduleStatus();
    }

    private static Map<String, Object> syncBatchInternal(Id afterId) {
        Integer checked = 0;
        Integer updated = 0;
        Integer delivered = 0;
        Integer bounced = 0;
        Boolean realBounce = false;

        if (!Schema.sObjectType.FairMailer_Activity__c.isAccessible()
            || !Schema.sObjectType.FairMailer_Activity__c.isUpdateable()) {
            return new Map<String, Object>{ 'checked' => 0, 'updated' => 0, 'delivered' => 0, 'bounced' => 0 };
        }


        // Null comparisons are not a SOQL lower bound. Use the object prefix for the first page.
        if (afterId == null) afterId = Id.valueOf(FairMailer_Activity__c.SObjectType.getDescribe().getKeyPrefix() + '000000000000');
        List<FairMailer_Activity__c> pending = [
            SELECT Id, EmailId__c, Status__c, RecordId__c, Template__c, EventKey__c
            FROM FairMailer_Activity__c
            WHERE Id > :afterId
              AND (EmailId__c != null OR (Status__c='accepted' AND Template__c LIKE 'Campaign · %' AND EventKey__c != null AND CreatedDate=LAST_N_DAYS:90))
              AND Status__c NOT IN :TERMINAL_STATES
            WITH USER_MODE
            ORDER BY Id ASC
            LIMIT :MAX_PENDING_ROWS
        ];
        if (pending.isEmpty()) {
            return new Map<String, Object>{ 'checked' => 0, 'updated' => 0, 'delivered' => 0, 'bounced' => 0 };
        }

        List<String> campaignKeys=new List<String>();
        Set<String> neededIds = new Set<String>();
        for (FairMailer_Activity__c act : pending) {
            if (String.isNotBlank(act.EmailId__c) && Pattern.matches('em_[a-zA-Z0-9_-]+', act.EmailId__c)) {
                neededIds.add(act.EmailId__c);
            } else if(act.EmailId__c==null && Pattern.matches('[a-f0-9]{64}',act.EventKey__c)) {
                campaignKeys.add(act.EventKey__c);
            }
        }
        if (neededIds.isEmpty() && campaignKeys.isEmpty()) {
            return new Map<String, Object>{ 'checked' => 0, 'updated' => 0, 'delivered' => 0, 'bounced' => 0 };
        }

        Map<String,String> campaignStates=FairMailerMarketing.delivery(campaignKeys);
        // Paginate GET /v1/emails?after=... (up to 20 pages) until all pending IDs are matched.
        Map<String, Map<String, Object>> remoteById = new Map<String, Map<String, Object>>();
        String cursor = null;
        for (Integer page = 0; !neededIds.isEmpty() && page < MAX_LIST_PAGES; page++) {
            if (Limits.getCallouts() >= Limits.getLimitCallouts() - 10) break;
            FairMailerClient.ApiResponse listRes = FairMailerClient.listEmailsPage(cursor);
            if (!listRes.ok || listRes.body == null || !(listRes.body.get('data') instanceof List<Object>)) {
                break;
            }
            List<Object> rows = (List<Object>) listRes.body.get('data');
            for (Object item : rows) {
                if (!(item instanceof Map<String, Object>)) continue;
                Map<String, Object> row = (Map<String, Object>) item;
                String idVal = (String) row.get('id');
                if (String.isNotBlank(idVal) && neededIds.contains(idVal)) {
                    remoteById.put(idVal, row);
                }
            }
            if (remoteById.size() >= neededIds.size()) break;
            Object nextCursor = listRes.body.get('after');
            if (nextCursor == null || String.isBlank(String.valueOf(nextCursor))) break;
            cursor = String.valueOf(nextCursor);
        }

        List<FairMailer_Activity__c> toUpdate = new List<FairMailer_Activity__c>();
        Map<Id,SObject> receipts=new Map<Id,SObject>();
        Id lastChecked;
        for (FairMailer_Activity__c act : pending) {
            if (Limits.getCallouts() >= Limits.getLimitCallouts()-5 || Limits.getHeapSize() > Limits.getLimitHeapSize()*0.8) break;
            lastChecked = act.Id;
            if(act.EmailId__c==null) {
                String state=campaignStates.get(act.EventKey__c);
                if(state!=null) {
                    checked++;
                    if(state=='delivered') delivered++;
                    else { bounced++; realBounce = true; }
                    toUpdate.add(new FairMailer_Activity__c(Id=act.Id,Status__c=state));
                }
                continue;
            }
            if (String.isBlank(act.EmailId__c) || !neededIds.contains(act.EmailId__c)) {
                continue;
            }
            Map<String, Object> remote = remoteById.get(act.EmailId__c);
            if (remote == null && Limits.getCallouts() < Limits.getLimitCallouts() - 5) {
                FairMailerClient.ApiResponse singleRes = FairMailerClient.request(
                    'GET',
                    '/v1/emails/' + act.EmailId__c,
                    null,
                    null,
                    new Set<Integer>{ 200 }
                );
                if (singleRes.ok && singleRes.body != null) {
                    remote = singleRes.body;
                }
            }
            if (remote == null || remote.get('status') == null) continue;
            checked += 1;

            String rawStatus = String.valueOf(remote.get('status'));
            String formatted = remote.get('sandbox') == true ? ('Test · ' + rawStatus) : rawStatus;
            if (formatted != act.Status__c) {
                toUpdate.add(new FairMailer_Activity__c(Id = act.Id, Status__c = formatted));
                String lower = rawStatus.toLowerCase();
                if(remote.get('sandbox')!=true && (lower=='delivered'||lower=='bounced') &&
                    (act.Template__c=='annual-household-statement'||act.Template__c=='npsp-donation-receipt') &&
                    String.isNotBlank(act.RecordId__c)) {
                    Id source=Id.valueOf(act.RecordId__c);
                    Schema.SObjectType expected=act.Template__c=='annual-household-statement'?Account.SObjectType:Opportunity.SObjectType;
                    if(source.getSObjectType()==expected) {
                        SObject receipt=expected.newSObject(source);
                        receipt.put('FairMailer_Acknowledgment_Status__c',lower);
                        receipt.put('FairMailer_Acknowledgment_Date__c',lower=='delivered'?Date.today():null);
                        receipts.put(source,receipt);
                    }
                }
                if (lower == 'delivered') delivered += 1;
                else if (lower == 'bounced' || lower == 'complained' || lower == 'rejected' || lower == 'suppressed') {
                    bounced += 1;
                    if (remote.get('sandbox') != true) realBounce = true;
                }
            }
        }

        if (!toUpdate.isEmpty()) {
            for (Database.SaveResult result : Database.update(toUpdate, false, AccessLevel.USER_MODE))
                if (result.isSuccess()) updated++;
        }

        if (!receipts.isEmpty()) {
            List<Account> accounts=new List<Account>();
            List<Opportunity> opportunities=new List<Opportunity>();
            for(SObject receipt:receipts.values()) {
                if(receipt instanceof Account) accounts.add((Account)receipt);
                else opportunities.add((Opportunity)receipt);
            }
            Database.update(accounts,false,AccessLevel.USER_MODE);
            Database.update(opportunities,false,AccessLevel.USER_MODE);
        }
        if (realBounce) FairMailerAlerts.bounces();
        if (lastChecked != null && (pending.size()==MAX_PENDING_ROWS || lastChecked!=pending[pending.size()-1].Id))
            System.enqueueJob(new Worker(lastChecked));
        return new Map<String, Object>{
            'checked' => checked,
            'updated' => updated,
            'delivered' => delivered,
            'bounced' => bounced
        };
    }
}
