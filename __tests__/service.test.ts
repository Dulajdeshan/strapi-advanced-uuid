import createService from '../server/src/services/service';

const UUID_FIELD = 'plugin::strapi-advanced-uuid.uuid';
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const article = {
  uid: 'api::article.article',
  attributes: {
    title: { type: 'string' },
    uuid: { type: 'uid', customField: UUID_FIELD },
    sku: { type: 'uid', customField: UUID_FIELD, options: { 'uuid-format': '^SKU-[0-9]{6}$' } },
    code: {
      type: 'uid',
      customField: UUID_FIELD,
      options: { 'uuid-format': '^[A-Z]{3}[0-9]{3}$', 'disable-auto-fill': true },
    },
  },
};

const page = {
  uid: 'api::page.page',
  pluginOptions: { i18n: { localized: true } },
  attributes: {
    shared: { type: 'uid', customField: UUID_FIELD, pluginOptions: { i18n: { localized: false } } },
    perLocale: { type: 'uid', customField: UUID_FIELD, pluginOptions: { i18n: { localized: true } } },
  },
};

const item = {
  uid: 'shared.item',
  attributes: {
    code: { type: 'uid', customField: UUID_FIELD, options: { 'uuid-format': '^[0-9]{4}$' } },
  },
};

// Lifecycle events carry the database model, without the content type's pluginOptions
const dbModel = (schema: any) => ({ uid: schema.uid, attributes: schema.attributes });

type FindOne = (params: any) => any;

const setup = (findOne: FindOne = () => null) => {
  const queries = { findOne: jest.fn(async (params) => findOne(params)), updateMany: jest.fn() };
  const strapi: any = {
    components: { 'shared.item': item },
    getModel: (uid: string) => ({ [article.uid]: article, [page.uid]: page, [item.uid]: item })[uid],
    db: { query: jest.fn(() => queries) },
  };
  return { service: createService({ strapi }), queries };
};

const event = (schema: any, data: Record<string, any>, where?: Record<string, any>) => ({
  model: dbModel(schema),
  params: { data, where },
  state: {} as Record<string, any>,
});

describe('beforeCreate', () => {
  it('fills empty fields, except when auto fill is disabled', async () => {
    const { service } = setup();
    const e = event(article, { title: 'a', documentId: 'doc1' });

    await service.beforeCreate(e);

    expect(e.params.data.uuid).toMatch(UUID_V4);
    expect(e.params.data.sku).toMatch(/^SKU-[0-9]{6}$/);
    expect(e.params.data.code).toBeUndefined();
  });

  it('rejects invalid values', async () => {
    const { service } = setup();
    await expect(
      service.beforeCreate(event(article, { documentId: 'doc1', code: 'nope' }))
    ).rejects.toThrow('You have some issues');
  });

  it('does not check values copied from the same document (publish / discard draft)', async () => {
    // The stored draft holds a value saved by an older version of the plugin
    const { service } = setup(({ where }) =>
      where.documentId === 'doc1' && !where.code ? { id: 1, uuid: 'legacy', sku: 'OLD', code: 'abc' } : null
    );
    const e = event(article, { documentId: 'doc1', uuid: 'legacy', sku: 'OLD', code: 'abc', publishedAt: new Date() });

    await expect(service.beforeCreate(e)).resolves.toBeUndefined();
    expect(e.params.data).toMatchObject({ uuid: 'legacy', sku: 'OLD', code: 'abc' });
  });

  it('leaves typed duplicates to Strapi, which checks them on publish', async () => {
    const { service } = setup(({ where }) => (where.code === 'ABC123' ? { id: 9 } : null));
    const e = event(article, { documentId: 'new', code: 'ABC123' });

    await expect(service.beforeCreate(e)).resolves.toBeUndefined();
    expect(e.params.data.code).toBe('ABC123');
  });

  it('gives a copied entry its own value when the field is auto-filled', async () => {
    const { service } = setup(({ where }) => (where.sku === 'SKU-000001' ? { id: 9 } : null));
    const e = event(article, { documentId: 'clone', sku: 'SKU-000001' });

    await service.beforeCreate(e);

    expect(e.params.data.sku).toMatch(/^SKU-[0-9]{6}$/);
    expect(e.params.data.sku).not.toBe('SKU-000001');
  });

  it('reuses the value of non-localized fields for a new locale', async () => {
    const { service } = setup(({ where }) => {
      if (where.locale === 'fr') return null; // no French version yet
      if (where.locale?.$ne === 'fr') return { id: 1, shared: 'from-en', perLocale: 'en-only' };
      return null;
    });
    const e = event(page, { documentId: 'doc1', locale: 'fr', shared: 'generated-by-the-ui' });

    await service.beforeCreate(e);

    expect(e.params.data.shared).toBe('from-en');
    expect(e.params.data.perLocale).toMatch(UUID_V4);
  });

  it('generates values in components without checking them', async () => {
    const { service, queries } = setup();
    const created = event(item, {});
    await service.beforeCreate(created);
    expect(created.params.data.code).toMatch(/^[0-9]{4}$/);

    const copied = event(item, { code: 'anything' });
    await expect(service.beforeCreate(copied)).resolves.toBeUndefined();
    expect(queries.findOne).not.toHaveBeenCalled();
  });
});

describe('beforeUpdate', () => {
  it('leaves fields that are not part of the update alone (#64, #106)', async () => {
    const { service, queries } = setup();
    const e = event(article, { title: 'changed' }, { id: 1 });

    await service.beforeUpdate(e);

    expect(e.params.data).toEqual({ title: 'changed' });
    expect(queries.findOne).not.toHaveBeenCalled();
  });

  it('does not check unchanged values', async () => {
    const { service } = setup(() => ({ id: 1, documentId: 'doc1', code: 'legacy!' }));
    await expect(
      service.beforeUpdate(event(article, { code: 'legacy!' }, { id: 1 }))
    ).resolves.toBeUndefined();
  });

  it('regenerates on an explicit null, unless auto fill is disabled (#57)', async () => {
    const { service } = setup(() => ({ id: 1, documentId: 'doc1', uuid: 'old', code: 'ABC123' }));
    const e = event(article, { uuid: null, code: null }, { id: 1 });

    await service.beforeUpdate(e);

    expect(e.params.data.uuid).toMatch(UUID_V4);
    expect(e.params.data.code).toBeNull();
  });

  it('rejects invalid values', async () => {
    const { service } = setup(({ where }) => (where.id === 1 ? { id: 1, documentId: 'doc1', code: 'ABC123' } : null));
    await expect(service.beforeUpdate(event(article, { code: 'bad' }, { id: 1 }))).rejects.toThrow();
    await expect(service.beforeUpdate(event(article, { code: 'DEF456' }, { id: 1 }))).resolves.toBeUndefined();
  });

  it('copies changed non-localized values to the other locales', async () => {
    const { service, queries } = setup(({ where }) =>
      where.id === 1
        ? { id: 1, documentId: 'doc1', locale: 'en', publishedAt: null, shared: 'old', perLocale: 'old' }
        : null
    );
    const e = event(page, { shared: '1b4e28ba-2fa1-41d2-883f-0016d3cca427', perLocale: '2c5f39cb-3fb2-42e3-994f-1127e4ddb538' }, { id: 1 });

    await service.beforeUpdate(e);
    await service.afterUpdate(e);

    expect(queries.updateMany).toHaveBeenCalledWith({
      where: { documentId: 'doc1', locale: { $ne: 'en' }, publishedAt: { $null: true } },
      data: { shared: '1b4e28ba-2fa1-41d2-883f-0016d3cca427' },
    });
  });

  it('does not sync anything when the value is unchanged', async () => {
    const { service, queries } = setup(() => ({ id: 1, documentId: 'doc1', locale: 'en', shared: 'same' }));
    const e = event(page, { shared: 'same' }, { id: 1 });

    await service.beforeUpdate(e);
    await service.afterUpdate(e);

    expect(queries.updateMany).not.toHaveBeenCalled();
  });
});

describe('public helpers', () => {
  it('generates and validates values (#57)', () => {
    const { service } = setup();
    expect(service.generateUUID()).toMatch(UUID_V4);
    expect(service.isValidUUID('^SKU-[0-9]{6}$', service.generateUUID('^SKU-[0-9]{6}$'))).toBe(true);
  });

  it('keeps the synchronous handleCRUDOperation for existing callers', () => {
    const { service } = setup();
    const e = event(article, { uuid: null });

    service.handleCRUDOperation(e);

    expect(e.params.data.uuid).toMatch(UUID_V4);
    expect(() => service.handleCRUDOperation(event(article, { code: 'bad' }))).toThrow('You have some issues');
  });
});
