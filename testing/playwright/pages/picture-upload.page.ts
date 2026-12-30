import { BasePage } from './base.page';

/** A file as `setInputFiles` takes it; the browser reads its type from `mimeType`, not from the bytes. */
export interface UploadedFile {
    readonly name: string;
    readonly mimeType: string;
    readonly buffer: Buffer;
}

export class PictureUploadPage extends BasePage {
    readonly root = this.page.getByTestId('picture-upload');
    readonly fileInput = this.page.getByTestId('picture-upload-file');
    readonly fileError = this.page.getByTestId('picture-upload-file-error');
    readonly preview = this.page.getByTestId('picture-upload-preview');
    readonly title = this.page.getByTestId('picture-upload-title');
    readonly titleError = this.page.getByTestId('picture-upload-title-error');
    readonly source = this.page.getByTestId('picture-upload-source');
    readonly sourceError = this.page.getByTestId('picture-upload-source-error');
    readonly submit = this.page.getByTestId('picture-upload-submit');

    async waitForReady(): Promise<void> {
        await this.root.waitFor({ state: 'visible' });
    }

    async fillIn(file: UploadedFile, title: string, source: string): Promise<void> {
        await this.fileInput.setInputFiles(file);
        await this.title.fill(title);
        await this.source.fill(source);
    }

    /** Drops a file on an element the way the browser does: a drag over it, then the drop. */
    async dropFile(testId: string, { name, mimeType, buffer }: UploadedFile): Promise<void> {
        const dataTransfer = await this.page.evaluateHandle(
            ({ fileName, type, bytes }) => {
                const transfer = new DataTransfer();
                transfer.items.add(new File([new Uint8Array(bytes)], fileName, { type }));
                return transfer;
            },
            { fileName: name, type: mimeType, bytes: [...buffer] },
        );
        const target = this.page.getByTestId(testId);
        await target.dispatchEvent('dragover', { dataTransfer });
        await target.dispatchEvent('drop', { dataTransfer });
    }
}
