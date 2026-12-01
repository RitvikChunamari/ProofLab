import { ProofLabError } from '../types/audit.js';
import type {
  SupportedPlatformKind,
  TargetPlatformAdapter,
} from './types.js';

export class AdapterRegistry {
  private adapters = new Map<string, TargetPlatformAdapter>();

  register(adapter: TargetPlatformAdapter): void {
    this.adapters.set(adapter.platform, adapter);
  }

  get(platform: SupportedPlatformKind): TargetPlatformAdapter {
    const adapter = this.adapters.get(platform);
    if (!adapter || adapter.supportStatus === 'planned_interface_only') {
      throw new ProofLabError(
        'UNSUPPORTED_PLATFORM',
        `Platform "${platform}" is not supported by any installed tested ProofLab adapter.`,
        {
          hint: 'ProofLab 2.0 currently ships browser-level testing for "web" (React, Next.js, Vue, Svelte, Astro, Angular, Static HTML). Android and Desktop require a registered plugin adapter.',
          details: {
            requestedPlatform: platform,
            supportedPlatforms: this.listSupported().map((a) => a.platform),
          },
        },
      );
    }
    return adapter;
  }

  listAll(): TargetPlatformAdapter[] {
    return Array.from(this.adapters.values());
  }

  listSupported(): TargetPlatformAdapter[] {
    return this.listAll().filter((a) => a.supportStatus === 'supported');
  }

  async disposeAll(): Promise<void> {
    await Promise.all(
      this.listAll().map((adapter) => adapter.dispose?.()),
    );
  }
}
