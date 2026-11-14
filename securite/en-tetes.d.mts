// Types de securite/en-tetes.mjs, pour vite.config.ts (TypeScript strict).

export declare const REPERE_API: string

export declare const EN_TETES: {
  toujours: Record<string, string>
  https: Record<string, string>
}

export declare function origineApi(baseUrlApi: string): string

export declare function enTetesPour(
  baseUrlApi: string,
  options?: { https?: boolean },
): Record<string, string>
