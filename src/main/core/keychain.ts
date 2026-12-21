// Secrets sealed with the OS keychain through Electron's async safeStorage API (the sync calls are deprecated
// since Electron 45 and warn on use). The rest of the app reads and seals secrets synchronously (SecretCodec),
// so this codec answers from what it decrypted or encrypted ahead: every sealed secret in the config and the
// ether key when the app starts, each new secret just before it is saved (prepare, or sealing()).
import { SecretPending, type SecretCodec } from "./config.ts";

/** The keychain's async calls (Electron's safeStorage in the app, ciphertexts as base64; a fake in tests). */
export type AsyncKeychain = {
  available(): Promise<boolean>;
  encrypt(plain: string): Promise<string>;
  /** The text, and whether the keychain asks for it to be sealed again (safeStorage's shouldReEncrypt: its key changed). */
  decrypt(sealed: string): Promise<{ text: string; shouldReEncrypt: boolean }>;
};

export class KeychainCodec implements SecretCodec {
  /** Whether new secrets are sealed (false until start() found the keychain: they are kept in plain text). */
  canEncrypt = false;
  private started = false;
  /** Ciphertext → its text, or why it cannot be read here (another app's key). */
  private readonly plain = new Map<string, string | Error>();
  /** Text → its ciphertext, sealed ahead by prepare(). */
  private readonly sealed = new Map<string, string>();
  private readonly reading = new Map<string, Promise<void>>();
  /** Ciphertexts the keychain asked to be sealed again (reseal()). */
  private readonly stale = new Set<string>();

  private readonly keychain: AsyncKeychain;

  constructor(keychain: AsyncKeychain) {
    this.keychain = keychain;
  }

  /** Opens the keychain (after the app is ready) and reads these sealed secrets. */
  async start(sealed: Iterable<string>): Promise<void> {
    this.canEncrypt = await this.keychain.available().catch(() => false);
    this.started = true;
    await this.read(sealed);
  }

  /** Decrypts these (each once) so decrypt() can answer them. */
  async read(sealed: Iterable<string>): Promise<void> {
    await Promise.all([...new Set(sealed)].map((s) => this.readOne(s)));
  }

  private readOne(s: string): Promise<void> {
    if (this.plain.has(s)) return Promise.resolve();
    let p = this.reading.get(s);
    if (!p) {
      p = this.keychain
        .decrypt(s)
        .then(
          ({ text, shouldReEncrypt }) => {
            this.plain.set(s, text);
            if (shouldReEncrypt) this.stale.add(s);
          },
          (e: unknown) => void this.plain.set(s, e instanceof Error ? e : new Error(String(e))),
        )
        .finally(() => this.reading.delete(s));
      this.reading.set(s, p);
    }
    return p;
  }

  /** A sealed secret's text; throws when it cannot be read here, SecretPending when it is not read yet (it is read now). */
  decrypt(s: string): string {
    const v = this.plain.get(s);
    if (v === undefined) {
      // One that appeared since the start (the config edited by hand): read for the next time.
      if (this.started) void this.readOne(s);
      throw new SecretPending();
    }
    if (v instanceof Error) throw v;
    return v;
  }

  /** Encrypts these now so encrypt() can answer them (nothing while the keychain is not available). */
  async prepare(texts: Iterable<string>): Promise<void> {
    if (!this.canEncrypt) return;
    const todo = [...new Set(texts)].filter((t) => !this.sealed.has(t));
    await Promise.all(
      todo.map(async (t) => {
        const s = await this.keychain.encrypt(t);
        this.sealed.set(t, s);
        this.plain.set(s, t);
      }),
    );
  }

  /**
   * Seals again the secrets the keychain asked for (shouldReEncrypt): old ciphertext → new, for the files to be
   * rewritten with (resealIn). Nothing while the keychain cannot encrypt; a secret whose encryption fails is left
   * as it is (it is tried again on the next start). Never throws.
   */
  async reseal(): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    if (!this.canEncrypt) return out;
    await Promise.all(
      [...this.stale].map(async (old) => {
        const text = this.plain.get(old);
        if (typeof text !== "string") return void this.stale.delete(old);
        try {
          const s = await this.keychain.encrypt(text);
          this.plain.set(s, text);
          this.sealed.set(text, s);
          this.stale.delete(old);
          out.set(old, s);
        } catch {
          // left as it is: the old ciphertext still reads
        }
      }),
    );
    return out;
  }

  /** A secret sealed ahead by prepare(). */
  encrypt(text: string): string {
    const s = this.sealed.get(text);
    if (s === undefined) throw new Error("A secret was to be saved without being sealed first (KeychainCodec.prepare).");
    return s;
  }

  /**
   * What `build` (a pure change to the config) returns, with every secret it seals encrypted ahead: it is run
   * once to learn which secrets those are, they are encrypted, and it is run again.
   */
  async sealing<T>(build: (codec: SecretCodec) => T): Promise<T> {
    const canEncrypt = this.canEncrypt;
    const wanted: string[] = [];
    build({ canEncrypt, encrypt: (t) => (wanted.push(t), t), decrypt: (s) => this.decrypt(s) });
    await this.prepare(wanted);
    return build({ canEncrypt, encrypt: (t) => this.encrypt(t), decrypt: (s) => this.decrypt(s) });
  }
}
