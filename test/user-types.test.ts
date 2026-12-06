/**
 * Users describe their data with interfaces as often as with type aliases.
 * An interface has no implicit index signature, so it isn't assignable to
 * `DataRecord` or `JsonObject`: every API that takes user data has to accept
 * it anyway. These are compile-time checks (`tsc -p tsconfig.test.json`).
 */
import { describe, expect, it } from 'vitest';
import { Arethesis, DataBinder, ObjectStore, type StoredObject } from '../src/core/index';
import type { DataTableConfig, KanbanConfig, TreeConfig } from '../src/kit/index';

interface Person {
  id: number;
  name: string;
  email?: string;
  joined: Date;
}

interface Credentials {
  username: string;
  password: string;
}

describe('user data typed with interfaces', () => {
  it('fits every API that takes user data', () => {
    const app = new Arethesis();
    const person: Person = { id: 1, name: 'Ada', joined: new Date(0) };
    const store = new ObjectStore();
    const stored: StoredObject<Person> = store.upsert('Person', 1, person);
    const read: Person | undefined = store.get<Person>('Person', 1)?.data;
    expect(read?.name).toBe(stored.data.name);
    store.upsertMany<Person>('Person', [person]);
    store.subscribe<Person>('Person', 1, obj => void obj?.data.name);

    const check = (): void => {
      void app.request<Person>({ url: '/people', method: 'POST', body: person });
      void app.fetch<Person>('getPerson', { id: 1 }, { body: person });
      void app.login({ username: 'ada', password: 'x' } satisfies Credentials as Credentials);
      void app.optimistic.update<Person>('Person', 1, { name: 'Ada L.' }, async () => person);
      void app.optimistic.create<Person>('Person', person, async () => person);
    };
    void check;

    const binder = new DataBinder();
    const form = document.createElement('form');
    binder.bind<Person>(form, person, { fields: { name: {}, joined: { displayType: 'date' } } });

    const table: DataTableConfig<Person> = { list: { type: 'Person' }, columns: [{ field: 'name', label: 'Name' }], save: async (_id, changes) => changes };
    const board: KanbanConfig<Person> = { type: 'Person', groupBy: 'team', columns: [], filter: p => p.name !== '', card: { label: p => p.name } };
    const tree: TreeConfig<Person> = { root: { type: 'Person' }, children: () => null, label: p => p.name };
    expect([table, board, tree]).toHaveLength(3);
  });
});
