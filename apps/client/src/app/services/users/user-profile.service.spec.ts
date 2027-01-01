import { UserProfileApiService } from './user-profile-api.service';
import { UserProfileService } from './user-profile.service';
import { HttpContext } from '@angular/common/http';
import { UserProfile, UserProfileDto } from '@drevo-web/shared';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { of } from 'rxjs';

describe('UserProfileService', () => {
    let spectator: SpectatorService<UserProfileService>;
    let api: jest.Mocked<UserProfileApiService>;

    const createService = createServiceFactory({
        service: UserProfileService,
        mocks: [UserProfileApiService],
    });

    const dto: UserProfileDto = {
        id: 501,
        login: 'nikolaya',
        name: 'Николай А.',
        role: 'moder',
        registeredAt: '2009-03-14T10:00:00+03:00',
        country: 'Москва, Россия',
        faith: 'православие',
        about: 'Правлю статьи о святых',
        totals: {
            articleEdits: 1284,
            articleEditsPending: 12,
            newsEdits: 37,
            newsEditsPending: 0,
            forumMessages: 912,
            reviews: { sent: 15, received: 8 },
        },
        activity: [
            { month: '2026-11', articles: 4, news: 1, forum: 7 },
            { month: '2026-12', articles: 2, news: 0, forum: 3 },
        ],
    };

    function load(body: UserProfileDto): UserProfile | undefined {
        api.getProfile.mockReturnValue(of(body));
        let result: UserProfile | undefined;
        spectator.service.getByLogin(body.login).subscribe(profile => (result = profile));
        return result;
    }

    beforeEach(() => {
        spectator = createService();
        api = spectator.inject(UserProfileApiService);
    });

    describe('getByLogin', () => {
        it('should map the profile', () => {
            expect(load(dto)).toEqual({
                id: 501,
                login: 'nikolaya',
                name: 'Николай А.',
                rank: 'moder',
                registeredAt: new Date('2009-03-14T10:00:00+03:00'),
                country: 'Москва, Россия',
                faith: 'православие',
                about: 'Правлю статьи о святых',
                totals: {
                    articleEdits: 1284,
                    articleEditsPending: 12,
                    newsEdits: 37,
                    newsEditsPending: 0,
                    forumMessages: 912,
                    reviews: { sent: 15, received: 8 },
                },
                activity: [
                    { month: new Date(2026, 10, 1), articles: 4, news: 1, forum: 7 },
                    { month: new Date(2026, 11, 1), articles: 2, news: 0, forum: 3 },
                ],
            } satisfies UserProfile);
        });

        it('should ask the API by login and pass the context on', () => {
            api.getProfile.mockReturnValue(of(dto));
            const context = new HttpContext();

            spectator.service.getByLogin('nikolaya', context).subscribe();

            expect(api.getProfile).toHaveBeenCalledWith('nikolaya', context);
        });

        it('should leave out the reviews while premoderation is off', () => {
            const profile = load({ ...dto, totals: { ...dto.totals, reviews: null } });

            expect(profile?.totals.reviews).toBeUndefined();
        });

        it('should name a user with no display name by the login', () => {
            expect(load({ ...dto, name: null })?.name).toBe('nikolaya');
            expect(load({ ...dto, name: '  ' })?.name).toBe('nikolaya');
        });

        it('should drop the text fields that are null or blank', () => {
            const profile = load({ ...dto, country: null, faith: '  ', about: '' });

            expect(profile?.country).toBeUndefined();
            expect(profile?.faith).toBeUndefined();
            expect(profile?.about).toBeUndefined();
        });

        it('should trim the text fields', () => {
            expect(load({ ...dto, about: '  Правлю статьи \n' })?.about).toBe('Правлю статьи');
        });

        it('should drop a rank it does not know and a missing one', () => {
            expect(load({ ...dto, role: 'superuser' })?.rank).toBeUndefined();
            expect(load({ ...dto, role: null })?.rank).toBeUndefined();
        });

        it('should drop a registration date that is missing or unreadable', () => {
            expect(load({ ...dto, registeredAt: null })?.registeredAt).toBeUndefined();
            expect(load({ ...dto, registeredAt: '0000-00-00 00:00:00' })?.registeredAt).toBeUndefined();
        });

        it('should drop a month it cannot read rather than misplace its bar', () => {
            const profile = load({
                ...dto,
                activity: [
                    { month: '2026-13', articles: 1, news: 0, forum: 0 },
                    { month: 'December', articles: 1, news: 0, forum: 0 },
                    { month: '2026-12', articles: 2, news: 0, forum: 3 },
                ],
            });

            expect(profile?.activity).toEqual([{ month: new Date(2026, 11, 1), articles: 2, news: 0, forum: 3 }]);
        });
    });

    describe('getByName', () => {
        it('should ask the API by name, pass the context on and map the profile', () => {
            api.getProfileByName.mockReturnValue(of(dto));
            const context = new HttpContext();
            let result: UserProfile | undefined;

            spectator.service.getByName('Николай А.', context).subscribe(profile => (result = profile));

            expect(api.getProfileByName).toHaveBeenCalledWith('Николай А.', context);
            expect(result?.login).toBe('nikolaya');
            expect(result?.rank).toBe('moder');
        });
    });
});
