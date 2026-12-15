import { TSESLint } from '@typescript-eslint/utils'
import tseslint from 'typescript-eslint'
import { describe, expect, it } from 'vitest'

import { buildPackageSourcePath } from '../../../../../__tests__/utils/build-package-source-path.util.js'
import { buildSourcePath } from '../../../../../__tests__/utils/build-source-path.util.js'
import { createSyntaxRuleTester } from '../../../../../__tests__/utils/create-syntax-rule-tester.util.js'
import { EMPTY_OPTIONS } from '../../../constants/tsdoc.constant.js'
import { linkSymbols } from '../../../rules/link-symbols.rule.js'
import type { TsdocOptions } from '../../../types/tsdoc.type.js'

const ruleTester = createSyntaxRuleTester()

const options: [TsdocOptions] = [{ ...EMPTY_OPTIONS, commentWidth: 120 }]
const source = buildSourcePath('users', 'services', 'user.service.ts')

ruleTester.run('link-symbols', linkSymbols, {
  valid: [
    // A class body that holds something other than a named member names nothing either.
    {
      code: 'class UserService {\n  /** Reads through {@link findOneUser}. */\n  read() {}\n\n  static {}\n\n  findOneUser() {}\n}',
      filename: source,
      options,
    },

    // A member under a computed key names nothing a link could resolve to.
    {
      code: 'class UserService {\n  /** Reads through `findOneUser`. */\n  read() {}\n\n  [key]() {}\n}',
      filename: source,
      options,
    },

    // A link whose head names a symbol in scope resolves, member and all.
    { code: '/** Reads {@link UserEntity.id}, the key. */\nexport class UserEntity {}', filename: source, options },

    // A link to an anchor of a package, and one to a name the file imports, resolve outside this file.
    { code: '/** See {@link guide#usage}. */\nexport const read = () => 1', filename: source, options },

    // A note and a documentation comment are told apart, and a link to a member of a class resolves.
    { code: '// Reads a `UserEntity`.\nexport class UserEntity {}', filename: source, options },
    { code: '/* Reads a `UserEntity`. */\nexport class UserEntity {}', filename: source, options },
    // A link that names a member of a symbol resolves by its head.
    { code: '/** Reads {@link UserEntity.id}. */\nexport class UserEntity {}', filename: source, options },

    // A member of the class the comment sits in resolves, and a word in prose is left alone.
    {
      code: 'class UserService {\n  /** Reads through {@link findOneUser}. */\n  read() {\n    return this.findOneUser()\n  }\n\n  findOneUser() {}\n}',
      filename: source,
      options,
    },
    // A link to a package, and one to an anchor, are not names in this file.
    { code: '/** See {@link @nestjs/common}. */\nexport const read = () => 1', filename: source, options },

    { code: '/** Reads a {@link UserEntity}. */\nexport class UserEntity {}', filename: source, options },
    { code: '/** Holds `id`, which is a key. */\nexport const read = () => 1', filename: source, options },
    { code: '/** See {@link https://example.com}. */\nexport const read = () => 1', filename: source, options },
  ],
  invalid: [
    // A member of the class the comment sits in is linked, and a backticked one is reported.
    {
      code: 'class UserService {\n  /** Reads through `findOneUser`. */\n  read() {\n    return this.findOneUser()\n  }\n\n  findOneUser() {}\n}',
      filename: source,
      options,
      errors: [
        {
          messageId: 'symbolInBackticks',
          suggestions: [
            {
              messageId: 'linkSymbol',
              output:
                'class UserService {\n  /** Reads through {@link findOneUser}. */\n  read() {\n    return this.findOneUser()\n  }\n\n  findOneUser() {}\n}',
            },
          ],
        },
      ],
    },

    {
      code: '/** Reads a `UserEntity`. */\nexport class UserEntity {}',
      filename: source,
      options,
      errors: [
        {
          messageId: 'symbolInBackticks',
          suggestions: [
            { messageId: 'linkSymbol', output: '/** Reads a {@link UserEntity}. */\nexport class UserEntity {}' },
          ],
        },
      ],
    },
    {
      code: '/** Reads a {@link MissingEntity}. */\nexport const read = () => 1',
      filename: source,
      options,
      errors: [{ messageId: 'linkToNothing' }],
    },
  ],
})

ruleTester.run('link-symbols, in a repository of several packages', linkSymbols, {
  valid: [],
  invalid: [
    // A declaration is documented wherever it sits, so a file with no `src` in its path is judged too.
    {
      code: '/** Reads a `UserEntity`. */\nexport class UserEntity {}',
      filename: '.rnstorybook/utils/story-users.util.ts',
      options,
      errors: [
        {
          messageId: 'symbolInBackticks',
          suggestions: [
            { messageId: 'linkSymbol', output: '/** Reads a {@link UserEntity}. */\nexport class UserEntity {}' },
          ],
        },
      ],
    },
    {
      code: '/** Reads a `UserEntity`. */\nexport class UserEntity {}',
      filename: buildPackageSourcePath('packages/x', 'users', 'services', 'user.service.ts'),
      options,
      errors: [
        {
          messageId: 'symbolInBackticks',
          suggestions: [
            { messageId: 'linkSymbol', output: '/** Reads a {@link UserEntity}. */\nexport class UserEntity {}' },
          ],
        },
      ],
    },
  ],
})

describe('linkSymbols', () => {
  /**
   * Lints a file with the rule and with the one that reports an unused name.
   *
   * @param code - The file.
   * @param unusedRule - The rule that reports an unused name.
   * @returns What the two reported, each message after the name of its rule.
   */
  const lint = (code: string, unusedRule: string): string[] =>
    new TSESLint.Linter()
      .verify(
        code,
        [
          {
            files: ['**/*.ts'],
            languageOptions: { parser: tseslint.parser },
            plugins: {
              '@typescript-eslint': tseslint.plugin,
              leandromatos: { rules: { 'tsdoc-link-symbols': linkSymbols } },
            },
            // The rule of the unused names comes first, so the marks cannot depend on the order of the two.
            rules: { [unusedRule]: 'error', 'leandromatos/tsdoc-link-symbols': ['error', ...options] },
          },
        ],
        { filename: source },
      )
      .map(({ ruleId, message }) => `${ruleId}: ${message}`)

  it.each(['no-unused-vars', '@typescript-eslint/no-unused-vars'])(
    'counts a link as a use of the import it names, for %s',
    unusedRule => {
      const imports = [
        "import type * as migrations from './migrations.js'",
        "import type { UserEntity } from './user.entity.js'",
        "import { readUser } from './read-user.util.js'",
        "import Reader from './reader.js'",
      ].join('\n')
      const comment =
        '/** Reads {@link migrations.defaultLockTimeout}, {@link UserEntity}, {@link readUser} and {@link Reader | it}. */'

      expect(lint(`${imports}\n${comment}\nexport const read = () => 1`, unusedRule)).toEqual([])
    },
  )

  it('keeps reporting an import no link names, and a link to a name the file does not import', () => {
    const code =
      "import type { UserEntity } from './user.entity.js'\n/** Reads {@link RoleEntity}. */\nexport const read = () => 1"
    const reports = lint(code, '@typescript-eslint/no-unused-vars')

    expect(reports).toEqual([
      "@typescript-eslint/no-unused-vars: 'UserEntity' is defined but never used.",
      'leandromatos/tsdoc-link-symbols: "{@link RoleEntity}" resolves to nothing in scope.',
    ])
  })

  it('keeps reporting a variable and a shadowed import that only a link names', () => {
    const variable = 'const LIMIT = 1\n/** Reads {@link LIMIT}. */\nexport const read = () => 1'
    const shadowed =
      "import { limit } from './limit.js'\nexport const read = (limit: number) => {\n  /** Reads {@link limit}. */\n  const inner = () => limit\n\n  return inner()\n}"

    expect(lint(variable, '@typescript-eslint/no-unused-vars')).toHaveLength(1)
    expect(lint(shadowed, '@typescript-eslint/no-unused-vars')).toEqual([
      "@typescript-eslint/no-unused-vars: 'limit' is defined but never used.",
    ])
  })
})

ruleTester.run('link-symbols, on a name TSDoc keeps as a selector', linkSymbols, {
  valid: [
    // The quoted forms parse, and each resolves to what it names.
    { code: 'class Activity {\n  type = 1\n\n  /** Reads {@link Activity."type"}. */\n  read() {}\n}', options },
    { code: 'function type() {}\n/** Reads {@link "type"}. */\nexport const read = () => type', options },
    // A member of a class with no name cannot be qualified, so code font is the only way to write it.
    { code: 'export const Activity = class {\n  type() {}\n\n  /** Reads `type`. */\n  read() {}\n}', options },
  ],
  invalid: [
    {
      code: 'class Activity {\n  type() {}\n\n  /** Reads `type`. */\n  read() {}\n}',
      options,
      errors: [
        {
          messageId: 'symbolInBackticks',
          data: { name: 'type', target: 'Activity."type"' },
          suggestions: [
            {
              messageId: 'linkSymbol',
              output: 'class Activity {\n  type() {}\n\n  /** Reads {@link Activity."type"}. */\n  read() {}\n}',
            },
          ],
        },
      ],
    },
    {
      code: 'class Activity {\n  type = 1\n\n  /** Reads {@link type}. */\n  read() {}\n}',
      options,
      errors: [{ messageId: 'unquotedSelector', data: { name: 'type', target: 'Activity."type"' } }],
      output: 'class Activity {\n  type = 1\n\n  /** Reads {@link Activity."type"}. */\n  read() {}\n}',
    },
    {
      code: 'class Activity {\n  type = 1\n}\n/** Reads {@link Activity.type | the type}. */\nexport const read = () => 1',
      options,
      errors: [{ messageId: 'unquotedSelector', data: { name: 'type', target: 'Activity."type"' } }],
      output:
        'class Activity {\n  type = 1\n}\n/** Reads {@link Activity."type" | the type}. */\nexport const read = () => 1',
    },
    // A lone selector the scope binds is quoted, and so is one a class with no name holds, which nothing qualifies.
    {
      code: 'const type = 1\n/** Reads {@link type}. */\nexport const read = () => type',
      options,
      errors: [{ messageId: 'unquotedSelector' }],
      output: 'const type = 1\n/** Reads {@link "type"}. */\nexport const read = () => type',
    },
    {
      code: 'export const Activity = class {\n  type = 1\n\n  /** Reads {@link type}. */\n  read() {}\n}',
      options,
      errors: [{ messageId: 'unquotedSelector' }],
      output: 'export const Activity = class {\n  type = 1\n\n  /** Reads {@link "type"}. */\n  read() {}\n}',
    },
  ],
})

ruleTester.run('link-symbols, on a span that names a value rather than a symbol', linkSymbols, {
  valid: [
    // A value, a package, a key, a story and a parameter share a name with a binding, and a span spells the value.
    {
      code: "const currentColor = 'red'\n/** Paints in `currentColor`. */\nexport const paint = () => currentColor",
      options,
    },
    {
      code: "import tailwindcss from 'tailwindcss'\n/** Runs `tailwindcss` over the sheet. */\nexport const run = () => tailwindcss",
      options,
    },
    {
      code: "import * as platform from './platform.js'\n/** Reads `platform`. */\nexport const read = () => platform",
      options,
    },
    { code: "/** The story named `Demo`. */\nexport const Demo = { args: { label: 'a' } }", options },
    {
      code: '/**\n * Reads by `key`.\n *\n * @param key - The key.\n */\nexport function read(key) {\n  return key\n}',
      options,
    },
    { code: 'class Activity {\n  key = 1\n\n  /** Reads `key`. */\n  read() {}\n}', options },
    // A function whose name opens in lower case spells a value, a key or a CSS keyword as often as itself.
    {
      code: 'function currentColor() {}\n/** Paints in `currentColor`. */\nexport const paint = () => currentColor',
      options,
    },
    { code: 'function type() {}\n/** Reads `type`. */\nexport const read = () => type', options },
    {
      code: "import { platform } from './platform.js'\n/** Reads `platform`. */\nexport const read = () => platform",
      options,
    },
    // A default import, a parameter and a variable with no value name a package or a value, whatever their case.
    { code: "import Tailwind from 'tailwindcss'\n/** Runs `Tailwind`. */\nexport const run = () => Tailwind", options },
    {
      code: 'export function read(Key) {\n  /** Reads by `Key`. */\n  const inner = () => Key\n\n  return inner()\n}',
      options,
    },
    { code: 'let Handler\n/** Calls `Handler`. */\nexport const call = () => Handler', options },
    // A parameter in scope, and a variable declared with no value, name values too.
    {
      code: 'export function read(key) {\n  /** Reads by `key`. */\n  const inner = () => key\n\n  return inner()\n}',
      options,
    },
    { code: 'let handler\n/** Calls `handler`. */\nexport const call = () => handler', options },
    // A span of more than one backtick holds code, and a name inside it is part of that code.
    {
      code: 'function gt() {}\n/** Sorts by `` `gt` for ascending, `lt` `` in the query. */\nexport const sort = () => gt',
      options,
    },
    { code: 'function gt() {}\n/** Sorts by `gt()`, which is code. */\nexport const sort = () => gt', options },
  ],
  invalid: [
    {
      code: 'function UserCard() {}\n/** Renders `UserCard`. */\nexport const render = () => UserCard()',
      options,
      errors: [
        {
          messageId: 'symbolInBackticks',
          suggestions: [
            {
              messageId: 'linkSymbol',
              output:
                'function UserCard() {}\n/** Renders {@link UserCard}. */\nexport const render = () => UserCard()',
            },
          ],
        },
      ],
    },
    // A name imported by name, and a const that holds a function, are symbols a page documents.
    {
      code: "import { UserService } from './user.service.js'\n/** Reads through `UserService`. */\nexport const read = () => UserService",
      options,
      errors: [
        {
          messageId: 'symbolInBackticks',
          suggestions: [
            {
              messageId: 'linkSymbol',
              output:
                "import { UserService } from './user.service.js'\n/** Reads through {@link UserService}. */\nexport const read = () => UserService",
            },
          ],
        },
      ],
    },
    {
      code: 'const UserCard = () => null\n/** Renders through `UserCard`. */\nexport const render = () => UserCard()',
      options,
      errors: [
        {
          messageId: 'symbolInBackticks',
          suggestions: [
            {
              messageId: 'linkSymbol',
              output:
                'const UserCard = () => null\n/** Renders through {@link UserCard}. */\nexport const render = () => UserCard()',
            },
          ],
        },
      ],
    },
  ],
})
