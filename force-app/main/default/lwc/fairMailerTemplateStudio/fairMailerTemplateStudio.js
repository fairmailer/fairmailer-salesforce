import brand from '@salesforce/apex/FairMailerDesign.brand';
import saveBrand from '@salesforce/apex/FairMailerDesign.saveBrand';
import draft from '@salesforce/apex/FairMailerDesign.draft';
import { LightningElement } from 'lwc';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import getBootstrapData from '@salesforce/apex/FairMailerTemplateController.getBootstrapData';
import listTemplates from '@salesforce/apex/FairMailerTemplateController.listTemplates';
import getObjectFields from '@salesforce/apex/FairMailerTemplateController.getObjectFields';
import searchRecentRecords from '@salesforce/apex/FairMailerTemplateController.searchRecentRecords';
import previewRecordVariables from '@salesforce/apex/FairMailerTemplateController.previewRecordVariables';
import saveTemplate from '@salesforce/apex/FairMailerTemplateController.saveTemplate';
import deleteTemplate from '@salesforce/apex/FairMailerTemplateController.deleteTemplate';
import importRemoteTemplates from '@salesforce/apex/FairMailerTemplateController.importRemoteTemplates';
import sendTestEmail from '@salesforce/apex/FairMailerTemplateController.sendTestEmail';
import checkConnection from '@salesforce/apex/FairMailerTemplateController.checkConnection';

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
                    'The Visualforce Email Template Studio did not complete handshake. Verify that the FairMailer Admin permission set grants access to the FairMailerTemplateBuilder Visualforce page.';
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
            case 'READY':
                this.handshakeReceived = true;
                if (this.handshakeTimer) {
                    window.clearTimeout(this.handshakeTimer);
                }
                return {
                    lexOrigin: this.bootstrapCache?.lexOrigin || '',
                    objects: this.bootstrapCache?.objects || [],
                    templates: this.bootstrapCache?.templates || [],
                    userId: this.bootstrapCache?.userId,
                    currentUserEmail: this.bootstrapCache?.currentUserEmail || '',
                };
            case 'LIST_TEMPLATES':
                return listTemplates();
            case 'GET_OBJECT_FIELDS':
                return getObjectFields({ objectApiName: payload.objectApiName });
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
            case 'BRAND':
                return brand();
            case 'SAVE_BRAND':
                return saveBrand({company:payload.company,logo:payload.logo,color:payload.color,footer:payload.footer});
            case 'DRAFT':
                return draft({brief:payload.brief});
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
