import { posix } from 'node:path';
import ts from 'typescript';

export function moduleId(path) {
    return 'chunks:///_source/' + path;
}

// The offline mesh tools load the same named modules as the Creator scene.
export function compileModule(path, source) {
    const renamedDependencies = {};
    for (const { fileName } of ts.preProcessFile(source).importedFiles) {
        if (!fileName.startsWith('.')) continue;
        const target = posix.join(posix.dirname(path), fileName);
        renamedDependencies[fileName] = moduleId(target.endsWith('.ts') ? target : target + '.ts');
    }
    const { outputText: code } = ts.transpileModule(source, {
        fileName: path, moduleName: moduleId(path), renamedDependencies,
        compilerOptions: {
            module: ts.ModuleKind.System, target: ts.ScriptTarget.ES2022,
            experimentalDecorators: true, useDefineForClassFields: false,
        },
    });
    const js = ts.createSourceFile(path + '.js', code, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
    const registration = js.statements.find(node => ts.isExpressionStatement(node)
        && ts.isCallExpression(node.expression) && node.expression.expression.getText(js) === 'System.register');
    if (!registration) throw new Error('未找到模块注册调用 ' + path);
    const deps = registration.expression.arguments[1];
    if (!ts.isArrayLiteralExpression(deps)) throw new Error('模块依赖格式错误 ' + path);
    const imports = deps.elements.map(item => ({ dependency: item.text.replace(/^chunks:\/\/\/_source\//, '') }));
    return { code, imports };
}
