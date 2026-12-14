import bootstrap from '../server/src/bootstrap';

const UUID_FIELD = 'plugin::strapi-advanced-uuid.uuid';

const createStrapi = () => {
  const service = {
    beforeCreate: jest.fn(),
    beforeUpdate: jest.fn(),
    afterUpdate: jest.fn(),
  };

  const strapi: any = {
    log: { warn: jest.fn() },
    plugin: jest.fn(() => ({ service: () => service })),
    db: { lifecycles: { subscribe: jest.fn() } },
    contentTypes: {
      'api::article.article': {
        attributes: {
          title: { type: 'string' },
          uuid: { type: 'uid', customField: UUID_FIELD },
          invoice: { type: 'uid', customField: UUID_FIELD, options: { 'uuid-format': '^INV/[0-9]{4}$' } },
          broken: { type: 'uid', customField: UUID_FIELD, options: { 'uuid-format': '[a-z' } },
        },
      },
      'api::tag.tag': { attributes: { name: { type: 'string' } } },
    },
    components: {
      'shared.item': { attributes: { code: { type: 'uid', customField: UUID_FIELD } } },
    },
  };

  return { strapi, service };
};

describe('bootstrap', () => {
  it('subscribes the content types and components that have UUID fields', () => {
    const { strapi } = createStrapi();
    bootstrap({ strapi });

    expect(strapi.db.lifecycles.subscribe).toHaveBeenCalledTimes(1);
    const subscriber = strapi.db.lifecycles.subscribe.mock.calls[0][0];
    expect(subscriber.models).toEqual(['api::article.article', 'shared.item']);
    expect(subscriber).toMatchObject({
      beforeCreate: expect.any(Function),
      beforeUpdate: expect.any(Function),
      afterUpdate: expect.any(Function),
    });
  });

  it('forwards lifecycle events to the service', async () => {
    const { strapi, service } = createStrapi();
    bootstrap({ strapi });
    const subscriber = strapi.db.lifecycles.subscribe.mock.calls[0][0];
    const event = { model: {}, params: {} };

    await subscriber.beforeCreate(event);
    await subscriber.beforeUpdate(event);
    await subscriber.afterUpdate(event);

    expect(service.beforeCreate).toHaveBeenCalledWith(event);
    expect(service.beforeUpdate).toHaveBeenCalledWith(event);
    expect(service.afterUpdate).toHaveBeenCalledWith(event);
  });

  it('lets Strapi accept custom formats and warns about invalid ones', () => {
    const { strapi } = createStrapi();
    bootstrap({ strapi });
    const { attributes } = strapi.contentTypes['api::article.article'];

    expect(new RegExp(attributes.invoice.regex).test('INV/1234')).toBe(true);
    expect(attributes.uuid.regex).toBeUndefined();
    expect(attributes.broken.regex).toBeUndefined();
    expect(strapi.log.warn).toHaveBeenCalledWith(expect.stringContaining('api::article.article.broken'));
  });

  it('does not subscribe when no model uses the field', () => {
    const { strapi } = createStrapi();
    strapi.contentTypes = { 'api::tag.tag': { attributes: {} } };
    strapi.components = {};
    bootstrap({ strapi });

    expect(strapi.db.lifecycles.subscribe).not.toHaveBeenCalled();
  });
});
