<p align="center">
     <img src="https://raw.githubusercontent.com/Dulajdeshan/strapi-advanced-uuid/main/docs/screenshots/strapi-advanced-uuid.png" alt="Advanced UUID" width="100">
</p>

<h1 align="center">
  Strapi Advanced UUID
</h1>

<p align="center">Custom Field plugin for Strapi to generate UUID based on your regular expressions</p>

<p align="center">
  <a href="https://www.npmjs.com/package/strapi-advanced-uuid">
    <img src="https://img.shields.io/npm/v/strapi-advanced-uuid" alt="Version">
    <img src="https://img.shields.io/npm/l/strapi-advanced-uuid" alt="License">
  </a>
</p>

The Strapi Advanced UUID Plugin is a custom plugin for Strapi that automatically generates a unique UUID for your content. It also allows you to generate UUID based on your regular expressions.

## ⚠️ Compatibility with Strapi versions

Starting from version 2.0.0, the Strapi Advanced UUID plugin is compatible with Strapi 5 and can't be used in Strapi 4.4+.

| Plugin version | Strapi version |
| -------------- | -------------- |
| 2.x.x          | ≥ 5.0.0 (tested up to 5.66) |
| 1.x.x          | ≥ 4.4          |

## ⚙️ Installation

To install the Strapi Advanced UUID Plugin, simply run one of the following command:

```
npm install strapi-advanced-uuid
```

```
yarn add strapi-advanced-uuid
```

The plugin must be listed in your Strapi app's own `package.json` dependencies. Strapi only discovers plugins from there, so if the package is installed some other way (a parent workspace in a monorepo, a global install, a Docker image whose `package.json` doesn't list it), commands like `strapi develop` or `strapi ts:generate-types` fail with *"Error loading the plugin strapi-advanced-uuid because strapi-advanced-uuid is not installed"*.

## ⚡️ Usage

### How to Setup Advanced UUID Field

After installation you will find the `Advanced UUID` at the custom fields section of the content-type builder.

![strapi advanced uuid](https://raw.githubusercontent.com/Dulajdeshan/strapi-advanced-uuid/main/docs/screenshots/screenshot-1.png)

Now you can define the field attributes. `Advanced UUID` field allows you to define the custom regular expression (`UUID format`) for your field. Default UUID format will be [`UUID V4`](https://www.npmjs.com/package/uuid#uuidv4options-buffer-offset).

![strapi advanced uuid](https://raw.githubusercontent.com/Dulajdeshan/strapi-advanced-uuid/main/docs/screenshots/screenshot-2.png)

### How to Use Custom Regular Expression

![strapi advanced uuid](https://raw.githubusercontent.com/Dulajdeshan/strapi-advanced-uuid/main/docs/screenshots/screenshot-3.png)

Now You can create new records via the Admin panel, API or GraphQL, and the plugin will automatically generate a UUID for each new record created.

![strapi advanced uuid](https://raw.githubusercontent.com/Dulajdeshan/strapi-advanced-uuid/main/docs/screenshots/screenshot-4.png)

A few notes on formats:

- The format is a JavaScript regular expression. It is matched against the whole value, so `^` and `$` are optional.
- Write quantifiers without spaces: `[0-9]{5,8}`. In JavaScript, `{5, 8}` (with a space) is plain text, not a quantifier.
- Open-ended quantifiers (`*`, `+`, `{2,}`) generate at most 16 repetitions.
- Matching is case-insensitive.

### How values are kept

- A value is generated when an entry is created with the field empty, unless **Disable Auto Fill** is enabled. Fields inside components and dynamic zones are filled too.
- Updating an entry never changes the value unless the update contains the field. A `PUT` request that only changes `title` keeps the UUID.
- Values are unique among published entries (checked by Strapi on publish; drafts aren't checked). Generated values avoid values already in use, and when an entry is duplicated, auto-filled fields get a new value.
- **Localization:** by default the field has its own value in each locale. Untick *Enable localization for this field* (Advanced settings in the Content-Type Builder) to share one value between all the locales of an entry: a new locale reuses it, and changing it in one locale updates the drafts of the others.

### Generate values from code

To regenerate a value, update the entry with the field set to `null`:

```js
await strapi.documents('api::article.article').update({
  documentId,
  data: { uuid: null },
});
```

The same fills in entries created before the field was added.

The plugin's service also exposes its helpers:

```js
const uuidService = strapi.plugin('strapi-advanced-uuid').service('service');

uuidService.generateUUID(); // a UUID v4
uuidService.generateUUID('^SKU-[0-9]{6}$'); // e.g. "SKU-042917", or null if the format can't be generated
uuidService.isValidUUID('^SKU-[0-9]{6}$', 'SKU-123456'); // true
```

## 👍 Contribute

If you want to say **Thank You** and/or support the active development of `Strapi Advanced UUID`:

1. Add a [GitHub Star](https://github.com/Dulajdeshan/strapi-advanced-uuid/stargazers) to the project.
2. Support the project by donating a [cup of coffee](https://buymeacoff.ee/dulajdeshan).

## 🧾 License

This plugin is licensed under the MIT License. See the [LICENSE](https://github.com/Dulajdeshan/strapi-advanced-uuid/blob/main/LICENSE) file for more information.
