import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const CORE_DIR = join(process.cwd(), 'src', 'core');

function readCoreFiles(): Array<{ readonly fileName: string; readonly content: string }> {
  const entries = readdirSync(CORE_DIR).filter((name) => name.endsWith('.ts'));
  return entries.map((fileName) => ({
    fileName,
    content: readFileSync(join(CORE_DIR, fileName), 'utf8'),
  }));
}

describe('P0-10: Core Platform Isolation & Safety Boundary Static Audit', () => {
  it('contains pure ES2022 modules with zero React, DOM, browser, network, Capacitor, DB, or Node imports', () => {
    const files = readCoreFiles();
    expect(files.length).toBeGreaterThanOrEqual(7);

    const forbiddenImportPatterns: readonly RegExp[] = [
      /from\s+['"]react/i,
      /from\s+['"]react-dom/i,
      /from\s+['"]@capacitor/i,
      /from\s+['"]node:/i,
      /from\s+['"](fs|path|http|https|net|crypto|child_process|os|sqlite|mysql|mariadb|firebase|express)['"]/i,
    ];

    const forbiddenRuntimeGlobals: readonly RegExp[] = [
      /\bwindow\./,
      /\bdocument\./,
      /\blocalStorage\b/,
      /\bsessionStorage\b/,
      /\bfetch\s*\(/,
      /\bXMLHttpRequest\b/,
      /\bnavigator\./,
    ];

    for (const file of files) {
      for (const pattern of forbiddenImportPatterns) {
        expect(
          pattern.test(file.content),
          `${file.fileName} matched forbidden import ${pattern}`
        ).toBe(false);
      }
      for (const pattern of forbiddenRuntimeGlobals) {
        expect(
          pattern.test(file.content),
          `${file.fileName} matched forbidden runtime global ${pattern}`
        ).toBe(false);
      }
    }
  });

  it('exposes zero functions or flags that execute religious settlement (مصالحه) or issue official receipts', () => {
    const files = readCoreFiles();
    const forbiddenSettlementPatterns: readonly RegExp[] = [
      /settlementExecutedInApp\s*:\s*true/,
      /isRealFatwa\s*:\s*true/,
      /scientificPackApproved\s*:\s*true/,
      /\bfunction\s+(execute|finalize|approve)Settlement\b/i,
      /\bfunction\s+issueOfficialReceipt\b/i,
    ];

    for (const file of files) {
      for (const pattern of forbiddenSettlementPatterns) {
        expect(
          pattern.test(file.content),
          `${file.fileName} matched forbidden boundary pattern ${pattern}`
        ).toBe(false);
      }
    }
  });

  it('uses zero implicit system clock or randomness APIs inside src/core modules', () => {
    const files = readCoreFiles();
    const forbiddenNonDeterministicPatterns: readonly RegExp[] = [
      /\bnew\s+Date\s*\(/,
      /\bDate\.(now|parse|UTC)\s*\(/,
      /\bMath\.random\s*\(/,
      /\bcrypto\.randomUUID\s*\(/,
    ];

    for (const file of files) {
      for (const pattern of forbiddenNonDeterministicPatterns) {
        expect(
          pattern.test(file.content),
          `${file.fileName} matched forbidden non-deterministic API ${pattern}`
        ).toBe(false);
      }
    }
  });
});
