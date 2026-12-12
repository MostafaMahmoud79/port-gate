import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
const failures: string[] = [];
for (const path of files) {
  if (/\.(js|jsx|mjs|cjs)$/.test(path)) failures.push(`${path}: JavaScript source must be migrated to TypeScript`);
  if (!/\.[cm]?tsx?$/.test(path)) continue;
  const text = readFileSync(path, 'utf8');
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const report = (offset: number, issue: string) => {
    const { line } = file.getLineAndCharacterOfPosition(offset);
    failures.push(`${path}:${line + 1}: ${issue}`);
  };
  function visit(node: ts.Node) {
    if (node.kind === ts.SyntaxKind.AnyKeyword) report(node.getStart(file), 'explicit any is not allowed');
    if ((ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) && (ts.isAsExpression(node.expression) || ts.isTypeAssertionExpression(node.expression))) {
      report(node.getStart(file), 'double type assertions are not allowed');
    }
    ts.forEachChild(node, visit);
  }
  ts.forEachChild(file, visit);
  const scan = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.JSX, text);
  for (let token = scan.scan(); token !== ts.SyntaxKind.EndOfFileToken; token = scan.scan()) {
    if (token !== ts.SyntaxKind.SingleLineCommentTrivia && token !== ts.SyntaxKind.MultiLineCommentTrivia) continue;
    if (/@ts-(ignore|expect-error|nocheck)\b/.test(scan.getTokenText())) report(scan.getTokenPos(), 'TypeScript suppression is not allowed');
  }
}
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1; }
else console.log('Tracked sources: 0 JavaScript files, 0 explicit any types, no TypeScript suppressions or double assertions.');
