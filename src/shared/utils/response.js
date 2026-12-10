export function sendSuccess(
    res,
    {
        message = 'Request successful',
        code = 'SUCCESS',
        data,
        meta,
        statusCode = 200,
    } = {},
) {
    const response = { success: true, code, message };

    if (data !== undefined) response.data = data;
    if (meta !== undefined) response.meta = meta;

    return res.status(statusCode).json(response);
}
