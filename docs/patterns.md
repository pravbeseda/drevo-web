# Code patterns

Detail behind the "Conventions" section of [`AGENTS.md`](../AGENTS.md). These are the shapes to copy; the rules that make them mandatory are in the canon.

## Signals — private writable + public readonly

```typescript
private readonly _isLoading = signal(false);
readonly isLoading = this._isLoading.asReadonly();

readonly hasData = computed(() => !!this.data());

readonly user = toSignal(this.authService.user$);

private readonly _eventSubject = new Subject<Event>();
readonly event$ = this._eventSubject.asObservable();
```

## HTTP services — two-layer pattern

API service (low-level HTTP) + domain service (business logic, mapping). Both live in `app/services/` with `providedIn: 'root'`:

```typescript
// app/services/articles/article-api.service.ts — HTTP layer
@Injectable({ providedIn: 'root' })
export class ArticleApiService {
    private readonly apiUrl = environment.apiUrl;
    private readonly http = inject(HttpClient);

    getArticle(id: number): Observable<OpenedPageDto> {
        return this.http.get<OpenedPageDto>(`${this.apiUrl}/api/v2/articles/${id}`, { withCredentials: true });
    }
}

// app/services/articles/article.service.ts — domain layer (used by features)
@Injectable({ providedIn: 'root' })
export class ArticleService {
    private readonly articleApiService = inject(ArticleApiService);

    getArticle(id: number): Observable<ArticleVersion> {
        return this.articleApiService.getArticle(id).pipe(
            map(page => this.mapPageVersion(page, page.html))
        );
    }
}
```

A `/api/v2/` endpoint is Symfony's and follows `legacy-drevo-yii/symfony/openapi.json`: the body of a 2xx is the DTO itself, so the API service returns `http.get<Dto>(…)` with no `ApiResponse` and no unwrapping `map`. A failure is an RFC 9457 `application/problem+json`, told apart by its `type` URI. A 503 with `Retry-After` means Symfony could not ask Yii who the reader is — the reader is still signed in; only a 401 means a guest. That 503, of `type` `LOGIN_UNAVAILABLE_PROBLEM`, comes from the firewall before anything of the request ran, so `LoginUnavailableRetryInterceptor` (`@drevo-web/core`) repeats any v2 request once after `Retry-After`, at most 5 s, before the caller or the error toast sees it; an API service adds nothing for it. A write takes no CSRF token: Symfony checks its `Origin` and wants an `X-Requested-With` header, which `AuthInterceptor` adds; without either the answer is a 403 of type `about:blank`. A write its rules refuse (a 422, or a 403 the reader can do something about) is an outcome for the form, not a failure: the service reads it with `readApiRefusal()` (`@drevo-web/core`), as `ForumService` and `PictureService` do, and the request keeps those statuses away from the error toast.

Any other `/api/` endpoint is v1's and answers in an envelope: type the request `ApiResponse<Dto>` and unwrap `data`, as `ArticleApiService.saveArticleVersion()` does. Articles and news are read from v2 and written through v1, so the app's models keep the values v1 takes — `ApprovalStatus` is a number, v2's `moderation` a name — and the domain service translates.

## Authentication & HTTP

- **AuthInterceptor** — CSRF tokens (auto-added to POST/PUT/DELETE/PATCH outside `/api/v2/`), 401/403 handling, and up to three repeats of the session check (`/api/auth/me`) and of the CSRF token request when they got no answer: a failed check makes a guest of the reader and the guard sends them to the login form
- **Credentials** — `withCredentials: true` for all requests to our API, and never on a third-party one: an `access-control-allow-origin: *` answer, like OpenRouter's, fails a request with credentials — `openRouterOptions` in `services/ai-review/ai-request.ts` holds the options every OpenRouter call shares
- **Per-request error control** — HTTP context tokens from `@drevo-web/core`:

```typescript
this.http.get('/api/data', {
    context: new HttpContext()
        .set(SKIP_ERROR_NOTIFICATION, true)      // no toast on error
        .set(SKIP_ERROR_FOR_STATUSES, [404])     // skip specific codes
        .set(CUSTOM_ERROR_MESSAGE, 'Custom message'),
});
```

## SSR-safe browser access

Browser APIs arrive by injection — `WINDOW` from `@drevo-web/core`, `DOCUMENT` from `@angular/common`, `StorageService` from `@drevo-web/core` for local and session storage. The server render has no globals, so injection is what keeps SSR working. Where injection does not fit, guard the block:

```typescript
private readonly platformId = inject(PLATFORM_ID);

if (isPlatformBrowser(this.platformId)) {
    // browser-only: DOM, window, localStorage
}
```

## Logging

```typescript
import { LoggerService } from '@drevo-web/core';

private readonly logger = inject(LoggerService).withContext('MyService');

this.logger.info('message', { data });
this.logger.error('error', error);
```

`warn` and `error` reach Sentry; `debug` and `info` only travel as breadcrumbs of a later event, so an expected answer — the server refusing the editor to a reader over the limit — is `info`. Hand the caught error itself over, as the data or as a field of it (`{ articleId, error }`), never just its `status`: that is how `SentryLogProvider` recognises a request that got no answer (`status: 0`) and puts it into the single `Network error` group instead of one group per call site.

An error the code cannot handle where it is caught — a lazy chunk that failed to load is the usual one — goes to Angular's `ErrorHandler` instead (`inject(ErrorHandler).handleError(error)`). `ChunkErrorHandler` shows the reload prompt when a chunk failed to load, hands the error to `DELEGATE_ERROR_HANDLER` — Angular's own handler, which writes the real `Error` to the console, or Sentry's where a DSN is configured, which also sends it to Sentry — and records it through `LoggerService` marked `alreadyReported`, so the IndexedDB log keeps the sanitized copy and nothing reaches the console or Sentry twice; a local `logger.error` would log it but never reach that prompt.
