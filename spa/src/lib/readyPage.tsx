import { lazy, useState, type ComponentType } from 'react';

/**
 * A lazy page that can be fetched ahead: after `ready()` it draws in its first render instead of passing through the
 * "loading" page. Without `ready()` it behaves like React.lazy.
 */
export function readyPage<P extends object>(load: () => Promise<{ default: ComponentType<P> }>): ComponentType<P> & { ready: () => Promise<void> } {
    let here: ComponentType<P> | null = null;
    const fetchPage = () => load().then((module) => { here = module.default; return module; });
    const Lazy = lazy(fetchPage) as unknown as ComponentType<P>;
    function Page(props: P) {
        // Chosen once per visit of the page: switching from one to the other would throw its state away.
        const [Chosen] = useState<ComponentType<P>>(() => here ?? Lazy);
        return <Chosen {...props} />;
    }
    return Object.assign(Page, { ready: () => fetchPage().then(() => undefined) });
}
