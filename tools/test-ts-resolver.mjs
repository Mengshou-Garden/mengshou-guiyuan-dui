// Production imports stay Creator-compatible (extensionless). Node's isolated
// source tests resolve only an existing relative .ts file, never mock cc here.
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
registerHooks({ resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
        const target = new URL(specifier, context.parentURL);
        if (!/\.[a-z]+$/i.test(target.pathname) && existsSync(fileURLToPath(target) + '.ts'))
            return nextResolve(target.href + '.ts', context);
    }
    return nextResolve(specifier, context);
} });
