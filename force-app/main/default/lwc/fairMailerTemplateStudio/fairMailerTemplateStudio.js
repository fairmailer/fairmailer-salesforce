import manageBroadcast from '@salesforce/apex/FairMailerMarketing.manage';
import loadHealth from '@salesforce/apex/FairMailerHealth.load';
import saveHealth from '@salesforce/apex/FairMailerHealth.save';
import enableTracking from '@salesforce/apex/FairMailerHealth.enableTracking';
import savedAudiences from '@salesforce/apex/FairMailerAudience.saved';
import saveAudience from '@salesforce/apex/FairMailerAudience.save';
import removeAudience from '@salesforce/apex/FairMailerAudience.remove';
import searchSources from '@salesforce/apex/FairMailerAudience.sources';
import bulkRunStatus from '@salesforce/apex/FairMailerBulkRun.status';
import searchSalesforceTemplates from '@salesforce/apex/FairMailerImport.search';
import readSalesforceTemplates from '@salesforce/apex/FairMailerImport.read';
import FairMailerCompose from 'c/fairMailerCompose';
import FairMailerKeyModal from 'c/fairMailerKeyModal';
import unsubscribeServices from '@salesforce/apex/FairMailerSequence.unsubscribeServices';
import prepareSequence from '@salesforce/apex/FairMailerSequence.prepare';
import reportSequence from '@salesforce/apex/FairMailerSequence.report';
import stopSequence from '@salesforce/apex/FairMailerSequence.stop';
import dashboard from '@salesforce/apex/FairMailerActivity.dashboard';
import exportIssues from '@salesforce/apex/FairMailerActivity.exportIssues';
import refreshStatus from '@salesforce/apex/FairMailerActivity.refreshStatus';
import retryAutomation from '@salesforce/apex/FairMailerActivity.retryAutomation';
import manageFlow from '@salesforce/apex/FairMailerFlow.manage';
import brand from '@salesforce/apex/FairMailerDesign.brand';
import saveBrand from '@salesforce/apex/FairMailerDesign.saveBrand';
import saveDefaultSender from '@salesforce/apex/FairMailerDesign.saveDefaultSender';
import savePendingAutomation from '@salesforce/apex/FairMailerDesign.savePendingAutomation';
import draft from '@salesforce/apex/FairMailerDesign.draft';
import insights from '@salesforce/apex/FairMailerHome.insights';
import { LightningElement, api } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import getBootstrapData from '@salesforce/apex/FairMailerTemplateController.getBootstrapData';
import listTemplates from '@salesforce/apex/FairMailerTemplateController.listTemplates';
import getObjectFields from '@salesforce/apex/FairMailerTemplateController.getObjectFields';
import searchRecentRecords from '@salesforce/apex/FairMailerTemplateController.searchRecentRecords';
import previewRecordVariables from '@salesforce/apex/FairMailerTemplateController.previewRecordVariables';
import saveTemplate from '@salesforce/apex/FairMailerTemplateController.saveTemplate';
import templateHistory from '@salesforce/apex/FairMailerTemplateController.templateHistory';
import readTemplateVersion from '@salesforce/apex/FairMailerTemplateController.readTemplateVersion';
import discardTemplateDraft from '@salesforce/apex/FairMailerTemplateController.discardTemplateDraft';
import deleteTemplate from '@salesforce/apex/FairMailerTemplateController.deleteTemplate';
import importRemoteTemplates from '@salesforce/apex/FairMailerTemplateController.importRemoteTemplates';
import sendTestEmail from '@salesforce/apex/FairMailerHome.preview';
import checkConnection from '@salesforce/apex/FairMailerTemplateController.checkConnection';
import searchObjects from '@salesforce/apex/FairMailerTemplateController.searchObjects';
import bulkPreview from '@salesforce/apex/FairMailerBulkSend.preview';
import bulkDispatch from '@salesforce/apex/FairMailerBulkSend.dispatch';
import searchCampaigns from '@salesforce/apex/FairMailerBulkSend.searchCampaigns';
import syncStatusNow from '@salesforce/apex/FairMailerStatusSync.syncNow';
import syncScheduleStatus from '@salesforce/apex/FairMailerStatusSync.scheduleStatus';
import syncScheduleHourly from '@salesforce/apex/FairMailerStatusSync.scheduleHourly';
import syncStopHourly from '@salesforce/apex/FairMailerStatusSync.stopHourly';

function createChannelToken() {
    const bytes = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) {
        window.crypto.getRandomValues(bytes);
    } else {
        for (let i = 0; i < bytes.length; i += 1) {
            bytes[i] = Math.floor(Math.random() * 256);
        }
    }
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function extractErrorMessage(err) {
    if (!err) return 'Unexpected error';
    if (typeof err === 'string') return err;
    if (err.body && err.body.message) return err.body.message;
    if (err.message) return err.message;
    return 'Unexpected Salesforce error';
}

export default class FairMailerTemplateStudio extends LightningElement {
    @api home = false;
    isLoading = true;
    errorMessage = '';
    vfOrigin = '';
    vfPageUrl = '';
    channelToken = '';
    bootstrapCache = null;
    handshakeReceived = false;
    handshakeTimer = null;

    boundHandleMessage = null;

    connectedCallback() {
        this.channelToken = createChannelToken();
        this.boundHandleMessage = this.handleMessage.bind(this);
        window.addEventListener('message', this.boundHandleMessage);
        this.loadBootstrap();
    }

    disconnectedCallback() {
        if (this.boundHandleMessage) {
            window.removeEventListener('message', this.boundHandleMessage);
        }
        if (this.handshakeTimer) {
            window.clearTimeout(this.handshakeTimer);
        }
    }

    async loadBootstrap() {
        try {
            const data = await getBootstrapData();
            this.bootstrapCache = data;
            this.vfOrigin = data.vfOrigin;
            this.vfPageUrl = `${data.vfPageUrl}#token=${this.channelToken}`;
        } catch (err) {
            this.errorMessage = extractErrorMessage(err);
            this.isLoading = false;
        }
    }

    handleIframeLoad() {
        this.isLoading = false;
        if (this.handshakeTimer) {
            window.clearTimeout(this.handshakeTimer);
        }
        // Guard against misconfigured Visualforce / Lightning domain origins
        // eslint-disable-next-line @lwc/lwc/no-async-operation
        this.handshakeTimer = window.setTimeout(() => {
            if (!this.handshakeReceived) {
                this.errorMessage =
                    'The editor did not respond. Ask your administrator to check that FairMailer Admin includes the FairMailerTemplateBuilder Visualforce page, then reload.';
            }
        }, 12000);
    }

    async handleMessage(event) {
        if (!this.vfOrigin || event.origin !== this.vfOrigin) {
            return;
        }
        const iframe = this.template.querySelector('iframe');
        if (!iframe || event.source !== iframe.contentWindow) {
            return;
        }
        const msg = event.data;
        if (!msg || typeof msg !== 'object') return;
        if (msg.source !== 'fairmailer-builder' || msg.token !== this.channelToken) {
            return;
        }

        const { requestId, action, payload } = msg;
        try {
            const result = await this.dispatchAction(action, payload || {});
            this.reply(iframe.contentWindow, requestId, true, result, null);
        } catch (err) {
            this.reply(iframe.contentWindow, requestId, false, null, extractErrorMessage(err));
        }
    }

    reply(targetWindow, requestId, ok, data, error) {
        if (!targetWindow || !this.vfOrigin) return;
        targetWindow.postMessage(
            {
                source: 'fairmailer-lwc',
                token: this.channelToken,
                requestId,
                ok,
                data,
                error,
            },
            this.vfOrigin
        );
    }

    async dispatchAction(action, payload) {
        switch (action) {
            case 'HOME_COMPOSE':
                await FairMailerCompose.open({size:'medium'});
                return true;
            case 'HEALTH':
                return loadHealth();
            case 'SAVE_HEALTH':
                return saveHealth({ setting: payload.setting, enabled: payload.enabled === true });
            case 'ENABLE_TRACKING':
                // Salesforce needs the access grant and the app data in separate transactions.
                await enableTracking({ siteId: payload.siteId, step: 'access' });
                return enableTracking({ siteId: payload.siteId, step: 'key' });
            case 'SAVED_AUDIENCES':
                return savedAudiences();
            case 'SAVE_AUDIENCE':
                return saveAudience({
                    name: payload.name,
                    objectApiName: payload.object,
                    settings: payload.settings,
                });
            case 'REMOVE_AUDIENCE':
                return removeAudience({ audienceId: payload.id });
            case 'SEARCH_SOURCES':
                return searchSources({
                    objectApiName: payload.objectApiName,
                    searchTerm: payload.searchTerm || '',
                });
            case 'BULK_RUN':
                return bulkRunStatus({ jobId: payload.jobId, stop: payload.stop === true });
            case 'SEARCH_SF_TEMPLATES':
                return searchSalesforceTemplates({ searchTerm: payload.searchTerm || '' });
            case 'READ_SF_TEMPLATES':
                return readSalesforceTemplates({ ids: payload.ids || [] });
            case 'HOME_INSIGHTS':
                return insights(payload);
            case 'READY':
                this.handshakeReceived = true;
                if (this.handshakeTimer) {
                    window.clearTimeout(this.handshakeTimer);
                }
                return {
                    home: this.home,
                    lexOrigin: this.bootstrapCache?.lexOrigin || '',
                    objects: this.bootstrapCache?.objects || [],
                    orgProfile: this.bootstrapCache?.orgProfile || null,
                    templates: this.bootstrapCache?.templates || [],
                    userId: this.bootstrapCache?.userId,
                    currentUserEmail: this.bootstrapCache?.currentUserEmail || '',
                    orgName: this.bootstrapCache?.orgName || '',
                    orgAddress: this.bootstrapCache?.orgAddress || '',
                    sampleRecord: this.bootstrapCache?.sampleRecord || null,
                    activitySummary: this.bootstrapCache?.activitySummary || {
                        total7d: 0,
                        issues7d: 0,
                        queued7d: 0,
                        delivered7d: 0,
                    },
                };
            case 'LIST_TEMPLATES':
                return listTemplates();
            case 'GET_OBJECT_FIELDS':
                return getObjectFields({ objectApiName: payload.objectApiName });
            case 'SEARCH_OBJECTS':
                return searchObjects({ searchTerm: payload.searchTerm || '' });
            case 'BULK_PREVIEW':
                return bulkPreview({
                    objectApiName: payload.objectApiName,
                    emailFieldPath: payload.emailFieldPath || '',
                    filterField: payload.filterField || '',
                    filterOp: payload.filterOp || '=',
                    filterValue: payload.filterValue || '',
                    maxRows: payload.maxRows || 200, options: payload.options || null,
                });
            case 'BULK_DISPATCH':
                return bulkDispatch({ payloadJson: JSON.stringify(payload) });
            case 'SEARCH_CAMPAIGNS':
                return searchCampaigns({ searchTerm: payload.searchTerm || '' });
            case 'EXPORT_ISSUES':
                return exportIssues();
            case 'SYNC_STATUS_NOW':
                return syncStatusNow();
            case 'SYNC_SCHEDULE_STATUS':
                return syncScheduleStatus();
            case 'SYNC_SCHEDULE_HOURLY':
                return syncScheduleHourly();
            case 'SYNC_STOP_HOURLY':
                return syncStopHourly();
            case 'SEARCH_RECORDS':
                return searchRecentRecords({
                    objectApiName: payload.objectApiName,
                    searchTerm: payload.searchTerm || '',
                });
            case 'PREVIEW_RECORD_VARIABLES':
                return previewRecordVariables({
                    recordId: payload.recordId,
                    variableNames: payload.variableNames || [],
                });
            case 'SAVE_TEMPLATE':
                return saveTemplate({ payloadJson: JSON.stringify(payload) });
            case 'TEMPLATE_HISTORY':
                return templateHistory({ recordId: payload.id });
            case 'READ_TEMPLATE_VERSION':
                return readTemplateVersion({ versionId: payload.id });
            case 'DISCARD_TEMPLATE_DRAFT':
                return discardTemplateDraft({ recordId: payload.id });
            case 'DELETE_TEMPLATE':
                return deleteTemplate({
                    recordId: payload.recordId || null,
                    slug: payload.slug || '',
                    deleteRemote: payload.deleteRemote === true,
                });
            case 'IMPORT_REMOTE_TEMPLATES':
                return importRemoteTemplates();
            case 'SEND_TEST_EMAIL':
                return sendTestEmail({ payloadJson: JSON.stringify(payload) });
            case 'UNSUBSCRIBE_SERVICES':
                return unsubscribeServices();
            case 'MARKETING':
                return manageBroadcast({operation:payload.operation,payload:JSON.stringify(payload.plan||{}),runId:payload.runId||null,approval:payload.approval||null});
            case 'PREPARE_SEQUENCE':
                return prepareSequence({payload:JSON.stringify(payload.plan),cursorId:payload.cursorId||null,approval:payload.approval||null});
            case 'REPORT_SEQUENCE':
                return reportSequence({source:payload.source});
            case 'STOP_SEQUENCE':
                return stopSequence({source:payload.source,run:payload.run});
            case 'ACTIVITY':
                return dashboard();
            case 'REFRESH_ACTIVITY':
                return refreshStatus({source:payload.recordId,activityId:payload.id});
            case 'RETRY_ACTIVITY':
                return retryAutomation({activityId:payload.id,confirmed:payload.confirmed===true});
            case 'MANAGE_FLOW':
                return manageFlow({payload:JSON.stringify(payload)});
            case 'BRAND':
                return brand();
            case 'SAVE_BRAND':
                return saveBrand({
                    company: payload.company,
                    logo: payload.logo,
                    color: payload.color,
                    footer: payload.footer,
                    defaultSender: payload.defaultSender || '',
                    taxId: payload.taxId || '',
                });
            case 'SAVE_DEFAULT_SENDER':
                return saveDefaultSender({ sender: payload.sender || '' });
            case 'SAVE_PENDING_AUTOMATION':
                return savePendingAutomation({ pendingJson: payload.pendingJson || '' });
            case 'DRAFT':
                return draft({brief:payload.brief});
            case 'OPEN_KEY_DIALOG':
                // No credential data crosses the Visualforce message channel.
                return (await FairMailerKeyModal.open({ size: 'small' })) === true;
            case 'CHECK_CONNECTION':
                return checkConnection();
            case 'TOAST':
                this.dispatchEvent(
                    new ShowToastEvent({
                        title: payload.title || 'FairMailer',
                        message: payload.message || '',
                        variant: payload.variant || 'info',
                    })
                );
                return { ok: true };
            default:
                throw new Error(`Unsupported bridge action: ${action}`);
        }
    }
}
