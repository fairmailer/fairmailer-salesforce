/**
 * Exposes accessible Salesforce SObjects and merge fields for the Email Template Studio,
 * detects org vertical profile (NPSP, Agentforce Nonprofit, Staffing ATS, B2B),
 * and safely resolves {{Object.Field}} / up to 3-level {{Object.Parent.GrandParent.Field}}
 * tokens in single or bulk mode using schema-validated SOQL.
 */
public with sharing class FairMailerSchemaService {
    private static final List<String> FEATURED_OBJECTS = new List<String>{
        'Contact',
        'Lead',
        'Account',
        'Opportunity',
        'Case',
        'Order',
        'Contract',
        'Quote',
        'Event',
        'ServiceAppointment',
        'GiftTransaction',
        'GiftCommitment',
        'GiftDesignation',
        'User',
        'Task'
    };

    // High-priority managed/vertical custom objects surfaced ahead of alphabetical tail.
    private static final List<String> PRIORITY_CUSTOM_PREFIXES = new List<String>{
        'npe01__',
        'npe03__',
        'npsp__',
        'tr1__',
        'placement__',
        'job_order__',
        'candidate__',
        'invoice__',
        'appointment__',
        'compliance_',
        'timesheet__'
    };

    private static final List<String> PARENT_PREFERRED_FIELDS = new List<String>{
        'Name',
        'FirstName',
        'LastName',
        'Email',
        'PersonEmail',
        'Title'
    };

    private static final Integer MAX_INITIAL_CUSTOM_OBJECTS = 250;
    private static final Integer MAX_SEARCH_RESULTS = 100;
    private static final Integer MAX_TRAVERSAL_DEPTH = 3;

    public class ObjectOption implements Comparable {
        @AuraEnabled public String apiName;
        @AuraEnabled public String label;
        @AuraEnabled public Boolean isCustom;
        public Integer priority = 100;

        public Integer compareTo(Object otherObj) {
            ObjectOption other = (ObjectOption) otherObj;
            if (this.priority != other.priority) {
                return this.priority < other.priority ? -1 : 1;
            }
            String a = this.label != null ? this.label.toLowerCase() : '';
            String b = other.label != null ? other.label.toLowerCase() : '';
            if (a != b) return a.compareTo(b);
            return (this.apiName != null ? this.apiName : '').compareTo(other.apiName != null ? other.apiName : '');
        }
    }

    public class MergeFieldOption {
        @AuraEnabled public String apiName;
        @AuraEnabled public String label;
        @AuraEnabled public String type;
        @AuraEnabled public String mergeToken;
        @AuraEnabled public String groupName;
    }

    private static Integer customPriority(String apiName) {
        String lower = apiName != null ? apiName.toLowerCase() : '';
        for (Integer i = 0; i < PRIORITY_CUSTOM_PREFIXES.size(); i++) {
            if (lower.startsWith(PRIORITY_CUSTOM_PREFIXES[i])) {
                return i;
            }
        }
        return 100;
    }

    /**
     * Detects whether this Salesforce org runs NPSP, Agentforce Nonprofit (Nonprofit Cloud),
     * a Staffing ATS (Bullhorn TR1__, TargetRecruit, Placement__c/Job_Order__c), or standard B2B.
     */
    public static Map<String, Object> detectOrgProfile() {
        Map<String, Schema.SObjectType> globalMap = Schema.getGlobalDescribe();
        Boolean hasNpsp = globalMap.containsKey('npe01__opppayment__c')
            || globalMap.containsKey('npe03__recurring_donation__c')
            || globalMap.containsKey('npsp__allocation__c');
        Boolean hasAgentforceNonprofit = globalMap.containsKey('gifttransaction')
            || globalMap.containsKey('giftcommitment');
        Boolean hasStaffingAts = globalMap.containsKey('tr1__job__c')
            || globalMap.containsKey('tr1__closing_report__c')
            || globalMap.containsKey('tr1__application_v2__c')
            || globalMap.containsKey('placement__c')
            || globalMap.containsKey('job_order__c');

        String primary = 'b2b';
        if (hasNpsp) primary = 'nonprofit_npsp';
        else if (hasAgentforceNonprofit) primary = 'nonprofit_cloud';
        else if (hasStaffingAts) primary = 'staffing_ats';

        List<String> tags = new List<String>();
        if (hasNpsp) tags.add('NPSP');
        if (hasAgentforceNonprofit) tags.add('Agentforce Nonprofit');
        if (hasStaffingAts) tags.add('Staffing ATS');
        if (tags.isEmpty()) tags.add('Sales & Service Cloud');

        return new Map<String, Object>{
            'primary' => primary,
            'hasNpsp' => hasNpsp,
            'hasAgentforceNonprofit' => hasAgentforceNonprofit,
            'hasStaffingAts' => hasStaffingAts,
            'tags' => tags
        };
    }

    public static List<ObjectOption> getQueryableObjects() {
        return searchQueryableObjects('');
    }

    /**
     * Returns accessible, queryable standard and custom SObjects.
     * Supports live search across orgs with hundreds of custom objects (no blind 60-object cutoff).
     */
    public static List<ObjectOption> searchQueryableObjects(String searchTerm) {
        Map<String, Schema.SObjectType> globalMap = Schema.getGlobalDescribe();
        String q = String.isNotBlank(searchTerm) ? searchTerm.trim().toLowerCase() : '';
        List<ObjectOption> featured = new List<ObjectOption>();
        Set<String> seen = new Set<String>();

        for (String name : FEATURED_OBJECTS) {
            Schema.SObjectType t = globalMap.get(name);
            if (t == null) continue;
            Schema.DescribeSObjectResult d = t.getDescribe();
            if (!d.isAccessible() || !d.isQueryable()) continue;
            String api = d.getName();
            String lbl = d.getLabel();
            seen.add(api);
            if (String.isNotBlank(q) && !api.toLowerCase().contains(q) && !lbl.toLowerCase().contains(q)) {
                continue;
            }
            ObjectOption opt = new ObjectOption();
            opt.apiName = api;
            opt.label = lbl;
            opt.isCustom = d.isCustom();
            featured.add(opt);
        }

        List<ObjectOption> customObjs = new List<ObjectOption>();
        for (String key : globalMap.keySet()) {
            Schema.DescribeSObjectResult d = globalMap.get(key).getDescribe();
            String api = d.getName();
            if (seen.contains(api) || api == 'FairMailer_Template__c' || api == 'FairMailer_Activity__c'
                || api == 'FairMailer_Brand__c' || api == 'FairMailer_Sequence__c'
                || api == 'FairMailer_Audience__c' || api == 'FairMailer_EventSeed__c') {
                continue;
            }
            if (!d.isCustom() || !d.isAccessible() || !d.isQueryable() || d.isCustomSetting()) continue;
            if (api.endsWith('__mdt') || api.endsWith('__e') || api.endsWith('__x')
                || api.endsWith('__History') || api.endsWith('__Share') || api.endsWith('__Feed')) {
                continue;
            }
            String lbl = d.getLabel();
            if (String.isNotBlank(q) && !api.toLowerCase().contains(q) && !lbl.toLowerCase().contains(q)) {
                continue;
            }
            ObjectOption opt = new ObjectOption();
            opt.apiName = api;
            opt.label = lbl;
            opt.isCustom = true;
            opt.priority = customPriority(api);
            customObjs.add(opt);
        }

        customObjs.sort();
        Integer limitCount = String.isNotBlank(q) ? MAX_SEARCH_RESULTS : MAX_INITIAL_CUSTOM_OBJECTS;
        Integer added = 0;
        for (ObjectOption opt : customObjs) {
            if (added >= limitCount) break;
            featured.add(opt);
            added += 1;
        }
        return featured;
    }

    public static List<Map<String, Object>> getMergeFields(String objectApiName) {
        List<Map<String, Object>> results = new List<Map<String, Object>>();
        if (String.isBlank(objectApiName)) return results;

        Map<String, Schema.SObjectType> globalMap = Schema.getGlobalDescribe();
        Schema.SObjectType objType = globalMap.get(objectApiName);
        if (objType == null) return results;

        Schema.DescribeSObjectResult objDesc = objType.getDescribe();
        if (!objDesc.isAccessible() || !objDesc.isQueryable()) return results;

        String canonicalObj = objDesc.getName();
        Map<String, Schema.SObjectField> fieldMap = objDesc.fields.getMap();
        List<String> fieldNames = new List<String>(fieldMap.keySet());
        fieldNames.sort();

        Integer relatedAdded = 0;
        Integer grandParentAdded = 0;
        for (String fKey : fieldNames) {
            Schema.DescribeFieldResult fd = fieldMap.get(fKey).getDescribe();
            if (!fd.isAccessible()) continue;
            Schema.DisplayType dt = fd.getType();
            if (dt == Schema.DisplayType.ADDRESS || dt == Schema.DisplayType.LOCATION || dt == Schema.DisplayType.BASE64) {
                continue;
            }
            if (dt == Schema.DisplayType.REFERENCE) {
                if (relatedAdded >= 40) continue;
                String relName = fd.getRelationshipName();
                List<Schema.SObjectType> refs = fd.getReferenceTo();
                if (String.isBlank(relName) || refs == null || refs.size() != 1) continue;
                Schema.DescribeSObjectResult parentDesc = refs[0].getDescribe();
                if (!parentDesc.isAccessible()) continue;
                Map<String, Schema.SObjectField> parentFields = parentDesc.fields.getMap();
                for (String pfName : PARENT_PREFERRED_FIELDS) {
                    if (!parentFields.containsKey(pfName.toLowerCase())) continue;
                    Schema.DescribeFieldResult pfd = parentFields.get(pfName.toLowerCase()).getDescribe();
                    if (!pfd.isAccessible()) continue;
                    String path = relName + '.' + pfd.getName();
                    results.add(new Map<String, Object>{
                        'apiName' => path,
                        'label' => fd.getLabel().removeEnd(' ID') + ' > ' + pfd.getLabel(),
                        'type' => String.valueOf(pfd.getType()),
                        'mergeToken' => '{{' + canonicalObj + '.' + path + '}}',
                        'group' => 'Related'
                    });
                    relatedAdded += 1;
                    if (relatedAdded >= 40) break;
                }

                // Expose 2-level parent Contact/Email lookups (e.g. npe01__Opportunity__r.npsp__Primary_Contact__r.Email)
                if (grandParentAdded < 12) {
                    List<String> parentKeys = new List<String>(parentFields.keySet());
                    parentKeys.sort();
                    for (String pk : parentKeys) {
                        if (grandParentAdded >= 12) break;
                        Schema.DescribeFieldResult pRef = parentFields.get(pk).getDescribe();
                        if (!pRef.isAccessible() || pRef.getType() != Schema.DisplayType.REFERENCE) continue;
                        String gpRel = pRef.getRelationshipName();
                        List<Schema.SObjectType> gpRefs = pRef.getReferenceTo();
                        if (String.isBlank(gpRel) || gpRefs == null || gpRefs.size() != 1) continue;
                        String gpObj = gpRefs[0].getDescribe().getName();
                        if (gpObj != 'Contact' && gpObj != 'Account' && gpObj != 'Lead') continue;
                        Map<String, Schema.SObjectField> gpFields = gpRefs[0].getDescribe().fields.getMap();
                        for (String gpf : new List<String>{ 'email', 'personemail', 'firstname', 'name' }) {
                            if (!gpFields.containsKey(gpf)) continue;
                            Schema.DescribeFieldResult gpfd = gpFields.get(gpf).getDescribe();
                            if (!gpfd.isAccessible()) continue;
                            String deepPath = relName + '.' + gpRel + '.' + gpfd.getName();
                            results.add(new Map<String, Object>{
                                'apiName' => deepPath,
                                'label' => fd.getLabel().removeEnd(' ID') + ' > ' + pRef.getLabel().removeEnd(' ID') + ' > ' + gpfd.getLabel(),
                                'type' => String.valueOf(gpfd.getType()),
                                'mergeToken' => '{{' + canonicalObj + '.' + deepPath + '}}',
                                'group' => 'Related'
                            });
                            grandParentAdded += 1;
                            if (grandParentAdded >= 12) break;
                        }
                    }
                }
                continue;
            }

            results.add(new Map<String, Object>{
                'apiName' => fd.getName(),
                'label' => fd.getLabel(),
                'type' => String.valueOf(dt),
                'mergeToken' => '{{' + canonicalObj + '.' + fd.getName() + '}}',
                'group' => 'Direct'
            });
        }

        return results;
    }

    /**
     * Validates a 1-to-3 level relationship field path on objDesc and returns its canonical SOQL path,
     * or null if any segment is missing, polymorphic, or inaccessible.
     */
    public static String validateFieldPath(Schema.DescribeSObjectResult objDesc, String relativePath) {
        if (objDesc == null || String.isBlank(relativePath)) return null;
        List<String> segments = relativePath.trim().split('\\.');
        if (segments.isEmpty() || segments.size() > MAX_TRAVERSAL_DEPTH) return null;

        Schema.DescribeSObjectResult currentDesc = objDesc;
        List<String> canonicalParts = new List<String>();

        for (Integer i = 0; i < segments.size(); i++) {
            String segKey = segments[i].trim().toLowerCase();
            if (String.isBlank(segKey)) return null;
            Map<String, Schema.SObjectField> fields = currentDesc.fields.getMap();

            if (i == segments.size() - 1) {
                if (!fields.containsKey(segKey)) return null;
                Schema.DescribeFieldResult fd = fields.get(segKey).getDescribe();
                if (!fd.isAccessible()) return null;
                canonicalParts.add(fd.getName());
                return String.join(canonicalParts, '.');
            }

            // Find relationship field matching relationshipName
            Schema.DescribeFieldResult matchedRef = null;
            for (String fk : fields.keySet()) {
                Schema.DescribeFieldResult fd = fields.get(fk).getDescribe();
                if (fd.isAccessible() && String.isNotBlank(fd.getRelationshipName())
                    && fd.getRelationshipName().toLowerCase() == segKey) {
                    matchedRef = fd;
                    break;
                }
            }
            if (matchedRef == null) return null;
            List<Schema.SObjectType> refs = matchedRef.getReferenceTo();
            if (refs == null || refs.size() != 1) return null;
            Schema.DescribeSObjectResult nextDesc = refs[0].getDescribe();
            if (!nextDesc.isAccessible()) return null;
            canonicalParts.add(matchedRef.getRelationshipName());
            currentDesc = nextDesc;
        }
        return null;
    }

    /**
     * Safely resolves template variable tokens (up to 3 levels deep, e.g.
     * "npe01__OppPayment__c.npe01__Opportunity__r.npsp__Primary_Contact__r.Email")
     * from a single Salesforce record using schema-validated SOQL.
     */
    public static Map<String, Object> resolveRecordVariables(Id recordId, List<String> variableNames) {
        if (recordId == null || variableNames == null || variableNames.isEmpty()) {
            return new Map<String, Object>();
        }
        Map<Id, Map<String, Object>> resolvedById = resolveRecordVariablesBulk(
            new Set<Id>{ recordId },
            variableNames
        );
        return resolvedById.containsKey(recordId) ? resolvedById.get(recordId) : new Map<String, Object>();
    }

    /**
     * Bulkified variable resolver: runs ONE SOQL query per SObjectType across all recordIds
     * instead of N queries in a loop. Supports 1-to-3 level parent relationship paths.
     */
    public static Map<Id, Map<String, Object>> resolveRecordVariablesBulk(
        Set<Id> recordIds,
        List<String> variableNames
    ) {
        Map<Id, Map<String, Object>> out = new Map<Id, Map<String, Object>>();
        if (recordIds == null || recordIds.isEmpty() || variableNames == null || variableNames.isEmpty()) {
            return out;
        }

        Map<Schema.SObjectType, Set<Id>> idsByType = new Map<Schema.SObjectType, Set<Id>>();
        for (Id recId : recordIds) {
            if (recId == null) continue;
            Schema.SObjectType sType = recId.getSObjectType();
            if (!idsByType.containsKey(sType)) idsByType.put(sType, new Set<Id>());
            idsByType.get(sType).add(recId);
        }

        for (Schema.SObjectType objType : idsByType.keySet()) {
            Schema.DescribeSObjectResult objDesc = objType.getDescribe();
            if (!objDesc.isAccessible() || !objDesc.isQueryable()) continue;

            String canonicalObj = objDesc.getName();
            Map<String, String> tokenToSoqlPath = new Map<String, String>();
            Map<String, Schema.DisplayType> tokenToType = new Map<String, Schema.DisplayType>();
            Set<String> soqlFields = new Set<String>{ 'Id' };

            for (String rawVar : variableNames) {
                if (String.isBlank(rawVar)) continue;
                String trimmed = rawVar.trim();
                String relativePath = trimmed;
                if (trimmed.startsWithIgnoreCase(canonicalObj + '.')) {
                    relativePath = trimmed.substring(canonicalObj.length() + 1);
                }
                String validPath = validateFieldPath(objDesc, relativePath);
                if (String.isNotBlank(validPath)) {
                    tokenToSoqlPath.put(trimmed, validPath);
                    Schema.DescribeFieldResult leafDesc = resolveFieldDescribe(objDesc, validPath);
                    if (leafDesc != null) {
                        tokenToType.put(trimmed, leafDesc.getType());
                    }
                    soqlFields.add(validPath);
                }
            }

            if (tokenToSoqlPath.isEmpty()) continue;

            Set<Id> batchIds = idsByType.get(objType);
            List<String> selectList = new List<String>(soqlFields);
            String soql = 'SELECT ' + String.join(selectList, ', ') +
                ' FROM ' + canonicalObj +
                ' WHERE Id IN :batchIds';

            for (SObject rec : Database.query(soql)) {
                Map<String, Object> resolved = new Map<String, Object>();
                for (String token : tokenToSoqlPath.keySet()) {
                    Object val = readFieldPath(rec, tokenToSoqlPath.get(token));
                    if (val != null) {
                        resolved.put(token, formatFieldValue(val, tokenToType.get(token)));
                    }
                }
                out.put(rec.Id, resolved);
            }
        }
        return out;
    }

    public static Schema.DescribeFieldResult resolveFieldDescribe(
        Schema.DescribeSObjectResult rootDesc,
        String relativePath
    ) {
        if (rootDesc == null || String.isBlank(relativePath)) return null;
        List<String> segments = relativePath.trim().split('\\.');
        if (segments.isEmpty() || segments.size() > 3) return null;
        Schema.DescribeSObjectResult currentDesc = rootDesc;
        for (Integer i = 0; i < segments.size(); i++) {
            String segKey = segments[i].trim().toLowerCase();
            Map<String, Schema.SObjectField> fields = currentDesc.fields.getMap();
            if (i == segments.size() - 1) {
                if (!fields.containsKey(segKey)) return null;
                Schema.DescribeFieldResult leaf = fields.get(segKey).getDescribe();
                return leaf.isAccessible() ? leaf : null;
            }
            Schema.DescribeFieldResult matchedRef = null;
            for (String fk : fields.keySet()) {
                Schema.DescribeFieldResult fd = fields.get(fk).getDescribe();
                if (fd.isAccessible() && String.isNotBlank(fd.getRelationshipName())
                    && fd.getRelationshipName().toLowerCase() == segKey) {
                    matchedRef = fd;
                    break;
                }
            }
            if (matchedRef == null) return null;
            List<Schema.SObjectType> refs = matchedRef.getReferenceTo();
            if (refs == null || refs.size() != 1) return null;
            Schema.DescribeSObjectResult nextDesc = refs[0].getDescribe();
            if (!nextDesc.isAccessible()) return null;
            currentDesc = nextDesc;
        }
        return null;
    }

    @TestVisible
    public static String formatFieldValue(Object val, Schema.DisplayType dt) {
        if (val == null) return '';
        if (dt == Schema.DisplayType.CURRENCY && val instanceof Decimal) {
            Decimal d = ((Decimal) val).setScale(2, RoundingMode.HALF_UP);
            return d.format();
        }
        if (dt == Schema.DisplayType.DATE && val instanceof Date) {
            Date dtVal = (Date) val;
            return Datetime.newInstanceGmt(dtVal.year(), dtVal.month(), dtVal.day()).formatGmt('yyyy-MM-dd');
        }
        if (dt == Schema.DisplayType.DATETIME && val instanceof Datetime) {
            Datetime dtm = (Datetime) val;
            String full = dtm.formatGmt('yyyy-MM-dd HH:mm:ss');
            return full.endsWith(' 00:00:00') ? full.substring(0, 10) : dtm.format('yyyy-MM-dd HH:mm');
        }
        return String.valueOf(val);
    }

    /**
     * Finds the matching email opt-out boolean field path (1 to 3 levels deep)
     * corresponding to the target email path so Custom Object bulk sends respect
     * Contact/Lead/PersonAccount HasOptedOutOfEmail automatically.
     */
    public static String resolveOptOutPath(Schema.DescribeSObjectResult rootDesc, String emailFieldPath) {
        if (rootDesc == null) return null;
        List<String> candidates = new List<String>();
        if (String.isNotBlank(emailFieldPath) && emailFieldPath.contains('.')) {
            Integer lastDot = emailFieldPath.lastIndexOf('.');
            String prefix = emailFieldPath.substring(0, lastDot + 1);
            String leaf = emailFieldPath.substring(lastDot + 1).toLowerCase();
            if (leaf == 'personemail') {
                candidates.add(prefix + 'PersonHasOptedOutOfEmail');
            }
            candidates.add(prefix + 'HasOptedOutOfEmail');
        } else {
            if (String.isNotBlank(emailFieldPath) && emailFieldPath.trim().toLowerCase() == 'personemail') {
                candidates.add('PersonHasOptedOutOfEmail');
            }
            candidates.add('HasOptedOutOfEmail');
        }
        for (String cand : candidates) {
            String valid = validateFieldPath(rootDesc, cand);
            if (String.isNotBlank(valid)) {
                Schema.DescribeFieldResult fd = resolveFieldDescribe(rootDesc, valid);
                if (fd != null && fd.isFilterable() && fd.getType() == Schema.DisplayType.BOOLEAN) {
                    return valid;
                }
            }
        }
        return null;
    }

    public static Object readFieldPath(SObject rec, String path) {
        if (rec == null || String.isBlank(path)) return null;
        if (!path.contains('.')) {
            return rec.get(path);
        }
        List<String> parts = path.split('\\.');
        SObject current = rec;
        for (Integer i = 0; i < parts.size() - 1; i++) {
            if (current == null) return null;
            current = current.getSObject(parts[i]);
        }
        return current == null ? null : current.get(parts[parts.size() - 1]);
    }

    /**
     * Finds the best accessible email field path on any SObject (used to prefill recipients
     * on custom objects, NPSP payments, Agentforce Nonprofit GiftTransactions, and ATS objects).
     */
    public static String guessRecipientFieldPath(String objectApiName) {
        if (String.isBlank(objectApiName)) return null;
        Map<String, String> known = new Map<String, String>{
            'Contact' => 'Email',
            'Lead' => 'Email',
            'Quote' => 'Email',
            'Contract' => 'CustomerSigned.Email',
            'Case' => 'Contact.Email',
            'Order' => 'BillToContact.Email',
            'GiftTransaction' => 'Donor.PersonEmail',
            'npe01__OppPayment__c' => 'npe01__Opportunity__r.npsp__Primary_Contact__r.Email',
            'npe03__Recurring_Donation__c' => 'npe03__Contact__r.Email'
        };
        Schema.SObjectType sType = Schema.getGlobalDescribe().get(objectApiName);
        if (sType == null) return null;
        Schema.DescribeSObjectResult descObj = sType.getDescribe();
        if (!descObj.isAccessible() || !descObj.isQueryable()) return null;

        String canonical = descObj.getName();
        if (known.containsKey(canonical)) {
            String validated = validateFieldPath(descObj, known.get(canonical));
            if (String.isNotBlank(validated)) return validated;
        }
        // Check direct Email fields on the object (e.g. Email__c, Billing_Email__c, PersonEmail)
        Map<String, Schema.SObjectField> fields = descObj.fields.getMap();
        for (String preferred : new List<String>{ 'email', 'personemail', 'email__c', 'billing_email__c', 'candidate_email__c', 'donor_email__c' }) {
            if (fields.containsKey(preferred)) {
                Schema.DescribeFieldResult fd = fields.get(preferred).getDescribe();
                if (fd.isAccessible() && fd.getType() == Schema.DisplayType.EMAIL) return fd.getName();
            }
        }
        for (String fk : fields.keySet()) {
            Schema.DescribeFieldResult fd = fields.get(fk).getDescribe();
            if (fd.isAccessible() && fd.getType() == Schema.DisplayType.EMAIL) return fd.getName();
        }
        // Check 1-level parent Contact/Lead/Account email (e.g. Candidate__r.Email, Contact__r.Email, Donor.PersonEmail).
        // Never pick internal audit/ownership User lookups (Owner, CreatedBy, LastModifiedBy) as external recipients.
        Set<String> ignoredRefs = new Set<String>{ 'owner', 'createdby', 'lastmodifiedby', 'recordtype' };
        for (String fk : fields.keySet()) {
            Schema.DescribeFieldResult fd = fields.get(fk).getDescribe();
            if (!fd.isAccessible() || fd.getType() != Schema.DisplayType.REFERENCE) continue;
            String rel = fd.getRelationshipName();
            if (String.isBlank(rel) || ignoredRefs.contains(rel.toLowerCase())) continue;
            List<Schema.SObjectType> targets = fd.getReferenceTo();
            if (targets == null || targets.size() != 1) continue;
            String targetName = targets[0].getDescribe().getName();
            if (targetName == 'User' || targetName == 'Group') continue;
            for (String suffix : new List<String>{ 'Email', 'PersonEmail' }) {
                String candidate = validateFieldPath(descObj, rel + '.' + suffix);
                if (String.isNotBlank(candidate)) return candidate;
            }
        }
        return null;
    }

    /**
     * Searches recent accessible records for any queryable Salesforce SObject using
     * its dynamically discovered Name field (e.g. Name, CaseNumber, OrderNumber, Subject).
     */
    public static List<Map<String, Object>> searchRecentRecords(String objectApiName, String searchTerm) {
        List<Map<String, Object>> results = new List<Map<String, Object>>();
        if (String.isBlank(objectApiName)) return results;

        Map<String, Schema.SObjectType> globalMap = Schema.getGlobalDescribe();
        Schema.SObjectType objType = globalMap.get(objectApiName);
        if (objType == null) return results;

        Schema.DescribeSObjectResult objDesc = objType.getDescribe();
        if (!objDesc.isAccessible() || !objDesc.isQueryable()) return results;

        String canonicalObj = objDesc.getName();
        Map<String, Schema.SObjectField> fieldMap = objDesc.fields.getMap();

        String nameField = null;
        Boolean nameFilterable = false;
        for (String fk : fieldMap.keySet()) {
            Schema.DescribeFieldResult fd = fieldMap.get(fk).getDescribe();
            if (fd.isNameField() && fd.isAccessible()) {
                nameField = fd.getName();
                nameFilterable = fd.isFilterable();
                break;
            }
        }
        if (nameField == null && fieldMap.containsKey('name')) {
            Schema.DescribeFieldResult fd = fieldMap.get('name').getDescribe();
            if (fd.isAccessible()) {
                nameField = fd.getName();
                nameFilterable = fd.isFilterable();
            }
        }

        String subtitleField = null;
        for (String candidate : new List<String>{ 'email', 'personemail', 'subject', 'status', 'status__c' }) {
            if (fieldMap.containsKey(candidate)) {
                Schema.DescribeFieldResult sfd = fieldMap.get(candidate).getDescribe();
                if (sfd.isAccessible() && sfd.getName() != nameField) {
                    subtitleField = sfd.getName();
                    break;
                }
            }
        }

        List<String> selectFields = new List<String>{ 'Id' };
        if (nameField != null) selectFields.add(nameField);
        if (subtitleField != null) selectFields.add(subtitleField);

        String soql = 'SELECT ' + String.join(selectFields, ', ') + ' FROM ' + canonicalObj;
        String likePattern = null;
        if (String.isNotBlank(searchTerm) && nameField != null && nameFilterable) {
            likePattern = '%' + String.escapeSingleQuotes(searchTerm.trim()) + '%';
            soql += ' WHERE ' + nameField + ' LIKE :likePattern';
        }
        if (fieldMap.containsKey('lastmodifieddate')) {
            Schema.DescribeFieldResult lmd = fieldMap.get('lastmodifieddate').getDescribe();
            if (lmd.isAccessible() && lmd.isSortable()) {
                soql += ' ORDER BY LastModifiedDate DESC';
            }
        }
        soql += ' LIMIT 10';

        for (SObject row : Database.query(soql)) {
            Object rawLabel = nameField != null ? row.get(nameField) : row.get('Id');
            Object rawSub = subtitleField != null ? row.get(subtitleField) : null;
            results.add(new Map<String, Object>{
                'id' => String.valueOf(row.get('Id')),
                'label' => rawLabel != null ? String.valueOf(rawLabel) : String.valueOf(row.get('Id')),
                'subtitle' => rawSub != null ? String.valueOf(rawSub) : ''
            });
        }
        return results;
    }
}
