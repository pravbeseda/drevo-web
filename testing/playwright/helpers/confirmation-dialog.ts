import { Locator, Page } from '@playwright/test';

export function getConfirmationDialogTitle(page: Page): Locator {
    return page.getByTestId('confirmation-dialog-title');
}

/** The question itself, under the title */
export function getConfirmationDialogMessage(page: Page): Locator {
    return page.getByTestId('confirmation-dialog-message');
}

/** «Назад» of a warning shown over the editor */
export function getConfirmationDialogBack(page: Page): Locator {
    return page.getByTestId('confirmation-dialog-back');
}

/** «Редактировать» of a warning shown over the editor */
export function getConfirmationDialogContinue(page: Page): Locator {
    return page.getByTestId('confirmation-dialog-continue');
}

export function getConfirmationDialogConfirm(page: Page): Locator {
    return page.getByTestId('confirmation-dialog-confirm');
}

export function getConfirmationDialogCancel(page: Page): Locator {
    return page.getByTestId('confirmation-dialog-cancel');
}
