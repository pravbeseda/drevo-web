import { LoggerService } from '../logging/logger.service';
import type { DraftDatabase } from './draft-database';
import { DRAFT_USER_ID_PROVIDER } from './draft-user-id.token';
import { Draft, DraftInput } from './draft.model';
import { isPlatformBrowser } from '@angular/common';
import { ErrorHandler, inject, Injectable, PLATFORM_ID } from '@angular/core';

const NOT_AUTHENTICATED_ERROR = 'DraftStorageService: user is not authenticated';

@Injectable({ providedIn: 'root' })
export class DraftStorageService {
    private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
    private readonly logger = inject(LoggerService).withContext('DraftStorageService');
    private readonly getUserIdFn = inject(DRAFT_USER_ID_PROVIDER);
    private readonly errorHandler = inject(ErrorHandler);

    private db: DraftDatabase | undefined;
    /**
     * Writes still land for this user after the session ends, so text typed just before it is kept.
     * shortcut: a write pending when another user signs in goes to that user; capture the user with
     * the pending input if accounts are ever switched within the 3 s draft debounce.
     */
    private lastSignedInUserId: string | undefined;
    /**
     * The reload prompt takes the focus, so a later failure — a draft save while the reader types —
     * must not bring it back: the next keystroke would reload the page and lose the text.
     */
    private loadFailureReported = false;

    private async getDatabase(): Promise<DraftDatabase> {
        if (!this.db) {
            try {
                const { DraftDatabase } = await import('./draft-database');
                this.db = new DraftDatabase();
            } catch (error: unknown) {
                // A chunk a deploy removed needs the reload prompt, which only ErrorHandler shows: callers just log.
                if (!this.loadFailureReported) {
                    this.loadFailureReported = true;
                    this.errorHandler.handleError(error);
                }
                throw error;
            }
        }
        return this.db;
    }

    private getUserId(): string | undefined {
        const userId = this.getUserIdFn();
        if (userId !== undefined) {
            this.lastSignedInUserId = userId;
        }
        return userId;
    }

    private requireUserId(): string {
        return this.ensureUserId(this.getUserId());
    }

    private requireWriterId(): string {
        return this.ensureUserId(this.getUserId() ?? this.lastSignedInUserId);
    }

    private ensureUserId(userId: string | undefined): string {
        if (userId === undefined) {
            this.logger.error(NOT_AUTHENTICATED_ERROR);
            throw new Error(NOT_AUTHENTICATED_ERROR);
        }
        return userId;
    }

    async save(input: DraftInput): Promise<void> {
        if (!this.isBrowser) return;

        const userId = this.requireWriterId();
        const draft: Draft = {
            userId,
            route: input.route,
            title: input.title,
            text: input.text,
            time: Date.now(),
        };

        this.logger.debug('Saving draft', { route: input.route });
        const db = await this.getDatabase();
        await db.saveDraft(draft);
    }

    async getByRoute(route: string): Promise<Draft | undefined> {
        if (!this.isBrowser) return undefined;

        const userId = this.requireUserId();
        this.logger.debug('Getting draft by route', { route });
        const db = await this.getDatabase();
        return db.getDraft(userId, route);
    }

    async getAll(): Promise<Draft[]> {
        if (!this.isBrowser) return [];

        const userId = this.requireUserId();
        this.logger.debug('Getting all drafts');
        const db = await this.getDatabase();
        return db.getAllDrafts(userId);
    }

    async getCount(): Promise<number> {
        if (!this.isBrowser) return 0;

        const userId = this.requireUserId();
        this.logger.debug('Getting draft count');
        const db = await this.getDatabase();
        return db.countDrafts(userId);
    }

    async deleteByRoute(route: string): Promise<void> {
        if (!this.isBrowser) return;

        const userId = this.requireWriterId();
        this.logger.debug('Deleting draft', { route });
        const db = await this.getDatabase();
        await db.deleteDraft(userId, route);
    }

    async deleteAll(): Promise<void> {
        if (!this.isBrowser) return;

        const userId = this.requireUserId();
        this.logger.debug('Deleting all drafts');
        const db = await this.getDatabase();
        await db.deleteAllDrafts(userId);
    }
}
