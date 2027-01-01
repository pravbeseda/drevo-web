import { inPageAnchorId } from './in-page-anchor';
import { WikiClickHandler } from './wiki-click-handler';
import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { LoggerService } from '@drevo-web/core';
import { ModalService } from '@drevo-web/ui/modal';

const FOOTNOTE_MARKER_CLASS = 'link-note';
/** The link back, and what the page itself has put into the text, as the badge of a remark: a copy of it has no handler. */
const NOT_COPIED_SELECTOR = '.link-source, button';

@Injectable()
export class FootnoteClickHandler implements WikiClickHandler {
    private readonly document = inject(DOCUMENT);
    private readonly modalService = inject(ModalService);
    private readonly logger = inject(LoggerService).withContext('FootnoteClickHandler');

    handleClick(event: MouseEvent, target: HTMLElement, host: HTMLElement): boolean {
        const anchor = target.closest('a');
        if (!anchor || !anchor.classList.contains(FOOTNOTE_MARKER_CLASS)) {
            return false;
        }

        const href = anchor.getAttribute('href');
        const footnoteId = href ? inPageAnchorId(href, this.document.location) : undefined;
        // Scope the lookup to this wiki-content instance: two instances on the
        // same page can share footnote ids (e.g. the article body and the
        // footnote modal), and a global lookup would open the wrong one.
        const footnote = footnoteId ? host.querySelector<HTMLElement>(`#${CSS.escape(footnoteId)}`) : undefined;
        if (!footnote) {
            return false;
        }

        event.preventDefault();

        const label = anchor.textContent.trim();
        this.logger.info('Open footnote', { footnoteId, label });

        this.modalService.open(
            () => import('../../footnote-modal/footnote-modal.component').then(m => m.FootnoteModalComponent),
            {
                position: 'bottom',
                border: false,
                data: { label, html: this.extractContent(footnote) },
            },
        );

        return true;
    }

    /**
     * Returns the footnote body HTML without buttons and with the back-reference link
     * (`.link-source`) removed: inside the modal the back-link is redundant and would scroll the
     * article behind the backdrop instead of doing anything useful.
     */
    private extractContent(footnote: HTMLElement): string {
        const clone = footnote.cloneNode(true) as HTMLElement;
        clone.querySelectorAll(NOT_COPIED_SELECTOR).forEach(element => element.remove());
        return clone.innerHTML;
    }
}
