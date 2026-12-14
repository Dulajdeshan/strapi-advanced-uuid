import type { Core } from '@strapi/strapi';
import { errors } from '@strapi/utils';

import {
  CUSTOM_FIELD_UID,
  generateUUID,
  getOptions,
  isValidFormat,
  isValidUUIDValue,
} from '../../../shared/uuid';

const { YupValidationError } = errors;

type Attribute = {
  customField?: string;
  regex?: string;
  options?: Record<string, unknown>;
  pluginOptions?: { i18n?: { localized?: boolean } };
};

type Model = {
  uid: string;
  attributes: Record<string, Attribute>;
  pluginOptions?: { i18n?: { localized?: boolean } };
};

type LifecycleEvent = {
  model: Model;
  params: { data?: Record<string, any>; where?: Record<string, any> };
  state?: Record<string, any>;
};

type FieldError = { name: 'ValidationError'; path: string; message: string };

const MAX_UNIQUE_ATTEMPTS = 10;

const isEmpty = (value: unknown) => value === undefined || value === null || value === '';

export const getUUIDAttributes = (model: { attributes: Record<string, Attribute> }) =>
  Object.entries(model.attributes ?? {}).filter(
    ([, attribute]) => attribute?.customField === CUSTOM_FIELD_UID
  );

const throwIfErrors = (fieldErrors: FieldError[]) => {
  if (fieldErrors.length > 0) {
    throw new YupValidationError({ inner: fieldErrors } as any, 'You have some issues');
  }
};

const formatError = (path: string, uuidFormat?: string): FieldError => ({
  name: 'ValidationError',
  path,
  message: isValidFormat(uuidFormat)
    ? 'The UUID format is invalid.'
    : `The "uuid-format" option of ${path} is not a valid regular expression.`,
});

const service = ({ strapi }: { strapi: Core.Strapi }) => {
  const isComponent = (uid: string) =>
    Boolean((strapi.components as Record<string, unknown> | undefined)?.[uid]);

  // Lifecycle events carry the database model, which doesn't include the content
  // type's `pluginOptions`: read them from the schema.
  const isLocalizedModel = (model: Model) => {
    const schema = strapi.getModel(model.uid as any) as Model | undefined;
    return (schema ?? model).pluginOptions?.i18n?.localized === true;
  };

  /**
   * A field explicitly marked as not localized in a localized content type keeps
   * one value for all locales. Strapi always treats `uid` attributes as localized,
   * so the plugin keeps the locales in sync itself.
   */
  const isSharedAcrossLocales = (model: Model, attribute: Attribute) =>
    isLocalizedModel(model) && attribute.pluginOptions?.i18n?.localized === false;

  /**
   * Looks for another document using the same value. Like Strapi's own unique
   * check, the search is limited to the same locale for localized content types.
   */
  const isTaken = async (
    model: Model,
    field: string,
    value: string,
    scope: { documentId?: string; locale?: string }
  ) => {
    const where: Record<string, unknown> = { [field]: value };
    if (scope.documentId) where.documentId = { $ne: scope.documentId };
    if (scope.locale && isLocalizedModel(model)) where.locale = scope.locale;

    const existing = await strapi.db.query(model.uid as any).findOne({ where, select: ['id'] });
    return Boolean(existing);
  };

  /**
   * Generates a value for the field. For content types with a custom format the
   * value is checked against other documents, since short formats can collide.
   * UUID v4 values are not checked: a collision is practically impossible.
   */
  const generateFor = async (
    model: Model,
    field: string,
    uuidFormat: string | undefined,
    scope: { documentId?: string; locale?: string }
  ) => {
    for (let attempt = 0; attempt < MAX_UNIQUE_ATTEMPTS; attempt += 1) {
      const value = generateUUID(uuidFormat);
      if (value === null) return null;
      if (!uuidFormat || isComponent(model.uid)) return value;
      if (!(await isTaken(model, field, value, scope))) return value;
    }
    return null;
  };

  return {
    /**
     * Generates a UUID v4, or a random value matching `format`.
     * Returns `null` when the format is invalid or can't be generated.
     */
    generateUUID(format?: string | null) {
      return generateUUID(format);
    },

    /** Checks a value against a format (or against the UUID syntax when no format is given). */
    isValidUUID(format: string | null | undefined, value: unknown) {
      return isValidUUIDValue(format, value);
    },

    /**
     * `beforeCreate` lifecycle.
     *
     * - Fills empty fields (unless auto fill is disabled).
     * - A new locale of an existing document reuses the value of non-localized fields.
     * - Publishing and discarding a draft copy the stored value: it isn't checked again,
     *   so entries saved by older versions of the plugin can still be published.
     */
    async beforeCreate(event: LifecycleEvent) {
      const { model } = event;
      const data = event.params.data;
      const fields = getUUIDAttributes(model);
      if (!data || fields.length === 0) return;

      const component = isComponent(model.uid);
      const scope = { documentId: data.documentId, locale: data.locale };

      // Another row of the same document and locale: this is a publish or a discard
      let sameVersion: Record<string, unknown> | null = null;
      // Another locale of the same document
      let otherLocale: Record<string, unknown> | null = null;

      if (!component && data.documentId) {
        const select = ['id', ...fields.map(([name]) => name)];
        const where: Record<string, unknown> = { documentId: data.documentId };
        if (data.locale) where.locale = data.locale;
        sameVersion = await strapi.db.query(model.uid as any).findOne({ where, select });

        const hasSharedField = fields.some(([, attribute]) => isSharedAcrossLocales(model, attribute));
        if (!sameVersion && data.locale && hasSharedField) {
          otherLocale = await strapi.db.query(model.uid as any).findOne({
            where: { documentId: data.documentId, locale: { $ne: data.locale } },
            select,
          });
        }
      }

      const fieldErrors: FieldError[] = [];

      for (const [name, attribute] of fields) {
        const { uuidFormat, disableAutoFill } = getOptions(attribute);

        if (otherLocale && isSharedAcrossLocales(model, attribute) && !isEmpty(otherLocale[name])) {
          data[name] = otherLocale[name];
          continue;
        }

        if (isEmpty(data[name])) {
          if (disableAutoFill) continue;
          const value = await generateFor(model, name, uuidFormat, scope);
          if (value === null) fieldErrors.push(formatError(name, uuidFormat));
          else data[name] = value;
          continue;
        }

        // Unchanged value (publish / discard draft)
        if (sameVersion && sameVersion[name] === data[name]) continue;

        // Values inside components are generated on the server but validated in the
        // admin only, as before. Strapi checks their uniqueness on publish.
        if (component) continue;

        if (!isValidUUIDValue(uuidFormat, data[name])) {
          fieldErrors.push(formatError(name, uuidFormat));
          continue;
        }

        // Auto-filled fields can't be edited in the admin, so a value already used by
        // another document comes from a copied entry (e.g. `clone`): give the new
        // document its own value. Typed duplicates are left to Strapi, which rejects
        // them on publish (drafts aren't checked, as in Strapi).
        if (!disableAutoFill && (await isTaken(model, name, data[name], scope))) {
          const value = await generateFor(model, name, uuidFormat, scope);
          if (value === null) fieldErrors.push(formatError(name, uuidFormat));
          else data[name] = value;
        }
      }

      throwIfErrors(fieldErrors);
    },

    /**
     * `beforeUpdate` lifecycle.
     *
     * - Fields that aren't part of the update are left alone.
     * - An explicit `null` or `''` generates a new value (unless auto fill is disabled).
     * - Unchanged values aren't checked again.
     * - Changes to non-localized fields are copied to the other locales in `afterUpdate`.
     */
    async beforeUpdate(event: LifecycleEvent) {
      const { model } = event;
      const data = event.params.data;
      if (!data) return;
      const fields = getUUIDAttributes(model).filter(([name]) => name in data);
      if (fields.length === 0) return;

      const component = isComponent(model.uid);
      const select = ['id', ...fields.map(([name]) => name)];
      if (!component) select.push('documentId', 'locale', 'publishedAt');

      const stored = event.params.where
        ? await strapi.db.query(model.uid as any).findOne({ where: event.params.where, select })
        : null;

      const scope = { documentId: stored?.documentId, locale: stored?.locale };
      const fieldErrors: FieldError[] = [];
      const sync: Record<string, unknown> = {};

      for (const [name, attribute] of fields) {
        const { uuidFormat, disableAutoFill } = getOptions(attribute);

        if (isEmpty(data[name])) {
          if (!disableAutoFill) {
            const value = await generateFor(model, name, uuidFormat, scope);
            if (value === null) {
              fieldErrors.push(formatError(name, uuidFormat));
              continue;
            }
            data[name] = value;
          }
        } else if (stored && stored[name] === data[name]) {
          continue;
        } else if (!component && !isValidUUIDValue(uuidFormat, data[name])) {
          fieldErrors.push(formatError(name, uuidFormat));
          continue;
        }

        if (!component && stored && isSharedAcrossLocales(model, attribute) && stored[name] !== data[name]) {
          sync[name] = data[name];
        }
      }

      throwIfErrors(fieldErrors);

      if (Object.keys(sync).length > 0 && stored?.documentId && stored.locale) {
        event.state = {
          ...event.state,
          sync,
          documentId: stored.documentId,
          locale: stored.locale,
          published: Boolean(stored.publishedAt),
        };
      }
    },

    /** `afterUpdate` lifecycle: copies changed non-localized values to the other locales. */
    async afterUpdate(event: LifecycleEvent) {
      const state = event.state;
      if (!state?.sync) return;

      await strapi.db.query(event.model.uid as any).updateMany({
        where: {
          documentId: state.documentId,
          locale: { $ne: state.locale },
          publishedAt: state.published ? { $notNull: true } : { $null: true },
        },
        data: state.sync,
      });
    },

    /**
     * @deprecated Kept for code that calls it with a hand-made event: fills empty
     * fields and validates the values synchronously. Use `generateUUID()` and
     * `isValidUUID()` instead.
     */
    handleCRUDOperation(event: LifecycleEvent) {
      const data = event.params.data ?? {};
      const fieldErrors: FieldError[] = [];

      for (const [name, attribute] of getUUIDAttributes(event.model)) {
        const { uuidFormat, disableAutoFill } = getOptions(attribute);
        const initialValue = data[name];

        if (isEmpty(initialValue) && !disableAutoFill) {
          data[name] = generateUUID(uuidFormat);
          if (data[name] === null) {
            fieldErrors.push(formatError(name, uuidFormat));
            continue;
          }
        }

        if ((!disableAutoFill || !isEmpty(initialValue)) && !isValidUUIDValue(uuidFormat, data[name])) {
          fieldErrors.push(formatError(name, uuidFormat));
        }
      }

      throwIfErrors(fieldErrors);
    },
  };
};

export default service;
