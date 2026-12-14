import type { Core } from '@strapi/strapi';

import { PLUGIN_ID } from '../../shared/uuid';

const register = ({ strapi }: { strapi: Core.Strapi }) => {
  strapi.customFields.register({
    name: 'uuid',
    plugin: PLUGIN_ID,
    type: 'uid',
  });
};

export default register;
