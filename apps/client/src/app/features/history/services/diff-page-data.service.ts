import { ArticleService } from '../../../services/articles/article.service';
import { parsePositiveIntParam, readRouteParam } from '../../../shared/helpers/route-params';
import { Injectable, inject, signal } from '@angular/core';
import { ActivatedRouteSnapshot } from '@angular/router';
import { Logger, LoggerService } from '@drevo-web/core';
import { ApprovalStatus, PageKind, VersionPairs } from '@drevo-web/shared';
import { Observable, catchError, finalize, map, of, tap } from 'rxjs';

/** Two versions to compare: a version with nothing before it has no comparison to show. */
export type ComparedVersions = Required<VersionPairs>;

@Injectable()
export class DiffPageDataService {
    private readonly articleService = inject(ArticleService);
    private readonly logger: Logger = inject(LoggerService).withContext('DiffPageDataService');

    private readonly _error = signal<string | undefined>(undefined);
    private readonly _versionPairs = signal<ComparedVersions | undefined>(undefined);
    private readonly _kind = signal<PageKind>('articles');

    readonly error = this._error.asReadonly();
    readonly versionPairs = this._versionPairs.asReadonly();
    /** Whose versions are compared, from the route's data. */
    readonly kind = this._kind.asReadonly();

    updateCurrentApproval(approved: ApprovalStatus, comment = ''): void {
        const pairs = this._versionPairs();
        if (!pairs) return;
        this._versionPairs.set({
            ...pairs,
            current: { ...pairs.current, approved, comment },
        });
    }

    /**
     * The service outlives a navigation, and the router cancels one by unsubscribing. So the request is not
     * shared: a comparison left before it loaded must write nothing over the one opened after it.
     */
    load(snapshot: ActivatedRouteSnapshot): Observable<ComparedVersions | undefined> {
        const id1Param = readRouteParam(snapshot, 'id1') ?? readRouteParam(snapshot, 'id');
        const id2Param = readRouteParam(snapshot, 'id2');
        const kind: PageKind = snapshot.data['kind'] === 'news' ? 'news' : 'articles';
        this._kind.set(kind);

        const leftPairs = this._versionPairs();
        const leftError = this._error();
        // Left on screen, the page would carry its moderation sheet, reviews and scroll over to the next comparison.
        this._error.set(undefined);
        this._versionPairs.set(undefined);

        const version1 = parsePositiveIntParam(id1Param);

        if (version1 === undefined) {
            this._error.set('Неверный ID версии');
            this.logger.error('Invalid version ID in route', id1Param);
            return of(undefined);
        }

        let newer: number;
        let older: number | undefined;

        if (id2Param !== undefined) {
            const version2 = parsePositiveIntParam(id2Param);
            if (version2 === undefined) {
                this._error.set('Неверный ID версии');
                this.logger.error('Invalid version2 ID in route', id2Param);
                return of(undefined);
            }
            const sorted = [version1, version2].sort((a, b) => a - b);
            older = sorted[0];
            newer = sorted[1];
        } else {
            newer = version1;
            older = undefined;
        }

        return this.articleService.getVersionPairs(newer, older, kind).pipe(
            map(({ current, previous }) => (previous ? { current, previous } : undefined)),
            tap(pairs => {
                this._versionPairs.set(pairs);
                if (!pairs) {
                    this._error.set('Предыдущая версия не найдена');
                    this.logger.info('No version to compare with', { currentId: newer });
                    return;
                }
                this.logger.info('Version pairs loaded', {
                    currentId: pairs.current.versionId,
                    previousId: pairs.previous.versionId,
                });
            }),
            catchError((err: unknown) => {
                this._error.set('Ошибка загрузки данных');
                this.logger.error('Failed to load version pairs', err);
                return of(undefined);
            }),
            // Back and at once Forward: the router stays on the page it was leaving and loads nothing for it.
            finalize(() => {
                if (this._versionPairs() || this._error()) return;
                this._versionPairs.set(leftPairs);
                this._error.set(leftError);
            }),
        );
    }
}
