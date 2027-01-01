import { RemarkService } from './remark.service';
import { inject, Injectable } from '@angular/core';
import { Draft, DraftInput, DraftStorageService, LoggerService } from '@drevo-web/core';
import { PageKind, RemarkedEdit, RemarkQuote } from '@drevo-web/shared';
import { firstValueFrom } from 'rxjs';

const ROUTE_PREFIX = '/remarks/';

/** A remark the reviewer has begun and not published. Nobody else sees it. */
export interface RemarkDraft {
    /** Grows with each new draft, so the drafts sort by it in the order they were begun. */
    readonly id: number;
    /** The version the reviewer read, which the remark is published to. */
    readonly versionId: number;
    readonly text: string;
    readonly quote?: RemarkQuote;
}

/** What is stored of a draft: with whose edit of which page it is, for the other versions of that edit to find it. */
interface StoredRemarkDraft extends RemarkDraft {
    readonly pageId: number;
    readonly editAuthorId?: number;
}

function draftRoute(kind: PageKind, { id, versionId }: RemarkDraft): string {
    return `${ROUTE_PREFIX}${kind}/${versionId}/${id}`;
}

function isStoredDraft(value: unknown): value is StoredRemarkDraft {
    if (typeof value !== 'object' || !value) {
        return false;
    }
    const { id, versionId, pageId, text } = value as Partial<Record<keyof StoredRemarkDraft, unknown>>;
    return [id, versionId, pageId].every(Number.isInteger) && typeof text === 'string';
}

function isSameEdit(a: RemarkedEdit, b: RemarkedEdit): boolean {
    return a.pageId === b.pageId && a.authorId === b.authorId && a.lastVersionId === b.lastVersionId;
}

/** Keeps the drafts of remarks in the browser: one record each, so that two open tabs do not overwrite each other. */
@Injectable({ providedIn: 'root' })
export class RemarkDraftService {
    private readonly storage = inject(DraftStorageService);
    private readonly remarkService = inject(RemarkService);
    private readonly logger = inject(LoggerService).withContext('RemarkDraftService');

    /** The latest state of each draft not stored yet, by route; undefined for one to delete. */
    private readonly pending = new Map<string, DraftInput | undefined>();
    /** Writes run one after another, so a later one never lands before an earlier one. */
    private writes: Promise<void> = Promise.resolve();

    /** The drafts of an edit, those left on its other versions among them, as every write asked for so far leaves them. */
    async load(kind: PageKind, versionId: number, edit: RemarkedEdit): Promise<readonly RemarkDraft[]> {
        await this.writes;
        const drafts = (await this.readAll(kind)).filter(
            ({ pageId, editAuthorId }) => pageId === edit.pageId && editAuthorId === edit.authorId,
        );
        const versionIds = new Set(drafts.map(draft => draft.versionId));
        const ofTheEdit = await Promise.all(
            [...versionIds].map(async id =>
                id === versionId || (await this.isOfEdit(kind, id, edit)) ? id : undefined,
            ),
        );

        return drafts
            .filter(draft => ofTheEdit.includes(draft.versionId))
            .map(({ id, versionId, text, quote }) => ({ id, versionId, text, quote }))
            .sort((a, b) => a.id - b.id);
    }

    /** An empty form is not worth bringing back, unless the reviewer has chosen words for it. */
    save(kind: PageKind, edit: RemarkedEdit, draft: RemarkDraft): void {
        if (!draft.quote && draft.text.trim().length === 0) {
            this.remove(kind, draft);
            return;
        }
        const stored: StoredRemarkDraft = { ...draft, pageId: edit.pageId, editAuthorId: edit.authorId };
        const route = draftRoute(kind, draft);
        this.write(route, { route, title: '', text: JSON.stringify(stored) });
    }

    remove(kind: PageKind, draft: RemarkDraft): void {
        this.write(draftRoute(kind, draft), undefined);
    }

    private write(route: string, input: DraftInput | undefined): void {
        this.pending.set(route, input);
        this.writes = this.writes.then(() => this.writePending(route));
    }

    /** Typing asks for a write per letter; those that waited for one in progress become a single one. */
    private async writePending(route: string): Promise<void> {
        if (!this.pending.has(route)) {
            return;
        }
        const input = this.pending.get(route);
        this.pending.delete(route);
        try {
            await (input ? this.storage.save(input) : this.storage.deleteByRoute(route));
        } catch (error: unknown) {
            this.logger.error('Failed to store a remark draft', error);
        }
    }

    private async readAll(kind: PageKind): Promise<readonly StoredRemarkDraft[]> {
        try {
            return (await this.storage.getAll())
                .filter(({ route }) => route.startsWith(`${ROUTE_PREFIX}${kind}/`))
                .flatMap(draft => this.parse(draft));
        } catch (error: unknown) {
            this.logger.error('Failed to read the remark drafts', error);
            return [];
        }
    }

    private parse({ route, text }: Draft): readonly StoredRemarkDraft[] {
        try {
            const stored: unknown = JSON.parse(text);
            if (isStoredDraft(stored)) {
                return [stored];
            }
            this.logger.warn('A remark draft of an unknown shape', { route });
        } catch (error: unknown) {
            this.logger.warn('A remark draft that is not JSON', { route, error });
        }
        return [];
    }

    /** The list of remarks says which edit a version is of; the page and the author alone do not, as an author may edit a page again. */
    private async isOfEdit(kind: PageKind, versionId: number, edit: RemarkedEdit): Promise<boolean> {
        try {
            const list = await firstValueFrom(this.remarkService.getList(kind, versionId));
            return isSameEdit(list.edit, edit);
        } catch (error: unknown) {
            this.logger.warn('Cannot tell which edit a remark draft is of', { versionId, error });
            return false;
        }
    }
}
