public with sharing class FairMailerDesign {
    @AuraEnabled
    public static Map<String,String> brand() {
        List<FairMailer_Brand__c> rows=[SELECT Company__c, Logo__c, Color__c, Footer__c FROM FairMailer_Brand__c
            WHERE Key__c='default' WITH USER_MODE LIMIT 1];
        if (rows.isEmpty()) return null;
        FairMailer_Brand__c b=rows[0];
        return new Map<String,String>{'company'=>b.Company__c,'logo'=>b.Logo__c,'color'=>b.Color__c,'footer'=>b.Footer__c};
    }

    @AuraEnabled
    public static void saveBrand(String company,String logo,String color,String footer) {
        if (String.isBlank(company) || color==null || !Pattern.matches('#[a-fA-F0-9]{6}',color) ||
            (String.isNotBlank(logo) && !logo.startsWith('https://'))) throw new AuraHandledException('Check your brand settings.');
        FairMailer_Brand__c b=new FairMailer_Brand__c(Key__c='default',Company__c=company,Logo__c=logo,Color__c=color,Footer__c=footer);
        Database.upsert(new List<FairMailer_Brand__c>{b},FairMailer_Brand__c.Key__c,true,AccessLevel.USER_MODE);
    }

    @AuraEnabled
    public static String draft(String brief) {
        if (String.isBlank(brief) || brief.length()>800) throw new AuraHandledException('Enter a short brief.');
        HttpRequest req=new HttpRequest();
        req.setEndpoint('callout:FairMailer_AI/v1/responses');
        req.setMethod('POST');
        req.setTimeout(24000);
        req.setHeader('Content-Type','application/json');
        req.setBody(JSON.serialize(new Map<String,Object>{
            'model'=>'gpt-4.1-mini','store'=>false,'max_output_tokens'=>400,
            'instructions'=>'Draft one short transactional email. Plain text only. First line subject, next lines body. No invented names, URLs, personal data or placeholders.',
            'input'=>brief
        }));
        try {
            HttpResponse response=new Http().send(req);
            if (response.getStatusCode()==200) {
                Map<String,Object> data=(Map<String,Object>)JSON.deserializeUntyped(response.getBody());
                for (Object part:(List<Object>)data.get('output')) {
                    Map<String,Object> msg=(Map<String,Object>)part;
                    if (msg.get('type')!='message') continue;
                    for (Object chunk:(List<Object>)msg.get('content')) {
                        Map<String,Object> item=(Map<String,Object>)chunk;
                        if (item.get('type')=='output_text') return (String)item.get('text');
                    }
                }
            }
        } catch(Exception ignored) { /* Never return provider response details. */ }
        throw new AuraHandledException('Check the optional FairMailer_AI credential and provider access.');
    }
}
