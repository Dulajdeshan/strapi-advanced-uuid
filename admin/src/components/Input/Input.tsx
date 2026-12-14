import * as React from 'react';

import { useIntl } from 'react-intl';
import { ArrowClockwise } from '@strapi/icons';
import { Field, TextInput, useComposedRefs } from '@strapi/design-system';
import { useField, useFocusInputField, type InputProps } from '@strapi/strapi/admin';

import { generateUUID, getOptions, isValidFormat, isValidUUIDValue } from '../../../../shared/uuid';
import { getTranslation } from '../../utils/getTranslation';

type TProps = InputProps & {
  labelAction?: React.ReactNode;
  attribute?: { options?: Record<string, unknown> };
};

const Input = React.forwardRef<HTMLInputElement, TProps>(
  (
    { hint, disabled = false, labelAction, label, name, required = false, placeholder, attribute },
    forwardedRef
  ) => {
    const { formatMessage } = useIntl();
    const fieldRef = useFocusInputField<HTMLInputElement>(name);
    const composedRefs = useComposedRefs(forwardedRef, fieldRef);

    // Read the value from the form instead of relying on props: some views (e.g.
    // content history) render custom fields without `value` and `onChange`.
    const field = useField<string>(name);
    const currentValue = typeof field.value === 'string' ? field.value : '';
    const canEdit = !disabled && typeof field.onChange === 'function';

    const { disableAutoFill, disableRegenerate, uuidFormat } = getOptions(attribute);

    const setValue = React.useCallback(
      (value: string) => {
        if (typeof field.onChange === 'function') field.onChange(name, value);
      },
      [field.onChange, name]
    );

    // Fill an empty field once, when the entry is opened or created
    React.useEffect(() => {
      if (canEdit && !currentValue && !disableAutoFill) {
        const value = generateUUID(uuidFormat);
        if (value) setValue(value);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentValue, canEdit, disableAutoFill, uuidFormat]);

    const clientError = !isValidFormat(uuidFormat)
      ? formatMessage({
          id: getTranslation('form.field.error.format'),
          defaultMessage: 'The "UUID format" option of this field is not a valid regular expression.',
        })
      : !isValidUUIDValue(uuidFormat, currentValue)
        ? formatMessage({
            id: getTranslation('form.field.error'),
            defaultMessage: 'The UUID format is invalid.',
          })
        : undefined;

    const handleRegenerate = () => {
      const value = generateUUID(uuidFormat);
      if (value) setValue(value);
    };

    return (
      <Field.Root
        name={name}
        id={name}
        error={field.error ?? clientError}
        hint={hint}
        required={required}
      >
        <Field.Label action={labelAction}>{label}</Field.Label>

        <TextInput
          ref={composedRefs}
          aria-label={formatMessage({
            id: getTranslation('form.label'),
            defaultMessage: 'Advanced UUID',
          })}
          disabled={!canEdit || !disableAutoFill}
          value={currentValue}
          placeholder={placeholder}
          onChange={(event: React.ChangeEvent<HTMLInputElement>) => setValue(event.target.value)}
          endAction={
            canEdit &&
            !disableRegenerate && (
              <Field.Action
                label={formatMessage({
                  id: getTranslation('form.field.generate'),
                  defaultMessage: 'Generate',
                })}
                onClick={handleRegenerate}
              >
                <ArrowClockwise fill="neutral500" />
              </Field.Action>
            )
          }
        />

        <Field.Hint />
        <Field.Error />
      </Field.Root>
    );
  }
);

export default Input;
