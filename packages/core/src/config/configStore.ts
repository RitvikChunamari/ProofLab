import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import {
  DEFAULT_VIEWPORTS,
  ProofLabError,
  ViewportPresetSchema,
} from '../types/audit.js';
import { assertPathInsideRoot } from '../security/targetPolicy.js';

/**
 * User-level configuration lives outside any project repository (~/.config/prooflab/config.json
 * on macOS/Linux or %APPDATA%/prooflab/config.json on Windows) and holds personal defaults.
 */
export const UserConfigSchema = z.object({
  defaultReportFormat: z.enum(['json', 'markdown', 'html']).default('markdown'),
  includeLighthouseByDefault: z.boolean().default(false),
  browserExecutablePath: z.string().optional(),
  timingNoiseFloorMs: z.number().int().min(0).max(5_000).default(300),
});
export type UserConfig = z.infer<typeof UserConfigSchema>;

/**
 * Project-level configuration lives in <projectRoot>/.prooflab/config.json and holds
 * repo-specific target settings. Secrets are never permitted in this file.
 */
export const ProjectConfigSchema = z.object({
  defaultTargetUrl: z.string().optional(),
  staticDir: z.string().optional(),
  allowedOrigins: z.array(z.string()).default([]),
  allowMutations: z.boolean().default(false),
  defaultRoutes: z.array(z.string()).default(['/']),
  defaultViewports: z.array(ViewportPresetSchema).default(DEFAULT_VIEWPORTS),
});
export type ProjectConfig = z.infer<typeof ProjectConfigSchema>;

export interface MergedProofLabConfig {
  userConfigPath: string;
  projectConfigPath: string;
  user: UserConfig;
  project: ProjectConfig;
}

export function getDefaultUserConfigPath(
  platform: NodeJS.Platform = process.platform,
  homeDir: string = os.homedir(),
  env: NodeJS.ProcessEnv = process.env,
): string {
  if (platform === 'win32') {
    const appData = env.APPDATA || path.join(homeDir, 'AppData', 'Roaming');
    return path.join(appData, 'prooflab', 'config.json');
  }
  const xdg = env.XDG_CONFIG_HOME || path.join(homeDir, '.config');
  return path.join(xdg, 'prooflab', 'config.json');
}

export function getProjectConfigPath(projectRoot: string): string {
  return assertPathInsideRoot(
    path.join('.prooflab', 'config.json'),
    projectRoot,
  );
}

async function readOptionalJson(filePath: string): Promise<unknown | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw) as unknown;
  } catch (err: unknown) {
    if (
      err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: string }).code === 'ENOENT'
    ) {
      return null;
    }
    throw new ProofLabError(
      'INVALID_INPUT',
      `Failed to parse config file at ${filePath}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

export async function loadProofLabConfig(
  projectRoot: string,
  options?: { userConfigPath?: string },
): Promise<MergedProofLabConfig> {
  const userConfigPath =
    options?.userConfigPath ?? getDefaultUserConfigPath();
  const projectConfigPath = getProjectConfigPath(projectRoot);

  const [rawUser, rawProject] = await Promise.all([
    readOptionalJson(userConfigPath),
    readOptionalJson(projectConfigPath),
  ]);

  const user = UserConfigSchema.parse(rawUser ?? {});
  const project = ProjectConfigSchema.parse(rawProject ?? {});

  return {
    userConfigPath,
    projectConfigPath,
    user,
    project,
  };
}
