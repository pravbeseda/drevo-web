import { environment } from '../../../environments/environment';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { SKIP_ERROR_FOR_STATUSES } from '@drevo-web/core';
import { CalendarYearDto } from '@drevo-web/shared';
import { Observable } from 'rxjs';

const NOT_FOUND_STATUS = 404;

/**
 * Low-level API service for the Orthodox calendar.
 *
 * @internal Use CalendarService instead
 */
@Injectable({ providedIn: 'root' })
export class CalendarApiService {
    private readonly apiUrl = environment.apiUrl;
    private readonly http = inject(HttpClient);

    /**
     * The year's months, plus the legend as HTML.
     *
     * A year outside the supported range answers 404, which is a routing
     * outcome rather than a failure worth a toast — the page turns it into the
     * error component.
     */
    getYear(year: number): Observable<CalendarYearDto> {
        return this.http.get<CalendarYearDto>(`${this.apiUrl}/api/v2/calendar/${year}`, {
            withCredentials: true,
            context: new HttpContext().set(SKIP_ERROR_FOR_STATUSES, [NOT_FOUND_STATUS]),
        });
    }
}
