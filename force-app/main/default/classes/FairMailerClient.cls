/**
 * Shared HTTP client for FairMailer API calls via the FairMailer Named Credential.
 * Credentials are injected outside Apex by the FairMailer External Credential.
 */
public with sharing class FairMailerClient {
    public static final Integer DEFAULT_TIMEOUT_MS = 10000;

    public class ApiResponse {
        public Integer statusCode;
        public Boolean ok = false;
        public Boolean retryable = false;
        public String rawBody;
        public Map<String, Object> body;
        public String errorCode;
        public String errorMessage;
    }

    public static ApiResponse sendEmail(Map<String, Object> payload, String idempotencyKey) {
        Map<String, String> headers = new Map<String, String>();
        if (String.isNotBlank(idempotencyKey)) {
            headers.put('Idempotency-Key', idempotencyKey);
        }
        return request('POST', '/v1/emails', payload, headers, new Set<Integer>{ 202 });
    }

    /**
     * Queues 1 to 100 messages in a single HTTP callout via POST /v1/emails/batch.
     * FairMailer applies the batch Idempotency-Key header as KEY#index for 24 hours.
     */
    public static ApiResponse sendBatch(List<Map<String, Object>> payloads, String idempotencyKey) {
        Map<String, String> headers = new Map<String, String>();
        if (String.isNotBlank(idempotencyKey)) {
            headers.put('Idempotency-Key', idempotencyKey);
        }
        return request('POST', '/v1/emails/batch', payloads, headers, new Set<Integer>{ 202 });
    }

    public static ApiResponse listEmails(Integer limitRows) {
        String path = '/v1/emails';
        if (limitRows != null && limitRows > 0) {
            path += '?limit=' + String.valueOf(limitRows);
        }
        return request('GET', path, null, null, new Set<Integer>{ 200 });
    }

    public static ApiResponse listEmailsPage(String afterCursor) {
        String path = '/v1/emails';
        if (String.isNotBlank(afterCursor)) {
            path += '?after=' + EncodingUtil.urlEncode(afterCursor.trim(), 'UTF-8');
        }
        return request('GET', path, null, null, new Set<Integer>{ 200 });
    }

    public static ApiResponse listTemplates() {
        return request('GET', '/v1/templates', null, null, new Set<Integer>{ 200 });
    }

    public static ApiResponse createTemplate(Map<String, Object> payload) {
        return request('POST', '/v1/templates', payload, null, new Set<Integer>{ 200, 201 });
    }

    public static ApiResponse updateTemplate(String slug, Map<String, Object> payload) {
        return request(
            'PATCH',
            '/v1/templates/' + EncodingUtil.urlEncode(slug, 'UTF-8'),
            payload,
            null,
            new Set<Integer>{ 200 }
        );
    }

    public static ApiResponse upsertTemplate(
        String slug,
        Map<String, Object> payload,
        Boolean preferPatch
    ) {
        if (preferPatch) {
            ApiResponse patched = updateTemplate(slug, payload);
            if (patched.statusCode == 404) {
                return createTemplate(payload);
            }
            return patched;
        }
        ApiResponse created = createTemplate(payload);
        if (created.statusCode == 409) {
            return updateTemplate(slug, payload);
        }
        return created;
    }

    public static ApiResponse deleteTemplate(String slug) {
        return request(
            'DELETE',
            '/v1/templates/' + EncodingUtil.urlEncode(slug, 'UTF-8'),
            null,
            null,
            new Set<Integer>{ 200, 404 }
        );
    }

    public static ApiResponse getUsage() {
        return request('GET', '/v1/usage', null, null, new Set<Integer>{ 200 });
    }

    public static ApiResponse listDomains() {
        return request('GET', '/v1/domains', null, null, new Set<Integer>{ 200 });
    }

    public static ApiResponse request(
        String method,
        String path,
        Object payload,
        Map<String, String> extraHeaders,
        Set<Integer> okStatuses
    ) {
        ApiResponse res = new ApiResponse();
        HttpRequest req = new HttpRequest();
        req.setEndpoint('callout:FairMailer' + path);
        req.setMethod(method);
        req.setTimeout(DEFAULT_TIMEOUT_MS);
        req.setHeader('Accept', 'application/json');
        if (payload != null) {
            req.setHeader('Content-Type', 'application/json');
            req.setBody(JSON.serialize(payload));
        }
        if (extraHeaders != null) {
            for (String key : extraHeaders.keySet()) {
                req.setHeader(key, extraHeaders.get(key));
            }
        }
        // FairMailer accepts only a key made for Salesforce from this app.
        req.setHeader('X-FairMailer-App', 'salesforce');
        try {
            HttpResponse httpRes = new Http().send(req);
            res.statusCode = httpRes.getStatusCode();
            res.rawBody = httpRes.getBody();
            if (String.isNotBlank(res.rawBody)) {
                Object parsed = JSON.deserializeUntyped(res.rawBody);
                if (parsed instanceof Map<String, Object>) {
                    res.body = (Map<String, Object>) parsed;
                }
            }
            if (okStatuses.contains(res.statusCode)) {
                res.ok = true;
                return res;
            }
            res.retryable = (res.statusCode == 429 || res.statusCode >= 500);
            if (res.body != null && res.body.get('error') instanceof Map<String, Object>) {
                Map<String, Object> err = (Map<String, Object>) res.body.get('error');
                res.errorCode = (String) err.get('code');
                res.errorMessage = (String) err.get('message');
            } else {
                res.errorCode = 'http_' + String.valueOf(res.statusCode);
                res.errorMessage = String.isNotBlank(httpRes.getStatus())
                    ? httpRes.getStatus()
                    : 'FairMailer returned status ' + String.valueOf(res.statusCode);
            }
            return res;
        } catch (CalloutException e) {
            res.errorCode = 'network_error';
            res.errorMessage = e.getMessage();
            res.retryable = true;
            return res;
        } catch (Exception e) {
            res.errorCode = 'unexpected_response';
            res.errorMessage = 'FairMailer did not return a readable answer';
            res.retryable = true;
            return res;
        }
    }
}
