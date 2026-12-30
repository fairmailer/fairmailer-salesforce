public with sharing class FairMailerDesign {
    private static final String DEFAULT_COLOR = '#2563eb';
    private static final String ORDER_ITEMS = 'line_items';
    /** Where FairMailer puts the product rows. Channels that cannot fill it leave it out. */
    public static final String ITEMS_MARK = '<!--line_items-->';

    public static Map<String, String> orgInfo() {
        String orgName = UserInfo.getOrganizationName();
        String orgAddress = '';
        try {
            List<Organization> orgs = [
                SELECT Name, Street, City, State, PostalCode, Country
                FROM Organization
                LIMIT 1
            ];
            if (!orgs.isEmpty()) {
                Organization o = orgs[0];
                if (String.isNotBlank(o.Name)) orgName = o.Name;
                orgAddress = formatAddress(o.Street, o.City, o.State, o.PostalCode, o.Country);
            }
        } catch (Exception ignored) {
            // Fall back to UserInfo organization name and empty address.
        }
        return new Map<String, String>{
            'orgName' => String.isNotBlank(orgName) ? orgName : '',
            'orgAddress' => orgAddress
        };
    }

    @TestVisible
    private static String formatAddress(
        String street,
        String city,
        String state,
        String postalCode,
        String country
    ) {
        List<String> parts = new List<String>();
        if (String.isNotBlank(street)) {
            parts.add(street.replaceAll('[\\r\\n]+', ', ').trim());
        }
        if (String.isNotBlank(city)) parts.add(city.trim());
        String region = '';
        if (String.isNotBlank(state)) region = state.trim();
        if (String.isNotBlank(postalCode)) {
            region = String.isNotBlank(region) ? region + ' ' + postalCode.trim() : postalCode.trim();
        }
        if (String.isNotBlank(region)) parts.add(region);
        if (String.isNotBlank(country)) parts.add(country.trim());
        String joined = String.join(parts, ', ');
        return joined.length() > 255 ? joined.substring(0, 255) : joined;
    }

    private static String normalizeEmail(String raw) {
        if (String.isBlank(raw)) return null;
        String clean = raw.trim();
        if (clean.length() > 80 || !Pattern.matches('[^\\s@<>,;]+@[^\\s@<>,;]+\\.[^\\s@<>,;]+', clean)) {
            throw new AuraHandledException('Enter a valid sender email address.');
        }
        return clean;
    }

    /**
     * Puts the template's own words where a merge field came back empty.
     * Returns the first required field without a value, or null when the email can go out.
     */
    public static String fillEmpty(Map<String, Object> data, String fieldsJson) {
        if (String.isBlank(fieldsJson)) return null;
        Object parsed;
        try {
            parsed = JSON.deserializeUntyped(fieldsJson);
        } catch (JSONException e) {
            return null;
        }
        if (!(parsed instanceof Map<String, Object>)) return null;
        Map<String, Object> fields = (Map<String, Object>) parsed;
        for (String name : fields.keySet()) {
            if (name == ORDER_ITEMS || !(fields.get(name) instanceof Map<String, Object>)) continue;
            Object given = data.get(name);
            if (given != null && String.isNotBlank(String.valueOf(given))) continue;
            Map<String, Object> rule = (Map<String, Object>) fields.get(name);
            if (rule.get('required') == true) return name;
            Object words = rule.get('fallback');
            if (words != null && String.isNotBlank(String.valueOf(words))) data.put(name, String.valueOf(words));
        }
        return null;
    }

    /** True when the design has a block that lists the record's products. */
    public static Boolean listsItems(String fieldsJson) {
        return String.isNotBlank(fieldsJson) && fieldsJson.contains('"' + ORDER_ITEMS + '"');
    }

    /** The shared settings row, ready to upsert by key. */
    public static FairMailer_Brand__c defaultRow() {
        FairMailer_Brand__c row = loadOrSeedDefaultRow();
        row.Key__c = 'default';
        return row;
    }

    private static FairMailer_Brand__c loadOrSeedDefaultRow() {
        List<FairMailer_Brand__c> rows = [
            SELECT Id, Key__c, Company__c, Logo__c, Color__c, Footer__c, Default_Sender__c, Pending_Automation__c, Tax_Id__c
            FROM FairMailer_Brand__c
            WHERE Key__c = 'default'
            WITH USER_MODE
            LIMIT 1
        ];
        if (!rows.isEmpty()) {
            return rows[0];
        }
        Map<String, String> info = orgInfo();
        String seedCompany = String.isNotBlank(info.get('orgName')) ? info.get('orgName').left(80) : 'FairMailer';
        String seedFooter = String.isNotBlank(info.get('orgAddress')) ? info.get('orgAddress').left(255) : '';
        return new FairMailer_Brand__c(
            Key__c = 'default',
            Company__c = seedCompany,
            Logo__c = '',
            Color__c = DEFAULT_COLOR,
            Footer__c = seedFooter
        );
    }

    @AuraEnabled
    public static Map<String, String> brand() {
        List<FairMailer_Brand__c> rows = [
            SELECT Company__c, Logo__c, Color__c, Footer__c, Default_Sender__c, Pending_Automation__c, Tax_Id__c
            FROM FairMailer_Brand__c
            WHERE Key__c = 'default'
            WITH USER_MODE
            LIMIT 1
        ];
        if (rows.isEmpty()) {
            Map<String, String> info = orgInfo();
            return new Map<String, String>{
                'company' => info.get('orgName'),
                'logo' => '',
                'color' => DEFAULT_COLOR,
                'footer' => info.get('orgAddress'),
                'defaultSender' => '',
                'pendingAutomation' => '',
                'taxId' => ''
            };
        }
        FairMailer_Brand__c b = rows[0];
        return new Map<String, String>{
            'company' => b.Company__c != null ? b.Company__c : '',
            'logo' => b.Logo__c != null ? b.Logo__c : '',
            'color' => String.isNotBlank(b.Color__c) ? b.Color__c : DEFAULT_COLOR,
            'footer' => b.Footer__c != null ? b.Footer__c : '',
            'defaultSender' => b.Default_Sender__c != null ? b.Default_Sender__c : '',
            'pendingAutomation' => b.Pending_Automation__c != null ? b.Pending_Automation__c : '',
            'taxId' => b.Tax_Id__c != null ? b.Tax_Id__c : ''
        };
    }

    private static void persistBrand(FairMailer_Brand__c b) {
        if (b.Id != null) {
            Database.update(new List<FairMailer_Brand__c>{ b }, true, AccessLevel.USER_MODE);
        } else {
            Database.upsert(new List<FairMailer_Brand__c>{ b }, FairMailer_Brand__c.Key__c, true, AccessLevel.USER_MODE);
        }
    }

    @AuraEnabled
    public static void saveBrand(String company, String logo, String color, String footer, String defaultSender, String taxId) {
        if (String.isBlank(company) || color == null || !Pattern.matches('#[a-fA-F0-9]{6}', color) ||
            (String.isNotBlank(logo) && !logo.startsWith('https://'))) {
            throw new AuraHandledException('Check your brand settings.');
        }
        String cleanSender = normalizeEmail(defaultSender);
        String cleanTaxId = String.isBlank(taxId) ? null : taxId.trim().left(40);
        FairMailer_Brand__c b = loadOrSeedDefaultRow();
        b.Key__c = 'default';
        b.Company__c = company.trim().left(80);
        b.Logo__c = logo;
        b.Color__c = color;
        b.Footer__c = footer != null ? footer.left(255) : null;
        b.Default_Sender__c = cleanSender;
        b.Tax_Id__c = cleanTaxId;
        persistBrand(b);
    }

    @AuraEnabled
    public static void saveDefaultSender(String sender) {
        String cleanSender = normalizeEmail(sender);
        FairMailer_Brand__c b = loadOrSeedDefaultRow();
        b.Key__c = 'default';
        b.Default_Sender__c = cleanSender;
        persistBrand(b);
    }

    @AuraEnabled
    public static void savePendingAutomation(String pendingJson) {
        if (pendingJson != null && pendingJson.length() > 4000) {
            throw new AuraHandledException('Pending automation data exceeds 4,000 characters.');
        }
        FairMailer_Brand__c b = loadOrSeedDefaultRow();
        b.Key__c = 'default';
        b.Pending_Automation__c = String.isBlank(pendingJson) ? null : pendingJson;
        persistBrand(b);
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
