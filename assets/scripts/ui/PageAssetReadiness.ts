import type { Node } from 'cc';

interface PageAssetState { ready: Promise<void>; settled: boolean; }
const states = new WeakMap<Node, PageAssetState>();

/** All UI artwork loaders participate in the same page-ready decision. A
 * handled rejection remains observable by the page guard and its retry UI. */
export function registerPageAsset(node: Node, ready: Promise<void>, settled = false): void {
    const state: PageAssetState = { ready: Promise.resolve(), settled };
    if (!settled) {
        state.ready = ready.then(() => { state.settled = true; });
        void state.ready.catch(() => {});
    }
    states.set(node, state);
}

export function pendingPageAssets(root: Node): Promise<void>[] {
    const pending: Promise<void>[] = [];
    const collect = (node: Node) => {
        const state = states.get(node);
        if (state && !state.settled) pending.push(state.ready);
        for (const child of node.children) collect(child);
    };
    collect(root);
    return pending;
}
