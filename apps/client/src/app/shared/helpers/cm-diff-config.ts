import { alignDiff } from './align-diff';
import { Change, DiffConfig, diff } from '@codemirror/merge';
import type { DiffEngine } from '@drevo-web/shared/diff';

/** Shared by the diff view and the moderation check, so both see the same changed lines. */
export const CM_DIFF_CONFIG: DiffConfig = {
    scanLimit: 10_000_000,
    timeout: 15000,
};

/**
 * The diff config that lets `engine` compute the changes CodeMirror draws; without one, CodeMirror's own diff.
 * When the engine's pieces do not match the texts, CodeMirror's diff is drawn and `onFallback` is told.
 */
export function cmDiffConfig(engine: DiffEngine | undefined, onFallback?: () => void): DiffConfig {
    if (!engine) return CM_DIFF_CONFIG;
    return {
        ...CM_DIFF_CONFIG,
        override: (a, b) => {
            const aligned = alignDiff(a, b, engine.computeDiff(a, b));
            if (aligned) {
                return aligned.changes.map(({ fromA, toA, fromB, toB }) => new Change(fromA, toA, fromB, toB));
            }
            onFallback?.();
            return diff(a, b, CM_DIFF_CONFIG);
        },
    };
}
