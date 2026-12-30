import { Request } from '@playwright/test';

/** What a multipart form carries in a text field; undefined when the field was left out. */
export function readFormField(request: Request, name: string): string | undefined {
    const body = request.postDataBuffer()?.toString('utf8') ?? '';
    return new RegExp(`name="${name}"\\r\\n\\r\\n(.*)\\r\\n`).exec(body)?.[1];
}
