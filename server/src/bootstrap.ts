import type { Core } from '@strapi/strapi';

import { PLUGIN_ID, getOptions, isValidFormat, toStrapiUIDRegex } from '../../shared/uuid';
import { getUUIDAttributes } from './services/service';

type Schemas = Record<string, { attributes: Record<string, any> }>;

/**
 * Returns the UIDs of the content types and components that have at least one
 * UUID field, and prepares those fields for Strapi's own `uid` validation.
 */
const prepareModels = (strapi: Core.Strapi) => {
  const schemas: Schemas = {
    ...(strapi.contentTypes as unknown as Schemas),
    ...((strapi.components ?? {}) as unknown as Schemas),
  };

  return Object.entries(schemas)
    .filter(([uid, schema]) => {
      const fields = getUUIDAttributes(schema);

      for (const [name, attribute] of fields) {
        const { uuidFormat } = getOptions(attribute);

        if (uuidFormat && isValidFormat(uuidFormat)) {
          // Let Strapi's `uid` validator (server and admin) accept the field's format.
          // It is recomputed on every start, so it follows changes to the format.
          attribute.regex = toStrapiUIDRegex(uuidFormat);
        } else {
          delete attribute.regex;
          if (uuidFormat) {
            strapi.log.warn(
              `[${PLUGIN_ID}] ${uid}.${name}: the "uuid-format" option "${uuidFormat}" is not a valid regular expression.`
            );
          }
        }
      }

      return fields.length > 0;
    })
    .map(([uid]) => uid);
};

const bootstrap = ({ strapi }: { strapi: Core.Strapi }) => {
  const models = prepareModels(strapi);

  if (!strapi.db || models.length === 0) return;

  const service = () => strapi.plugin(PLUGIN_ID).service('service');

  strapi.db.lifecycles.subscribe({
    models,
    async beforeCreate(event) {
      await service().beforeCreate(event);
    },
    async beforeUpdate(event) {
      await service().beforeUpdate(event);
    },
    async afterUpdate(event) {
      await service().afterUpdate(event);
    },
  });
};

export default bootstrap;
