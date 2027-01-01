import { environment } from '../../../environments/environment';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { SKIP_ERROR_NOTIFICATION } from '@drevo-web/core';
import { HistoryCountsDto } from '@drevo-web/shared';
import { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class CountsApiService {
    private readonly apiUrl = environment.apiUrl;
    private readonly http = inject(HttpClient);

    getHistoryCounts(): Observable<HistoryCountsDto> {
        return this.http.get<HistoryCountsDto>(`${this.apiUrl}/api/v2/moderation-counts`, {
            withCredentials: true,
            context: new HttpContext().set(SKIP_ERROR_NOTIFICATION, true),
        });
    }
}
