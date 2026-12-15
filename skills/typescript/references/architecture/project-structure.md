# Project Structure

## Contents

- [Directory Structures](#directory-structures)
- [File Naming Conventions](#file-naming-conventions)
- [TypeScript Configuration](#typescript-configuration)
- [Path Aliases](#path-aliases)
- [Test Organization](#test-organization)
- [Build Configuration](#build-configuration)
- [Environment Configuration](#environment-configuration)
- [Best Practices](#best-practices)
- [Browser and Delivery](#browser-and-delivery)

Best practices for organizing TypeScript projects, directory structure, and configuration.

## Directory Structures

### Small Project

```
my-app/
├── src/
│   ├── index.ts          # Entry point
│   ├── types.ts          # Shared types
│   ├── utils.ts          # Utility functions
│   └── config.ts         # Configuration
├── tests/
│   └── index.test.ts
├── package.json
└── tsconfig.json
```

### Medium Project (Feature-Based)

```
my-app/
├── src/
│   ├── features/
│   │   ├── auth/
│   │   │   ├── index.ts
│   │   │   ├── auth.service.ts
│   │   │   ├── auth.types.ts
│   │   │   └── auth.test.ts
│   │   ├── users/
│   │   │   ├── index.ts
│   │   │   ├── user.service.ts
│   │   │   ├── user.repository.ts
│   │   │   ├── user.types.ts
│   │   │   └── user.test.ts
│   │   └── products/
│   │       └── ...
│   ├── shared/
│   │   ├── types/
│   │   │   └── common.ts
│   │   ├── utils/
│   │   │   ├── validation.ts
│   │   │   └── formatting.ts
│   │   └── constants.ts
│   ├── config/
│   │   ├── index.ts
│   │   └── env.ts
│   └── index.ts
├── tests/
│   └── integration/
├── package.json
└── tsconfig.json
```

### Large Project (Layer-Based)

```
my-app/
├── src/
│   ├── domain/                 # Business logic, entities
│   │   ├── user/
│   │   │   ├── user.entity.ts
│   │   │   ├── user.types.ts
│   │   │   └── user.errors.ts
│   │   └── order/
│   │       └── ...
│   ├── application/            # Use cases, services
│   │   ├── user/
│   │   │   ├── user.service.ts
│   │   │   ├── user.commands.ts
│   │   │   └── user.queries.ts
│   │   └── order/
│   │       └── ...
│   ├── infrastructure/         # External concerns
│   │   ├── database/
│   │   │   ├── connection.ts
│   │   │   └── repositories/
│   │   ├── api/
│   │   │   └── clients/
│   │   ├── cache/
│   │   │   └── redis.ts
│   │   └── messaging/
│   │       └── queue.ts
│   ├── presentation/           # UI, controllers, routes
│   │   ├── http/
│   │   │   ├── routes/
│   │   │   ├── middleware/
│   │   │   └── controllers/
│   │   └── graphql/
│   │       └── resolvers/
│   ├── shared/                 # Cross-cutting concerns
│   │   ├── types/
│   │   ├── utils/
│   │   └── errors/
│   └── index.ts
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
└── tsconfig.json
```

## File Naming Conventions

### Consistent Naming

```
# Kebab-case for files (recommended)
user-service.ts
user-repository.ts
http-client.ts

# Or dot notation for type indication
user.service.ts
user.repository.ts
user.types.ts
user.test.ts

# Index files for public API
feature/
├── index.ts           # Re-exports public API
├── internal.ts        # Internal helpers (not exported)
└── feature.ts         # Implementation
```

### Type File Organization

```typescript
// user.types.ts - All types for user feature

// Entities
export interface User {
  readonly id: string;
  readonly email: string;
  readonly name: string;
}

// DTOs
export interface CreateUserDto {
  readonly email: string;
  readonly name: string;
}

export interface UpdateUserDto {
  readonly name?: string;
}

// Query/Filter types
export interface UserQuery {
  readonly email?: string;
  readonly name?: string;
  readonly limit?: number;
  readonly offset?: number;
}

// Result types
export type UserResult = Result<User, UserError>;
```

## TypeScript Configuration

### Base tsconfig.json

```json
{
  "compilerOptions": {
    // Language and Environment
    "target": "ES2022",
    "lib": ["ES2022"],
    "module": "NodeNext",
    "moduleResolution": "NodeNext",

    // Strict Type Checking
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "noPropertyAccessFromIndexSignature": true,

    // Module Handling
    "esModuleInterop": true,
    "isolatedModules": true,
    "verbatimModuleSyntax": true,

    // Output
    "outDir": "./dist",
    "rootDir": "./src",
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,

    // Other
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist", "**/*.test.ts"]
}
```

### Recommended Strict Options

```json
{
  "compilerOptions": {
    // All strict checks
    "strict": true,

    // Additional strict checks
    "noUncheckedIndexedAccess": true,    // arr[0] is T | undefined
    "noImplicitOverride": true,           // Require 'override' keyword
    "noPropertyAccessFromIndexSignature": true,  // Require bracket notation
    "exactOptionalPropertyTypes": true,   // undefined !== optional

    // Error prevention
    "noFallthroughCasesInSwitch": true,
    "noImplicitReturns": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true
  }
}
```

### Project References (Monorepo)

```json
// tsconfig.base.json (root)
{
  "compilerOptions": {
    "composite": true,
    "declaration": true,
    "declarationMap": true,
    "strict": true
  }
}

// packages/shared/tsconfig.json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src/**/*"]
}

// packages/app/tsconfig.json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "references": [
    { "path": "../shared" }
  ],
  "include": ["src/**/*"]
}
```

## Path Aliases

### Configuration

```json
// tsconfig.json
{
  "compilerOptions": {
    "baseUrl": ".",
    "paths": {
      "@/*": ["src/*"],
      "@/features/*": ["src/features/*"],
      "@/shared/*": ["src/shared/*"],
      "@/config": ["src/config/index.ts"]
    }
  }
}
```

### Usage

```typescript
// Instead of relative imports
import { User } from "../../../shared/types/user";

// Use path aliases
import { User } from "@/shared/types/user";
import { UserService } from "@/features/users";
import { config } from "@/config";
```

## Test Organization

### Co-located Tests

```
src/
├── features/
│   └── users/
│       ├── user.service.ts
│       ├── user.service.test.ts  # Unit tests next to source
│       └── user.types.ts
```

### Separate Test Directory

```
src/
├── features/
│   └── users/
│       └── user.service.ts
tests/
├── unit/
│   └── features/
│       └── users/
│           └── user.service.test.ts
├── integration/
│   └── users.test.ts
└── e2e/
    └── api.test.ts
```

### Test Utilities

```
tests/
├── fixtures/           # Test data
│   ├── users.ts
│   └── products.ts
├── mocks/              # Mock implementations
│   ├── database.ts
│   └── api.ts
├── helpers/            # Test utilities
│   ├── setup.ts
│   └── factories.ts
└── ...
```

## Build Configuration

### Package.json Scripts

```json
{
  "scripts": {
    "build": "tsc --build",
    "build:watch": "tsc --build --watch",
    "clean": "rm -rf dist",
    "lint": "eslint src --ext .ts",
    "lint:fix": "eslint src --ext .ts --fix",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:coverage": "vitest run --coverage",
    "typecheck": "tsc --noEmit",
    "start": "node dist/index.js",
    "dev": "tsx watch src/index.ts"
  }
}
```

### Build Outputs

```
dist/
├── index.js            # Compiled JavaScript
├── index.js.map        # Source maps
├── index.d.ts          # Type declarations
└── index.d.ts.map      # Declaration maps
```

## Environment Configuration

### Configuration Sources

Keep non-secret defaults in code or a checked-in example. Inject credentials through the runtime's approved configuration mechanism. For tests, pass a fixture containing only the configuration keys under test.

### Type-Safe Config

```typescript
// config/env.ts
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().url(),
  DEBUG: z.coerce.boolean().default(false),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(input: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(input);

  if (!result.success) {
    const names = result.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Invalid configuration keys: ${names}`);
  }

  return result.data;
}

// config/index.ts
import { loadEnv } from "./env";

const env = loadEnv(process.env);

export const config = {
  env: env.NODE_ENV,
  port: env.PORT,
  database: {
    url: env.DATABASE_URL,
  },
  debug: env.DEBUG,
} as const;
```

## Best Practices

1. **Group by Feature**: Keep related code together
2. **Limit Nesting Depth**: Max 3-4 levels deep
3. **One Concept Per File**: Small, focused modules
4. **Use Index Files Sparingly**: Only for public APIs
5. **Co-locate Tests**: Near the code they test
6. **Type-Safe Configuration**: Validate at startup
7. **Use Path Aliases**: Avoid long relative imports
8. **Separate Source and Output**: src/ and dist/
9. **Enable Strict Mode**: Maximum type safety
10. **Document Structure**: README in each major directory

## Browser and Delivery

Use this section only when TypeScript changes affect a browser app or its delivered assets.

- Use standard browser APIs and detect features rather than relying on browser names. Keep core navigation and forms usable with semantic HTML where feasible; layer JavaScript on top and provide a fallback when a feature is unavailable.
- Avoid parser-blocking scripts on the critical path. Prefer module scripts or `defer` when execution must wait for parsing, and `async` only for independent scripts that do not require ordering. Placing a classic script near the end of the page is a fallback, not a default.
- Let the framework own DOM updates where applicable. For direct DOM work, batch reads and writes to avoid repeated layout, and keep markup, styling, and behavior distinct by responsibility. Use safe DOM APIs for untrusted text rather than interpreting strings as markup.
- Put user-facing text in the existing localization system and expose typed configuration for settings that vary by environment or customer. Validate configuration at startup instead of scattering overrides through components.
- Prefer a native API when it meets the requirement without a new dependency. Do not assume native code always beats a library; compare bundle cost and measured runtime behavior before replacing working code.
- Lazy-load noncritical routes or features using the project's code-splitting conventions. Check initial bundle size and navigation latency; avoid deferring code needed immediately.
- Use the existing production build to minify JavaScript and CSS. Configure the serving layer to negotiate Brotli or gzip for text assets and check compressed transfer size. Minification changes the build artifact; compression changes how it is sent.
- Use Lighthouse to compare representative before-and-after runs and investigate regressions in performance, accessibility, or other relevant audits. Use a production-like build and complement lab results with real-user data when available.
- Consider a Web Worker for measured CPU-heavy work that blocks interaction. Compare responsiveness against startup and message-copy costs; use a typed message contract and account for cancellation and cleanup.

## License for bundled references and assets

The imported reference guides, templates, and tsconfig examples come from
jwynia/agent-skills, revision e02ec7e226a6e4f8419fd3b88a1d8e472d421b32.
The upstream typescript-best-practices skill declares the MIT License. The
upstream skill does not supply a separate copyright notice.

MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
