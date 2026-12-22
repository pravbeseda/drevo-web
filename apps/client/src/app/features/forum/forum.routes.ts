import { forumTopicRoutes } from '../../shared/routes/forum-topic.routes';
import { forumMessageMatcher, forumMessageRedirectGuard } from './guards/forum-message-redirect.guard';
import { forumSectionsResolver } from './resolvers/forum-sections.resolver';
import { forumTopicsResolver } from './resolvers/forum-topics.resolver';
import { Route } from '@angular/router';

/**
 * A section's topics. The topic opens as its child, so a wide container shows
 * the list and the topic side by side and a narrow one shows the topic alone —
 * one address either way.
 */
function topicsRoute(children: Route[] = forumTopicRoutes()): Omit<Route, 'path'> {
    return {
        title: 'Форум',
        resolve: { topics: forumTopicsResolver },
        loadComponent: () => import('./pages/topics-page/topics-page.component').then(m => m.TopicsPageComponent),
        children,
    };
}

export const FORUM_ROUTES: Route[] = [
    // The legacy address of one message. It sits first: `:part` below would
    // take the id for a section. The guard lets through only a message the forum
    // does not know; every other address redirects.
    {
        matcher: forumMessageMatcher,
        canActivate: [forumMessageRedirectGuard],
        title: 'Сообщение не найдено',
        loadComponent: () => import('../../shared/components/error/error.component').then(m => m.ErrorComponent),
        data: {
            title: 'Сообщение не найдено',
            message: 'Сообщение не существует, удалено или ещё не проверено модератором.',
            showHomeButton: true,
        },
    },
    {
        // Componentless: the sections resolve once for the section filter of every list below.
        path: '',
        resolve: { sections: forumSectionsResolver },
        children: [
            // No section named: every section's topics, the list the forum opens
            // on, and the list a bare `/forum/topic/:id` opens beside.
            { path: '', ...topicsRoute() },
            { path: ':part', ...topicsRoute() },
        ],
    },
    // One article's or news item's discussion, the legacy address. Its list is a
    // filtered one, not a section, so the section filter would name the wrong list
    // and a topic opened from it belongs to `/forum/topic/:id` — hence no panel.
    // It sits last: `:part/:partId` would otherwise swallow `topic/:id`.
    { path: ':part/:partId', ...topicsRoute([]), data: { withPanel: false } },
];
