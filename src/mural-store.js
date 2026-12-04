// Modes and their murals live in IndexedDB in this browser. Nothing is uploaded anywhere.
const DATABASE = 'formant-studio', STORE = 'modes';
export const FREE_MODE = 'free';
// The living sky is a built-in scene, not a set of murals: a still backdrop the playing adds weather to.
export const SKY_MODE = 'living-sky';
const BUILT_IN = [FREE_MODE, SKY_MODE];
export const defaultModes = () => [
  { id: FREE_MODE, name: 'Free paint', palette: 'meadow', images: [], order: 0 },
  { id: SKY_MODE, name: 'Living sky', palette: 'dusk', images: [], order: .5 },
  { id: 'soft-hip-hop', name: 'Soft hip hop', palette: 'dusk', images: [], order: 1 },
  { id: 'metal', name: 'Metal', palette: 'ember', images: [], order: 2 },
];
const request = action => new Promise((resolve, reject) => { action.onsuccess = () => resolve(action.result); action.onerror = () => reject(action.error); });

export class MuralStore {
  constructor(factory = globalThis.indexedDB) { this.factory = factory; this.database = null; this.persistent = false; }
  async open() {
    if (!this.factory) return false;
    try {
      const opening = this.factory.open(DATABASE, 1);
      opening.onupgradeneeded = () => opening.result.createObjectStore(STORE, { keyPath: 'id' });
      this.database = await request(opening); this.persistent = true;
    } catch { this.database = null; this.persistent = false; }
    return this.persistent;
  }
  async all() {
    if (!this.database) return defaultModes();
    let modes = await request(this.database.transaction(STORE).objectStore(STORE).getAll());
    if (!modes.length) { modes = defaultModes(); for (const mode of modes) await this.put(mode); }
    // Built-in modes are restored if missing, which also adds new ones to a browser that already has modes saved.
    for (const builtIn of defaultModes().filter(mode => BUILT_IN.includes(mode.id))) if (!modes.some(mode => mode.id === builtIn.id)) { await this.put(builtIn); modes.push(builtIn); }
    return modes.sort((a, b) => a.order - b.order);
  }
  async put(mode) {
    if (!this.database) return;
    await request(this.database.transaction(STORE, 'readwrite').objectStore(STORE).put(mode));
  }
  async remove(id) {
    if (!this.database || BUILT_IN.includes(id)) return;
    await request(this.database.transaction(STORE, 'readwrite').objectStore(STORE).delete(id));
  }
}
