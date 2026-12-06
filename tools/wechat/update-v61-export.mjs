import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { updateBusinessExport } from './update-business-export.mjs';

export function updateV61Export(options) {
    return updateBusinessExport({ ...options, v61: true, maxTotal: options.maxTotal ?? 29360128 });
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const { values } = parseArgs({ options: { project: { type: 'string' }, base: { type: 'string' }, out: { type: 'string' },
        report: { type: 'string' }, terser: { type: 'string' }, 'max-total': { type: 'string', default: '29360128' } } });
    try {
        const result = await updateV61Export({ projectDir: values.project || join(dirname(fileURLToPath(import.meta.url)), '../..'),
            baseDir: values.base, outputDir: values.out, reportPath: values.report, terserModule: values.terser,
            maxTotal: Number(values['max-total']) });
        console.log(JSON.stringify({ kind: result.kind, version: result.version, after: result.after, budget: result.budget,
            resources: result.checks.resourceChecks, creatorInvoked: false, wechatInvoked: false, deviceTested: false }, null, 2));
    } catch (error) { console.error(error.stack || error); process.exitCode = 1; }
}
