import axios from 'axios';
import { env } from '../../../config/env.js';
import { AppError } from '../../../shared/errors/app-error.js';

const REQUEST_TIMEOUT_MS = 10_000;

async function postMessage(url, body, apiKey) {
    const response = await axios.post(url, body, {
        headers: {
            'x-api-key': apiKey,
            Accept: 'application/json',
            'Content-Type': 'application/json',
        },
        timeout: REQUEST_TIMEOUT_MS,
    });

    return response.data;
}

function providerError(error, providerName) {
    if (error instanceof AppError) return error;

    if (error?.response) {
        const unauthorized = [401, 403].includes(error.response.status);
        return new AppError(
            unauthorized ? `${providerName} authentication failed.` : `${providerName} rejected the message.`,
            {
                statusCode: 502,
                code: unauthorized ? 'SMS_PROVIDER_AUTH_FAILED' : 'SMS_PROVIDER_REJECTED',
            },
        );
    }

    const timedOut = ['ECONNABORTED', 'ETIMEDOUT'].includes(error?.code);
    return new AppError(
        timedOut ? 'SMS provider request timed out.' : 'Could not connect to the SMS provider.',
        {
            statusCode: timedOut ? 504 : 502,
            code: timedOut ? 'SMS_PROVIDER_TIMEOUT' : 'SMS_PROVIDER_UNAVAILABLE',
        },
    );
}

async function sendWithHttpSms(to, content) {
    try {
        const result = await postMessage(env.HTTPSMS_API_URL, {
            from: env.HTTPSMS_FROM_PHONE,
            to,
            content,
            encrypted: false,
        }, env.HTTPSMS_API_KEY);

        if (result?.status !== 'success') {
            throw new AppError('httpSMS returned an unexpected response.', {
                statusCode: 502,
                code: 'SMS_PROVIDER_BAD_RESPONSE',
            });
        }

        return { provider: 'httpsms', messageId: result.data?.id ?? null };
    } catch (error) {
        throw providerError(error, 'httpSMS');
    }
}

async function sendWithTextBee(to, content) {
    try {
        const result = await postMessage(env.TEXTBEE_API_URL, {
            recipients: [to],
            message: content,
            ...(env.TEXTBEE_DEVICE_ID ? { deviceId: env.TEXTBEE_DEVICE_ID } : {}),
            ...(env.TEXTBEE_SIM_SLOT_INDEX !== undefined && env.TEXTBEE_SIM_SLOT_INDEX !== ''
                ? { simSlotIndex: Number(env.TEXTBEE_SIM_SLOT_INDEX) }
                : {}),
        }, env.TEXTBEE_API_KEY);

        if (result?.data?.success !== true || !result.data.smsBatchId) {
            throw new AppError('TextBee returned an unexpected response.', {
                statusCode: 502,
                code: 'SMS_PROVIDER_BAD_RESPONSE',
            });
        }

        return { provider: 'textbee', messageId: result.data.smsBatchId };
    } catch (error) {
        throw providerError(error, 'TextBee');
    }
}

export async function sendSMS({ to, content }) {
    if (!content?.trim()) {
        throw new AppError('SMS content is required.', {
            statusCode: 400,
            code: 'INVALID_SMS_CONTENT',
        });
    }

    switch (env.SMS_PROVIDER.toLowerCase()) {
        case 'textbee':
            return sendWithTextBee(to, content.trim());
        case 'httpsms':
            return sendWithHttpSms(to, content.trim());
        default:
            throw new AppError('Set SMS_PROVIDER to textbee or httpsms.', {
                statusCode: 500,
                code: 'INVALID_SMS_CONFIGURATION',
            });
    }
}
