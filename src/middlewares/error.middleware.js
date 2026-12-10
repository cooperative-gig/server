import { env } from '../config/env.js';
import { AppError } from '../shared/errors/app-error.js';

// Turn common Prisma constraint errors into safe, consistent API responses.
const prismaErrorResponses = {
    P2002: {
        statusCode: 409,
        code: 'CONFLICT',
        message: 'A record with these values already exists.',
    },
    P2003: {
        statusCode: 409,
        code: 'CONFLICT',
        message: 'The request conflicts with a related record.',
    },
    P2014: {
        statusCode: 409,
        code: 'CONFLICT',
        message: 'The requested change conflicts with a relation.',
    },
    P2025: {
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'The requested record was not found.',
    },
};

function getErrorDetails(error) {
    if (error instanceof AppError) {
        return error.details;
    }

    if (error?.name === 'ZodError' && Array.isArray(error.issues)) {
        return error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
        }));
    }

    return undefined;
}

export function errorMiddleware(error, req, res, next) {
    if (res.headersSent) {
        return next(error);
    }

    let statusCode = 500;
    let code = 'INTERNAL_SERVER_ERROR';
    let message = 'An unexpected error occurred.';
    let exposeMessage = false;

    if (error instanceof AppError) {
        statusCode = error.statusCode;
        code = error.code;
        exposeMessage = error.expose;
        message = exposeMessage ? error.message : 'An unexpected error occurred.';
    } else if (error?.name === 'ZodError') {
        statusCode = 400;
        code = 'VALIDATION_ERROR';
        message = 'Request validation failed.';
    } else if (error?.type === 'entity.parse.failed') {
        statusCode = 400;
        code = 'INVALID_JSON';
        message = 'The request body contains invalid JSON.';
    } else if (error?.name === 'PrismaClientKnownRequestError' && prismaErrorResponses[error.code]) {
        ({ statusCode, code, message } = prismaErrorResponses[error.code]);
    }

    if (statusCode >= 500 && !(error instanceof AppError)) {
        console.error('Unhandled API error:', error?.stack ?? error?.name ?? 'Unknown error');
    }

    const response = {
        success: false,
        code,
        message: exposeMessage ? error.message : message,
    };
    const details = getErrorDetails(error);

    if (details !== undefined && (
        env.NODE_ENV !== 'production' || code === 'VALIDATION_ERROR'
    )) {
        response.details = details;
    }

    return res.status(statusCode).json(response);
}
